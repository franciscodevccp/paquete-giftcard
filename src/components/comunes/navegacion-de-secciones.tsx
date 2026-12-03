import Link from 'next/link';

import { cn } from '@/lib/utils';

export type Seccion = { titulo: string; href: string };

/**
 * Pestañas que llevan a las secciones de una pantalla, cada una en su propia ruta: «Ficha» e
 * «Historial» de un registro (docs/06-modulos-y-pantallas.md, regla 8), o la bitácora y el registro
 * de accesos. La sección actual queda marcada también para los lectores de pantalla.
 */
export function NavegacionDeSecciones({
  etiqueta,
  secciones,
  actual,
}: {
  etiqueta: string;
  secciones: readonly Seccion[];
  /** Ruta de la sección que se está viendo. */
  actual: string;
}) {
  return (
    <nav aria-label={etiqueta} className="border-b">
      <ul className="-mb-px flex flex-wrap gap-1">
        {secciones.map((seccion) => {
          const esActual = seccion.href === actual;
          return (
            <li key={seccion.href}>
              <Link
                href={seccion.href}
                aria-current={esActual ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap md:min-h-9',
                  esActual
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:border-muted-foreground/40 hover:text-foreground',
                )}
              >
                {seccion.titulo}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Secciones de la ficha de un registro: sus datos y su historial. Una página que no es la ficha de un
 * registro, como las transiciones de la tarjeta, nombra la primera pestaña a su manera.
 */
export function seccionesDeFicha(ruta: string, tituloDeLaFicha = 'Ficha'): Seccion[] {
  return [
    { titulo: tituloDeLaFicha, href: ruta },
    { titulo: 'Historial', href: `${ruta}/historial` },
  ];
}
