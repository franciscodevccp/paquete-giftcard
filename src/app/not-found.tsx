import { SearchX } from 'lucide-react';
import Link from 'next/link';

import { PaginaDeEstado } from '@/components/estructura/pagina-de-estado';
import { Button } from '@/components/ui/button';

/**
 * «No encontramos lo que busca» fuera de la estructura de la plataforma. Dentro de ella responde
 * src/app/(plataforma)/not-found.tsx.
 */
export default function NoEncontrado() {
  return (
    <main>
      <PaginaDeEstado
        icono={SearchX}
        titulo="No encontramos lo que busca"
        acciones={
          <Button asChild variant="outline">
            <Link href="/">Volver al inicio</Link>
          </Button>
        }
      >
        <p>Revise la dirección o vuelva al inicio.</p>
      </PaginaDeEstado>
    </main>
  );
}
