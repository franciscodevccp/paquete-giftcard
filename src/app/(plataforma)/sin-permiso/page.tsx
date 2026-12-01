import { ShieldX } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { PaginaDeEstado } from '@/components/estructura/pagina-de-estado';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Sin permiso' };

/** Página de estado «Sin permiso» (docs/06-modulos-y-pantallas.md, «Pantallas de estado»). */
export default function SinPermiso() {
  return (
    <PaginaDeEstado
      icono={ShieldX}
      titulo="No tiene permiso para esta acción"
      acciones={
        <Button asChild>
          <Link href="/inicio">Ir a Inicio</Link>
        </Button>
      }
    >
      <p>Si necesita este acceso, pídalo a quien administra la plataforma en su unidad.</p>
    </PaginaDeEstado>
  );
}
