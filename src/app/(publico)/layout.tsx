import type { ReactNode } from 'react';

import { FranjaDeLaDemo } from '@/components/estructura/franja-de-la-demo';
import { FranjaDeMantenciones } from '@/components/soporte/franja-de-mantenciones';

/**
 * Estructura de las pantallas de acceso: en la DEMO, su franja permanente (T14.2), y la franja de
 * los avisos de mantención vigentes (RN-123), que se muestra a todos, también antes de ingresar
 * (T10.3).
 */
export default function EstructuraDeAcceso({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <FranjaDeLaDemo />
      <FranjaDeMantenciones />
      {children}
    </>
  );
}
