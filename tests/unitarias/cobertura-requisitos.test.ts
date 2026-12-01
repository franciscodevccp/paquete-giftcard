import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import {
  agruparPorLetra,
  calcularCobertura,
  extraerNombresDePruebas,
  extraerObligatorios,
  extraerOpcionalesOfrecidas,
  idsAlInicio,
} from '../../scripts/lib/cobertura';

/**
 * Arma una llamada de prueba como texto. Se construye así para que este mismo archivo no parezca
 * contener pruebas de requisitos cuando `pnpm requisitos` lo lee.
 */
function llamada(funcion: string, nombre: string, comilla = "'"): string {
  return `${funcion}(${comilla}${nombre}${comilla}, () => {});`;
}

describe('BASE lector de requisitos', () => {
  test('BASE extrae los 130 requisitos obligatorios de docs/01', () => {
    const ids = extraerObligatorios(readFileSync('docs/01-requisitos-obligatorios.md', 'utf8'));

    expect(ids).toHaveLength(130);
    expect(ids.slice(0, 3)).toEqual(['A.1', 'A.2', 'A.3']);
    expect(ids).toContain('L.18');
  });

  test('BASE extrae las 15 opcionales ofrecidas de docs/02, sin la O.6', () => {
    const ids = extraerOpcionalesOfrecidas(
      readFileSync('docs/02-funcionalidades-opcionales.md', 'utf8'),
    );

    expect(ids).toHaveLength(15);
    expect(ids).not.toContain('O.6');
    expect(ids).toContain('O.16');
  });

  test('BASE reconoce el ID al inicio del nombre de la prueba', () => {
    const codigo = [
      llamada('test', 'E.8 RN-37 rechaza un gasto que supera el saldo disponible'),
      llamada('it', 'C.7 rechaza un identificador repetido', '"'),
      llamada('test.describe', 'D.6 cadena de custodia', '`'),
      llamada('test', 'BASE prueba transversal sin requisito'),
      llamada('test', 'rechaza un gasto según E.8'),
    ].join('\n');

    const nombres = extraerNombresDePruebas(codigo);

    expect(nombres).toHaveLength(5);
    expect(nombres.flatMap(idsAlInicio)).toEqual(['E.8', 'C.7', 'D.6']);
    expect(idsAlInicio('C.8 C.9 muestra la ficha con su historial')).toEqual(['C.8', 'C.9']);
  });

  test('BASE no cuenta las pruebas omitidas, pendientes ni los pasos', () => {
    const codigo = [
      llamada('test.skip', 'A.2 omitida'),
      llamada('it.todo', 'A.3 pendiente'),
      llamada('test.fixme', 'B.1 por arreglar'),
      llamada('test.describe.skip', 'B.2 grupo omitido'),
      llamada('test.step', 'B.3 paso de una prueba'),
    ].join('\n');

    expect(extraerNombresDePruebas(codigo)).toEqual([]);
  });

  test('BASE lista los requisitos sin prueba y los ID desconocidos', () => {
    const cobertura = calcularCobertura(['A.1', 'A.2', 'A.10', 'O.1'], new Set(['A.1', 'Z.9']));

    expect(cobertura.sinPrueba).toEqual(['A.2', 'A.10', 'O.1']);
    expect(cobertura.desconocidos).toEqual(['Z.9']);
    expect([...agruparPorLetra(['A.10', 'O.1', 'A.2'])]).toEqual([
      ['A', ['A.2', 'A.10']],
      ['O', ['O.1']],
    ]);
  });
});
