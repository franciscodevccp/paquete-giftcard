'use server';

import type { ResultadoDeAccion } from '@/server/errores';
import type { AsignacionAnulada, AsignacionRegistrada } from '@/server/servicios/asignaciones';
import type { TraspasoRegistrado } from '@/server/servicios/traspasos';

import { definirAccion } from './cliente';
import { accionesDeAsignaciones as definiciones } from './definiciones/asignaciones';

/**
 * Acciones de asignación y entrega: el traspaso de custodia (D.6, RN-26), la asignación (D.1, D.2,
 * D.4) y su anulación (RN-08, RN-33).
 */

const traspasar = definirAccion(definiciones.registrarTraspaso);
const asignar = definirAccion(definiciones.crearAsignacion);
const anular = definirAccion(definiciones.anularAsignacion);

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
