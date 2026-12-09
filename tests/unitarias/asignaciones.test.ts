import { describe, expect, test } from 'vitest';

import { anticipoDelPlazo, impedimentoParaEntregar } from '@/lib/asignaciones';

/** Un día de calendario, como lo guarda la base: medianoche UTC. */
const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);

const ETIQUETAS: Record<string, string> = {
  ASIGNADA: 'Asignada',
  BLOQUEADA: 'Bloqueada',
  VENCIDA: 'Vencida',
  DISPONIBLE: 'Disponible',
};
const etiqueta = (estado: string) => ETIQUETAS[estado] ?? estado;

describe('D.3 entrega de una asignación', () => {
  test('D.3 S-04 «Registrar entrega» anticipa la fecha límite solo con una fecha de entrega válida, sin fallar mientras se escribe', () => {
    expect(anticipoDelPlazo('2026-12-08', 30)).toBe(
      'Plazo de rendición: hasta el 07-01-2027 (30 días corridos desde la entrega).',
    );
    expect(anticipoDelPlazo('2027-02-27', 2)).toBe(
      'Plazo de rendición: hasta el 01-03-2027 (2 días corridos desde la entrega).',
    );
    // Un año fuera de rango, como los que deja el campo al teclear, o un día que no existe.
    for (const escrita of ['0002-12-30', '2206-12-30', '2026-02-30', '2026-12', '']) {
      expect(anticipoDelPlazo(escrita, 30)).toBe(
        'Plazo de rendición: 30 días corridos desde la entrega.',
      );
    }
  });

  test('D.3 RN-02 la entrega exige tarjetas Asignadas y sin vencer, con el mismo mensaje en el detalle y en el servidor', () => {
    const hoy = dia('2026-12-09');
    const asignada = (identificador: string, vence: string | null = '2027-12-31') => ({
      identificador,
      estado: 'ASIGNADA',
      fechaVencimiento: vence ? dia(vence) : null,
    });
    // Asignadas, sin vencimiento o que vencen hoy: se entregan.
    expect(
      impedimentoParaEntregar(
        [asignada('GC-0001'), asignada('GC-0002', null), asignada('GC-0003', '2026-12-09')],
        etiqueta,
        hoy,
      ),
    ).toBeNull();
    expect(impedimentoParaEntregar([], etiqueta, hoy)).toBe(
      'La asignación no tiene tarjetas vigentes.',
    );
    expect(
      impedimentoParaEntregar(
        [asignada('GC-0001'), { ...asignada('GC-0002'), estado: 'BLOQUEADA' }],
        etiqueta,
        hoy,
      ),
    ).toBe('La tarjeta GC-0002 está «Bloqueada»: desbloquéela antes de registrar la entrega.');
    expect(
      impedimentoParaEntregar([{ ...asignada('GC-0001'), estado: 'VENCIDA' }], etiqueta, hoy),
    ).toBe(
      'La tarjeta GC-0001 está «Vencida»: no se puede entregar. Anule la asignación y asigne de nuevo las demás tarjetas.',
    );
    // Venció ayer, aunque la tarea diaria todavía no la vence.
    expect(impedimentoParaEntregar([asignada('GC-0001', '2026-12-08')], etiqueta, hoy)).toBe(
      'La tarjeta GC-0001 venció el 08-12-2026: no se puede entregar. Anule la asignación y asigne de nuevo las demás tarjetas.',
    );
    expect(
      impedimentoParaEntregar([{ ...asignada('GC-0001'), estado: 'DISPONIBLE' }], etiqueta, hoy),
    ).toBe('La tarjeta GC-0001 está «Disponible»: solo se entregan tarjetas «Asignada».');
  });
});
