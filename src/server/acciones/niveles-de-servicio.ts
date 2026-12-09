'use server';

import type { NivelDeTicket } from '@/lib/tickets';
import type { ResultadoDeAccion } from '@/server/errores';

import { definirAccion } from './cliente';
import { accionesDeNivelesDeServicio as definiciones } from './definiciones/niveles-de-servicio';

/**
 * Acciones de la tabla de niveles de servicio y de los feriados (K.8, K.10 a K.13): cambiar los
 * plazos de un nivel, y agregar, renombrar, desactivar y reactivar feriados.
 */

const editarNivel = definirAccion(definiciones.editarNivelDeServicio);
const agregar = definirAccion(definiciones.agregarFeriado);
const editar = definirAccion(definiciones.editarFeriado);
const cambiarEstado = definirAccion(definiciones.cambiarEstadoDeFeriado);

/** «Guardar cambios» de la ficha de un nivel de servicio. */
export async function editarNivelDeServicio(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ nivel: NivelDeTicket }>> {
  return editarNivel(entrada);
}

/** «Agregar feriado» de `/administracion/feriados/nuevo`. */
export async function agregarFeriado(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return agregar(entrada);
}

/** «Guardar cambios» de la ficha de un feriado: su nombre. */
export async function editarFeriado(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return editar(entrada);
}

/** «Desactivar» y «Reactivar» de la ficha de un feriado. */
export async function cambiarEstadoDeFeriado(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return cambiarEstado(entrada);
}
