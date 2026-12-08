'use server';

import type { ResultadoDeAccion } from '@/server/errores';
import type { AsignacionAnulada, AsignacionRegistrada } from '@/server/servicios/asignaciones';
import type { EntregaRegistrada, RecepcionConfirmada } from '@/server/servicios/entregas';
import type { TraspasoRegistrado } from '@/server/servicios/traspasos';

import { definirAccion } from './cliente';
import { accionesDeAsignaciones as definiciones } from './definiciones/asignaciones';

/**
 * Acciones de asignación y entrega: el traspaso de custodia (D.6, RN-26), la asignación (D.1, D.2,
 * D.4), su anulación (RN-08, RN-33), su entrega y la confirmación de su recepción (D.3, RN-30,
 * RN-31).
 */

const traspasar = definirAccion(definiciones.registrarTraspaso);
const asignar = definirAccion(definiciones.crearAsignacion);
const anular = definirAccion(definiciones.anularAsignacion);
const entregar = definirAccion(definiciones.registrarEntrega);
const confirmar = definirAccion(definiciones.confirmarRecepcion);

/** «Registrar traspaso» de `/asignaciones/traspasos/nuevo`. */
export async function registrarTraspaso(
  entrada: unknown,
): Promise<ResultadoDeAccion<TraspasoRegistrado>> {
  return traspasar(entrada);
}

/** «Confirmar asignación», en el paso 3 de `/asignaciones/nueva`. */
export async function confirmarAsignacion(
  entrada: unknown,
): Promise<ResultadoDeAccion<AsignacionRegistrada>> {
  return asignar(entrada);
}

/** «Anular asignación» del detalle de una asignación. */
export async function anularAsignacion(
  entrada: unknown,
): Promise<ResultadoDeAccion<AsignacionAnulada>> {
  return anular(entrada);
}

/** «Registrar entrega» del detalle de una asignación. */
export async function registrarEntrega(
  entrada: unknown,
): Promise<ResultadoDeAccion<EntregaRegistrada>> {
  return entregar(entrada);
}

/** «Confirmar recepción» del detalle de una asignación, para quien recibió las tarjetas. */
export async function confirmarRecepcion(
  entrada: unknown,
): Promise<ResultadoDeAccion<RecepcionConfirmada>> {
  return confirmar(entrada);
}
