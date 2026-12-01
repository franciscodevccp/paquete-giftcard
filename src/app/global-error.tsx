'use client';

import { ContenidoDeError } from '@/components/estructura/contenido-de-error';

import './globals.css';

/**
 * Error en el layout raíz. Reemplaza al layout, así que trae su propio <html>, <body> y estilos
 * (docs de Next.js 16, `global-error`).
 */
export default function ErrorGlobal({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="es-CL">
      <body className="min-h-svh antialiased">
        <title>Error · Plataforma de gestión de tarjetas Gift Card</title>
        <main>
          <ContenidoDeError error={error} retry={retry} />
        </main>
      </body>
    </html>
  );
}
