import type { NextConfig } from 'next';

/**
 * Cabeceras de seguridad de todas las respuestas (docs/08-seguridad.md, sección 8). La política de
 * contenido, que lleva un nonce por petición, la agrega src/proxy.ts.
 */
const cabecerasDeSeguridad = [
  // HTTPS obligatorio durante un año (B.6). El navegador la ignora si la respuesta llega por HTTP.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // La cámara, solo para la propia plataforma (captura de boletas con el teléfono).
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=()' },
];

const nextConfig: NextConfig = {
  // Salida autónoma para la imagen de Docker (docs/07-arquitectura-y-stack.md, «Despliegue»).
  output: 'standalone',
  // Sin la cabecera X-Powered-By, que anuncia el framework.
  poweredByHeader: false,
  // pdfmake lee sus fuentes y sus módulos de Node.js en tiempo de ejecución: no se empaqueta
  // (docs/07-arquitectura-y-stack.md, «Trampas conocidas»). La biblioteca de Google Cloud Storage
  // tampoco: se carga desde la salida autónoma solo con ALMACEN_PROVEEDOR=gcs. sharp ya está en la
  // lista de Next.js.
  serverExternalPackages: ['pdfmake', '@google-cloud/storage'],
  // En desarrollo, Next.js escribe en la consola cada llamada a una acción con sus argumentos, y
  // así la contraseña del ingreso. Ninguna contraseña llega a un registro (docs/08, sección 11).
  logging: { serverFunctions: false },
  // `forbidden()` responde 403 en las pantallas sin permiso (B.2). Sigue siendo experimental en
  // Next.js 16 (docs/07-arquitectura-y-stack.md, «Trampas conocidas»).
  experimental: { authInterrupts: true },
  headers() {
    return Promise.resolve([{ source: '/:path*', headers: cabecerasDeSeguridad }]);
  },
};

export default nextConfig;
