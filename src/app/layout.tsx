import type { Metadata } from 'next';
import { connection } from 'next/server';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import type { ReactNode } from 'react';

import { Toaster } from '@/components/ui/sonner';

import './globals.css';

const NOMBRE = 'Plataforma de gestión de tarjetas Gift Card';

export const metadata: Metadata = {
  title: { default: NOMBRE, template: `%s · ${NOMBRE}` },
  description:
    'Registro, asignación, rendición de gastos, revisión, saldos, reportes y auditoría de las tarjetas Gift Card.',
};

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
