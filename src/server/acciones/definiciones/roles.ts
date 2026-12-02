import {
  esquemaDeAsignacionDeRol,
  esquemaDeEdicionDeRol,
  esquemaDeEstadoDeRol,
  esquemaDeRetiroDeRol,
  esquemaDeRolNuevo,
} from '@/lib/roles';
import {
  asignarRol,
  cambiarEstadoDeRol,
  crearRol,
  editarRol,
  quitarRol,
} from '@/server/servicios/roles';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de roles y de su asignación (B.1, B.2, L.2). Los roles exigen `admin.roles`, y el servicio
 * exige además el alcance nacional; asignar y quitar un rol exigen `admin.usuarios`. Las define este
 * módulo y las publica src/server/acciones/roles.ts: así las pruebas las ejecutan con un usuario de
 * prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeRoles = {
  crearRol: definicion({
    modulo: 'roles',
    accion: 'CREAR',
    descripcion: 'Creó un rol',
    permiso: 'admin.roles',
    esquema: esquemaDeRolNuevo,
    servicio: crearRol,
  }),
  editarRol: definicion({
    modulo: 'roles',
    accion: 'EDITAR',
    descripcion: 'Editó un rol',
    permiso: 'admin.roles',
    esquema: esquemaDeEdicionDeRol,
    servicio: editarRol,
  }),
  cambiarEstadoDeRol: definicion({
    modulo: 'roles',
    accion: 'CAMBIO_ESTADO',
    descripcion: 'Cambió el estado de un rol',
    permiso: 'admin.roles',
    esquema: esquemaDeEstadoDeRol,
    servicio: cambiarEstadoDeRol,
  }),
  asignarRol: definicion({
    modulo: 'usuarios',
    accion: 'ASIGNAR_ROL',
    descripcion: 'Asignó un rol a un usuario',
    permiso: 'admin.usuarios',
    esquema: esquemaDeAsignacionDeRol,
    servicio: asignarRol,
  }),
  quitarRol: definicion({
    modulo: 'usuarios',
    accion: 'QUITAR_ROL',
    descripcion: 'Quitó un rol a un usuario',
    permiso: 'admin.usuarios',
    esquema: esquemaDeRetiroDeRol,
    servicio: quitarRol,
  }),
};
