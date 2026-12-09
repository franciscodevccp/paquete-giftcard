'use server';

import type { ResultadoDeAccion } from '@/server/errores';

import { definirAccion } from './cliente';
import { accionesDeAlertas as definiciones } from './definiciones/alertas';

/** Acciones de las reglas de alerta y de las notificaciones (T7.2), y de las preferencias (T7.3). */

const editarRegla = definirAccion(definiciones.editarReglaDeAlerta);
const marcarLeida = definirAccion(definiciones.marcarNotificacionLeida);
const marcarTodas = definirAccion(definiciones.marcarTodasLasNotificacionesLeidas);
const guardarPreferencias = definirAccion(definiciones.guardarPreferenciasDeNotificacion);

export async function editarReglaDeAlerta(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return editarRegla(entrada);
}

export async function marcarNotificacionLeida(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return marcarLeida(entrada);
}

export async function marcarTodasLasNotificacionesLeidas(): Promise<
  ResultadoDeAccion<{ marcadas: number }>
> {
  return marcarTodas({});
}

export async function guardarPreferenciasDeNotificacion(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ cambiadas: number }>> {
  return guardarPreferencias(entrada);
}
