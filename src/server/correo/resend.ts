import { Resend } from 'resend';

import { ErrorDeEnvio, type Correo } from './tipos';

/**
 * Errores de Resend que vale la pena reintentar: el límite de envíos por segundo, un envío con la
 * misma clave que todavía está en curso y las fallas pasajeras del servicio o de la red, que la
 * biblioteca informa como `application_error`. Los demás (dirección inválida, clave sin permiso,
 * cuota agotada) no se resuelven reintentando.
 */
const REINTENTABLES = new Set([
  'rate_limit_exceeded',
  'concurrent_idempotent_requests',
  'application_error',
  'internal_server_error',
]);

/**
 * Adaptador de Resend (O.14; docs/07-arquitectura-y-stack.md, «Servicios externos»), con la
 * biblioteca oficial `resend`. Envía la versión HTML y la versión en texto de cada correo. La clave
 * de idempotencia viaja en la cabecera `Idempotency-Key`: Resend la recuerda 24 horas, así que un
 * reintento de un correo que sí llegó no lo envía dos veces. La biblioteca no lanza errores: los
 * devuelve, también los de red.
 */
export function crearCorreoDeResend({
  clave,
  remitente,
}: {
  clave: string;
  remitente: string;
}): Correo {
  const resend = new Resend(clave);
  return {
    async enviar(mensaje, { claveDeIdempotencia } = {}) {
      const { data, error } = await resend.emails.send(
        {
          from: remitente,
          to: mensaje.para,
          subject: mensaje.asunto,
          text: mensaje.texto,
          ...(mensaje.html ? { html: mensaje.html } : {}),
        },
        claveDeIdempotencia ? { idempotencyKey: claveDeIdempotencia } : {},
      );
      if (error) {
        const estado = error.statusCode ? ` (${error.statusCode})` : '';
        throw new ErrorDeEnvio(
          `Resend respondió ${error.name}${estado}: ${error.message}`,
          REINTENTABLES.has(error.name),
        );
      }
      return { idProveedor: data.id };
    },
  };
}
