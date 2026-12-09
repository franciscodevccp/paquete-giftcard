import { horaDeChileComoUtc } from '@/lib/fechas';
import type { ErrorDeRespuesta, ResultadoDeAccion, TipoDeError } from '@/server/errores';

/**
 * Respuestas de las rutas de src/app/api/: exportaciones, plantillas y documentos, que se
 * descargan, se ven en la página o se cargan.
 */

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

/**
 * `Content-Disposition` con el nombre del archivo (RFC 6266): en ASCII y entre comillas, para los
 * navegadores antiguos, y completo en UTF-8, para un nombre con tildes o eñes.
 */
export function disposicion(tipo: 'attachment' | 'inline', nombre: string): string {
  // Las tildes se quitan; lo demás fuera de ASCII, las comillas y la barra invertida pasan a «_».
  const ascii = nombre
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\x20-\x7e]|["\\]/g, '_');
  const utf8 = encodeURIComponent(nombre).replace(
    /['()*]/g,
    (caracter) => `%${caracter.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${tipo}; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

/** Un archivo como descarga, con su tipo. */
export function descargaDeArchivo(
  archivo: Uint8Array<ArrayBuffer>,
  nombre: string,
  mime: string,
): Response {
  return new Response(archivo, {
    headers: {
      'Content-Type': mime,
      'Content-Disposition': disposicion('attachment', nombre),
      ...SIN_CACHE,
    },
  });
}

/**
 * Vista previa de un documento (RN-103): el archivo se muestra en el navegador en lugar de
 * descargarse. Solo una página de la plataforma puede mostrarlo dentro de la suya
 * (`frame-ancestors 'self'`).
 */
export function vistaPreviaDeArchivo(
  archivo: Uint8Array<ArrayBuffer>,
  nombre: string,
  mime: string,
): Response {
  return new Response(archivo, {
    headers: {
      'Content-Type': mime,
      'Content-Disposition': disposicion('inline', nombre),
      'Content-Security-Policy': "frame-ancestors 'self'",
      ...SIN_CACHE,
    },
  });
}

/**
 * El resultado de una acción en JSON, para una ruta que llama una pantalla, como la carga de
 * documentos: con el estado HTTP de su error, su mensaje y su código de referencia.
 */
export function resultadoEnJson<S>(
  resultado: ResultadoDeAccion<S>,
  { exito = 200, error }: { exito?: number; error?: number } = {},
): Response {
  return Response.json(resultado, {
    status: resultado.ok ? exito : (error ?? ESTADO_DEL_ERROR[resultado.error.tipo]),
    headers: SIN_CACHE,
  });
}
