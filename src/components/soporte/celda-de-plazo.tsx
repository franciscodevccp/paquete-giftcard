import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { formatearFechaHora } from '@/lib/formato';
import { INDICADORES_DE_PLAZO, type PlazoDelListado } from '@/lib/niveles-de-servicio';

/**
 * Columna «Plazo» de los listados de tickets (K.10 a K.13): el indicador del plazo que corre y su
 * vencimiento. Un ticket registrado antes de la tabla de niveles no tiene plazos.
 */
export function CeldaDePlazo({ plazo }: { plazo: PlazoDelListado | null }) {
  if (!plazo) return <span className="text-muted-foreground">—</span>;
  const { etiqueta, tono } = INDICADORES_DE_PLAZO[plazo.indicador];
  return (
    <span className="block min-w-36 space-y-1 whitespace-normal">
      <EtiquetaEstado etiqueta={etiqueta} tono={tono} />
      <span className="block text-xs text-muted-foreground">
        {plazo.cual} · {formatearFechaHora(plazo.vence)}
      </span>
    </span>
  );
}
