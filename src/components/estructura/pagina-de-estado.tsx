import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

type Propiedades = {
  icono: LucideIcon;
  titulo: string;
  children?: ReactNode;
  /** Botones o enlaces para seguir. */
  acciones?: ReactNode;
};

/** Contenido de las páginas de estado: sin permiso, no encontrado, error y mantención. */
export function PaginaDeEstado({ icono: Icono, titulo, children, acciones }: Propiedades) {
  return (
    <section className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-12 text-center md:py-20">
      <Icono className="size-10 text-muted-foreground" aria-hidden />
      <h1 className="text-xl font-semibold text-balance md:text-2xl">{titulo}</h1>
      {children && <div className="flex flex-col gap-2 text-muted-foreground">{children}</div>}
      {acciones && <div className="flex flex-wrap justify-center gap-2">{acciones}</div>}
    </section>
  );
}
