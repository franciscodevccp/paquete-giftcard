import { Prisma } from '@/generated/prisma/client';
import type {
  AsignacionDeRol,
  CambioDeEstadoDeRol,
  EdicionDeRol,
  RetiroDeRol,
  RolNuevo,
} from '@/lib/roles';
import type { ContextoDeServicio, EventoDeBitacora } from '@/server/acciones/cliente';
import { eventoDeLaPlataforma, registrarEnBitacora } from '@/server/auditoria/bitacora';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import {
  CLAVES_DE_PERMISO,
  esClaveDePermiso,
  moduloDe,
  MODULOS_DE_PERMISO,
  PERMISOS,
  PERMISOS_DE_ORIGEN,
  type ClaveDePermiso,
} from '@/server/permisos/catalogo';
import { vigentesEn } from '@/server/permisos/contexto';
import { ROLES_INICIALES } from '@/server/permisos/roles-iniciales';
import {
  exigirOtraPersona,
  exigirQueNoTengaElRol,
  NO_CAMBIA_SUS_ROLES,
} from '@/server/permisos/segregacion';
import { exigirAlcance, exigirPermisoNacional } from '@/server/permisos/verificar';

import { CUENTA_DEMO_PROTEGIDA } from './usuarios';

/**
 * Roles, permisos y asignaciones de roles (B.1, B.2, L.2; docs/03-roles-y-permisos.md).
 *
 * - Un rol vale para toda la institución: crearlo, editarlo y desactivarlo exige `admin.roles` con
 *   alcance nacional.
 * - Asignar y quitar un rol exige `admin.usuarios` sobre la unidad de alcance de la asignación.
 * - Nadie cambia sus propios roles ni un rol que tiene vigente (segregación de funciones, regla 3).
 * - Solo se borran las casillas de la matriz (`rol_permiso`). Un rol se desactiva, y quitar un rol
 *   cierra la vigencia de la asignación.
 */

const PERMISO_DE_ROLES = 'admin.roles';
const PERMISO_DE_ASIGNACION = 'admin.usuarios';

type Cliente = Prisma.TransactionClient;

const NOMBRE_REPETIDO = 'Ya existe un rol con este nombre.';

function esNombreRepetido(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('nombre')
  );
}

/**
 * Copia el catálogo del código a la tabla `permiso`: agrega las claves nuevas y actualiza el módulo y
 * la descripción de las que cambiaron. Una clave que salió del catálogo conserva su fila, pero deja
 * de contar. Lo hacen el servidor al iniciar y la semilla, dentro de una transacción.
 *
 * Una clave nueva que se separó de otra (`PERMISOS_DE_ORIGEN`) se da, al crearse, a los roles que
 * tienen la de origen, con su evento en la bitácora en la misma transacción. Solo al crearse: si
 * después el administrador la quita de un rol, no vuelve.
 */
export async function sincronizarPermisos(
  tx: Cliente,
): Promise<{ creados: number; actualizados: number }> {
  const existentes = new Map(
    (await tx.permiso.findMany({ select: { clave: true, modulo: true, descripcion: true } })).map(
      (permiso) => [permiso.clave, permiso],
    ),
  );
  const nuevos: { clave: string; modulo: string; descripcion: string }[] = [];
  let actualizados = 0;
  for (const clave of CLAVES_DE_PERMISO) {
    const modulo = MODULOS_DE_PERMISO[moduloDe(clave)];
    const descripcion = PERMISOS[clave];
    const existente = existentes.get(clave);
    if (!existente) {
      nuevos.push({ clave, modulo, descripcion });
    } else if (existente.modulo !== modulo || existente.descripcion !== descripcion) {
      await tx.permiso.update({ where: { clave }, data: { modulo, descripcion } });
      actualizados += 1;
    }
  }
  // Dos procesos pueden iniciar a la vez: el segundo no repite las claves, y solo quien crea una
  // clave la da a los roles.
  const creadas =
    nuevos.length > 0
      ? await tx.permiso.createManyAndReturn({
          data: nuevos,
          skipDuplicates: true,
          select: { id: true, clave: true },
        })
      : [];
  await darPermisosSeparados(tx, creadas);
  return { creados: creadas.length, actualizados };
}

/** Claves de la matriz de un rol que siguen en el catálogo, en su orden. */
function clavesVigentes(claves: readonly string[]): ClaveDePermiso[] {
  const marcadas = new Set(claves);
  return CLAVES_DE_PERMISO.filter((clave) => marcadas.has(clave));
}

/**
 * Da cada clave recién creada que se separó de otra a los roles que tienen la de origen (docs/03,
 * «Matriz inicial de roles y permisos»). Cada rol sube su versión, como en una edición, y deja un
 * evento de la plataforma con su matriz anterior y la nueva.
 */
async function darPermisosSeparados(
  tx: Cliente,
  creadas: readonly { id: string; clave: string }[],
): Promise<void> {
  const eventos: EventoDeBitacora[] = [];
  for (const { id, clave } of creadas) {
    const origen = esClaveDePermiso(clave) ? PERMISOS_DE_ORIGEN[clave] : undefined;
    if (!esClaveDePermiso(clave) || !origen) continue;
    const roles = await tx.rol.findMany({
      where: { permisos: { some: { permiso: { clave: origen } } } },
      orderBy: { nombre: 'asc' },
      select: {
        id: true,
        nombre: true,
        permisos: { select: { permiso: { select: { clave: true } } } },
      },
    });
    if (roles.length === 0) continue;
    await tx.rolPermiso.createMany({
      data: roles.map((rol) => ({ rolId: rol.id, permisoId: id })),
      skipDuplicates: true,
    });
    await tx.rol.updateMany({
      where: { id: { in: roles.map((rol) => rol.id) } },
      data: { version: { increment: 1 } },
    });
    for (const rol of roles) {
      const antes = clavesVigentes(rol.permisos.map(({ permiso }) => permiso.clave));
      eventos.push(
        eventoDeLaPlataforma('roles', 'EDITAR', {
          descripcion: `Agregó al rol «${rol.nombre}» el permiso nuevo «${PERMISOS[clave]}», porque tiene «${PERMISOS[origen]}»`,
          entidadTipo: 'Rol',
          entidadId: rol.id,
          entidadFolio: rol.nombre,
          datosAntes: { permisos: antes },
          datosDespues: { permisos: clavesVigentes([...antes, clave]) },
        }),
      );
    }
  }
  await registrarEnBitacora(tx, eventos);
}

/**
 * Claves marcadas en la matriz, sin repetir y en el orden del catálogo. Una clave que no existe es
 * un error del campo: la pantalla solo ofrece las del catálogo.
 */
function clavesDelCatalogo(claves: readonly string[]): ClaveDePermiso[] {
  if (claves.some((clave) => !esClaveDePermiso(clave))) {
    throw new ErrorDeValidacion({
      permisos: ['Hay permisos que no existen. Recargue la página e intente de nuevo.'],
    });
  }
  const marcadas = new Set(claves);
  return CLAVES_DE_PERMISO.filter((clave) => marcadas.has(clave));
}

/**
 * Identificadores de las claves en la tabla `permiso`. Si falta alguna, el servidor no alcanzó a
 * copiar el catálogo: se copia aquí y se vuelve a leer.
 */
async function idsDePermisos(tx: Cliente, claves: readonly ClaveDePermiso[]): Promise<string[]> {
  const unicas = [...new Set(claves)];
  if (unicas.length === 0) return [];
  const leer = () =>
    tx.permiso.findMany({ where: { clave: { in: unicas } }, select: { id: true } });
  let filas = await leer();
  if (filas.length < unicas.length) {
    await sincronizarPermisos(tx);
    filas = await leer();
  }
  return filas.map((fila) => fila.id);
}

/** Marca las casillas de la matriz de un rol, todas en una sola instrucción. */
async function marcarPermisos(tx: Cliente, rolId: string, permisoIds: readonly string[]) {
  if (permisoIds.length === 0) return;
  await tx.rolPermiso.createMany({ data: permisoIds.map((permisoId) => ({ rolId, permisoId })) });
}

/** El nombre no lo usa otro rol, sin distinguir mayúsculas. */
async function exigirNombreLibre(tx: Cliente, nombre: string, salvoId?: string): Promise<void> {
  const otro = await tx.rol.findFirst({
    where: {
      nombre: { equals: nombre, mode: 'insensitive' },
      ...(salvoId ? { id: { not: salvoId } } : {}),
    },
    select: { id: true },
  });
  if (otro) throw new ErrorDeValidacion({ nombre: [NOMBRE_REPETIDO] });
}

/**
 * Un rol que el usuario va a cambiar: exige `admin.roles` con alcance nacional y que el usuario no
 * tenga ese rol vigente, porque se daría permisos a sí mismo.
 */
async function rolPorCambiar(ctx: ContextoDeServicio, id: string) {
  exigirPermisoNacional(ctx.usuario, PERMISO_DE_ROLES);
  const rol = await ctx.tx.rol.findUnique({
    where: { id },
    include: { permisos: { select: { permiso: { select: { clave: true } } } } },
  });
  if (!rol) throw new ErrorNoEncontrado(`Rol ${id} inexistente`);
  const propias = await ctx.tx.usuarioRol.count({
    where: { AND: [{ usuarioId: ctx.usuario.id, rolId: rol.id }, vigentesEn(new Date())] },
  });
  exigirQueNoTengaElRol(propias > 0);
  const marcadas = new Set(rol.permisos.map(({ permiso }) => permiso.clave));
  return { ...rol, claves: CLAVES_DE_PERMISO.filter((clave) => marcadas.has(clave)) };
}

export async function crearRol(
  entrada: RolNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  exigirPermisoNacional(ctx.usuario, PERMISO_DE_ROLES);
  const claves = clavesDelCatalogo(entrada.permisos);
  await exigirNombreLibre(ctx.tx, entrada.nombre);
  const ids = await idsDePermisos(ctx.tx, claves);

  let rol: { id: string };
  try {
    rol = await ctx.tx.rol.create({
      data: {
        nombre: entrada.nombre,
        descripcion: entrada.descripcion,
        creadoPorId: ctx.usuario.id,
      },
      select: { id: true },
    });
  } catch (error) {
    if (esNombreRepetido(error)) throw new ErrorDeValidacion({ nombre: [NOMBRE_REPETIDO] });
    throw error;
  }
  await marcarPermisos(ctx.tx, rol.id, ids);

  ctx.anotarEvento({
    descripcion: `Creó el rol «${entrada.nombre}»`,
    entidadTipo: 'Rol',
    entidadId: rol.id,
    entidadFolio: entrada.nombre,
    datosDespues: { nombre: entrada.nombre, descripcion: entrada.descripcion, permisos: claves },
  });
  return rol;
}

/**
 * Cambia el nombre, la descripción o la matriz de permisos. El nombre de un rol de sistema no
 * cambia: la semilla lo reconoce por él. Quitar una casilla borra su fila de `rol_permiso`.
 */
export async function editarRol(
  entrada: EdicionDeRol,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const rol = await rolPorCambiar(ctx, entrada.id);
  if (rol.esSistema && entrada.nombre !== rol.nombre) {
    throw new ErrorDeValidacion({ nombre: ['El nombre de un rol de sistema no se cambia.'] });
  }
  const claves = clavesDelCatalogo(entrada.permisos);
  const agregadas = claves.filter((clave) => !rol.claves.includes(clave));
  const quitadas = rol.claves.filter((clave) => !claves.includes(clave));

  const antes: Record<string, unknown> = {};
  const despues: Record<string, unknown> = {};
  if (entrada.nombre !== rol.nombre) {
    antes.nombre = rol.nombre;
    despues.nombre = entrada.nombre;
  }
  if (entrada.descripcion !== rol.descripcion) {
    antes.descripcion = rol.descripcion;
    despues.descripcion = entrada.descripcion;
  }
  if (agregadas.length > 0 || quitadas.length > 0) {
    antes.permisos = rol.claves;
    despues.permisos = claves;
  }
  if (Object.keys(despues).length === 0) return { id: rol.id };
  if (despues.nombre) await exigirNombreLibre(ctx.tx, entrada.nombre, rol.id);

  try {
    const { count } = await ctx.tx.rol.updateMany({
      where: { id: rol.id, version: entrada.version },
      data: {
        nombre: entrada.nombre,
        descripcion: entrada.descripcion,
        version: { increment: 1 },
      },
    });
    if (count === 0) throw new ErrorDeConflicto(`Rol ${rol.id}, versión ${entrada.version}`);
  } catch (error) {
    if (esNombreRepetido(error)) throw new ErrorDeValidacion({ nombre: [NOMBRE_REPETIDO] });
    throw error;
  }

  if (quitadas.length > 0) {
    await ctx.tx.rolPermiso.deleteMany({
      where: { rolId: rol.id, permiso: { clave: { in: quitadas } } },
    });
  }
  if (agregadas.length > 0) {
    await marcarPermisos(ctx.tx, rol.id, await idsDePermisos(ctx.tx, agregadas));
  }

  ctx.anotarEvento({
    descripcion: `Editó el rol «${entrada.nombre}»`,
    entidadTipo: 'Rol',
    entidadId: rol.id,
    entidadFolio: entrada.nombre,
    datosAntes: antes,
    datosDespues: despues,
  });
  return { id: rol.id };
}

/**
 * Desactiva o reactiva un rol creado por el administrador. Un rol de sistema no se desactiva, ni un
 * rol que alguien tiene vigente: primero se le quita a cada uno. Un rol desactivado no da permisos.
 */
export async function cambiarEstadoDeRol(
  entrada: CambioDeEstadoDeRol,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const rol = await rolPorCambiar(ctx, entrada.id);
  if (rol.activo === entrada.activo) return { id: rol.id };

  if (!entrada.activo) {
    if (rol.esSistema) throw new ErrorDeNegocio('Un rol de sistema no se desactiva.');
    const usuarios = await ctx.tx.usuarioRol.findMany({
      where: { AND: [{ rolId: rol.id }, vigentesEn(new Date())] },
      distinct: ['usuarioId'],
      select: { usuarioId: true },
    });
    if (usuarios.length > 0) {
      throw new ErrorDeNegocio(
        usuarios.length === 1
          ? '1 usuario tiene este rol vigente. Quíteselo antes de desactivar el rol.'
          : `${usuarios.length} usuarios tienen este rol vigente. Quíteselo a cada uno antes de desactivar el rol.`,
      );
    }
  }

  const { count } = await ctx.tx.rol.updateMany({
    where: { id: rol.id, version: entrada.version },
    data: { activo: entrada.activo, version: { increment: 1 } },
  });
  if (count === 0) throw new ErrorDeConflicto(`Rol ${rol.id}, versión ${entrada.version}`);

  ctx.anotarEvento({
    descripcion: `${entrada.activo ? 'Reactivó' : 'Desactivó'} el rol «${rol.nombre}»`,
    entidadTipo: 'Rol',
    entidadId: rol.id,
    entidadFolio: rol.nombre,
    datosAntes: { activo: rol.activo },
    datosDespues: { activo: entrada.activo },
  });
  return { id: rol.id };
}

/**
 * Un rol que da algún permiso de administración (`admin.*`) solo lo asigna o lo quita quien tiene
 * además `admin.roles` con alcance nacional: así nadie con alcance regional crea otros
 * administradores (docs/03-roles-y-permisos.md, «Reglas de alcance»).
 */
async function exigirPermisoParaRolDeAdministracion(
  ctx: ContextoDeServicio,
  rolId: string,
): Promise<void> {
  const deAdministracion = await ctx.tx.rolPermiso.count({
    where: { rolId, permiso: { clave: { startsWith: 'admin.' } } },
  });
  if (deAdministracion > 0) exigirPermisoNacional(ctx.usuario, PERMISO_DE_ROLES);
}

/**
 * Asigna un rol a un usuario, con alcance en una unidad y sus dependientes (B.1). La unidad debe
 * estar activa y dentro del alcance de quien asigna; el usuario, ser otra persona, no ser una cuenta
 * de demostración y no estar desactivado. La asignación rige desde ese momento y sin término.
 */
export async function asignarRol(
  entrada: AsignacionDeRol,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const unidad = await ctx.tx.unidadOrganizacional.findUnique({
    where: { id: entrada.unidadId },
    select: { id: true, codigo: true, nombre: true, ruta: true, activa: true },
  });
  if (!unidad) throw new ErrorNoEncontrado(`Unidad ${entrada.unidadId} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO_DE_ASIGNACION, unidad.ruta);
  if (!unidad.activa) {
    throw new ErrorDeValidacion({
      unidadId: ['La unidad está desactivada. Elija una unidad activa.'],
    });
  }

  const rol = await ctx.tx.rol.findUnique({
    where: { id: entrada.rolId },
    select: { id: true, nombre: true, activo: true },
  });
  if (!rol) throw new ErrorNoEncontrado(`Rol ${entrada.rolId} inexistente`);
  if (!rol.activo) {
    throw new ErrorDeNegocio('El rol está desactivado. Reactívelo antes de asignarlo.');
  }
  await exigirPermisoParaRolDeAdministracion(ctx, rol.id);

  const usuario = await ctx.tx.user.findUnique({
    where: { email: entrada.correo },
    select: { id: true, name: true, email: true, estado: true, esCuentaDemo: true },
  });
  if (!usuario) {
    throw new ErrorDeValidacion({ correo: ['No hay un usuario con ese correo.'] });
  }
  exigirOtraPersona(ctx.usuario.id, usuario.id, NO_CAMBIA_SUS_ROLES);
  if (usuario.esCuentaDemo) throw new ErrorDeNegocio(CUENTA_DEMO_PROTEGIDA);
  if (usuario.estado === 'INACTIVO') {
    throw new ErrorDeValidacion({ correo: ['El usuario está desactivado.'] });
  }

  const ahora = new Date();
  const repetida = await ctx.tx.usuarioRol.findFirst({
    where: {
      AND: [{ usuarioId: usuario.id, rolId: rol.id, unidadId: unidad.id }, vigentesEn(ahora)],
    },
    select: { id: true },
  });
  if (repetida) {
    throw new ErrorDeNegocio('El usuario ya tiene este rol con alcance en esa unidad.');
  }

  const asignacion = await ctx.tx.usuarioRol.create({
    data: {
      usuarioId: usuario.id,
      rolId: rol.id,
      unidadId: unidad.id,
      vigenteDesde: ahora,
      creadoPorId: ctx.usuario.id,
    },
    select: { id: true },
  });

  ctx.anotarEvento({
    descripcion: `Asignó el rol «${rol.nombre}» a ${usuario.name} con alcance en ${unidad.nombre}`,
    entidadTipo: 'UsuarioRol',
    entidadId: asignacion.id,
    entidadFolio: usuario.email,
    datosDespues: { usuario: usuario.email, rol: rol.nombre, unidad: unidad.codigo },
  });
  return asignacion;
}

/**
 * Quita un rol a un usuario: la asignación deja de estar vigente en ese momento y su fila queda como
 * historia. Exige `admin.usuarios` sobre la unidad de la asignación.
 */
export async function quitarRol(
  entrada: RetiroDeRol,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  // Primero la unidad, para comprobar el alcance antes de leer nada más. Las relaciones se leen una
  // por una: Prisma leería varias en paralelo, y el controlador `pg` lo desaprueba en una transacción.
  const asignacion = await ctx.tx.usuarioRol.findUnique({
    where: { id: entrada.id },
    select: {
      id: true,
      usuarioId: true,
      rolId: true,
      vigenteDesde: true,
      vigenteHasta: true,
      unidad: { select: { nombre: true, ruta: true } },
    },
  });
  if (!asignacion) throw new ErrorNoEncontrado(`Asignación ${entrada.id} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO_DE_ASIGNACION, asignacion.unidad.ruta);
  exigirOtraPersona(ctx.usuario.id, asignacion.usuarioId, NO_CAMBIA_SUS_ROLES);
  await exigirPermisoParaRolDeAdministracion(ctx, asignacion.rolId);
  const rol = await ctx.tx.rol.findUniqueOrThrow({
    where: { id: asignacion.rolId },
    select: { nombre: true },
  });
  const usuario = await ctx.tx.user.findUniqueOrThrow({
    where: { id: asignacion.usuarioId },
    select: { name: true, email: true, esCuentaDemo: true },
  });
  if (usuario.esCuentaDemo) throw new ErrorDeNegocio(CUENTA_DEMO_PROTEGIDA);

  const ahora = new Date();
  // Una asignación que todavía no empieza termina en su propio inicio.
  const termino = asignacion.vigenteDesde > ahora ? asignacion.vigenteDesde : ahora;
  const { count } = await ctx.tx.usuarioRol.updateMany({
    where: {
      id: asignacion.id,
      OR: [{ vigenteHasta: null }, { vigenteHasta: { gt: ahora } }],
    },
    data: { vigenteHasta: termino },
  });
  if (count === 0) {
    throw new ErrorDeNegocio('El usuario ya no tiene este rol. Recargue la página.');
  }

  ctx.anotarEvento({
    descripcion: `Quitó el rol «${rol.nombre}» a ${usuario.name} con alcance en ${asignacion.unidad.nombre}`,
    entidadTipo: 'UsuarioRol',
    entidadId: asignacion.id,
    entidadFolio: usuario.email,
    datosAntes: { vigenteHasta: asignacion.vigenteHasta },
    datosDespues: { vigenteHasta: termino },
  });
  return { id: asignacion.id };
}

/**
 * Los ocho roles de sistema con su matriz inicial (docs/03, «Matriz inicial de roles y permisos»).
 * La usa la semilla: un rol que ya existe no se toca, porque su matriz ya es un dato editable.
 */
export async function crearRolesDeSistema(tx: Cliente): Promise<{ creados: number }> {
  await sincronizarPermisos(tx);
  let creados = 0;
  for (const inicial of ROLES_INICIALES) {
    const existe = await tx.rol.findUnique({
      where: { nombre: inicial.nombre },
      select: { id: true },
    });
    if (existe) continue;
    const rol = await tx.rol.create({
      data: { nombre: inicial.nombre, descripcion: inicial.descripcion, esSistema: true },
      select: { id: true },
    });
    await marcarPermisos(tx, rol.id, await idsDePermisos(tx, inicial.permisos));
    creados += 1;
  }
  return { creados };
}

/**
 * Asigna el rol de sistema `nombreDeRol` con alcance en `unidadId`, si el usuario no lo tiene
 * vigente ahí. Solo la usa la semilla, para la cuenta del administrador: no hay una sesión que pase
 * por las reglas de quien asigna.
 */
export async function asignarRolDeSistema(
  tx: Cliente,
  datos: { usuarioId: string; nombreDeRol: string; unidadId: string },
): Promise<{ asignado: boolean }> {
  const ahora = new Date();
  const rol = await tx.rol.findUniqueOrThrow({
    where: { nombre: datos.nombreDeRol },
    select: { id: true },
  });
  const vigente = await tx.usuarioRol.findFirst({
    where: {
      AND: [
        { usuarioId: datos.usuarioId, rolId: rol.id, unidadId: datos.unidadId },
        vigentesEn(ahora),
      ],
    },
    select: { id: true },
  });
  if (vigente) return { asignado: false };
  await tx.usuarioRol.create({
    data: {
      usuarioId: datos.usuarioId,
      rolId: rol.id,
      unidadId: datos.unidadId,
      vigenteDesde: ahora,
    },
  });
  return { asignado: true };
}
