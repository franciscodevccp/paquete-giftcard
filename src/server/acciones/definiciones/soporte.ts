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
import {
  encolarCorreosDelCambio,
  enviarCorreosDelCambio,
} from '@/server/servicios/correos-de-tickets';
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
 * Cada cambio deja en la bandeja de salida el correo a quien registró el ticket y a su responsable
 * (K.2, O.14), en su misma transacción, y lo envía apenas se confirma.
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
    servicio: async (entrada, ctx) =>
      encolarCorreosDelCambio(await registrarTicket(entrada, ctx), ctx),
    despues: enviarCorreosDelCambio,
  }),
  comentarTicket: definicion({
    modulo: 'soporte',
    accion: 'COMENTAR',
    descripcion: 'Agregó un comentario a un ticket',
    permiso: 'soporte.crear_ticket',
    esquema: esquemaDeComentario,
    servicio: async (entrada, ctx) =>
      encolarCorreosDelCambio(await comentarTicket(entrada, ctx), ctx),
    despues: enviarCorreosDelCambio,
  }),
  reabrirTicket: definicion({
    modulo: 'soporte',
    accion: 'REABRIR',
    descripcion: 'Reabrió un ticket',
    permiso: 'soporte.crear_ticket',
    esquema: esquemaDeReapertura,
    servicio: async (entrada, ctx) =>
      encolarCorreosDelCambio(await reabrirTicket(entrada, ctx), ctx),
    despues: enviarCorreosDelCambio,
  }),
  asignarTicket: definicion({
    modulo: 'soporte',
    accion: 'ASIGNAR_RESPONSABLE',
    descripcion: 'Asignó el responsable de un ticket',
    permiso: 'soporte.gestionar',
    esquema: esquemaDeAsignacionDeTicket,
    servicio: async (entrada, ctx) =>
      encolarCorreosDelCambio(await asignarTicket(entrada, ctx), ctx),
    despues: enviarCorreosDelCambio,
  }),
  responderTicket: definicion({
    modulo: 'soporte',
    accion: 'RESPONDER',
    descripcion: 'Respondió un ticket',
    permiso: 'soporte.gestionar',
    esquema: esquemaDeRespuesta,
    servicio: async (entrada, ctx) =>
      encolarCorreosDelCambio(await responderTicket(entrada, ctx), ctx),
    despues: enviarCorreosDelCambio,
  }),
  reclasificarTicket: definicion({
    modulo: 'soporte',
    accion: 'RECLASIFICAR',
    descripcion: 'Reclasificó un ticket',
    permiso: 'soporte.gestionar',
    esquema: esquemaDeReclasificacion,
    servicio: async (entrada, ctx) =>
      encolarCorreosDelCambio(await reclasificarTicket(entrada, ctx), ctx),
    despues: enviarCorreosDelCambio,
  }),
  resolverTicket: definicion({
    modulo: 'soporte',
    accion: 'RESOLVER',
    descripcion: 'Resolvió un ticket',
    permiso: 'soporte.gestionar',
    esquema: esquemaDeResolucion,
    servicio: async (entrada, ctx) =>
      encolarCorreosDelCambio(await resolverTicket(entrada, ctx), ctx),
    despues: enviarCorreosDelCambio,
  }),
  cerrarTicket: definicion({
    modulo: 'soporte',
    accion: 'CERRAR',
    descripcion: 'Cerró un ticket',
    permiso: 'soporte.gestionar',
    esquema: esquemaDeCierre,
    servicio: async (entrada, ctx) =>
      encolarCorreosDelCambio(await cerrarTicket(entrada, ctx), ctx),
    despues: enviarCorreosDelCambio,
  }),
};
