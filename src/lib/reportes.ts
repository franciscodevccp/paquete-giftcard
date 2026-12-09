import type { TonoDeEstado } from './estados';
import {
  formatearEntero,
  formatearFechaCalendario,
  formatearFechaHora,
  formatearMonto,
} from './formato';

/**
 * Celdas de los reportes (T9.1; docs/06-modulos-y-pantallas.md, «10. Reportes»). Lo comparten la
 * pantalla y las exportaciones: cada columna dice qué tipo de dato lleva y el formato sale de aquí,
 * con los formateadores comunes de montos y fechas.
 */

/**
 * Tipo del dato de una columna. `dia` es una fecha sin hora (`@db.Date`), como la de adquisición;
 * `fechaHora`, un instante, que se muestra en hora de Chile; `estado`, una etiqueta con su color.
 */
export type TipoDeColumna = 'texto' | 'entero' | 'monto' | 'dia' | 'fechaHora' | 'estado';

/** Un estado con la etiqueta y el color vigentes (/administracion/estados). */
export type EstadoDeCelda = { etiqueta: string; tono: TonoDeEstado };

export type ValorDeCelda = string | number | Date | EstadoDeCelda | null;

/** La celda es un estado, que la pantalla muestra con su etiqueta y su color. */
export function esEstadoDeCelda(valor: ValorDeCelda): valor is EstadoDeCelda {
  return typeof valor === 'object' && valor !== null && !(valor instanceof Date);
}

/** Las columnas de cantidades y montos: se alinean a la derecha y se pueden totalizar. */
export function esColumnaNumerica(tipo: TipoDeColumna): boolean {
  return tipo === 'entero' || tipo === 'monto';
}

/** El texto de una celda, con el formato común de su tipo. Null si la celda no tiene dato. */
export function textoDeCelda(tipo: TipoDeColumna, valor: ValorDeCelda): string | null {
  if (valor === null) return null;
  if (valor instanceof Date) {
    return tipo === 'dia' ? formatearFechaCalendario(valor) : formatearFechaHora(valor);
  }
  if (typeof valor === 'number') {
    return tipo === 'monto' ? formatearMonto(valor) : formatearEntero(valor);
  }
  if (typeof valor === 'string') return valor;
  return valor.etiqueta;
}
