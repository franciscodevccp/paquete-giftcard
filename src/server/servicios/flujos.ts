import { Prisma } from '@/generated/prisma/client';
import {
  describirCondiciones,
  describirNivel,
  elegirFlujo,
  esFlujoGeneral,
  type AlcanceDeNivel,
  type CambioDeEstadoDeFlujo,
  type CondicionesDeFlujo,
  type EdicionDeFlujo,
  type FlujoNuevo,
} from '@/lib/flujos';
import type { ContextoDeServicio, EventoDeBitacora } from '@/server/acciones/cliente';
import { eventoDeLaPlataforma, registrarEnBitacora } from '@/server/auditoria/bitacora';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import { exigirPermisoNacional } from '@/server/permisos/verificar';

/**
 * Flujos de aprobación de las rendiciones (G.1, L.3, J.12; docs/05-reglas-de-negocio.md, sección
 * 4.1).
 *
 * - Un flujo vale para toda la institución, como un rol: crearlo, editarlo, desactivarlo y
 *   reactivarlo exige `admin.flujos` con alcance nacional.
 * - Tiene dos o más niveles (RN-49), cada uno con el rol que lo resuelve, su alcance, su plazo y si
 *   exige firma. Editar los niveles los reemplaza completos: la rendición enviada guarda su propia
 *   copia (RN-51, T4.4).
 * - Siempre hay un flujo general activo, sin condiciones (RN-50), y dos flujos activos no comparten
 *   la prioridad: la base lo sostiene con un índice único parcial.
 * - Un flujo no se borra: se desactiva, y se puede reactivar.
 */

const PERMISO = 'admin.flujos';

type Cliente = Prisma.TransactionClient;

const NOMBRE_REPETIDO = 'Ya existe un flujo con este nombre.';

/** Un nivel listo para guardar: su orden es su posición, de 1 en adelante. */
type NivelPorGuardar = {
  orden: number;
  nombre: string;
  rolId: string;
  alcance: AlcanceDeNivel;
  plazoDiasHabiles: number;
  requiereFirma: boolean;
};

type FlujoPorGuardar = {
  nombre: string;
  prioridad: number;
  condiciones: CondicionesDeFlujo;
  niveles: NivelPorGuardar[];
};

/** Lo que muestra la bitácora de un flujo: sus datos en palabras. */
type FotoDelFlujo = {
  nombre: string;
  prioridad: number;
  condiciones: string[];
  niveles: string[];
};

function aGuardar(entrada: FlujoNuevo): FlujoPorGuardar {
  return {
    nombre: entrada.nombre,
    prioridad: entrada.prioridad,
    condiciones: {
      tipoUnidad: entrada.tipoUnidad,
      regionCodigo: entrada.regionCodigo,
      montoDesde: entrada.montoDesde,
      montoHasta: entrada.montoHasta,
    },
    niveles: entrada.niveles.map((nivel, indice) => ({ ...nivel, orden: indice + 1 })),
  };
}

function fotoDelFlujo(flujo: FlujoPorGuardar, nombresDeRoles: ReadonlyMap<string, string>) {
  return {
    nombre: flujo.nombre,
    prioridad: flujo.prioridad,
    condiciones: describirCondiciones(flujo.condiciones),
    niveles: flujo.niveles.map((nivel) =>
      describirNivel({ ...nivel, rol: nombresDeRoles.get(nivel.rolId) ?? 'Rol desconocido' }),
    ),
  } satisfies FotoDelFlujo;
}

/** Los niveles son los mismos si coinciden en todo, en el mismo orden. */
function mismosNiveles(a: readonly NivelPorGuardar[], b: readonly NivelPorGuardar[]): boolean {
  return (
    a.length === b.length &&
    a.every((nivel, indice) => {
      const otro = b[indice];
      return (
        otro !== undefined &&
        nivel.orden === otro.orden &&
        nivel.nombre === otro.nombre &&
        nivel.rolId === otro.rolId &&
        nivel.alcance === otro.alcance &&
        nivel.plazoDiasHabiles === otro.plazoDiasHabiles &&
        nivel.requiereFirma === otro.requiereFirma
      );
    })
  );
}

function mismasCondiciones(a: CondicionesDeFlujo, b: CondicionesDeFlujo): boolean {
  return (
    a.tipoUnidad === b.tipoUnidad &&
    a.regionCodigo === b.regionCodigo &&
    a.montoDesde === b.montoDesde &&
    a.montoHasta === b.montoHasta
  );
}

/**
 * Nombres de los roles de los niveles. Cada rol debe existir y estar activo, salvo uno que el flujo
 * ya tenía: el flujo lo conserva aunque después se haya desactivado. Los errores van junto al campo
 * del nivel.
 */
async function rolesDeLosNiveles(
  tx: Cliente,
  niveles: readonly NivelPorGuardar[],
  conservar: ReadonlySet<string>,
): Promise<Map<string, string>> {
  const roles = await tx.rol.findMany({
    where: { id: { in: [...new Set(niveles.map((nivel) => nivel.rolId))] } },
    select: { id: true, nombre: true, activo: true },
  });
  const porId = new Map(roles.map((rol) => [rol.id, rol]));
  const errores: Record<string, string[]> = {};
  niveles.forEach((nivel, indice) => {
    const rol = porId.get(nivel.rolId);
    const campo = `niveles.${indice}.rolId`;
    if (!rol) {
      errores[campo] = ['El rol elegido no existe. Recargue la página y elija otro.'];
    } else if (!rol.activo && !conservar.has(rol.id)) {
      errores[campo] = [`El rol «${rol.nombre}» está desactivado. Elija un rol activo.`];
    }
  });
  if (Object.keys(errores).length > 0) throw new ErrorDeValidacion(errores);
  return new Map(roles.map((rol) => [rol.id, rol.nombre]));
}

/** El nombre no lo usa otro flujo, sin distinguir mayúsculas. */
async function exigirNombreLibre(tx: Cliente, nombre: string, salvoId?: string): Promise<void> {
  const otro = await tx.flujoAprobacion.findFirst({
    where: {
      nombre: { equals: nombre, mode: 'insensitive' },
      ...(salvoId ? { id: { not: salvoId } } : {}),
    },
    select: { id: true },
  });
  if (otro) throw new ErrorDeValidacion({ nombre: [NOMBRE_REPETIDO] });
}

/** Otro flujo activo con esa prioridad, si lo hay. */
function otroActivoConLaPrioridad(tx: Cliente, prioridad: number, salvoId?: string) {
  return tx.flujoAprobacion.findFirst({
    where: { activo: true, prioridad, ...(salvoId ? { id: { not: salvoId } } : {}) },
    select: { nombre: true },
  });
}

function prioridadOcupada(nombre: string, prioridad: number): ErrorDeValidacion {
  return new ErrorDeValidacion({
    prioridad: [`El flujo activo «${nombre}» ya tiene la prioridad ${prioridad}. Elija otra.`],
  });
}

async function exigirPrioridadLibre(tx: Cliente, prioridad: number, salvoId?: string) {
  const otro = await otroActivoConLaPrioridad(tx, prioridad, salvoId);
  if (otro) throw prioridadOcupada(otro.nombre, prioridad);
}

const SIN_CONDICIONES = {
  tipoUnidad: null,
  regionCodigo: null,
  montoDesde: null,
  montoHasta: null,
} as const satisfies Prisma.FlujoAprobacionWhereInput;

/** RN-50: queda otro flujo general activo además de `salvoId`. */
async function hayOtroFlujoGeneral(tx: Cliente, salvoId?: string): Promise<boolean> {
  const otros = await tx.flujoAprobacion.count({
    where: { activo: true, ...SIN_CONDICIONES, ...(salvoId ? { id: { not: salvoId } } : {}) },
  });
  return otros > 0;
}

export const FALTA_EL_FLUJO_GENERAL =
  'Primero debe existir un flujo general activo, sin condiciones: es el que se aplica cuando ningún otro corresponde.';
export const EL_UNICO_FLUJO_GENERAL =
  'Es el único flujo general activo: debe existir siempre un flujo sin condiciones, que se aplica cuando ningún otro corresponde. Cree o reactive otro antes.';

/**
 * Una carrera con otra persona puede saltarse una revisión previa: la base rechaza entonces el nombre
 * o la prioridad repetidos con su índice único, y el error vuelve como si la revisión lo hubiera
 * encontrado.
 */
function traducirRepetido(error: unknown, prioridad: number): unknown {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return error;
  }
  const detalle = JSON.stringify(error.meta ?? {});
  if (detalle.includes('prioridad')) {
    return new ErrorDeValidacion({
      prioridad: [`Otro flujo activo ya tiene la prioridad ${prioridad}. Elija otra.`],
    });
  }
  if (detalle.includes('nombre')) return new ErrorDeValidacion({ nombre: [NOMBRE_REPETIDO] });
  return error;
}

async function guardarNiveles(tx: Cliente, flujoId: string, niveles: readonly NivelPorGuardar[]) {
  await tx.nivelFlujo.createMany({ data: niveles.map((nivel) => ({ ...nivel, flujoId })) });
}

async function insertarFlujo(
  tx: Cliente,
  flujo: FlujoPorGuardar,
  creadoPorId: string | null,
): Promise<{ id: string }> {
  let creado: { id: string };
  try {
    creado = await tx.flujoAprobacion.create({
      data: {
        nombre: flujo.nombre,
        prioridad: flujo.prioridad,
        ...flujo.condiciones,
        creadoPorId,
      },
      select: { id: true },
    });
  } catch (error) {
    throw traducirRepetido(error, flujo.prioridad);
  }
  await guardarNiveles(tx, creado.id, flujo.niveles);
  return creado;
}

/** G.1, L.3, J.12: crea un flujo con sus condiciones y sus niveles. */
export async function crearFlujo(
  entrada: FlujoNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const flujo = aGuardar(entrada);
  const roles = await rolesDeLosNiveles(ctx.tx, flujo.niveles, new Set());
  await exigirNombreLibre(ctx.tx, flujo.nombre);
  await exigirPrioridadLibre(ctx.tx, flujo.prioridad);
  if (!esFlujoGeneral(flujo.condiciones) && !(await hayOtroFlujoGeneral(ctx.tx))) {
    throw new ErrorDeNegocio(FALTA_EL_FLUJO_GENERAL);
  }

  const creado = await insertarFlujo(ctx.tx, flujo, ctx.usuario.id);
  ctx.anotarEvento({
    descripcion: `Creó el flujo de aprobación «${flujo.nombre}»`,
    entidadTipo: 'FlujoAprobacion',
    entidadId: creado.id,
    entidadFolio: flujo.nombre,
    datosDespues: fotoDelFlujo(flujo, roles),
  });
  return creado;
}

/** Un flujo con sus niveles, en orden, y el nombre y el estado del rol de cada uno. */
async function flujoConNiveles(tx: Cliente, id: string) {
  const flujo = await tx.flujoAprobacion.findUnique({
    where: { id },
    include: {
      niveles: {
        orderBy: { orden: 'asc' },
        include: { rol: { select: { nombre: true, activo: true } } },
      },
    },
  });
  if (!flujo) throw new ErrorNoEncontrado(`Flujo de aprobación ${id} inexistente`);
  return flujo;
}

type FlujoLeido = Awaited<ReturnType<typeof flujoConNiveles>>;

function guardadoEnLaBase(flujo: FlujoLeido): FlujoPorGuardar {
  return {
    nombre: flujo.nombre,
    prioridad: flujo.prioridad,
    condiciones: {
      tipoUnidad: flujo.tipoUnidad,
      regionCodigo: flujo.regionCodigo,
      montoDesde: flujo.montoDesde,
      montoHasta: flujo.montoHasta,
    },
    niveles: flujo.niveles.map(
      ({ orden, nombre, rolId, alcance, plazoDiasHabiles, requiereFirma }) => ({
        orden,
        nombre,
        rolId,
        alcance,
        plazoDiasHabiles,
        requiereFirma,
      }),
    ),
  };
}

/**
 * Cambia el nombre, la prioridad, las condiciones o los niveles de un flujo, activo o desactivado.
 * Si un flujo activo es el único general, no se le ponen condiciones (RN-50). Las rendiciones ya
 * enviadas conservan los niveles que copiaron (RN-51).
 */
export async function editarFlujo(
  entrada: EdicionDeFlujo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const actual = await flujoConNiveles(ctx.tx, entrada.id);
  const anterior = guardadoEnLaBase(actual);
  const nuevo = aGuardar(entrada);
  const roles = await rolesDeLosNiveles(
    ctx.tx,
    nuevo.niveles,
    new Set(anterior.niveles.map((nivel) => nivel.rolId)),
  );

  const cambianLosNiveles = !mismosNiveles(anterior.niveles, nuevo.niveles);
  const cambianLasCondiciones = !mismasCondiciones(anterior.condiciones, nuevo.condiciones);
  const fotoAnterior = fotoDelFlujo(anterior, nombresDeLosRoles(actual));
  const fotoNueva = fotoDelFlujo(nuevo, roles);
  const antes: Partial<FotoDelFlujo> = {};
  const despues: Partial<FotoDelFlujo> = {};
  if (nuevo.nombre !== anterior.nombre) {
    antes.nombre = fotoAnterior.nombre;
    despues.nombre = fotoNueva.nombre;
  }
  if (nuevo.prioridad !== anterior.prioridad) {
    antes.prioridad = fotoAnterior.prioridad;
    despues.prioridad = fotoNueva.prioridad;
  }
  if (cambianLasCondiciones) {
    antes.condiciones = fotoAnterior.condiciones;
    despues.condiciones = fotoNueva.condiciones;
  }
  if (cambianLosNiveles) {
    antes.niveles = fotoAnterior.niveles;
    despues.niveles = fotoNueva.niveles;
  }
  if (Object.keys(despues).length === 0) return { id: actual.id };

  if (despues.nombre !== undefined) await exigirNombreLibre(ctx.tx, nuevo.nombre, actual.id);
  if (actual.activo && despues.prioridad !== undefined) {
    await exigirPrioridadLibre(ctx.tx, nuevo.prioridad, actual.id);
  }
  if (
    actual.activo &&
    esFlujoGeneral(anterior.condiciones) &&
    !esFlujoGeneral(nuevo.condiciones) &&
    !(await hayOtroFlujoGeneral(ctx.tx, actual.id))
  ) {
    throw new ErrorDeNegocio(EL_UNICO_FLUJO_GENERAL);
  }

  try {
    const { count } = await ctx.tx.flujoAprobacion.updateMany({
      where: { id: actual.id, version: entrada.version },
      data: {
        nombre: nuevo.nombre,
        prioridad: nuevo.prioridad,
        ...nuevo.condiciones,
        version: { increment: 1 },
      },
    });
    if (count === 0) {
      throw new ErrorDeConflicto(`Flujo de aprobación ${actual.id}, versión ${entrada.version}`);
    }
  } catch (error) {
    throw traducirRepetido(error, nuevo.prioridad);
  }
  if (cambianLosNiveles) {
    await ctx.tx.nivelFlujo.deleteMany({ where: { flujoId: actual.id } });
    await guardarNiveles(ctx.tx, actual.id, nuevo.niveles);
  }

  ctx.anotarEvento({
    descripcion: `Editó el flujo de aprobación «${nuevo.nombre}»`,
    entidadTipo: 'FlujoAprobacion',
    entidadId: actual.id,
    entidadFolio: nuevo.nombre,
    datosAntes: antes,
    datosDespues: despues,
  });
  return { id: actual.id };
}

function nombresDeLosRoles(flujo: FlujoLeido): Map<string, string> {
  return new Map(flujo.niveles.map((nivel) => [nivel.rolId, nivel.rol.nombre]));
}

/**
 * Desactiva o reactiva un flujo. El único flujo general activo no se desactiva (RN-50). Para
 * reactivarlo, su prioridad debe estar libre entre los activos y los roles de sus niveles, activos:
 * si no, el flujo se edita antes. Desactivarlo no cambia las rendiciones que ya lo usan.
 */
export async function cambiarEstadoDeFlujo(
  entrada: CambioDeEstadoDeFlujo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO);
  const flujo = await flujoConNiveles(ctx.tx, entrada.id);
  if (flujo.activo === entrada.activo) return { id: flujo.id };

  if (!entrada.activo) {
    if (esFlujoGeneral(flujo) && !(await hayOtroFlujoGeneral(ctx.tx, flujo.id))) {
      throw new ErrorDeNegocio(EL_UNICO_FLUJO_GENERAL);
    }
  } else {
    const otro = await otroActivoConLaPrioridad(ctx.tx, flujo.prioridad, flujo.id);
    if (otro) {
      throw new ErrorDeNegocio(
        `El flujo activo «${otro.nombre}» tiene la misma prioridad (${flujo.prioridad}). Cambie la prioridad de este flujo antes de reactivarlo.`,
      );
    }
    const sinRol = flujo.niveles.find((nivel) => !nivel.rol.activo);
    if (sinRol) {
      throw new ErrorDeNegocio(
        `El rol «${sinRol.rol.nombre}» del nivel ${sinRol.orden} está desactivado. Cambie el rol de ese nivel antes de reactivar el flujo.`,
      );
    }
  }

  try {
    const { count } = await ctx.tx.flujoAprobacion.updateMany({
      where: { id: flujo.id, version: entrada.version },
      data: { activo: entrada.activo, version: { increment: 1 } },
    });
    if (count === 0) {
      throw new ErrorDeConflicto(`Flujo de aprobación ${flujo.id}, versión ${entrada.version}`);
    }
  } catch (error) {
    const traducido = traducirRepetido(error, flujo.prioridad);
    if (traducido instanceof ErrorDeValidacion) {
      throw new ErrorDeNegocio(
        `Otro flujo activo ya tiene la prioridad ${flujo.prioridad}. Cambie la prioridad de este flujo antes de reactivarlo.`,
      );
    }
    throw traducido;
  }

  ctx.anotarEvento({
    descripcion: `${entrada.activo ? 'Reactivó' : 'Desactivó'} el flujo de aprobación «${flujo.nombre}»`,
    entidadTipo: 'FlujoAprobacion',
    entidadId: flujo.id,
    entidadFolio: flujo.nombre,
    datosAntes: { activo: flujo.activo },
    datosDespues: { activo: entrada.activo },
  });
  return { id: flujo.id };
}

/** Nivel del flujo elegido, como lo copia la rendición al enviarse (RendicionNivel, T4.4). */
export type NivelElegido = NivelPorGuardar;

export type FlujoElegido = {
  id: string;
  nombre: string;
  /** Versión del flujo al elegirlo. */
  version: number;
  niveles: NivelElegido[];
};

export const SIN_FLUJO_PARA_LA_RENDICION =
  'No hay un flujo de aprobación que corresponda a esta rendición. Pida al administrador de la plataforma que revise los flujos de aprobación.';

/**
 * RN-50: el flujo que se aplica a una rendición de esa unidad y ese total declarado, con sus niveles
 * en orden, para copiarlos a la rendición en la misma transacción del envío (RN-51, T4.4). Mira el
 * tipo y la región de la unidad del responsable que rinde. No comprueba permisos: lo llama el
 * servicio que envía, que ya los comprobó.
 */
export async function flujoParaRendicion(
  tx: Cliente,
  rendicion: { unidadId: string; totalDeclarado: number },
): Promise<FlujoElegido> {
  const unidad = await tx.unidadOrganizacional.findUnique({
    where: { id: rendicion.unidadId },
    select: { tipo: true, regionCodigo: true },
  });
  if (!unidad) throw new ErrorNoEncontrado(`Unidad ${rendicion.unidadId} inexistente`);
  const flujos = await tx.flujoAprobacion.findMany({
    where: { activo: true },
    select: {
      id: true,
      nombre: true,
      version: true,
      activo: true,
      prioridad: true,
      tipoUnidad: true,
      regionCodigo: true,
      montoDesde: true,
      montoHasta: true,
    },
  });
  const elegido = elegirFlujo(flujos, {
    tipoUnidad: unidad.tipo,
    regionCodigo: unidad.regionCodigo,
    totalDeclarado: rendicion.totalDeclarado,
  });
  if (!elegido) throw new ErrorDeNegocio(SIN_FLUJO_PARA_LA_RENDICION);
  const niveles = await tx.nivelFlujo.findMany({
    where: { flujoId: elegido.id },
    orderBy: { orden: 'asc' },
    select: {
      orden: true,
      nombre: true,
      rolId: true,
      alcance: true,
      plazoDiasHabiles: true,
      requiereFirma: true,
    },
  });
  return { id: elegido.id, nombre: elegido.nombre, version: elegido.version, niveles };
}

/** Monto desde el que rige el flujo «Monto alto» de la semilla (supuesto S-07 de T5.1). */
export const MONTO_ALTO_INICIAL = 500_000;

type NivelInicial = Omit<NivelPorGuardar, 'orden' | 'rolId'> & { rol: string };

const REVISION_REGIONAL: NivelInicial = {
  nombre: 'Revisión regional',
  rol: 'Revisor',
  alcance: 'DIRECCION_REGIONAL',
  plazoDiasHabiles: 5,
  requiereFirma: false,
};

const APROBACION_REGIONAL: NivelInicial = {
  nombre: 'Aprobación regional',
  rol: 'Aprobador',
  alcance: 'DIRECCION_REGIONAL',
  plazoDiasHabiles: 5,
  requiereFirma: true,
};

/**
 * Flujos de la semilla (docs/05, sección 4.1, supuesto S-07): el general, de dos niveles en la
 * Dirección Regional, y el de monto alto, que agrega un tercero con el aprobador nacional. Firma el
 * último nivel de cada uno, que aprueba la rendición.
 */
export const FLUJOS_INICIALES: readonly {
  nombre: string;
  prioridad: number;
  condiciones: CondicionesDeFlujo;
  niveles: readonly NivelInicial[];
}[] = [
  {
    nombre: 'General',
    prioridad: 1,
    condiciones: { tipoUnidad: null, regionCodigo: null, montoDesde: null, montoHasta: null },
    niveles: [REVISION_REGIONAL, APROBACION_REGIONAL],
  },
  {
    nombre: 'Monto alto',
    prioridad: 10,
    condiciones: {
      tipoUnidad: null,
      regionCodigo: null,
      montoDesde: MONTO_ALTO_INICIAL,
      montoHasta: null,
    },
    niveles: [
      REVISION_REGIONAL,
      { ...APROBACION_REGIONAL, requiereFirma: false },
      {
        nombre: 'Aprobación nacional',
        rol: 'Aprobador',
        alcance: 'NACIONAL',
        plazoDiasHabiles: 5,
        requiereFirma: true,
      },
    ],
  },
];

/**
 * Crea los flujos de la semilla si todavía no hay ninguno, con un evento de la plataforma por flujo.
 * Si ya hay flujos no toca nada, para no pisar lo que haya cambiado el administrador. Los roles de
 * sistema deben existir antes.
 */
export async function crearFlujosIniciales(tx: Cliente): Promise<{ creados: number }> {
  if ((await tx.flujoAprobacion.count()) > 0) return { creados: 0 };
  const eventos: EventoDeBitacora[] = [];
  for (const inicial of FLUJOS_INICIALES) {
    const roles = new Map<string, string>();
    const niveles: NivelPorGuardar[] = [];
    for (const [indice, { rol: nombreDelRol, ...nivel }] of inicial.niveles.entries()) {
      const rol = await tx.rol.findUnique({
        where: { nombre: nombreDelRol },
        select: { id: true },
      });
      if (!rol) {
        throw new Error(`Falta el rol «${nombreDelRol}»: cree los roles de sistema antes.`);
      }
      roles.set(rol.id, nombreDelRol);
      niveles.push({ ...nivel, orden: indice + 1, rolId: rol.id });
    }
    const flujo: FlujoPorGuardar = { ...inicial, niveles };
    const { id } = await insertarFlujo(tx, flujo, null);
    eventos.push(
      eventoDeLaPlataforma('flujos', 'CREAR', {
        descripcion: `Creó el flujo de aprobación «${inicial.nombre}» con sus valores iniciales`,
        entidadTipo: 'FlujoAprobacion',
        entidadId: id,
        entidadFolio: inicial.nombre,
        datosDespues: fotoDelFlujo(flujo, roles),
      }),
    );
  }
  await registrarEnBitacora(tx, eventos);
  return { creados: FLUJOS_INICIALES.length };
}
