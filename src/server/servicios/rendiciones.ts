import { Prisma } from '@/generated/prisma/client';
import { diaEnChileComoFecha } from '@/lib/fechas';
import { formatearFechaCalendario, formatearMonto } from '@/lib/formato';
import {
  cantidadDeGastos,
  ESTADOS_ABIERTOS,
  ESTADOS_QUE_SE_RINDEN,
  problemaDeLaFechaDeUtilizacion,
  TIPOS_DE_DOCUMENTO,
  type AnulacionDeRendicion,
  type EdicionDeGasto,
  type GastoNuevo,
  type GastoQuitado,
  type RendicionNueva,
} from '@/lib/rendiciones';
import { aFechaSinHora, aTextoDeDia } from '@/lib/tarjetas';
import type { ClienteDeTransaccion, ContextoDeServicio } from '@/server/acciones/cliente';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { exigirAlcance } from '@/server/permisos/verificar';

import { exigirValorDeCatalogo } from './catalogos';
import { etiquetasDeEstados } from './estados-de-tarjeta';
import { etiquetaDeLaRendicion, etiquetaDelGasto } from './rendiciones-de-la-tarjeta';

/**
 * Rendición de gastos (E.1 a E.3; RN-32, RN-35, RN-36, RN-40, RN-47 y supuestos de T4.2 en
 * docs/05-reglas-de-negocio.md). La persona a cargo de una tarjeta entregada crea una rendición en
 * borrador y le agrega gastos; mientras está en borrador, los edita y los quita (una anulación
 * lógica, con motivo). Un borrador se anula con motivo, y sus gastos con él. El alcance es el de la
 * unidad de la rendición: la que custodiaba la tarjeta al crearla (docs/03). Todo va en la
 * transacción de la acción, con sus eventos en la bitácora.
 */

const PERMISO_PARA_CREAR: ClaveDePermiso = 'rendiciones.crear';
const PERMISO_PARA_ANULAR: ClaveDePermiso = 'rendiciones.anular';

export type RendicionCreada = { id: string; folio: string };
export type GastoGuardado = { id: string; rendicionId: string; folio: string };
export type RendicionAnulada = { id: string; folio: string; gastos: number };

const nombreDe = (unidad: { codigo: string; nombre: string }) =>
  `${unidad.codigo} · ${unidad.nombre}`;

/** El nombre de una persona, para los mensajes. */
async function nombreDeLaPersona(tx: ClienteDeTransaccion, id: string): Promise<string> {
  const persona = await tx.user.findUniqueOrThrow({ where: { id }, select: { name: true } });
  return persona.name;
}

/** Una rendición abierta repetida (RN-47): otra se creó a la vez para la misma tarjeta. */
function esRendicionAbiertaRepetida(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * «Crear rendición» (E.1, RN-32, RN-47): exige `rendiciones.crear` sobre la unidad que custodia la
 * tarjeta; fuera de ella, «no encontrado». La tarjeta debe tener la entrega registrada y estar a
 * cargo de quien crea la rendición, Asignada, Bloqueada o Vencida, y sin otra rendición abierta. La
 * rendición nace en borrador, de la unidad que custodia la tarjeta y con la asignación vigente.
 */
export async function crearRendicion(
  entrada: RendicionNueva,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<RendicionCreada> {
  const tarjeta = await ctx.tx.tarjeta.findUnique({
    where: { id: entrada.tarjetaId },
    select: {
      id: true,
      identificador: true,
      estado: true,
      fechaEntrega: true,
      responsableCustodiaId: true,
      unidadCustodia: { select: { id: true, codigo: true, nombre: true, ruta: true } },
    },
  });
  if (!tarjeta) throw new ErrorNoEncontrado(`Tarjeta ${entrada.tarjetaId} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO_PARA_CREAR, tarjeta.unidadCustodia.ruta);

  // RN-32: sin una entrega registrada, la tarjeta no se rinde.
  if (!tarjeta.fechaEntrega || !tarjeta.responsableCustodiaId) {
    throw new ErrorDeNegocio(
      `La tarjeta ${tarjeta.identificador} no tiene una entrega registrada: no se puede rendir.`,
    );
  }
  if (tarjeta.responsableCustodiaId !== ctx.usuario.id) {
    const persona = await nombreDeLaPersona(ctx.tx, tarjeta.responsableCustodiaId);
    throw new ErrorDeNegocio(
      `La tarjeta ${tarjeta.identificador} está a cargo de ${persona}: solo esa persona la rinde.`,
    );
  }
  if (!ESTADOS_QUE_SE_RINDEN.includes(tarjeta.estado)) {
    const etiquetas = await etiquetasDeEstados(ctx.tx);
    throw new ErrorDeNegocio(
      `La tarjeta ${tarjeta.identificador} está «${etiquetas.get(tarjeta.estado) ?? tarjeta.estado}»: no admite una rendición nueva.`,
    );
  }
  const abierta = await ctx.tx.rendicion.findFirst({
    where: { tarjetaId: tarjeta.id, estado: { in: [...ESTADOS_ABIERTOS] } },
    select: { folio: true, estado: true },
  });
  if (abierta) {
    throw new ErrorDeNegocio(
      `La tarjeta ${tarjeta.identificador} ya tiene la rendición ${abierta.folio} «${await etiquetaDeLaRendicion(ctx.tx, abierta.estado)}»: una tarjeta tiene una sola rendición abierta.`,
    );
  }
  const vigente = await ctx.tx.asignacionTarjeta.findFirst({
    where: { tarjetaId: tarjeta.id, activa: true },
    select: { asignacion: { select: { id: true, folio: true } } },
  });
  if (!vigente) {
    throw new ErrorDeNegocio(
      `La tarjeta ${tarjeta.identificador} no tiene una asignación vigente: no se puede rendir.`,
    );
  }

  let rendicion: { id: string; folio: string };
  try {
    rendicion = await ctx.tx.rendicion.create({
      data: {
        tarjetaId: tarjeta.id,
        asignacionId: vigente.asignacion.id,
        unidadId: tarjeta.unidadCustodia.id,
        responsableId: ctx.usuario.id,
        creadoEn: ahora,
        creadoPorId: ctx.usuario.id,
      },
      select: { id: true, folio: true },
    });
  } catch (error) {
    if (esRendicionAbiertaRepetida(error)) {
      throw new ErrorDeConflicto(`Tarjeta ${tarjeta.id}: otra rendición abierta a la vez`);
    }
    throw error;
  }
  ctx.anotarEvento({
    descripcion: `Creó la rendición ${rendicion.folio} de la tarjeta ${tarjeta.identificador}`,
    entidadTipo: 'Rendicion',
    entidadId: rendicion.id,
    entidadFolio: rendicion.folio,
    datosDespues: {
      estado: await etiquetaDeLaRendicion(ctx.tx, 'BORRADOR'),
      tarjeta: tarjeta.identificador,
      asignacion: vigente.asignacion.folio,
      unidad: nombreDe(tarjeta.unidadCustodia),
    },
  });
  return { id: rendicion.id, folio: rendicion.folio };
}

type RendicionLeida = {
  id: string;
  folio: string;
  estado: string;
  version: number;
  tarjetaId: string;
  responsableId: string;
  unidadId: string;
};

/** La rendición, o «no encontrado» si no existe o está fuera del alcance del permiso. */
async function rendicionEnAlcance(
  ctx: ContextoDeServicio,
  id: string,
  permiso: ClaveDePermiso,
): Promise<RendicionLeida> {
  const rendicion = await ctx.tx.rendicion.findUnique({
    where: { id },
    select: {
      id: true,
      folio: true,
      estado: true,
      version: true,
      tarjetaId: true,
      responsableId: true,
      unidadId: true,
      unidad: { select: { ruta: true } },
    },
  });
  if (!rendicion) throw new ErrorNoEncontrado(`Rendición ${id} inexistente`);
  exigirAlcance(ctx.usuario, permiso, rendicion.unidad.ruta);
  return rendicion;
}

/** Lo que hace quien rinde en un borrador, como lo dicen los mensajes. */
const LO_QUE_HACE_QUIEN_RINDE = {
  gastos: {
    quien: 'registra sus gastos',
    cuando: 'sus gastos se agregan, se editan y se quitan solo en borrador',
  },
  respaldos: { quien: 'carga sus respaldos', cuando: 'sus respaldos se cargan solo en borrador' },
} as const;

/**
 * Los gastos los registra, los edita y los quita solo quien rinde (supuesto de T4.2), y solo en
 * borrador (RN-40). Los respaldos, igual (supuesto de T4.3).
 */
async function exigirBorradorDeQuienRinde(
  ctx: ContextoDeServicio,
  rendicion: RendicionLeida,
  que: keyof typeof LO_QUE_HACE_QUIEN_RINDE = 'gastos',
): Promise<void> {
  const { quien, cuando } = LO_QUE_HACE_QUIEN_RINDE[que];
  if (rendicion.responsableId !== ctx.usuario.id) {
    const persona = await nombreDeLaPersona(ctx.tx, rendicion.responsableId);
    throw new ErrorDeNegocio(
      `La rendición ${rendicion.folio} es de ${persona}: solo esa persona ${quien}.`,
    );
  }
  if (rendicion.estado !== 'BORRADOR') {
    throw new ErrorDeNegocio(
      `La rendición ${rendicion.folio} está «${await etiquetaDeLaRendicion(ctx.tx, rendicion.estado)}»: ${cuando}.`,
    );
  }
}

/**
 * Toma la fila de la rendición en borrador y aumenta su versión: dos gastos agregados a la vez se
 * guardan los dos, pero un envío o una anulación pedidos antes de este cambio piden recargar. Si la
 * rendición dejó de estar en borrador mientras tanto, pide recargar.
 */
async function tomarBorrador(ctx: ContextoDeServicio, rendicion: RendicionLeida): Promise<void> {
  const { count } = await ctx.tx.rendicion.updateMany({
    where: { id: rendicion.id, estado: 'BORRADOR' },
    data: { version: { increment: 1 } },
  });
  if (count === 0) throw new ErrorDeConflicto(`Rendición ${rendicion.id} fuera de borrador`);
}

/** RN-36, con los días de Chile: la fecha de utilización entre la entrega y hoy o el vencimiento. */
async function exigirFechaDeUtilizacion(
  tx: ClienteDeTransaccion,
  tarjetaId: string,
  fecha: string,
  ahora: Date,
): Promise<void> {
  const tarjeta = await tx.tarjeta.findUniqueOrThrow({
    where: { id: tarjetaId },
    select: { identificador: true, fechaEntrega: true, fechaVencimiento: true },
  });
  if (!tarjeta.fechaEntrega) {
    throw new ErrorDeNegocio(
      `La tarjeta ${tarjeta.identificador} ya no tiene una entrega registrada: no se puede rendir.`,
    );
  }
  const problema = problemaDeLaFechaDeUtilizacion(fecha, {
    hoy: aTextoDeDia(diaEnChileComoFecha(ahora)),
    entrega: aTextoDeDia(tarjeta.fechaEntrega),
    vencimiento: tarjeta.fechaVencimiento ? aTextoDeDia(tarjeta.fechaVencimiento) : null,
  });
  if (problema) throw new ErrorDeValidacion({ fechaUtilizacion: [problema] });
}

type DatosDelGasto = Omit<GastoNuevo, 'rendicionId'>;

/** Los datos de un gasto en palabras, como valores de su evento (RN-107). */
function gastoEnLaBitacora(datos: DatosDelGasto, categoria: string): Record<string, string | null> {
  return {
    fechaDeUtilizacion: formatearFechaCalendario(aFechaSinHora(datos.fechaUtilizacion)),
    descripcion: datos.descripcion,
    categoria,
    monto: formatearMonto(datos.monto),
    tipoDeDocumento: TIPOS_DE_DOCUMENTO[datos.tipoDocumento],
    numeroDeDocumento: datos.numeroDocumento,
  };
}

/**
 * «Agregar gasto» (E.1 a E.3, RN-35, RN-36): exige `rendiciones.crear` sobre la unidad de la
 * rendición; fuera de ella, «no encontrado». La categoría es un valor activo de «Categorías de gasto».
 * La validación de saldo (RN-37) llega con T4.4.
 */
export async function agregarGasto(
  entrada: GastoNuevo,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<GastoGuardado> {
  const rendicion = await rendicionEnAlcance(ctx, entrada.rendicionId, PERMISO_PARA_CREAR);
  await exigirBorradorDeQuienRinde(ctx, rendicion);
  await exigirFechaDeUtilizacion(ctx.tx, rendicion.tarjetaId, entrada.fechaUtilizacion, ahora);
  const categoria = await exigirValorDeCatalogo(ctx.tx, {
    clave: 'CATEGORIA_GASTO',
    id: entrada.categoriaId,
    campo: 'categoriaId',
  });
  await tomarBorrador(ctx, rendicion);

  const gasto = await ctx.tx.gasto.create({
    data: {
      rendicionId: rendicion.id,
      tarjetaId: rendicion.tarjetaId,
      fechaUtilizacion: aFechaSinHora(entrada.fechaUtilizacion),
      descripcion: entrada.descripcion,
      categoriaId: categoria.id,
      monto: entrada.monto,
      tipoDocumento: entrada.tipoDocumento,
      numeroDocumento: entrada.numeroDocumento,
      creadoEn: ahora,
      creadoPorId: ctx.usuario.id,
    },
    select: { id: true },
  });
  ctx.anotarEvento({
    descripcion: `Agregó un gasto de ${formatearMonto(entrada.monto)} a la rendición ${rendicion.folio}`,
    entidadTipo: 'Gasto',
    entidadId: gasto.id,
    entidadFolio: rendicion.folio,
    datosDespues: {
      estado: await etiquetaDelGasto(ctx.tx, 'REGISTRADO'),
      ...gastoEnLaBitacora(entrada, categoria.nombre),
    },
  });
  return { id: gasto.id, rendicionId: rendicion.id, folio: rendicion.folio };
}

/** El gasto con su rendición en alcance, o «no encontrado». */
async function gastoEnAlcance(ctx: ContextoDeServicio, id: string) {
  const gasto = await ctx.tx.gasto.findUnique({
    where: { id },
    select: {
      id: true,
      rendicionId: true,
      estado: true,
      version: true,
      fechaUtilizacion: true,
      descripcion: true,
      categoriaId: true,
      monto: true,
      tipoDocumento: true,
      numeroDocumento: true,
      categoria: { select: { nombre: true } },
    },
  });
  if (!gasto) throw new ErrorNoEncontrado(`Gasto ${id} inexistente`);
  const rendicion = await rendicionEnAlcance(ctx, gasto.rendicionId, PERMISO_PARA_CREAR);
  return { gasto, rendicion };
}

type GastoLeido = Awaited<ReturnType<typeof gastoEnAlcance>>['gasto'];

/** El gasto tal como está guardado, en los mismos términos que lo que llega del formulario. */
function datosGuardados(gasto: GastoLeido): DatosDelGasto {
  return {
    fechaUtilizacion: aTextoDeDia(gasto.fechaUtilizacion),
    descripcion: gasto.descripcion,
    categoriaId: gasto.categoriaId,
    monto: gasto.monto,
    tipoDocumento: gasto.tipoDocumento,
    numeroDocumento: gasto.numeroDocumento,
  };
}

/** Exige que el gasto esté registrado y que nadie lo haya cambiado desde que se abrió el diálogo. */
async function exigirGastoVigente(
  tx: ClienteDeTransaccion,
  gasto: GastoLeido,
  version: number,
): Promise<void> {
  if (gasto.version !== version)
    throw new ErrorDeConflicto(`Gasto ${gasto.id}, versión ${version}`);
  if (gasto.estado !== 'REGISTRADO') {
    throw new ErrorDeNegocio(
      `El gasto está «${await etiquetaDelGasto(tx, gasto.estado)}»: ya no se puede cambiar.`,
    );
  }
}

/**
 * «Editar» un gasto de un borrador (RN-40), con las mismas reglas que al agregarlo. Compara y
 * aumenta la versión del gasto. Un valor de categoría desactivado se conserva si el gasto ya lo
 * tenía.
 */
export async function editarGasto(
  entrada: EdicionDeGasto,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<GastoGuardado> {
  const { gasto, rendicion } = await gastoEnAlcance(ctx, entrada.gastoId);
  await exigirBorradorDeQuienRinde(ctx, rendicion);
  await exigirGastoVigente(ctx.tx, gasto, entrada.version);
  await exigirFechaDeUtilizacion(ctx.tx, rendicion.tarjetaId, entrada.fechaUtilizacion, ahora);
  const categoria = await exigirValorDeCatalogo(ctx.tx, {
    clave: 'CATEGORIA_GASTO',
    id: entrada.categoriaId,
    campo: 'categoriaId',
    conservar: gasto.categoriaId,
  });

  const antes = gastoEnLaBitacora(datosGuardados(gasto), gasto.categoria.nombre);
  const despues = gastoEnLaBitacora(entrada, categoria.nombre);
  const cambiados = Object.keys(despues).filter((campo) => antes[campo] !== despues[campo]);
  if (cambiados.length === 0) {
    throw new ErrorDeNegocio('No hay cambios que guardar.');
  }
  await tomarBorrador(ctx, rendicion);
  const { count } = await ctx.tx.gasto.updateMany({
    where: { id: gasto.id, version: entrada.version, estado: 'REGISTRADO' },
    data: {
      fechaUtilizacion: aFechaSinHora(entrada.fechaUtilizacion),
      descripcion: entrada.descripcion,
      categoriaId: categoria.id,
      monto: entrada.monto,
      tipoDocumento: entrada.tipoDocumento,
      numeroDocumento: entrada.numeroDocumento,
      version: { increment: 1 },
    },
  });
  if (count === 0) throw new ErrorDeConflicto(`Gasto ${gasto.id}, versión ${entrada.version}`);
  ctx.anotarEvento({
    descripcion: `Editó un gasto de la rendición ${rendicion.folio}`,
    entidadTipo: 'Gasto',
    entidadId: gasto.id,
    entidadFolio: rendicion.folio,
    datosAntes: Object.fromEntries(cambiados.map((campo) => [campo, antes[campo] ?? null])),
    datosDespues: Object.fromEntries(cambiados.map((campo) => [campo, despues[campo] ?? null])),
  });
  return { id: gasto.id, rendicionId: rendicion.id, folio: rendicion.folio };
}

/**
 * «Quitar» un gasto de un borrador (RN-40): una anulación lógica, con motivo escrito. El gasto queda
 * en la rendición como «Anulado» y deja de sumar.
 */
export async function quitarGasto(
  entrada: GastoQuitado,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<GastoGuardado> {
  const { gasto, rendicion } = await gastoEnAlcance(ctx, entrada.gastoId);
  await exigirBorradorDeQuienRinde(ctx, rendicion);
  await exigirGastoVigente(ctx.tx, gasto, entrada.version);
  await tomarBorrador(ctx, rendicion);
  const { count } = await ctx.tx.gasto.updateMany({
    where: { id: gasto.id, version: entrada.version, estado: 'REGISTRADO' },
    data: {
      estado: 'ANULADO',
      motivoAnulacion: entrada.motivo,
      anuladoEn: ahora,
      anuladoPorId: ctx.usuario.id,
      version: { increment: 1 },
    },
  });
  if (count === 0) throw new ErrorDeConflicto(`Gasto ${gasto.id}, versión ${entrada.version}`);
  ctx.anotarEvento({
    descripcion: `Quitó un gasto de ${formatearMonto(gasto.monto)} de la rendición ${rendicion.folio}`,
    entidadTipo: 'Gasto',
    entidadId: gasto.id,
    entidadFolio: rendicion.folio,
    datosAntes: { estado: await etiquetaDelGasto(ctx.tx, 'REGISTRADO') },
    datosDespues: { estado: await etiquetaDelGasto(ctx.tx, 'ANULADO'), motivo: entrada.motivo },
  });
  return { id: gasto.id, rendicionId: rendicion.id, folio: rendicion.folio };
}

/**
 * «Anular» un borrador (supuestos de T4.2): exige `rendiciones.anular` sobre la unidad de la
 * rendición; fuera de ella, «no encontrado». Cualquier persona con ese permiso lo anula, para que un
 * borrador no quede abierto si quien rinde ya no está. Sus gastos registrados quedan anulados con el
 * mismo motivo, y la tarjeta admite otra rendición (RN-47).
 */
export async function anularRendicion(
  entrada: AnulacionDeRendicion,
  ctx: ContextoDeServicio,
  ahora: Date = new Date(),
): Promise<RendicionAnulada> {
  const rendicion = await rendicionEnAlcance(ctx, entrada.rendicionId, PERMISO_PARA_ANULAR);
  if (rendicion.version !== entrada.version) {
    throw new ErrorDeConflicto(`Rendición ${rendicion.id}, versión ${entrada.version}`);
  }
  if (rendicion.estado !== 'BORRADOR') {
    throw new ErrorDeNegocio(
      `La rendición ${rendicion.folio} está «${await etiquetaDeLaRendicion(ctx.tx, rendicion.estado)}»: solo se anula un borrador.`,
    );
  }
  const anulada = await ctx.tx.rendicion.updateMany({
    where: { id: rendicion.id, version: entrada.version, estado: 'BORRADOR' },
    data: {
      estado: 'ANULADA',
      motivoAnulacion: entrada.motivo,
      anuladaEn: ahora,
      anuladaPorId: ctx.usuario.id,
      version: { increment: 1 },
    },
  });
  if (anulada.count === 0) {
    throw new ErrorDeConflicto(`Rendición ${rendicion.id}, versión ${entrada.version}`);
  }
  // Con la fila de la rendición tomada, nadie agrega ni cambia sus gastos mientras tanto.
  const registrados = await ctx.tx.gasto.findMany({
    where: { rendicionId: rendicion.id, estado: 'REGISTRADO' },
    select: { id: true, monto: true },
    orderBy: [{ fechaUtilizacion: 'asc' }, { creadoEn: 'asc' }],
  });
  if (registrados.length > 0) {
    const { count } = await ctx.tx.gasto.updateMany({
      where: { id: { in: registrados.map((gasto) => gasto.id) }, estado: 'REGISTRADO' },
      data: {
        estado: 'ANULADO',
        motivoAnulacion: entrada.motivo,
        anuladoEn: ahora,
        anuladoPorId: ctx.usuario.id,
        version: { increment: 1 },
      },
    });
    if (count !== registrados.length) {
      throw new ErrorDeConflicto(`Rendición ${rendicion.id}: ${count} de ${registrados.length}`);
    }
  }

  const tarjeta = await ctx.tx.tarjeta.findUniqueOrThrow({
    where: { id: rendicion.tarjetaId },
    select: { identificador: true },
  });
  const gastos = registrados.length;
  ctx.anotarEvento({
    descripcion: `Anuló la rendición ${rendicion.folio} de la tarjeta ${tarjeta.identificador}${gastos > 0 ? `, con ${cantidadDeGastos(gastos)}` : ''}`,
    entidadTipo: 'Rendicion',
    entidadId: rendicion.id,
    entidadFolio: rendicion.folio,
    datosAntes: { estado: await etiquetaDeLaRendicion(ctx.tx, 'BORRADOR') },
    datosDespues: {
      estado: await etiquetaDeLaRendicion(ctx.tx, 'ANULADA'),
      motivo: entrada.motivo,
      gastos: cantidadDeGastos(gastos),
    },
  });
  const [registrado, anulado] = [
    await etiquetaDelGasto(ctx.tx, 'REGISTRADO'),
    await etiquetaDelGasto(ctx.tx, 'ANULADO'),
  ];
  for (const gasto of registrados) {
    ctx.anotarEvento({
      descripcion: `Anuló un gasto de ${formatearMonto(gasto.monto)} al anular la rendición ${rendicion.folio}`,
      entidadTipo: 'Gasto',
      entidadId: gasto.id,
      entidadFolio: rendicion.folio,
      datosAntes: { estado: registrado },
      datosDespues: { estado: anulado, motivo: entrada.motivo },
    });
  }
  return { id: rendicion.id, folio: rendicion.folio, gastos };
}

/** Registro que recibe un respaldo (E.4): la rendición y, si es de un gasto, el gasto. */
export type DestinoDelRespaldo = {
  rendicionId: string;
  gastoId: string | null;
  /** La unidad de la rendición: da el alcance del respaldo. */
  unidadId: string;
  folio: string;
  /** El gasto, para el evento, o null si el respaldo es general de la rendición. */
  gasto: { descripcion: string; monto: number } | null;
};

/**
 * Exige que se pueda cargar un respaldo en la rendición o en uno de sus gastos (E.4, supuestos de
 * T4.3): la rendición en el alcance del permiso (fuera de él, «no encontrado»), quien carga es quien
 * rinde, la rendición está en borrador y el gasto, registrado. Toma la fila de la rendición y
 * aumenta su versión, como al agregar un gasto: un envío o una anulación pedidos a la vez esperan y
 * piden recargar, y el gasto se revisa después de tomarla.
 */
export async function tomarDestinoDelRespaldo(
  ctx: ContextoDeServicio,
  destino: { vinculo: 'RENDICION' | 'GASTO'; id: string },
  permiso: ClaveDePermiso,
): Promise<DestinoDelRespaldo> {
  let rendicionId = destino.id;
  if (destino.vinculo === 'GASTO') {
    const gasto = await ctx.tx.gasto.findUnique({
      where: { id: destino.id },
      select: { rendicionId: true },
    });
    if (!gasto) throw new ErrorNoEncontrado(`Gasto ${destino.id} inexistente`);
    rendicionId = gasto.rendicionId;
  }
  const rendicion = await rendicionEnAlcance(ctx, rendicionId, permiso);
  await exigirBorradorDeQuienRinde(ctx, rendicion, 'respaldos');
  await tomarBorrador(ctx, rendicion);

  let gasto: DestinoDelRespaldo['gasto'] = null;
  if (destino.vinculo === 'GASTO') {
    const leido = await ctx.tx.gasto.findUniqueOrThrow({
      where: { id: destino.id },
      select: { estado: true, descripcion: true, monto: true },
    });
    if (leido.estado !== 'REGISTRADO') {
      throw new ErrorDeNegocio(
        `El gasto está «${await etiquetaDelGasto(ctx.tx, leido.estado)}»: ya no admite respaldos.`,
      );
    }
    gasto = { descripcion: leido.descripcion, monto: leido.monto };
  }
  return {
    rendicionId: rendicion.id,
    gastoId: destino.vinculo === 'GASTO' ? destino.id : null,
    unidadId: rendicion.unidadId,
    folio: rendicion.folio,
    gasto,
  };
}
