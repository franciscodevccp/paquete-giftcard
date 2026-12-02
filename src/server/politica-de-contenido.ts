/**
 * Política de contenido (CSP) de una respuesta, con su nonce (docs/08-seguridad.md, sección 8).
 *
 * Solo se ejecutan los scripts que llevan el nonce de la respuesta y los que ellos cargan
 * (`strict-dynamic`). Los estilos admiten `'unsafe-inline'`: React, Radix y sonner usan estilos en
 * línea que un nonce no cubre. Nadie puede mostrar la plataforma dentro de un marco.
 */
export function politicaDeContenido(nonce: string, desarrollo: boolean): string {
  return [
    "default-src 'self'",
    // En desarrollo, React necesita 'unsafe-eval' para reconstruir las trazas de error (guía de
    // CSP de Next.js 16). En producción no se usa.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${desarrollo ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // En desarrollo se sirve por HTTP: forzar HTTPS rompería los recursos locales.
    ...(desarrollo ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

/** Nonce nuevo para cada respuesta: 128 bits aleatorios en base64. */
export function generarNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString('base64');
}
