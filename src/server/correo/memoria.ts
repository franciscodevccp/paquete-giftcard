import type { Correo, ErrorDeEnvio, MensajeDeCorreo, OpcionesDeEnvio } from './tipos';

/**
 * Adaptador de correo para las pruebas: guarda los mensajes en memoria. Cada error de `fallas` hace
 * fallar un envío, en orden, para probar los reintentos.
 */
export function crearCorreoEnMemoria(): Correo & {
  enviados: (MensajeDeCorreo & OpcionesDeEnvio)[];
  fallas: ErrorDeEnvio[];
} {
  const enviados: (MensajeDeCorreo & OpcionesDeEnvio)[] = [];
  const fallas: ErrorDeEnvio[] = [];
  return {
    enviados,
    fallas,
    enviar(mensaje, opciones = {}) {
      const falla = fallas.shift();
      if (falla) return Promise.reject(falla);
      enviados.push({ ...mensaje, ...opciones });
      return Promise.resolve({ idProveedor: `memoria-${enviados.length}` });
    },
  };
}
