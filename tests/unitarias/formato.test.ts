import { describe, expect, test } from 'vitest';

import {
  formatearEntero,
  formatearFecha,
  formatearFechaCalendario,
  formatearFechaHora,
  formatearMonto,
} from '@/lib/formato';

describe('BASE formato de montos y fechas', () => {
  test('BASE los montos se muestran en pesos con separador de miles', () => {
    expect(formatearMonto(1_234_567)).toBe('$1.234.567');
    expect(formatearMonto(0)).toBe('$0');
    expect(formatearMonto(-5_000)).toBe('-$5.000');
    expect(() => formatearMonto(10.5)).toThrow('enteros');
    expect(formatearEntero(32_500)).toBe('32.500');
  });

  test('BASE las fechas se muestran dd-mm-aaaa en hora de Chile', () => {
    // Horario de verano (UTC-3): las 02:30 UTC del 1 de diciembre son las 23:30 del 30 de noviembre.
    expect(formatearFecha(new Date('2026-12-01T02:30:00Z'))).toBe('30-11-2026');
    expect(formatearFechaHora(new Date('2026-12-01T02:30:00Z'))).toBe('30-11-2026 23:30');
    // Horario de invierno (UTC-4).
    expect(formatearFechaHora(new Date('2026-07-01T03:30:00Z'))).toBe('30-06-2026 23:30');
    expect(formatearFechaHora(new Date('2026-07-01T15:05:00Z'))).toBe('01-07-2026 11:05');
  });

  test('BASE las fechas sin hora no se corren al día anterior', () => {
    // Prisma entrega una fecha `@db.Date` a medianoche UTC.
    const adquisicion = new Date('2026-03-05T00:00:00Z');

    expect(formatearFechaCalendario(adquisicion)).toBe('05-03-2026');
    expect(formatearFecha(adquisicion)).toBe('04-03-2026');
  });
});
