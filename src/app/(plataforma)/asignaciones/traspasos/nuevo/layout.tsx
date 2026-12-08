import type { ReactNode } from 'react';

import { ProveedorDeSeleccionDeTarjetas } from '@/components/asignaciones/seleccion-de-tarjetas';

/**
 * Conserva las tarjetas elegidas mientras la lista cambia de página, de búsqueda o de lote: el
 * diseño no se vuelve a montar al cambiar la URL de la página.
 */
export default function DisenoDelTraspasoNuevo({ children }: { children: ReactNode }) {
  return <ProveedorDeSeleccionDeTarjetas>{children}</ProveedorDeSeleccionDeTarjetas>;
}
