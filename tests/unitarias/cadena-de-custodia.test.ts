import { describe, expect, it } from 'vitest';

import { type ExtremosDelEslabon, vaciosDeLaCadena } from '@/lib/cadena-de-custodia';

const custodio = (unidadId: string, personaId: string | null = null) => ({ unidadId, personaId });

/**
 * Registro en la región, traspaso a la residencia, asignación a un centro de otra unidad, entrega a
 * la directora y anulación de la asignación, que devuelve la tarjeta a la residencia.
 */
const CICLO_COMPLETO: ExtremosDelEslabon[] = [
  { desde: null, hacia: custodio('R08') },
  { desde: custodio('R08'), hacia: custodio('RF-041') },
  { desde: custodio('RF-041'), hacia: custodio('CR-041') },
  { desde: custodio('CR-041'), hacia: custodio('CR-041', 'directora') },
  { desde: custodio('CR-041', 'directora'), hacia: custodio('RF-041') },
];

const hasta = (cantidad: number) => CICLO_COMPLETO.slice(0, cantidad);

describe('D.6 RN-34 continuidad de la cadena de custodia', () => {
  it('D.6 RN-34 una cadena en que cada eslabón empieza donde terminó el anterior no tiene vacíos', () => {
    expect(vaciosDeLaCadena(CICLO_COMPLETO, custodio('RF-041'))).toEqual([]);
    expect(vaciosDeLaCadena(hasta(4), custodio('CR-041', 'directora'))).toEqual([]);
    expect(vaciosDeLaCadena(hasta(1), custodio('R08'))).toEqual([]);
  });

  it('D.6 RN-34 detecta un eslabón que empieza en otra unidad', () => {
    const cadena: ExtremosDelEslabon[] = [
      ...hasta(1),
      { desde: custodio('R16'), hacia: custodio('RF-041') },
    ];
    expect(vaciosDeLaCadena(cadena, custodio('RF-041'))).toEqual([
      {
        posicion: 2,
        descripcion: 'Empieza en otra unidad que la que recibió la tarjeta en el eslabón anterior.',
      },
    ]);
  });

  it('D.6 RN-34 detecta un eslabón que no sale de la persona que tenía la tarjeta a su cargo', () => {
    const deOtraPersona: ExtremosDelEslabon[] = [
      ...hasta(4),
      { desde: custodio('CR-041', 'otra'), hacia: custodio('RF-041') },
    ];
    expect(vaciosDeLaCadena(deOtraPersona, custodio('RF-041'))).toEqual([
      { posicion: 5, descripcion: 'No sale de la persona que tenía la tarjeta a su cargo.' },
    ]);
    const sinEntrega: ExtremosDelEslabon[] = [
      ...hasta(3),
      { desde: custodio('CR-041', 'directora'), hacia: custodio('RF-041') },
    ];
    expect(vaciosDeLaCadena(sinEntrega, custodio('RF-041'))).toEqual([
      { posicion: 4, descripcion: 'Sale de una persona que no tenía la tarjeta a su cargo.' },
    ]);
  });

  it('D.6 RN-34 la cadena empieza con el registro de la tarjeta', () => {
    expect(vaciosDeLaCadena([], custodio('R08'))).toEqual([
      { posicion: 0, descripcion: 'La tarjeta no tiene registro.' },
    ]);
    expect(vaciosDeLaCadena(CICLO_COMPLETO.slice(1, 3), custodio('CR-041'))).toEqual([
      { posicion: 1, descripcion: 'La cadena no empieza con el registro de la tarjeta.' },
    ]);
    expect(vaciosDeLaCadena([...hasta(1), ...hasta(1)], custodio('R08'))).toEqual([
      { posicion: 2, descripcion: 'Un registro en medio de la cadena.' },
    ]);
  });

  it('D.6 RN-34 la cadena termina en la unidad y en la persona que tienen la tarjeta ahora', () => {
    expect(vaciosDeLaCadena(hasta(2), custodio('R08'))).toEqual([
      {
        posicion: 2,
        descripcion: 'La cadena termina en otra unidad que la que custodia la tarjeta.',
      },
    ]);
    // Una tarjeta anulada en manos de una persona deja el eslabón de su anulación (T3.5): sin él, la
    // persona que la tenía no coincide con la custodia actual.
    expect(vaciosDeLaCadena(hasta(4), custodio('CR-041'))).toEqual([
      {
        posicion: 4,
        descripcion: 'La cadena termina en otra persona que la que tiene la tarjeta a su cargo.',
      },
    ]);
    const conLaAnulacion: ExtremosDelEslabon[] = [
      ...hasta(4),
      { desde: custodio('CR-041', 'directora'), hacia: custodio('CR-041') },
    ];
    expect(vaciosDeLaCadena(conLaAnulacion, custodio('CR-041'))).toEqual([]);
  });
});
