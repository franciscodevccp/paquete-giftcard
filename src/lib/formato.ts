/**
 * Formato común de montos y fechas (docs/06-modulos-y-pantallas.md y CLAUDE.md, regla 10).
 *
 * Montos: enteros en pesos chilenos, «$1.234.567». Fechas: «dd-mm-aaaa», en hora de Chile. Las
 * fechas se guardan en UTC y se muestran en `America/Santiago`, que cambia de horario en el año.
 */

export const ZONA_HORARIA = 'America/Santiago';

const montos = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
});
const enteros = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });

const fechaEnChile = new Intl.DateTimeFormat('es-CL', {
  timeZone: ZONA_HORARIA,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const horaEnChile = new Intl.DateTimeFormat('es-CL', {
  timeZone: ZONA_HORARIA,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const fechaDeCalendario = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'UTC',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** Monto en pesos: «$1.234.567». Un monto negativo se muestra «-$5.000». */
export function formatearMonto(pesos: number): string {
  if (!Number.isSafeInteger(pesos)) {
    throw new Error('Los montos son enteros en pesos chilenos.');
  }
  return pesos < 0 ? `-${montos.format(-pesos)}` : montos.format(pesos);
}

/** Cantidad con separador de miles: «1.234». */
export function formatearEntero(cantidad: number): string {
  return enteros.format(cantidad);
}

/** Fecha de un instante, en hora de Chile: «dd-mm-aaaa». */
export function formatearFecha(instante: Date): string {
  return fechaEnChile.format(instante);
}

/** Fecha y hora de un instante, en hora de Chile: «dd-mm-aaaa hh:mm». */
export function formatearFechaHora(instante: Date): string {
  return `${fechaEnChile.format(instante)} ${horaEnChile.format(instante)}`;
}

/**
 * Fecha sin hora («dd-mm-aaaa»), como la de adquisición o la de vencimiento (`@db.Date`). Prisma la
 * entrega a medianoche UTC; mostrarla en hora de Chile la correría al día anterior.
 */
export function formatearFechaCalendario(dia: Date): string {
  return fechaDeCalendario.format(dia);
}
