import { Prisma } from '@/generated/prisma/client';
import type {
  CambioConMotivo,
  CambioDeEstadoDeUsuario,
  EdicionDeUsuario,
  SesionPropia,
  UsuarioElegido,
  UsuarioNuevo,
} from '@/lib/usuarios';
import { revisarClaveNueva } from '@/lib/validaciones';
import type { ContextoDeServicio } from '@/server/acciones/cliente';
import { registrarAcceso } from '@/server/auditoria/registro-de-accesos';
import { calcularHashDeClave } from '@/server/claves';
import {
  ErrorDeConflicto,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorNoEncontrado,
} from '@/server/errores';
import { leerParametrosDeSeguridad } from '@/server/parametros';
import {
  exigirOtraPersona,
  NO_SE_BLOQUEA_A_SI_MISMO,
  NO_SE_DESACTIVA_A_SI_MISMO,
  NO_SE_DESBLOQUEA_A_SI_MISMO,
} from '@/server/permisos/segregacion';
import { exigirAlcance } from '@/server/permisos/verificar';

import { revocarSesiones } from './sesiones';

/**
 * Usuarios (B.1, B.3, B.7, B.8, J.9; docs/03-roles-y-permisos.md, «Ciclo de vida del usuario»).
 *
 * - Un usuario pertenece a su unidad principal: administrarlo exige `admin.usuarios` sobre ella, y
 *   fuera de alcance se responde «no encontrado».
 * - No hay borrado: se desactiva. Bloquear y desactivar cierran sus sesiones en el acto.
 * - Nadie se bloquea, se desbloquea ni se desactiva a sí mismo (segregación, regla 3).
 * - Las cuentas de demostración no se modifican (docs/08-seguridad.md, sección 12).
 * - Cada edición y cada cambio de estado compara y aumenta `version`.
 * - El envío del enlace para restablecer la contraseña está en src/server/contrasenas.ts, porque usa
 *   Better Auth.
 */

const PERMISO = 'admin.usuarios';

type Cliente = Prisma.TransactionClient;

export const CUENTA_DEMO_PROTEGIDA =
  'Las cuentas de demostración no se modifican: así la DEMO sigue disponible para todos.';

const CORREO_REPETIDO = 'Ya existe un usuario con este correo.';

export type DatosDeUsuarioNuevo = {
  nombre: string;
  correo: string;
  cargo?: string | null;
  unidadPrincipalId: string;
  /** Contraseña en claro: se revisa contra la política y se guarda solo su hash Argon2id. */
  clave: string;
  /** Debe cambiarla en el primer ingreso (B.7). */
  debeCambiarClave?: boolean;
  /** Solo la semilla crea cuentas de demostración. */
  esCuentaDemo?: boolean;
};

function esCorreoRepetido(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('email')
  );
}

/** Un texto vacío queda como «sin cargo». */
function cargoOVacio(cargo: string | null | undefined): string | null {
  const limpio = cargo?.trim() ?? '';
  return limpio === '' ? null : limpio;
}

/**
 * Crea un usuario activo con su cuenta de contraseña, como la espera Better Auth: proveedor
 * `credential` y el identificador del usuario como identificador de la cuenta. El correo se guarda
 * en minúsculas. La usan la creación desde la administración y la semilla.
 */
export async function crearUsuarioConClave(
  tx: Cliente,
  datos: DatosDeUsuarioNuevo,
): Promise<{ id: string }> {
  const nombre = datos.nombre.trim();
  const correo = datos.correo.trim().toLowerCase();
  const { claveLargoMinimo } = await leerParametrosDeSeguridad(tx);
  const problema = revisarClaveNueva(datos.clave, {
    largoMinimo: claveLargoMinimo,
    correo,
    nombre,
  });
  if (problema) throw new ErrorDeValidacion({ clave: [problema] });

  const hashDeClave = await calcularHashDeClave(datos.clave);
  const usuario = await crearUsuarioSinClave(tx, { ...datos, nombre, correo });
  await tx.account.create({
    data: {
      userId: usuario.id,
      providerId: 'credential',
      accountId: usuario.id,
      password: hashDeClave,
    },
  });
  return usuario;
}

/**
 * Crea un usuario activo sin contraseña, como los de la carga masiva: define la suya con el enlace de
 * recuperación, que crea su cuenta de contraseña (L.5). Mientras tanto no puede ingresar.
 */
export async function crearUsuarioSinClave(
  tx: Cliente,
  datos: Omit<DatosDeUsuarioNuevo, 'clave'>,
): Promise<{ id: string }> {
  try {
    return await tx.user.create({
      data: {
        name: datos.nombre.trim(),
        email: datos.correo.trim().toLowerCase(),
        cargo: cargoOVacio(datos.cargo),
        unidadPrincipalId: datos.unidadPrincipalId,
        debeCambiarClave: datos.debeCambiarClave ?? false,
        esCuentaDemo: datos.esCuentaDemo ?? false,
      },
      select: { id: true },
    });
  } catch (error) {
    if (esCorreoRepetido(error)) throw new ErrorDeValidacion({ correo: [CORREO_REPETIDO] });
    throw error;
  }
}

/** Correo libre para un usuario nuevo o para el que lo cambia (`excepto`). */
export async function exigirCorreoLibre(
  tx: Cliente,
  correo: string,
  excepto?: string,
): Promise<void> {
  const otro = await tx.user.findUnique({ where: { email: correo }, select: { id: true } });
  if (otro && otro.id !== excepto) throw new ErrorDeValidacion({ correo: [CORREO_REPETIDO] });
}

/**
 * Unidad principal elegida para un usuario: debe existir, estar dentro del alcance de
 * `admin.usuarios` de quien la elige y estar activa.
 */
export async function unidadPrincipalElegida(
  ctx: Pick<ContextoDeServicio, 'tx' | 'usuario'>,
  unidadId: string,
): Promise<{ id: string; codigo: string; nombre: string }> {
  const unidad = await ctx.tx.unidadOrganizacional.findUnique({
    where: { id: unidadId },
    select: { id: true, codigo: true, nombre: true, ruta: true, activa: true },
  });
  if (!unidad) throw new ErrorNoEncontrado(`Unidad ${unidadId} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO, unidad.ruta);
  if (!unidad.activa) {
    throw new ErrorDeValidacion({
      unidadPrincipalId: ['La unidad está desactivada. Elija una unidad activa.'],
    });
  }
  return { id: unidad.id, codigo: unidad.codigo, nombre: unidad.nombre };
}

/**
 * Lee un usuario y exige `admin.usuarios` sobre su unidad principal: fuera de alcance responde «no
 * encontrado», como si no existiera.
 */
async function usuarioEnAlcance(ctx: ContextoDeServicio, id: string) {
  const usuario = await ctx.tx.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      cargo: true,
      estado: true,
      bloqueadoHasta: true,
      debeCambiarClave: true,
      esCuentaDemo: true,
      version: true,
      unidadPrincipal: {
        select: { id: true, codigo: true, nombre: true, ruta: true, activa: true },
      },
    },
  });
  if (!usuario) throw new ErrorNoEncontrado(`Usuario ${id} inexistente`);
  exigirAlcance(ctx.usuario, PERMISO, usuario.unidadPrincipal.ruta);
  return usuario;
}

function exigirQueNoSeaCuentaDemo(usuario: { esCuentaDemo: boolean }): void {
  if (usuario.esCuentaDemo) throw new ErrorDeNegocio(CUENTA_DEMO_PROTEGIDA);
}

/** Cambia el usuario si nadie lo cambió antes: compara y aumenta `version`. */
async function actualizarConVersion(
  ctx: ContextoDeServicio,
  usuario: { id: string; version: number },
  versionEsperada: number,
  data: Prisma.UserUncheckedUpdateManyInput,
): Promise<void> {
  if (usuario.version !== versionEsperada) throw new ErrorDeConflicto(`Usuario ${usuario.id}`);
  const { count } = await ctx.tx.user.updateMany({
    where: { id: usuario.id, version: versionEsperada },
    data: { ...data, version: { increment: 1 } },
  });
  if (count === 0) throw new ErrorDeConflicto(`Usuario ${usuario.id}`);
}

/** Solo los campos que cambiaron, para la bitácora. */
function cambios(
  antes: Record<string, unknown>,
  despues: Record<string, unknown>,
): { datosAntes: Record<string, unknown>; datosDespues: Record<string, unknown> } {
  const campos = Object.keys(despues).filter((campo) => antes[campo] !== despues[campo]);
  return {
    datosAntes: Object.fromEntries(campos.map((campo) => [campo, antes[campo]])),
    datosDespues: Object.fromEntries(campos.map((campo) => [campo, despues[campo]])),
  };
}

/**
 * Crea un usuario (B.1, J.9) con la contraseña temporal que define el administrador: queda activo y
 * debe cambiarla en su primer ingreso (B.7).
 */
export async function crearUsuario(
  entrada: UsuarioNuevo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const unidad = await unidadPrincipalElegida(ctx, entrada.unidadPrincipalId);
  await exigirCorreoLibre(ctx.tx, entrada.correo);
  const { id } = await crearUsuarioConClave(ctx.tx, {
    nombre: entrada.nombre,
    correo: entrada.correo,
    cargo: entrada.cargo,
    unidadPrincipalId: unidad.id,
    clave: entrada.clave,
    debeCambiarClave: true,
  });

  ctx.anotarEvento({
    descripcion: `Creó el usuario ${entrada.nombre} (${entrada.correo}) en ${unidad.nombre}`,
    entidadTipo: 'Usuario',
    entidadId: id,
    entidadFolio: entrada.correo,
    datosDespues: {
      nombre: entrada.nombre,
      correo: entrada.correo,
      cargo: cargoOVacio(entrada.cargo),
      unidad: unidad.codigo,
      estado: 'ACTIVO',
      debeCambiarClave: true,
    },
  });
  return { id };
}

/**
 * Edita el nombre, el correo, el cargo y la unidad principal. Cambiar la unidad exige el permiso
 * también sobre la nueva.
 */
export async function editarUsuario(
  entrada: EdicionDeUsuario,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const usuario = await usuarioEnAlcance(ctx, entrada.id);
  exigirQueNoSeaCuentaDemo(usuario);
  const unidad =
    entrada.unidadPrincipalId === usuario.unidadPrincipal.id
      ? usuario.unidadPrincipal
      : await unidadPrincipalElegida(ctx, entrada.unidadPrincipalId);
  if (entrada.correo !== usuario.email) {
    await exigirCorreoLibre(ctx.tx, entrada.correo, usuario.id);
  }

  const cargo = cargoOVacio(entrada.cargo);
  const diferencias = cambios(
    {
      nombre: usuario.name,
      correo: usuario.email,
      cargo: usuario.cargo,
      unidad: usuario.unidadPrincipal.codigo,
    },
    { nombre: entrada.nombre, correo: entrada.correo, cargo, unidad: unidad.codigo },
  );
  try {
    await actualizarConVersion(ctx, usuario, entrada.version, {
      name: entrada.nombre,
      email: entrada.correo,
      cargo,
      unidadPrincipalId: unidad.id,
    });
  } catch (error) {
    if (esCorreoRepetido(error)) throw new ErrorDeValidacion({ correo: [CORREO_REPETIDO] });
    throw error;
  }

  ctx.anotarEvento({
    descripcion: `Editó el usuario ${entrada.nombre} (${entrada.correo})`,
    entidadTipo: 'Usuario',
    entidadId: usuario.id,
    entidadFolio: entrada.correo,
    ...diferencias,
  });
  return { id: usuario.id };
}

/**
 * Bloquea a un usuario (B.8): no puede ingresar y sus sesiones se cierran en el acto. Queda en el
 * registro de accesos.
 */
export async function bloquearUsuario(
  entrada: CambioConMotivo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const ahora = new Date();
  const usuario = await usuarioEnAlcance(ctx, entrada.id);
  exigirQueNoSeaCuentaDemo(usuario);
  exigirOtraPersona(ctx.usuario.id, usuario.id, NO_SE_BLOQUEA_A_SI_MISMO);
  if (usuario.estado === 'BLOQUEADO') throw new ErrorDeNegocio('El usuario ya está bloqueado.');
  if (usuario.estado === 'INACTIVO') {
    throw new ErrorDeNegocio('El usuario está desactivado: no hace falta bloquearlo.');
  }

  await actualizarConVersion(ctx, usuario, entrada.version, { estado: 'BLOQUEADO' });
  await registrarAcceso(ctx.tx, {
    evento: 'BLOQUEO_MANUAL',
    usuarioId: usuario.id,
    detalle: { porUsuarioId: ctx.usuario.id },
    fecha: ahora,
  });
  await revocarSesiones(ctx.tx, { usuarioId: usuario.id }, 'BLOQUEO_MANUAL', ahora);

  ctx.anotarEvento({
    descripcion: `Bloqueó al usuario ${usuario.name} (${usuario.email}). Motivo: ${entrada.motivo}`,
    entidadTipo: 'Usuario',
    entidadId: usuario.id,
    entidadFolio: usuario.email,
    datosAntes: { estado: usuario.estado },
    datosDespues: { estado: 'BLOQUEADO', motivo: entrada.motivo },
  });
  return { id: usuario.id };
}

/**
 * Desbloquea a un usuario (B.8): vuelve a poder ingresar. Levanta el bloqueo manual y también el
 * automático por intentos fallidos.
 */
export async function desbloquearUsuario(
  entrada: CambioDeEstadoDeUsuario,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const ahora = new Date();
  const usuario = await usuarioEnAlcance(ctx, entrada.id);
  exigirOtraPersona(ctx.usuario.id, usuario.id, NO_SE_DESBLOQUEA_A_SI_MISMO);
  const bloqueoTemporal = usuario.bloqueadoHasta !== null && usuario.bloqueadoHasta > ahora;
  if (usuario.estado !== 'BLOQUEADO' && !bloqueoTemporal) {
    throw new ErrorDeNegocio('El usuario no está bloqueado.');
  }
  // Una cuenta de demostración nunca queda bloqueada a mano, pero sí por intentos fallidos:
  // desbloquearla la devuelve a la DEMO, así que se permite.
  const estado = usuario.estado === 'BLOQUEADO' ? 'ACTIVO' : usuario.estado;

  await actualizarConVersion(ctx, usuario, entrada.version, {
    estado,
    bloqueadoHasta: null,
    intentosFallidos: 0,
  });
  await registrarAcceso(ctx.tx, {
    evento: 'DESBLOQUEO',
    usuarioId: usuario.id,
    detalle: { porUsuarioId: ctx.usuario.id },
    fecha: ahora,
  });

  ctx.anotarEvento({
    descripcion: `Desbloqueó al usuario ${usuario.name} (${usuario.email})`,
    entidadTipo: 'Usuario',
    entidadId: usuario.id,
    entidadFolio: usuario.email,
    datosAntes: { estado: usuario.estado, bloqueadoHasta: usuario.bloqueadoHasta },
    datosDespues: { estado, bloqueadoHasta: null },
  });
  return { id: usuario.id };
}

/**
 * Desactiva a un usuario (B.1): baja lógica que conserva su historia y sus roles. No puede ingresar y
 * sus sesiones se cierran en el acto.
 */
export async function desactivarUsuario(
  entrada: CambioConMotivo,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const ahora = new Date();
  const usuario = await usuarioEnAlcance(ctx, entrada.id);
  exigirQueNoSeaCuentaDemo(usuario);
  exigirOtraPersona(ctx.usuario.id, usuario.id, NO_SE_DESACTIVA_A_SI_MISMO);
  if (usuario.estado === 'INACTIVO') throw new ErrorDeNegocio('El usuario ya está desactivado.');

  await actualizarConVersion(ctx, usuario, entrada.version, { estado: 'INACTIVO' });
  await revocarSesiones(ctx.tx, { usuarioId: usuario.id }, 'DESACTIVACION', ahora);

  ctx.anotarEvento({
    descripcion: `Desactivó al usuario ${usuario.name} (${usuario.email}). Motivo: ${entrada.motivo}`,
    entidadTipo: 'Usuario',
    entidadId: usuario.id,
    entidadFolio: usuario.email,
    datosAntes: { estado: usuario.estado },
    datosDespues: { estado: 'INACTIVO', motivo: entrada.motivo },
  });
  return { id: usuario.id };
}

/** Reactiva a un usuario desactivado. Su unidad principal debe estar activa. */
export async function reactivarUsuario(
  entrada: CambioDeEstadoDeUsuario,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const usuario = await usuarioEnAlcance(ctx, entrada.id);
  exigirQueNoSeaCuentaDemo(usuario);
  if (usuario.estado !== 'INACTIVO') throw new ErrorDeNegocio('El usuario no está desactivado.');
  if (!usuario.unidadPrincipal.activa) {
    throw new ErrorDeNegocio(
      'Su unidad principal está desactivada. Cámbiele la unidad o reactive la unidad antes.',
    );
  }

  await actualizarConVersion(ctx, usuario, entrada.version, { estado: 'ACTIVO' });

  ctx.anotarEvento({
    descripcion: `Reactivó al usuario ${usuario.name} (${usuario.email})`,
    entidadTipo: 'Usuario',
    entidadId: usuario.id,
    entidadFolio: usuario.email,
    datosAntes: { estado: 'INACTIVO' },
    datosDespues: { estado: 'ACTIVO' },
  });
  return { id: usuario.id };
}

/** Obliga al usuario a cambiar su contraseña en el próximo ingreso (B.7). Rige desde su próxima petición. */
export async function forzarCambioDeClave(
  entrada: UsuarioElegido,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const usuario = await usuarioEnAlcance(ctx, entrada.id);
  exigirQueNoSeaCuentaDemo(usuario);
  if (usuario.debeCambiarClave) {
    throw new ErrorDeNegocio('El usuario ya debe cambiar su contraseña en el próximo ingreso.');
  }

  await ctx.tx.user.update({ where: { id: usuario.id }, data: { debeCambiarClave: true } });

  ctx.anotarEvento({
    descripcion: `Obligó a ${usuario.name} (${usuario.email}) a cambiar su contraseña en el próximo ingreso`,
    entidadTipo: 'Usuario',
    entidadId: usuario.id,
    entidadFolio: usuario.email,
    datosAntes: { debeCambiarClave: false },
    datosDespues: { debeCambiarClave: true },
  });
  return { id: usuario.id };
}

/**
 * Comprueba que se pueda enviar el enlace para restablecer la contraseña de un usuario y deja el
 * evento en la bitácora. El envío lo hace src/server/contrasenas.ts, con Better Auth. Un usuario
 * bloqueado o desactivado no recibe enlace (docs/08-seguridad.md, sección 1).
 */
export async function prepararRestablecimientoDeClave(
  entrada: UsuarioElegido,
  ctx: ContextoDeServicio,
): Promise<{ id: string; correo: string }> {
  const usuario = await usuarioEnAlcance(ctx, entrada.id);
  exigirQueNoSeaCuentaDemo(usuario);
  if (usuario.estado !== 'ACTIVO') {
    throw new ErrorDeNegocio('Un usuario bloqueado o desactivado no recibe el enlace.');
  }

  await registrarAcceso(ctx.tx, {
    evento: 'RECUPERACION_SOLICITADA',
    usuarioId: usuario.id,
    correoIntentado: usuario.email,
    detalle: { porUsuarioId: ctx.usuario.id },
    fecha: new Date(),
  });
  ctx.anotarEvento({
    descripcion: `Envió a ${usuario.name} (${usuario.email}) el enlace para restablecer su contraseña`,
    entidadTipo: 'Usuario',
    entidadId: usuario.id,
    entidadFolio: usuario.email,
  });
  return { id: usuario.id, correo: usuario.email };
}

/** Cierra en el acto todas las sesiones abiertas de un usuario (B.3). */
export async function cerrarSesionesDeUsuario(
  entrada: UsuarioElegido,
  ctx: ContextoDeServicio,
): Promise<{ cerradas: number }> {
  const usuario = await usuarioEnAlcance(ctx, entrada.id);
  exigirQueNoSeaCuentaDemo(usuario);
  const cerradas = await revocarSesiones(
    ctx.tx,
    { usuarioId: usuario.id },
    'ADMINISTRADOR',
    new Date(),
  );
  if (cerradas === 0) throw new ErrorDeNegocio('El usuario no tiene sesiones abiertas.');

  ctx.anotarEvento({
    descripcion: `Cerró ${cerradas === 1 ? 'la sesión abierta' : `las ${cerradas} sesiones abiertas`} de ${usuario.name} (${usuario.email})`,
    entidadTipo: 'Usuario',
    entidadId: usuario.id,
    entidadFolio: usuario.email,
  });
  return { cerradas };
}

/**
 * Cierra una sesión propia desde Mi cuenta (B.3; docs/08-seguridad.md, sección 2). En una cuenta de
 * demostración, que comparten varias personas, no se cierran sesiones de otros.
 */
export async function cerrarSesionPropia(
  entrada: SesionPropia,
  ctx: ContextoDeServicio,
): Promise<{ id: string }> {
  const usuario = await ctx.tx.user.findUniqueOrThrow({
    where: { id: ctx.usuario.id },
    select: { esCuentaDemo: true },
  });
  if (usuario.esCuentaDemo) {
    throw new ErrorDeNegocio(
      'En una cuenta de demostración no se cierran sesiones: la usan varias personas a la vez.',
    );
  }
  const cerradas = await revocarSesiones(
    ctx.tx,
    { usuarioId: ctx.usuario.id, sesionId: entrada.id },
    'MI_CUENTA',
    new Date(),
  );
  // Una sesión de otro usuario no se distingue de una que no existe.
  if (cerradas === 0) throw new ErrorNoEncontrado(`Sesión ${entrada.id} inexistente o ajena`);

  ctx.anotarEvento({ descripcion: 'Cerró una de sus sesiones abiertas', entidadTipo: 'Sesion' });
  return { id: entrada.id };
}

/**
 * Marca una cuenta como cuenta de demostración (docs/09-datos-demo.md). Solo la usa la semilla, para
 * la cuenta del administrador que ya existía antes de T1.5.
 */
export async function marcarComoCuentaDemo(tx: Cliente, usuarioId: string): Promise<void> {
  await tx.user.update({ where: { id: usuarioId }, data: { esCuentaDemo: true } });
}
