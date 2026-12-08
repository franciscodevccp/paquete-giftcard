import { esquemaDeTraspaso } from '@/lib/traspasos';
import { registrarTraspaso } from '@/server/servicios/traspasos';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de asignación y entrega. El traspaso de custodia (D.6, RN-26) exige
 * `asignaciones.traspasar`, y su servicio lo comprueba sobre la unidad de origen y la de destino. Las
 * define este módulo y las publica src/server/acciones/asignaciones.ts: así las pruebas las ejecutan
 * con un usuario de prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

/** Plazo de la transacción de un traspaso de hasta 500 tarjetas, con sus movimientos y eventos. */
const PLAZO_DEL_TRASPASO = 30_000;

export const accionesDeAsignaciones = {
  registrarTraspaso: definicion({
    modulo: 'asignaciones',
    accion: 'TRASPASAR',
    descripcion: 'Registró un traspaso de custodia',
    permiso: 'asignaciones.traspasar',
    esquema: esquemaDeTraspaso,
    servicio: (entrada, ctx) => registrarTraspaso(entrada, ctx),
    tiempoMaximo: PLAZO_DEL_TRASPASO,
  }),
};
