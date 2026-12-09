/**
 * Plantillas HTML propias de los correos (O.14; docs/07-arquitectura-y-stack.md, «Servicios
 * externos»). Un diseño simple, con tablas y estilos en línea, que los lectores de correo muestran
 * igual, y su versión en texto, que va en el mismo mensaje.
 *
 * Todo texto variable pasa por `escaparHtml`: un dato nunca se interpreta como HTML. Los enlaces son
 * siempre direcciones `https://` o `http://` completas, de la propia plataforma.
 */

/** Un bloque del cuerpo del correo. */
export type BloqueDeCorreo =
  | { tipo: 'parrafo'; texto: string }
  | { tipo: 'datos'; filas: readonly { etiqueta: string; valor: string }[] }
  | { tipo: 'boton'; texto: string; enlace: string }
  | {
      tipo: 'lista';
      elementos: readonly { titulo: string; detalle: string; enlace: string }[];
    };

export type ContenidoDeCorreo = {
  /** Nombre de la plataforma, en el encabezado. */
  plataforma: string;
  /** Título del cuerpo. */
  titulo: string;
  bloques: readonly BloqueDeCorreo[];
  /** Líneas del pie: por qué llega el correo y cómo dejar de recibirlo. */
  pie: readonly string[];
};

const FUENTE = 'font-family:Arial,Helvetica,sans-serif;';

/** Escapa un texto para ponerlo dentro de HTML, también dentro de un atributo. */
export function escaparHtml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Un enlace del correo: solo direcciones web completas. Cualquier otra cosa es un error del código. */
function enlaceSeguro(enlace: string): string {
  const url = new URL(enlace);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`Enlace de correo no permitido: ${url.protocol}`);
  }
  return url.toString();
}

function bloqueEnHtml(bloque: BloqueDeCorreo): string {
  switch (bloque.tipo) {
    case 'parrafo':
      return `<p style="margin:0 0 16px;">${escaparHtml(bloque.texto)}</p>`;
    case 'datos':
      return [
        '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse;">',
        ...bloque.filas.map(
          ({ etiqueta, valor }) =>
            `<tr><td style="padding:4px 16px 4px 0;color:#52525b;vertical-align:top;white-space:nowrap;">${escaparHtml(etiqueta)}</td><td style="padding:4px 0;vertical-align:top;">${escaparHtml(valor)}</td></tr>`,
        ),
        '</table>',
      ].join('');
    case 'boton':
      return `<p style="margin:24px 0;"><a href="${escaparHtml(enlaceSeguro(bloque.enlace))}" style="display:inline-block;padding:12px 20px;background:#18181b;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;">${escaparHtml(bloque.texto)}</a></p>`;
    case 'lista':
      return [
        '<ul style="margin:0 0 16px;padding:0 0 0 20px;">',
        ...bloque.elementos.map(
          ({ titulo, detalle, enlace }) =>
            `<li style="margin:0 0 12px;"><a href="${escaparHtml(enlaceSeguro(enlace))}" style="color:#1d4ed8;font-weight:bold;">${escaparHtml(titulo)}</a><br>${escaparHtml(detalle)}</li>`,
        ),
        '</ul>',
      ].join('');
  }
}

/** El correo en HTML, con el encabezado de la plataforma y su pie. */
export function correoEnHtml(contenido: ContenidoDeCorreo): string {
  return [
    '<!DOCTYPE html>',
    '<html lang="es-CL">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escaparHtml(contenido.titulo)}</title></head>`,
    '<body style="margin:0;padding:0;background:#f4f4f5;">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;">',
    '<tr><td align="center" style="padding:24px 12px;">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;">',
    `<tr><td style="padding:16px 24px;border-bottom:1px solid #e4e4e7;${FUENTE}font-size:14px;font-weight:bold;color:#3f3f46;">${escaparHtml(contenido.plataforma)}</td></tr>`,
    `<tr><td style="padding:24px;${FUENTE}font-size:16px;line-height:1.5;color:#18181b;">`,
    `<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${escaparHtml(contenido.titulo)}</h1>`,
    ...contenido.bloques.map(bloqueEnHtml),
    '</td></tr>',
    `<tr><td style="padding:16px 24px;border-top:1px solid #e4e4e7;${FUENTE}font-size:12px;line-height:1.5;color:#71717a;">`,
    contenido.pie.map(escaparHtml).join('<br>'),
    '</td></tr>',
    '</table>',
    '</td></tr>',
    '</table>',
    '</body>',
    '</html>',
  ].join('\n');
}

function bloqueEnTexto(bloque: BloqueDeCorreo): string {
  switch (bloque.tipo) {
    case 'parrafo':
      return bloque.texto;
    case 'datos':
      return bloque.filas.map(({ etiqueta, valor }) => `${etiqueta}: ${valor}`).join('\n');
    case 'boton':
      return `${bloque.texto}: ${enlaceSeguro(bloque.enlace)}`;
    case 'lista':
      return bloque.elementos
        .map(
          ({ titulo, detalle, enlace }) => `- ${titulo}\n  ${detalle}\n  ${enlaceSeguro(enlace)}`,
        )
        .join('\n\n');
  }
}

/** El mismo correo en texto, para los lectores que no muestran HTML. */
export function correoEnTexto(contenido: ContenidoDeCorreo): string {
  return [
    contenido.titulo,
    '',
    ...contenido.bloques.flatMap((bloque) => [bloqueEnTexto(bloque), '']),
    '--',
    contenido.plataforma,
    ...contenido.pie,
  ].join('\n');
}
