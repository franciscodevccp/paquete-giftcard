import type { ReactNode } from 'react';

import { FranjaDeMantenciones } from '@/components/soporte/franja-de-mantenciones';

/**
 * Estructura de las pantallas de acceso: la franja de los avisos de mantención vigentes (RN-123),
 * que se muestra a todos, también antes de ingresar (T10.3).
 */
export default function EstructuraDeAcceso({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <FranjaDeMantenciones />
      {children}
    </>
  );
}
