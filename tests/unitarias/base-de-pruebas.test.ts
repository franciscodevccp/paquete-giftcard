import { describe, expect, test } from 'vitest';

import { exigirBaseDePruebas } from '../integracion/utilidades/base-de-pruebas';

function errorDe(accion: () => void): Error {
  try {
    accion();
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error('Se esperaba un error');
}

describe('BASE utilidades de la base de pruebas', () => {
  test('BASE las utilidades de prueba solo corren en una base de pruebas', () => {
    expect(() =>
      exigirBaseDePruebas('postgresql://u:clave-oculta@localhost:5433/giftcard_pruebas'),
    ).not.toThrow();

    for (const url of [
      'postgresql://u:clave-oculta@localhost:5433/giftcard',
      'postgresql://u:clave-oculta@localhost:5433/pruebas_giftcard',
      'postgresql://u:clave-oculta@localhost:5433/',
      'no es una URL clave-oculta',
    ]) {
      const error = errorDe(() => exigirBaseDePruebas(url));
      expect(error.message).toMatch(/base de pruebas/);
      expect(error.message).not.toContain('clave-oculta');
    }
  });
});
