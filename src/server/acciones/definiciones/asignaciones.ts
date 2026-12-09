import {
  esquemaDeAnulacionDeAsignacion,
  esquemaDeAsignacion,
  esquemaDeEntrega,
  esquemaDeRecepcion,
} from '@/lib/asignaciones';
import { esquemaDeTraspaso } from '@/lib/traspasos';
import { anularAsignacion, crearAsignacion } from '@/server/servicios/asignaciones';
import { emitirDocumentosDe } from '@/server/servicios/documentos-generados';
import { confirmarRecepcion, registrarEntrega } from '@/server/servicios/entregas';
import { registrarTraspaso } from '@/server/servicios/traspasos';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de asignación y entrega. El traspaso de custodia (D.6, RN-26) exige
 * `asignaciones.traspasar`, y su servicio lo comprueba sobre la unidad de origen y la de destino. La
 * asignación (D.1, D.2, D.4; RN-27 a RN-29) exige `asignaciones.crear`, y su anulación (RN-08,
 * RN-33) `asignaciones.anular`: sus servicios los comprueban sobre la unidad de origen. La entrega
 * (D.3, RN-30) exige `asignaciones.registrar_entrega`, y la recepción (RN-31)
 * `asignaciones.confirmar_recepcion`: sus servicios los comprueban sobre la unidad de destino. Las
 * define este módulo y las publica src/server/acciones/asignaciones.ts: así las pruebas las ejecutan
 * con un usuario de prueba.
 *
 * Confirmado el traspaso, la asignación o la entrega, la plataforma genera su documento en PDF (O.4,
 * D.5): el comprobante de traspaso, el comprobante de asignación o el acta de entrega.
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
    despues: ({ id, folio }) => emitirDocumentosDe({ traspasoId: id, folio }),
  }),
  crearAsignacion: definicion({
    modulo: 'asignaciones',
    accion: 'ASIGNAR',
    descripcion: 'Registró una asignación',
    permiso: 'asignaciones.crear',
    esquema: esquemaDeAsignacion,
    servicio: (entrada, ctx) => crearAsignacion(entrada, ctx),
    tiempoMaximo: PLAZO_DE_500_TARJETAS,
    despues: ({ id, folio }) => emitirDocumentosDe({ asignacionId: id, folio }),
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
  registrarEntrega: definicion({
    modulo: 'asignaciones',
    accion: 'REGISTRAR_ENTREGA',
    descripcion: 'Registró la entrega de una asignación',
    permiso: 'asignaciones.registrar_entrega',
    esquema: esquemaDeEntrega,
    servicio: (entrada, ctx) => registrarEntrega(entrada, ctx),
    tiempoMaximo: PLAZO_DE_500_TARJETAS,
    despues: ({ id, folio }) => emitirDocumentosDe({ asignacionId: id, folio }),
  }),
  confirmarRecepcion: definicion({
    modulo: 'asignaciones',
    accion: 'CONFIRMAR_RECEPCION',
    descripcion: 'Confirmó la recepción de una asignación',
    permiso: 'asignaciones.confirmar_recepcion',
    esquema: esquemaDeRecepcion,
    servicio: (entrada, ctx) => confirmarRecepcion(entrada, ctx),
    tiempoMaximo: PLAZO_DE_500_TARJETAS,
  }),
};
