import {
  esquemaDeCambioConMotivo,
  esquemaDeCambioDeEstadoDeUsuario,
  esquemaDeEdicionDeUsuario,
  esquemaDeSesionPropia,
  esquemaDeUsuarioElegido,
  esquemaDeUsuarioNuevo,
} from '@/lib/usuarios';
import {
  bloquearUsuario,
  cerrarSesionesDeUsuario,
  cerrarSesionPropia,
  crearUsuario,
  desactivarUsuario,
  desbloquearUsuario,
  editarUsuario,
  forzarCambioDeClave,
  prepararRestablecimientoDeClave,
  reactivarUsuario,
} from '@/server/servicios/usuarios';
import {
  contenidoDe,
  esquemaDeArchivoDeCarga,
  PLAZO_DE_LA_CARGA_MASIVA,
} from '@/server/servicios/archivos-de-carga';
import {
  cargarUsuarios,
  leerArchivoDeUsuarios,
  revisarCargaDeUsuarios,
} from '@/server/servicios/carga-de-usuarios';

import {
  SOBRE_SU_PROPIA_CUENTA,
  type ClienteDeTransaccion,
  type DefinicionDeAccion,
} from '../cliente';

/**
 * Acciones de usuarios (B.1, B.3, B.7, B.8, J.9). Exigen `admin.usuarios`, y el servicio exige
 * además el alcance sobre la unidad principal del usuario. Cerrar una sesión propia la puede usar
 * cualquier usuario, solo sobre su cuenta. Las define este módulo y las publica
 * src/server/acciones/usuarios.ts: así las pruebas las ejecutan con un usuario de prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

/** Filas del archivo. El máximo de filas se lee con la transacción de la acción. */
async function filasDelArchivo(archivo: File, tx: ClienteDeTransaccion) {
  return leerArchivoDeUsuarios(await contenidoDe(archivo), tx);
}

export const accionesDeUsuarios = {
  crearUsuario: definicion({
    modulo: 'usuarios',
    accion: 'CREAR',
    descripcion: 'Creó un usuario',
    permiso: 'admin.usuarios',
    esquema: esquemaDeUsuarioNuevo,
    servicio: crearUsuario,
  }),
  editarUsuario: definicion({
    modulo: 'usuarios',
    accion: 'EDITAR',
    descripcion: 'Editó un usuario',
    permiso: 'admin.usuarios',
    esquema: esquemaDeEdicionDeUsuario,
    servicio: editarUsuario,
  }),
  bloquearUsuario: definicion({
    modulo: 'usuarios',
    accion: 'BLOQUEAR',
    descripcion: 'Bloqueó a un usuario',
    permiso: 'admin.usuarios',
    esquema: esquemaDeCambioConMotivo,
    servicio: bloquearUsuario,
  }),
  desbloquearUsuario: definicion({
    modulo: 'usuarios',
    accion: 'DESBLOQUEAR',
    descripcion: 'Desbloqueó a un usuario',
    permiso: 'admin.usuarios',
    esquema: esquemaDeCambioDeEstadoDeUsuario,
    servicio: desbloquearUsuario,
  }),
  desactivarUsuario: definicion({
    modulo: 'usuarios',
    accion: 'DESACTIVAR',
    descripcion: 'Desactivó a un usuario',
    permiso: 'admin.usuarios',
    esquema: esquemaDeCambioConMotivo,
    servicio: desactivarUsuario,
  }),
  reactivarUsuario: definicion({
    modulo: 'usuarios',
    accion: 'REACTIVAR',
    descripcion: 'Reactivó a un usuario',
    permiso: 'admin.usuarios',
    esquema: esquemaDeCambioDeEstadoDeUsuario,
    servicio: reactivarUsuario,
  }),
  forzarCambioDeClave: definicion({
    modulo: 'usuarios',
    accion: 'FORZAR_CAMBIO_CLAVE',
    descripcion: 'Obligó a un usuario a cambiar su contraseña',
    permiso: 'admin.usuarios',
    esquema: esquemaDeUsuarioElegido,
    servicio: forzarCambioDeClave,
  }),
  restablecerClave: definicion({
    modulo: 'usuarios',
    accion: 'RESTABLECER_CLAVE',
    descripcion: 'Envió el enlace para restablecer la contraseña de un usuario',
    permiso: 'admin.usuarios',
    esquema: esquemaDeUsuarioElegido,
    servicio: prepararRestablecimientoDeClave,
  }),
  cerrarSesionesDeUsuario: definicion({
    modulo: 'usuarios',
    accion: 'CERRAR_SESIONES',
    descripcion: 'Cerró las sesiones de un usuario',
    permiso: 'admin.usuarios',
    esquema: esquemaDeUsuarioElegido,
    servicio: cerrarSesionesDeUsuario,
  }),
  revisarCargaDeUsuarios: definicion({
    modulo: 'usuarios',
    accion: 'REVISAR_CARGA',
    descripcion: 'Revisó un archivo de carga masiva de usuarios',
    permiso: 'admin.usuarios',
    esquema: esquemaDeArchivoDeCarga,
    servicio: async ({ archivo }, ctx) =>
      revisarCargaDeUsuarios(await filasDelArchivo(archivo, ctx.tx), ctx),
  }),
  cargarUsuarios: definicion({
    modulo: 'usuarios',
    accion: 'CARGA_MASIVA',
    descripcion: 'Cargó usuarios desde un archivo',
    permiso: 'admin.usuarios',
    esquema: esquemaDeArchivoDeCarga,
    servicio: async ({ archivo }, ctx) =>
      cargarUsuarios(await filasDelArchivo(archivo, ctx.tx), ctx),
    tiempoMaximo: PLAZO_DE_LA_CARGA_MASIVA,
  }),
  cerrarSesionPropia: definicion({
    modulo: 'acceso',
    accion: 'CERRAR_SESION_PROPIA',
    descripcion: 'Cerró una de sus sesiones',
    permiso: SOBRE_SU_PROPIA_CUENTA,
    esquema: esquemaDeSesionPropia,
    servicio: cerrarSesionPropia,
  }),
};
