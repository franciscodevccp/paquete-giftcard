'use server';

import type { ResultadoDeAccion } from '@/server/errores';
import type { TraspasoRegistrado } from '@/server/servicios/traspasos';

import { definirAccion } from './cliente';
import { accionesDeAsignaciones as definiciones } from './definiciones/asignaciones';

/** Acciones de asignación y entrega: el traspaso de custodia (D.6, RN-26). */

const traspasar = definirAccion(definiciones.registrarTraspaso);

/** «Registrar traspaso» de `/asignaciones/traspasos/nuevo`. */
export async function registrarTraspaso(
  entrada: unknown,
): Promise<ResultadoDeAccion<TraspasoRegistrado>> {
  return traspasar(entrada);
}
