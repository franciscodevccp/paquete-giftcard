import { describe, expect, test } from 'vitest';

import {
  diaEnChile,
  diaSiguiente,
  horaDeChileComoUtc,
  inicioDelDiaDe,
  inicioDelDiaEnChile,
  leerDia,
} from '@/lib/fechas';

/**
 * Días en hora de Chile (src/lib/fechas.ts). En 2026, Chile continental pasa al horario de verano
 * (UTC−3) el domingo 6 de septiembre, cuando la medianoche salta a la 01:00, y vuelve al de invierno
 * (UTC−4) el domingo 5 de abril, cuando la medianoche del domingo vuelve a las 23:00 del sábado.
 */
describe('BASE días en hora de Chile', () => {
  test('BASE el día de Chile de un instante cambia a la medianoche de Chile, no a la de UTC', () => {
    expect(diaEnChile(new Date('2026-12-02T02:59:59.999Z'))).toEqual({
      anio: 2026,
      mes: 12,
      dia: 1,
    });
    expect(diaEnChile(new Date('2026-12-02T03:00:00.000Z'))).toEqual({
      anio: 2026,
      mes: 12,
      dia: 2,
    });
    expect(diaEnChile(new Date('2026-07-01T03:59:59.999Z'))).toEqual({
      anio: 2026,
      mes: 6,
      dia: 30,
    });
    expect(diaEnChile(new Date('2026-07-01T04:00:00.000Z'))).toEqual({
      anio: 2026,
      mes: 7,
      dia: 1,
    });
  });

  test('BASE el inicio de un día de Chile considera el horario de verano y sus cambios', () => {
    // Verano (UTC−3) e invierno (UTC−4).
    expect(inicioDelDiaEnChile({ anio: 2026, mes: 12, dia: 3 })).toEqual(
      new Date('2026-12-03T03:00:00.000Z'),
    );
    expect(inicioDelDiaEnChile({ anio: 2026, mes: 7, dia: 1 })).toEqual(
      new Date('2026-07-01T04:00:00.000Z'),
    );
    // El 6 de septiembre no tiene medianoche: el día empieza a la 01:00, que es la misma hora UTC.
    expect(inicioDelDiaEnChile({ anio: 2026, mes: 9, dia: 5 })).toEqual(
      new Date('2026-09-05T04:00:00.000Z'),
    );
    expect(inicioDelDiaEnChile({ anio: 2026, mes: 9, dia: 6 })).toEqual(
      new Date('2026-09-06T04:00:00.000Z'),
    );
    expect(inicioDelDiaEnChile({ anio: 2026, mes: 9, dia: 7 })).toEqual(
      new Date('2026-09-07T03:00:00.000Z'),
    );
    // El sábado 4 de abril dura 25 horas: empieza en verano y termina en invierno.
    expect(inicioDelDiaEnChile({ anio: 2026, mes: 4, dia: 4 })).toEqual(
      new Date('2026-04-04T03:00:00.000Z'),
    );
    expect(inicioDelDiaEnChile({ anio: 2026, mes: 4, dia: 5 })).toEqual(
      new Date('2026-04-05T04:00:00.000Z'),
    );
  });

  test('BASE el inicio del día de un instante, como la franja diaria de una tarea', () => {
    // 01:30 del 3 de diciembre en Chile.
    expect(inicioDelDiaDe(new Date('2026-12-03T04:30:00.000Z'))).toEqual(
      new Date('2026-12-03T03:00:00.000Z'),
    );
    // 23:30 del 4 de abril, ya en invierno: sigue siendo el sábado que empezó en verano.
    expect(inicioDelDiaDe(new Date('2026-04-05T03:30:00.000Z'))).toEqual(
      new Date('2026-04-04T03:00:00.000Z'),
    );
  });

  test('BASE el día siguiente cruza meses, años y años bisiestos', () => {
    expect(diaSiguiente({ anio: 2026, mes: 12, dia: 31 })).toEqual({ anio: 2027, mes: 1, dia: 1 });
    expect(diaSiguiente({ anio: 2026, mes: 11, dia: 30 })).toEqual({ anio: 2026, mes: 12, dia: 1 });
    expect(diaSiguiente({ anio: 2028, mes: 2, dia: 28 })).toEqual({ anio: 2028, mes: 2, dia: 29 });
    expect(diaSiguiente({ anio: 2027, mes: 2, dia: 28 })).toEqual({ anio: 2027, mes: 3, dia: 1 });
  });

  test('BASE un día de la URL se acepta solo como «aaaa-mm-dd» de una fecha que existe', () => {
    expect(leerDia('2026-12-02')).toEqual({ anio: 2026, mes: 12, dia: 2 });
    expect(leerDia('2028-02-29')).toEqual({ anio: 2028, mes: 2, dia: 29 });
    for (const invalido of [
      '',
      '2026-02-30',
      '2027-02-29',
      '2026-13-01',
      '2026-00-10',
      '2026-1-1',
      '02-12-2026',
      '1999-12-31',
      '2101-01-01',
      '2026-12-02T00:00',
      ' 2026-12-02',
    ]) {
      expect(leerDia(invalido), invalido).toBeNull();
    }
  });

  test('BASE la hora de Chile se escribe como si fuera UTC, para las planillas', () => {
    expect(horaDeChileComoUtc(new Date('2026-12-02T13:00:00.000Z'))).toEqual(
      new Date('2026-12-02T10:00:00.000Z'),
    );
    expect(horaDeChileComoUtc(new Date('2026-07-01T12:00:00.500Z'))).toEqual(
      new Date('2026-07-01T08:00:00.500Z'),
    );
  });
});
