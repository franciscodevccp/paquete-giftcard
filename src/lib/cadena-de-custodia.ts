/**
 * Cadena de custodia de una tarjeta (D.6, RN-34): la sucesión de eslabones en que la tarjeta pasa de
 * una unidad o de una persona a otra. Cada eslabón empieza donde terminó el anterior, y el último
 * termina donde está la tarjeta ahora.
 */

/** Quién tiene la tarjeta: una unidad y, desde la entrega, la persona a cargo. */
export type Custodio = { unidadId: string; personaId: string | null };

/** Un eslabón visto solo por sus extremos, para revisar la continuidad. */
export type ExtremosDelEslabon = {
  /** Null en el registro: la tarjeta llega desde fuera de la institución, del proveedor. */
  desde: Custodio | null;
  hacia: Custodio;
};

/** Un vacío de la cadena: la posición del eslabón (desde 1) y qué falla. */
export type VacioDeLaCadena = { posicion: number; descripcion: string };

/**
 * Los vacíos de la cadena (RN-34): un eslabón que no empieza donde terminó el anterior, una cadena
 * que no empieza con el registro de la tarjeta o una que no termina donde está la tarjeta ahora. Sin
 * vacíos, la lista queda vacía.
 */
export function vaciosDeLaCadena(
  eslabones: readonly ExtremosDelEslabon[],
  actual: Custodio,
): VacioDeLaCadena[] {
  const primero = eslabones[0];
  if (!primero) return [{ posicion: 0, descripcion: 'La tarjeta no tiene registro.' }];
  const vacios: VacioDeLaCadena[] = [];
  if (primero.desde !== null) {
    vacios.push({
      posicion: 1,
      descripcion: 'La cadena no empieza con el registro de la tarjeta.',
    });
  }
  eslabones.forEach((eslabon, indice) => {
    const anterior = eslabones[indice - 1];
    if (!anterior) return;
    const posicion = indice + 1;
    if (eslabon.desde === null) {
      vacios.push({ posicion, descripcion: 'Un registro en medio de la cadena.' });
      return;
    }
    if (eslabon.desde.unidadId !== anterior.hacia.unidadId) {
      vacios.push({
        posicion,
        descripcion: 'Empieza en otra unidad que la que recibió la tarjeta en el eslabón anterior.',
      });
    }
    if (eslabon.desde.personaId !== anterior.hacia.personaId) {
      vacios.push({
        posicion,
        descripcion:
          anterior.hacia.personaId === null
            ? 'Sale de una persona que no tenía la tarjeta a su cargo.'
            : 'No sale de la persona que tenía la tarjeta a su cargo.',
      });
    }
  });
  const ultimo = eslabones[eslabones.length - 1] ?? primero;
  if (ultimo.hacia.unidadId !== actual.unidadId) {
    vacios.push({
      posicion: eslabones.length,
      descripcion: 'La cadena termina en otra unidad que la que custodia la tarjeta.',
    });
  }
  if (ultimo.hacia.personaId !== actual.personaId) {
    vacios.push({
      posicion: eslabones.length,
      descripcion: 'La cadena termina en otra persona que la que tiene la tarjeta a su cargo.',
    });
  }
  return vacios;
}
