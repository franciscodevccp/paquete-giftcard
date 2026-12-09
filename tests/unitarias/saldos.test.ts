import { describe, expect, it } from 'vitest';

import { impedimentoParaEnviar } from '@/lib/rendiciones';
import {
  mensajeDeSaldoInsuficiente,
  saldoDisponible,
  saldoNoUtilizado,
  saldoPendienteDeDevolucion,
  saldoPorRecuperar,
  saldoPorReintegrar,
  saldoQueAdmite,
  type TotalesDeLaTarjeta,
} from '@/lib/saldos';

/**
 * El ejemplo de docs/05-reglas-de-negocio.md, sección 5: tarjeta de $50.000, gastos de $18.990,
 * $12.500 y $9.990, y en la rendición final el revisor rechaza el de $9.990.
 */
const GASTOS = [18_990, 12_500, 9_990];
const RECHAZADO = 9_990;
const TOTAL_GASTADO = GASTOS.reduce((suma, monto) => suma + monto, 0);

const RESUELTA: TotalesDeLaTarjeta = {
  montoInicial: 50_000,
  totalGastado: TOTAL_GASTADO,
  totalAceptado: TOTAL_GASTADO - RECHAZADO,
  totalRechazado: RECHAZADO,
};

describe('E.8 F.1 saldos de la tarjeta (RN-69 a RN-74)', () => {
  it('E.8 F.1 RN-69 a RN-74 ejemplo numérico de docs/05: saldo, reintegro, devolución y recuperación', () => {
    expect(TOTAL_GASTADO).toBe(41_480);
    // Los tres gastos dejan $8.520 disponibles.
    expect(saldoDisponible({ montoInicial: 50_000, totalGastado: TOTAL_GASTADO })).toBe(8_520);

    // La rendición final se resuelve con el gasto de $9.990 rechazado: el saldo no utilizado se
    // vuelve exigible (RN-67, RN-75).
    expect(RESUELTA.totalAceptado).toBe(31_490);
    expect(saldoNoUtilizado(RESUELTA)).toBe(8_520);
    expect(saldoPorReintegrar(RESUELTA, true)).toBe(8_520);
    expect(saldoPendienteDeDevolucion(RESUELTA)).toBe(9_990);
    expect(saldoPorRecuperar(RESUELTA, true)).toBe(18_510);

    // Reintegro de $8.520 y devolución de fondos de $9.990: el saldo por recuperar queda en cero.
    const conReintegro = { ...RESUELTA, totalReintegrado: 8_520 };
    expect(saldoDisponible(conReintegro)).toBe(0);
    expect(saldoPorReintegrar(conReintegro, true)).toBe(0);
    expect(saldoPorRecuperar(conReintegro, true)).toBe(9_990);
    const conDevolucion = { ...conReintegro, totalDevuelto: 9_990 };
    expect(saldoPendienteDeDevolucion(conDevolucion)).toBe(0);
    expect(saldoPorRecuperar(conDevolucion, true)).toBe(0);
  });

  it('F.1 RN-72 RN-75 el saldo no utilizado se reintegra solo cuando es exigible', () => {
    expect(saldoPorReintegrar(RESUELTA, false)).toBe(0);
    expect(saldoPorRecuperar(RESUELTA, false)).toBe(9_990);
  });

  it('E.8 RN-69 el saldo descuenta lo traspasado a una reemisión y los reintegros', () => {
    expect(
      saldoDisponible({
        montoInicial: 50_000,
        montoTraspasadoReemision: 20_000,
        totalGastado: 10_000,
        totalReintegrado: 5_000,
      }),
    ).toBe(15_000);
  });

  it('E.8 RN-37 al editar un gasto, su monto anterior vuelve al saldo que admite', () => {
    expect(saldoQueAdmite(2_000)).toBe(2_000);
    expect(saldoQueAdmite(2_000, 10_000)).toBe(12_000);
    expect(mensajeDeSaldoInsuficiente(8_520)).toBe(
      'El monto supera el saldo disponible de la tarjeta, $8.520.',
    );
  });
});

describe('E.8 RN-43 lo que impide enviar una rendición', () => {
  const base = { folio: 'REN-2026-000001', exigeRespaldoPorGasto: true };

  it('E.8 RN-43 una rendición sin gastos no se envía', () => {
    expect(impedimentoParaEnviar({ ...base, gastos: 0, gastosSinRespaldo: 0 })).toBe(
      'La rendición REN-2026-000001 no tiene gastos: agregue al menos uno antes de enviarla.',
    );
  });

  it('E.8 RN-43 con el parámetro encendido, cada gasto necesita un respaldo', () => {
    expect(impedimentoParaEnviar({ ...base, gastos: 3, gastosSinRespaldo: 1 })).toBe(
      '1 gasto no tiene respaldo: adjunte al menos uno a cada gasto antes de enviar la rendición REN-2026-000001.',
    );
    expect(impedimentoParaEnviar({ ...base, gastos: 3, gastosSinRespaldo: 2 })).toBe(
      '2 gastos no tienen respaldo: adjunte al menos uno a cada gasto antes de enviar la rendición REN-2026-000001.',
    );
    expect(impedimentoParaEnviar({ ...base, gastos: 3, gastosSinRespaldo: 0 })).toBeNull();
  });

  it('E.8 RN-43 con el parámetro apagado, se envía sin respaldos', () => {
    expect(
      impedimentoParaEnviar({
        ...base,
        exigeRespaldoPorGasto: false,
        gastos: 2,
        gastosSinRespaldo: 2,
      }),
    ).toBeNull();
  });
});
