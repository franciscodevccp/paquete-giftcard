import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Plataforma de gestión de tarjetas Gift Card',
  description:
    'Registro, asignación, rendición de gastos, revisión, saldos, reportes y auditoría de las tarjetas Gift Card.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es-CL">
      <body>{children}</body>
    </html>
  );
}
