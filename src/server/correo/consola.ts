import type { Logger } from 'pino';

import { ErrorDeEnvio, type Correo } from './tipos';

/**
 * Adaptador de correo de consola: en vez de enviar, escribe el correo en el registro del servidor.
 * En desarrollo muestra el mensaje completo, para seguir sus enlaces, y cuenta como enviado. En
 * cualquier otro ambiente solo deja constancia de que no se envió, sin el destinatario completo ni
 * el contenido, y responde con un error: la bandeja de salida muestra que el correo no salió.
 */
export function crearCorreoDeConsola({
  registro,
  mostrarContenido,
}: {
  registro: Logger;
  mostrarContenido: boolean;
}): Correo {
  return {
    enviar({ para, asunto, texto }) {
      if (mostrarContenido) {
        registro.info({ correo: { para, asunto, texto } }, 'Correo escrito en la consola');
        return Promise.resolve({ idProveedor: null });
      }
      registro.warn(
        { correo: { dominio: para.split('@').at(-1), asunto } },
        'Correo sin enviar: el adaptador de consola no envía correos',
      );
      return Promise.reject(
        new ErrorDeEnvio(
          'La plataforma no tiene un proveedor de correo configurado: el correo no se envió.',
          false,
        ),
      );
    },
  };
}
