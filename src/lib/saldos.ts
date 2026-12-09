import { formatearMonto } from './formato';

/**
 * Saldos de una tarjeta (F.1; RN-69 a RN-75 en docs/05-reglas-de-negocio.md, sección 5). Funciones
 * puras sobre los totales que guarda la tarjeta, sin leer la base: las usan los servicios, las
 * consultas y las pantallas, para que todas digan la misma cifra.
 */

/** Los totales de la tarjeta, en pesos (docs/04, «Tarjeta»). */
export type TotalesDeLaTarjeta = {
  /** M: monto asignado. */
  montoInicial: number;
  /** T: lo traspasado a una reemisión (T6.3). */
  montoTraspasadoReemision?: number;
  /** G: los gastos vigentes, todos menos los anulados, también los rechazados. */
  totalGastado: number;
  /** A: los gastos aceptados. */
  totalAceptado?: number;
  /** R: los gastos rechazados. */
  totalRechazado?: number;
  /** RI: los reintegros del saldo no utilizado (T6.2). */
  totalReintegrado?: number;
  /** DV: las devoluciones de gastos rechazados (T6.2). */
  totalDevuelto?: number;
};

/** RN-69: lo que todavía se puede gastar, M − T − G − RI. */
export function saldoDisponible(totales: TotalesDeLaTarjeta): number {
  return (
    totales.montoInicial -
    (totales.montoTraspasadoReemision ?? 0) -
    totales.totalGastado -
    (totales.totalReintegrado ?? 0)
  );
}

/** RN-70: lo asignado que no se gastó, igual al saldo disponible. */
export function saldoNoUtilizado(totales: TotalesDeLaTarjeta): number {
  return saldoDisponible(totales);
}

/**
 * RN-72: lo que debe volver a la institución por no haberse gastado. Es el saldo no utilizado si es
 * exigible (RN-75: desde que se resuelve la rendición final, desde que la tarjeta vence o desde que
 * se anula su asignación después de la entrega), y cero si no. La exigibilidad la guarda T6.1.
 */
export function saldoPorReintegrar(totales: TotalesDeLaTarjeta, exigible: boolean): number {
  return exigible ? Math.max(saldoNoUtilizado(totales), 0) : 0;
}

/** RN-73: lo rechazado que todavía no se devuelve, R − DV. */
export function saldoPendienteDeDevolucion(totales: TotalesDeLaTarjeta): number {
  return Math.max((totales.totalRechazado ?? 0) - (totales.totalDevuelto ?? 0), 0);
}

/** RN-74: el total por recuperar de la tarjeta, la suma de RN-72 y RN-73. */
export function saldoPorRecuperar(totales: TotalesDeLaTarjeta, exigible: boolean): number {
  return saldoPorReintegrar(totales, exigible) + saldoPendienteDeDevolucion(totales);
}

/** RN-37: el mensaje junto al monto de un gasto que supera el saldo que admite. */
export function mensajeDeSaldoInsuficiente(saldo: number): string {
  return `El monto supera el saldo disponible de la tarjeta, ${formatearMonto(saldo)}.`;
}

/**
 * RN-37: el saldo que admite un gasto. Al editarlo, su monto anterior vuelve al saldo: un gasto de
 * $10.000 en una tarjeta con saldo $2.000 puede subir hasta $12.000.
 */
export function saldoQueAdmite(saldo: number, montoAnterior = 0): number {
  return saldo + montoAnterior;
}
