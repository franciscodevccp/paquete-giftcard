import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

const ESTILOS = {
  demo: 'bg-amber-100 text-amber-950',
  mantencion: 'bg-sky-100 text-sky-950',
} as const;

/**
 * Franja fija de aviso (docs/06-modulos-y-pantallas.md, regla 10): la leyenda de la DEMO y los
 * avisos de mantención vigentes (T10.3, `FranjaDeMantenciones`).
 */
export function FranjaAviso({
  tipo,
  children,
}: {
  tipo: keyof typeof ESTILOS;
  children: ReactNode;
}) {
  return (
    <div
      className={cn('px-4 py-2 text-center text-sm font-medium', ESTILOS[tipo])}
      data-franja={tipo}
    >
      {children}
    </div>
  );
}
