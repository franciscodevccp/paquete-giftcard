import {
  esquemaDeAsignacionDeTicket,
  esquemaDeCierre,
  esquemaDeComentario,
  esquemaDeReapertura,
  esquemaDeReclasificacion,
  esquemaDeResolucion,
  esquemaDeRespuesta,
  esquemaDeTicket,
} from '@/lib/tickets';
import { notificarCambioDeTicket } from '@/server/servicios/correos-de-tickets';
import {
  asignarTicket,
  cerrarTicket,
  comentarTicket,
  reabrirTicket,
  reclasificarTicket,
  registrarTicket,
  resolverTicket,
  responderTicket,
} from '@/server/servicios/tickets';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de la plataforma de tickets (K.3 a K.7 y K.9). Registrar, comentar y reabrir exigen
 * `soporte.crear_ticket`, y su servicio revisa que quien comenta o reabre sea quien registró el
 * ticket. Asignar, responder, reclasificar, resolver y cerrar exigen `soporte.gestionar`, y su
 * servicio lo comprueba sobre la unidad del ticket. Las define este módulo y las publica
 * src/server/acciones/soporte.ts: así las pruebas las ejecutan con un usuario de prueba.
 *
 * Confirmado cada cambio, sale el correo a quien registró el ticket y a su responsable (K.2).
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeSoporte = {
  registrarTicket: definicion({
    modulo: 'soporte',
    accion: 'REGISTRAR',
    descripcion: 'Registró un ticket',
    permiso: 'soporte.crear_ticket',
    esquema: esquemaDeTicket,
    servicio: (entrada, ctx) => registrarTicket(entrada, ctx),
    despues: notificarCambioDeTicket,
  }),
  comentarTicket: definicion({
    modulo: 'soporte',
    accion: 'COMENTAR',
    descripcion: 'Agregó un comentario a un ticket',
    permiso: 'soporte.crear_ticket',
    esquema: esquemaDeComentario,
    servicio: (entrada, ctx) => comentarTicket(entrada, ctx),
    despues: notificarCambioDeTicket,
  }),
  reabrirTicket: definicion({
    modulo: 'soporte',
    accion: 'REABRIR',
    descripcion: 'Reabrió un ticket',
    permiso: 'soporte.crear_ticket',
    esquema: esquemaDeReapertura,
    servicio: (entrada, ctx) => reabrirTicket(entrada, ctx),
    despues: notificarCambioDeTicket,
  }),
  asignarTicket: definicion({
    modulo: 'soporte',
    accion: 'ASIGNAR_RESPONSABLE',
    descripcion: 'Asignó el responsable de un ticket',
    permiso: 'soporte.gestionar',
    esquema: esquemaDeAsignacionDeTicket,
    servicio: (entrada, ctx) => asignarTicket(entrada, ctx),
    despues: notificarCambioDeTicket,
  }),
  responderTicket: definicion({
    modulo: 'soporte',
    accion: 'RESPONDER',
    descripcion: 'Respondió un ticket',
    permiso: 'soporte.gestionar',
    esquema: esquemaDeRespuesta,
    servicio: (entrada, ctx) => responderTicket(entrada, ctx),
    despues: notificarCambioDeTicket,
  }),
  reclasificarTicket: definicion({
    modulo: 'soporte',
    accion: 'RECLASIFICAR',
    descripcion: 'Reclasificó un ticket',
    permiso: 'soporte.gestionar',
    esquema: esquemaDeReclasificacion,
    servicio: (entrada, ctx) => reclasificarTicket(entrada, ctx),
    despues: notificarCambioDeTicket,
  }),
  resolverTicket: definicion({
    modulo: 'soporte',
    accion: 'RESOLVER',
    descripcion: 'Resolvió un ticket',
    permiso: 'soporte.gestionar',
    esquema: esquemaDeResolucion,
    servicio: (entrada, ctx) => resolverTicket(entrada, ctx),
    despues: notificarCambioDeTicket,
  }),
  cerrarTicket: definicion({
    modulo: 'soporte',
    accion: 'CERRAR',
    descripcion: 'Cerró un ticket',
    permiso: 'soporte.gestionar',
    esquema: esquemaDeCierre,
    servicio: (entrada, ctx) => cerrarTicket(entrada, ctx),
    despues: notificarCambioDeTicket,
  }),
};
