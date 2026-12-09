import { esquemaDeEdicionDeFlujo, esquemaDeEstadoDeFlujo, esquemaDeFlujoNuevo } from '@/lib/flujos';
import { cambiarEstadoDeFlujo, crearFlujo, editarFlujo } from '@/server/servicios/flujos';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de los flujos de aprobación (G.1, L.3, J.12). Exigen `admin.flujos`, y el servicio exige
 * además el alcance nacional. Las define este módulo y las publica src/server/acciones/flujos.ts: así
 * las pruebas las ejecutan con un usuario de prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeFlujos = {
  crearFlujo: definicion({
    modulo: 'flujos',
    accion: 'CREAR',
    descripcion: 'Creó un flujo de aprobación',
    permiso: 'admin.flujos',
    esquema: esquemaDeFlujoNuevo,
    servicio: crearFlujo,
  }),
  editarFlujo: definicion({
    modulo: 'flujos',
    accion: 'EDITAR',
    descripcion: 'Editó un flujo de aprobación',
    permiso: 'admin.flujos',
    esquema: esquemaDeEdicionDeFlujo,
    servicio: editarFlujo,
  }),
  cambiarEstadoDeFlujo: definicion({
    modulo: 'flujos',
    accion: 'CAMBIO_ESTADO',
    descripcion: 'Cambió el estado de un flujo de aprobación',
    permiso: 'admin.flujos',
    esquema: esquemaDeEstadoDeFlujo,
    servicio: cambiarEstadoDeFlujo,
  }),
};
