import type { Reporte } from './definicion';

/**
 * Los reportes de la plataforma, en el orden del índice `/reportes` (docs/06-modulos-y-pantallas.md,
 * «10. Reportes»). Cada uno tiene su definición en esta carpeta; para agregar uno basta con su
 * definición y su lugar en esta lista: la dirección `/reportes/<clave>`, la pantalla, los
 * parámetros, los totales y el alcance los pone el motor.
 */
export const REPORTES: readonly Reporte[] = [];

/** El reporte de una dirección `/reportes/<clave>`, o null si no existe. */
export function buscarReporte(clave: string): Reporte | null {
  return REPORTES.find((reporte) => reporte.clave === clave) ?? null;
}
