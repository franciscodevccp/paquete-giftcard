import { SearchX } from 'lucide-react';
import Link from 'next/link';

import { PaginaDeEstado } from '@/components/estructura/pagina-de-estado';
import { Button } from '@/components/ui/button';

/**
 * Registro inexistente o fuera de alcance (docs/06-modulos-y-pantallas.md, «Pantallas de estado»).
 * Las consultas responden «no encontrado» también cuando el registro existe pero está fuera del
 * alcance del usuario, para no revelar que existe.
 */
export default function NoEncontrado() {
  return (
    <PaginaDeEstado
      icono={SearchX}
      titulo="No encontramos lo que busca"
      acciones={
        <Button asChild variant="outline">
          <Link href="/inicio">Ir a Inicio</Link>
        </Button>
      }
    >
      <p>Revise la dirección o vuelva al inicio para seguir desde el menú.</p>
    </PaginaDeEstado>
  );
}
