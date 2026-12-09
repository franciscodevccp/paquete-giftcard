import type { ErrorDeRespuesta, TipoDeError } from '@/server/errores';
import { horaDeChileComoUtc } from '@/lib/fechas';

/** Respuestas de las rutas de descarga: exportaciones, plantillas y documentos (src/app/api/). */

const ESTADO_DEL_ERROR: Record<TipoDeError, number> = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  NO_ENCONTRADO: 404,
  VALIDACION: 400,
  REGLA_DE_NEGOCIO: 422,
  CONFLICTO: 409,
  LIMITE_EXCEDIDO: 429,
  ERROR_INTERNO: 500,
};

const SIN_CACHE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

/** Una exportación rechazada: el mensaje para el usuario y su código de referencia, en texto. */
export function respuestaDeRechazo(error: ErrorDeRespuesta): Response {
  return new Response(`${error.mensaje}\nCódigo de referencia: ${error.codigo}\n`, {
    status: ESTADO_DEL_ERROR[error.tipo],
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SIN_CACHE },
  });
}

/**
 * Una exportación pedida desde otro sitio se rechaza: el navegador la marca con `Sec-Fetch-Site`.
 * Se aceptan las del mismo origen y las que la persona escribe o guarda en favoritos (`none`).
 */
export function pedidaDesdeOtroSitio(peticion: Request): boolean {
  const sitio = peticion.headers.get('sec-fetch-site');
  return sitio !== null && sitio !== 'same-origin' && sitio !== 'none';
}

export function respuestaDeOtroSitio(que = 'La exportación'): Response {
  return new Response(`${que} solo se pide desde la plataforma.\n`, {
    status: 403,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SIN_CACHE },
  });
}

/**
 * Nombre del archivo con la fecha y hora de Chile: `bitacora-2026-12-02-1530.xlsx`, o con otra
 * extensión, como `pdf`.
 */
export function nombreDeArchivo(base: string, instante: Date, extension = 'xlsx'): string {
  const marca = horaDeChileComoUtc(instante)
    .toISOString()
    .slice(0, 16)
    .replace('T', '-')
    .replace(':', '');
  return `${base}-${marca}.${extension}`;
}

export const MIME_DE_EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** El archivo de Excel, como descarga. */
export function descargaDeExcel(archivo: Uint8Array<ArrayBuffer>, nombre: string): Response {
  return descargaDeArchivo(archivo, nombre, MIME_DE_EXCEL);
}

/** Un archivo como descarga, con su tipo. El nombre va solo en ASCII, sin comillas. */
export function descargaDeArchivo(
  archivo: Uint8Array<ArrayBuffer>,
  nombre: string,
  mime: string,
): Response {
  return new Response(archivo, {
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `attachment; filename="${nombre}"`,
      ...SIN_CACHE,
    },
  });
}
