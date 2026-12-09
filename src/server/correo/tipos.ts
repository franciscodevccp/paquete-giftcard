/**
 * Tipos del correo (docs/07-arquitectura-y-stack.md, «Servicios externos»): la interfaz que cumplen
 * sus adaptadores (Resend, consola y memoria).
 */

export type MensajeDeCorreo = {
  para: string;
  asunto: string;
  /** Versión en texto: va siempre, para los lectores que no muestran HTML. */
  texto: string;
  /** Versión HTML, de las plantillas propias (src/server/correo/html.ts). */
  html?: string;
};

export type OpcionesDeEnvio = {
  /**
   * Clave que evita un envío doble: si un reintento repite la misma clave, el proveedor no vuelve a
   * enviar el correo. La bandeja de salida usa el identificador del correo.
   */
  claveDeIdempotencia?: string;
};

export type ResultadoDeEnvio = {
  /** Identificador del correo en el proveedor, si el proveedor da uno. */
  idProveedor: string | null;
};

export type Correo = {
  /** Envía el correo, o lanza `ErrorDeEnvio` si no se pudo. */
  enviar(mensaje: MensajeDeCorreo, opciones?: OpcionesDeEnvio): Promise<ResultadoDeEnvio>;
};

/**
 * El correo no se pudo enviar. `reintentable` dice si vale la pena volver a intentarlo (un límite de
 * envíos o una falla pasajera del proveedor), o si el error no se resuelve solo (una dirección o una
 * configuración inválidas). El mensaje no lleva secretos: lo ve la administración en la bandeja.
 */
export class ErrorDeEnvio extends Error {
  readonly reintentable: boolean;

  constructor(mensaje: string, reintentable: boolean) {
    super(mensaje);
    this.name = 'ErrorDeEnvio';
    this.reintentable = reintentable;
  }
}
