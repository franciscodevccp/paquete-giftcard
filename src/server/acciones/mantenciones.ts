'use server';

import type { ResultadoDeAccion } from '@/server/errores';

import { definirAccion } from './cliente';
import { accionesDeMantenciones as definiciones } from './definiciones/mantenciones';

/**
 * Acciones de los avisos de mantención y de los informes de disponibilidad (K.14 a K.17): publicar
 * un aviso, registrar su autorización, cancelarlo, finalizar la mantención y generar el informe de
 * un mes.
 */

const publicar = definirAccion(definiciones.publicarAviso);
const autorizar = definirAccion(definiciones.registrarAutorizacion);
const cancelar = definirAccion(definiciones.cancelarAviso);
const finalizar = definirAccion(definiciones.finalizarMantencion);
const generarInforme = definirAccion(definiciones.generarInformeDeDisponibilidad);

/** «Publicar aviso» de `/administracion/avisos/nuevo`. */
export async function publicarAviso(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return publicar(entrada);
}

/** «Registrar autorización» del detalle de un aviso. */
export async function registrarAutorizacion(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return autorizar(entrada);
}

/** «Cancelar aviso» del detalle de un aviso. */
export async function cancelarAviso(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return cancelar(entrada);
}

/** «Finalizar mantención» del detalle de un aviso. */
export async function finalizarMantencion(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return finalizar(entrada);
}

/** «Generar informe» de `/soporte/disponibilidad`. */
export async function generarInformeDeDisponibilidad(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return generarInforme(entrada);
}
