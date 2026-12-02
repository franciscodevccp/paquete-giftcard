import type { Logger } from 'pino';

import type { Correo } from './index';

/**
 * Adaptador de correo de consola: en vez de enviar, escribe el correo en el registro del servidor.
 * En desarrollo muestra el mensaje completo, para seguir sus enlaces. En cualquier otro ambiente
 * solo deja constancia de que no se envió, sin el destinatario completo ni el contenido.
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
      } else {
        registro.warn(
          { correo: { dominio: para.split('@').at(-1), asunto } },
          'Correo sin enviar: el adaptador de consola no envía correos',
        );
      }
      return Promise.resolve();
    },
  };
}
