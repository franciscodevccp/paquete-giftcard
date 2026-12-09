import type { Metadata } from 'next';
import { connection } from 'next/server';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import type { ReactNode } from 'react';

import { Toaster } from '@/components/ui/sonner';
import { robotsDeLaPagina } from '@/lib/demo';
import { entorno } from '@/server/entorno';

import './globals.css';

const NOMBRE = 'Plataforma de gestión de tarjetas Gift Card';

/**
 * Metadatos comunes. En la DEMO, cada página pide a los buscadores que no la indexen (T14.2;
 * docs/08-seguridad.md, sección 12). `connection()` va primero: el ambiente se lee al atender la
 * petición, nunca al construir la imagen.
 */
export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return {
    title: { default: NOMBRE, template: `%s · ${NOMBRE}` },
    description:
      'Registro, asignación, rendición de gastos, revisión, saldos, reportes y auditoría de las tarjetas Gift Card.',
    robots: robotsDeLaPagina(entorno().ENTORNO),
  };
}

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // El nonce de la política de contenido es distinto en cada petición, así que ninguna página se
  // genera por adelantado (docs/08-seguridad.md, sección 8).
  await connection();

  return (
    <html lang="es-CL">
      <body className="min-h-svh antialiased">
        {/* Los filtros de los listados viven en la URL (nuqs). */}
        <NuqsAdapter>{children}</NuqsAdapter>
        <Toaster />
      </body>
    </html>
  );
}
