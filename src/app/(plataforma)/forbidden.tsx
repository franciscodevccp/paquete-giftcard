import { ShieldX } from 'lucide-react';
import Link from 'next/link';

import { PaginaDeEstado } from '@/components/estructura/pagina-de-estado';
import { Button } from '@/components/ui/button';

/**
 * Página de estado «Sin permiso» (B.2; docs/06-modulos-y-pantallas.md, «Pantallas de estado»). La
 * muestra `forbidden()` cuando el usuario entra a una pantalla sin su permiso, aunque escriba la
 * dirección a mano: responde 403 en la misma dirección, con el menú a la vista.
 */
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
