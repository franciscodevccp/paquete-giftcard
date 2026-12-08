import { esquemaDeAnulacionDeAsignacion, esquemaDeAsignacion } from '@/lib/asignaciones';
import { esquemaDeTraspaso } from '@/lib/traspasos';
import { anularAsignacion, crearAsignacion } from '@/server/servicios/asignaciones';
import { registrarTraspaso } from '@/server/servicios/traspasos';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de asignación y entrega. El traspaso de custodia (D.6, RN-26) exige
 * `asignaciones.traspasar`, y su servicio lo comprueba sobre la unidad de origen y la de destino. La
 * asignación (D.1, D.2, D.4; RN-27 a RN-29) exige `asignaciones.crear`, y su anulación (RN-08,
 * RN-33) `asignaciones.anular`: sus servicios los comprueban sobre la unidad de origen. Las define
 * este módulo y las publica src/server/acciones/asignaciones.ts: así las pruebas las ejecutan con un
 * usuario de prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

/**
 * Plazo de la transacción de un traspaso o una asignación de hasta 500 tarjetas, con sus movimientos
 * y eventos.
 */
const PLAZO_DE_500_TARJETAS = 30_000;

export const accionesDeAsignaciones = {
  registrarTraspaso: definicion({
    modulo: 'asignaciones',
    accion: 'TRASPASAR',
    descripcion: 'Registró un traspaso de custodia',
    permiso: 'asignaciones.traspasar',
    esquema: esquemaDeTraspaso,
    servicio: (entrada, ctx) => registrarTraspaso(entrada, ctx),
    tiempoMaximo: PLAZO_DE_500_TARJETAS,
  }),
  crearAsignacion: definicion({
    modulo: 'asignaciones',
    accion: 'ASIGNAR',
    descripcion: 'Registró una asignación',
    permiso: 'asignaciones.crear',
    esquema: esquemaDeAsignacion,
    servicio: (entrada, ctx) => crearAsignacion(entrada, ctx),
    tiempoMaximo: PLAZO_DE_500_TARJETAS,
  }),
  anularAsignacion: definicion({
    modulo: 'asignaciones',
    accion: 'ANULAR',
    descripcion: 'Anuló una asignación',
    permiso: 'asignaciones.anular',
    esquema: esquemaDeAnulacionDeAsignacion,
    servicio: (entrada, ctx) => anularAsignacion(entrada, ctx),
    tiempoMaximo: PLAZO_DE_500_TARJETAS,
  }),
};
