import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export const TONOS_DE_ESTADO = [
  'neutro',
  'informacion',
  'exito',
  'advertencia',
  'peligro',
] as const;
export type TonoDeEstado = (typeof TONOS_DE_ESTADO)[number];

// Texto oscuro sobre fondo claro del mismo color: contraste suficiente para leerlo.
const ESTILOS: Record<TonoDeEstado, string> = {
  neutro: 'border-slate-300 bg-slate-100 text-slate-800',
  informacion: 'border-sky-300 bg-sky-50 text-sky-900',
  exito: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  advertencia: 'border-amber-300 bg-amber-50 text-amber-900',
  peligro: 'border-red-300 bg-red-50 text-red-900',
};

type Propiedades = {
  /** Nombre del estado, con las palabras de las bases. */
  etiqueta: string;
  tono?: TonoDeEstado;
  className?: string;
};

/**
 * Estado de un registro: siempre texto y color, nunca solo color (docs/06-modulos-y-pantallas.md,
 * regla 5). La etiqueta y el color de cada estado se configuran en la tarea T1.7.
 */
export function EtiquetaEstado({ etiqueta, tono = 'neutro', className }: Propiedades) {
  return (
    <Badge variant="outline" className={cn(ESTILOS[tono], className)} data-tono={tono}>
      {etiqueta}
    </Badge>
  );
}
