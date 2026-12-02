import type { Correo, MensajeDeCorreo } from './index';

/** Adaptador de correo para las pruebas: guarda los mensajes en memoria. */
export function crearCorreoEnMemoria(): Correo & { enviados: MensajeDeCorreo[] } {
  const enviados: MensajeDeCorreo[] = [];
  return {
    enviados,
    enviar(mensaje) {
      enviados.push(mensaje);
      return Promise.resolve();
    },
  };
}
