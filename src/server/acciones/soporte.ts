'use server';

import type { ResultadoDeAccion } from '@/server/errores';
import type { CambioDeTicket } from '@/server/servicios/tickets';

import { definirAccion } from './cliente';
import { accionesDeSoporte as definiciones } from './definiciones/soporte';

/**
 * Acciones de la plataforma de tickets (K.3 a K.7 y K.9): registrar una incidencia, comentarla y
 * reabrirla, y, para soporte, asignarla, responderla, reclasificarla, resolverla y cerrarla.
 */

const registrar = definirAccion(definiciones.registrarTicket);
const comentar = definirAccion(definiciones.comentarTicket);
const reabrir = definirAccion(definiciones.reabrirTicket);
const asignar = definirAccion(definiciones.asignarTicket);
const responder = definirAccion(definiciones.responderTicket);
const reclasificar = definirAccion(definiciones.reclasificarTicket);
const resolver = definirAccion(definiciones.resolverTicket);
const cerrar = definirAccion(definiciones.cerrarTicket);

/** «Registrar incidencia» de `/soporte/nuevo`. */
export async function registrarTicket(
  entrada: unknown,
): Promise<ResultadoDeAccion<CambioDeTicket>> {
  return registrar(entrada);
}

/** «Agregar comentario» del detalle del ticket, para quien lo registró. */
export async function comentarTicket(entrada: unknown): Promise<ResultadoDeAccion<CambioDeTicket>> {
  return comentar(entrada);
}

/** «Reabrir» del detalle de un ticket resuelto, para quien lo registró. */
export async function reabrirTicket(entrada: unknown): Promise<ResultadoDeAccion<CambioDeTicket>> {
  return reabrir(entrada);
}

/** «Asignar responsable» del detalle del ticket, para soporte. */
export async function asignarTicket(entrada: unknown): Promise<ResultadoDeAccion<CambioDeTicket>> {
  return asignar(entrada);
}

/** «Responder» del detalle del ticket, para soporte. */
export async function responderTicket(
  entrada: unknown,
): Promise<ResultadoDeAccion<CambioDeTicket>> {
  return responder(entrada);
}

/** «Reclasificar» del detalle del ticket, para soporte. */
export async function reclasificarTicket(
  entrada: unknown,
): Promise<ResultadoDeAccion<CambioDeTicket>> {
  return reclasificar(entrada);
}

/** «Resolver» del detalle del ticket, para soporte. */
export async function resolverTicket(entrada: unknown): Promise<ResultadoDeAccion<CambioDeTicket>> {
  return resolver(entrada);
}

/** «Cerrar» del detalle de un ticket resuelto, para soporte. */
export async function cerrarTicket(entrada: unknown): Promise<ResultadoDeAccion<CambioDeTicket>> {
  return cerrar(entrada);
}
