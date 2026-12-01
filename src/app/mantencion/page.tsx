import { Wrench } from 'lucide-react';
import type { Metadata } from 'next';

import { PaginaDeEstado } from '@/components/estructura/pagina-de-estado';

export const metadata: Metadata = { title: 'Mantención' };

/**
 * Mantención en curso (docs/06-modulos-y-pantallas.md, «Pantallas de estado»). La hora estimada de
 * término sale del aviso de mantención vigente, que se conecta en la tarea T10.3.
 */
export default function Mantencion() {
  return (
    <main className="flex min-h-svh items-center justify-center">
      <PaginaDeEstado icono={Wrench} titulo="La plataforma está en mantención">
        <p>Estamos realizando una mantención programada. Vuelva a ingresar más tarde.</p>
      </PaginaDeEstado>
    </main>
  );
}
