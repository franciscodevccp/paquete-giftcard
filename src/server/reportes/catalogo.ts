import type { Reporte } from './definicion';
import { REPORTE_DE_TARJETAS_ADQUIRIDAS } from './tarjetas-adquiridas';
import { REPORTE_DE_TARJETAS_ASIGNADAS } from './tarjetas-asignadas';
import { REPORTE_DE_TARJETAS_DISPONIBLES } from './tarjetas-disponibles';

/**
 * Los reportes de la plataforma, en el orden del índice `/reportes` (docs/06-modulos-y-pantallas.md,
 * «10. Reportes»). Cada uno tiene su definición en esta carpeta; para agregar uno basta con su
 * definición y su lugar en esta lista: la dirección `/reportes/<clave>`, la pantalla, los
 * parámetros, los totales y el alcance los pone el motor. H.4 a H.11 llegan con las rendiciones,
 * los gastos y los saldos (fases 4 a 6).
 */
export const REPORTES: readonly Reporte[] = [
  REPORTE_DE_TARJETAS_ADQUIRIDAS,
  REPORTE_DE_TARJETAS_DISPONIBLES,
  REPORTE_DE_TARJETAS_ASIGNADAS,
];

/** El reporte de una dirección `/reportes/<clave>`, o null si no existe. */
export function buscarReporte(clave: string): Reporte | null {
  return REPORTES.find((reporte) => reporte.clave === clave) ?? null;
}
