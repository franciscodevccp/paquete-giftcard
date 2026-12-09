import { mensajeDeSaldoInsuficiente, saldoDisponible, saldoQueAdmite } from '@/lib/saldos';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import { ErrorDeValidacion } from '@/server/errores';

/**
 * Totales y saldo disponible de una tarjeta (E.8, F.1; RN-37, RN-69 y la regla de recálculo de
 * docs/04-modelo-de-datos.md, «Tarjeta»). Los totales de los gastos se guardan en la tarjeta y se
 * recalculan desde sus gastos en la transacción de cada cambio: nunca se suman ni se restan a mano.
 *
 * Orden de los bloqueos: la fila de la tarjeta se toma antes que la de su rendición, como al anular
 * la tarjeta o su asignación, para que dos operaciones a la vez no se esperen una a la otra.
 */

/** El saldo de la tarjeta, leído con su fila tomada. */
export type SaldoDeLaTarjeta = {
  identificador: string;
  montoInicial: number;
  totalGastado: number;
  saldoDisponible: number;
};

/** Los totales de los gastos de la tarjeta, como los guarda la tarjeta. */
export type TotalesDeLosGastos = {
  totalGastado: number;
  totalEnRevision: number;
  totalAceptado: number;
  totalRechazado: number;
};

/**
 * Toma la fila de la tarjeta sin cambiar sus datos ni su versión: un gasto que se agrega, se edita o
 * se quita en otra transacción espera a que esta termine, y lo que se lea después ya lo incluye.
 */
export async function tomarFilaDeLaTarjeta(
  tx: ClienteDeTransaccion,
  tarjetaId: string,
): Promise<void> {
  const { count } = await tx.tarjeta.updateMany({
    where: { id: tarjetaId },
    data: { totalGastado: { increment: 0 } },
  });
  if (count === 0) throw new Error(`Tarjeta ${tarjetaId} inexistente`);
}

/** Toma la fila de la tarjeta y lee su saldo disponible (RN-69), que no cambia hasta confirmar. */
export async function tomarSaldoDeLaTarjeta(
  tx: ClienteDeTransaccion,
  tarjetaId: string,
): Promise<SaldoDeLaTarjeta> {
  await tomarFilaDeLaTarjeta(tx, tarjetaId);
  const tarjeta = await tx.tarjeta.findUniqueOrThrow({
    where: { id: tarjetaId },
    select: { identificador: true, montoInicial: true, totalGastado: true },
  });
  return { ...tarjeta, saldoDisponible: saldoDisponible(tarjeta) };
}

/**
 * RN-37: rechaza un monto que supera el saldo que admite el gasto, con el saldo en el mensaje. Al
 * editar, el saldo suma el monto anterior del gasto.
 */
export function exigirMontoDentroDelSaldo(
  monto: number,
  saldo: SaldoDeLaTarjeta,
  montoAnterior = 0,
): void {
  const admite = saldoQueAdmite(saldo.saldoDisponible, montoAnterior);
  if (monto > admite) {
    throw new ErrorDeValidacion({ monto: [mensajeDeSaldoInsuficiente(admite)] });
  }
}

/**
 * Recalcula los totales de los gastos de la tarjeta desde sus gastos y los guarda (regla de
 * recálculo). Los gastos vigentes son todos menos los anulados. Va en la transacción que cambió los
 * gastos, después del cambio; la base rechaza un total que deje el saldo disponible bajo cero.
 */
export async function recalcularTotalesTarjeta(
  tx: ClienteDeTransaccion,
  tarjetaId: string,
): Promise<TotalesDeLosGastos> {
  await tomarFilaDeLaTarjeta(tx, tarjetaId);
  const grupos = await tx.gasto.groupBy({
    by: ['estado'],
    where: { tarjetaId, estado: { not: 'ANULADO' } },
    _sum: { monto: true },
  });
  const suma = (estado: string) => grupos.find((grupo) => grupo.estado === estado)?._sum.monto ?? 0;
  const totales: TotalesDeLosGastos = {
    totalGastado: grupos.reduce((total, grupo) => total + (grupo._sum.monto ?? 0), 0),
    totalEnRevision: suma('EN_REVISION'),
    totalAceptado: suma('ACEPTADO'),
    totalRechazado: suma('RECHAZADO'),
  };
  await tx.tarjeta.update({ where: { id: tarjetaId }, data: totales });
  return totales;
}
