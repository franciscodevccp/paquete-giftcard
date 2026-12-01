import { Inbox, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';

type Propiedades = {
  titulo: string;
  /** Por qué no hay datos y qué puede hacer la persona. */
  descripcion: string;
  icono?: LucideIcon;
  /** Acción para salir del estado vacío, por ejemplo «Registrar tarjeta». */
  children?: ReactNode;
};

/** Estado vacío de un listado o una sección (docs/06-modulos-y-pantallas.md, regla 3). */
export function EstadoVacio({ titulo, descripcion, icono: Icono = Inbox, children }: Propiedades) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icono aria-hidden />
        </EmptyMedia>
        <EmptyTitle>{titulo}</EmptyTitle>
        <EmptyDescription>{descripcion}</EmptyDescription>
      </EmptyHeader>
      {children && <EmptyContent>{children}</EmptyContent>}
    </Empty>
  );
}
