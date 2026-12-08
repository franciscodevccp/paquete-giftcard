import type { ReactNode } from 'react';

import { ProveedorDelAsistente } from '@/components/asignaciones/asistente-de-asignacion';

/**
 * Conserva las tarjetas elegidas y los datos escritos mientras la lista cambia de página y el
 * asistente cambia de paso: el diseño no se vuelve a montar al cambiar la URL de la página.
 */
export default function DisenoDeLaAsignacionNueva({ children }: { children: ReactNode }) {
  return <ProveedorDelAsistente>{children}</ProveedorDelAsistente>;
}
