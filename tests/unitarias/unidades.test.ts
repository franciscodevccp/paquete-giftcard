import { describe, expect, test } from 'vitest';

import { CODIGOS_DE_REGION, nombreDeDireccionRegional, regionDesdeTexto } from '@/lib/regiones';
import {
  codigo,
  esquemaDeUnidadNueva,
  nivelEnElArbol,
  rutaHija,
  SUPERIORES_PERMITIDOS,
  TIPOS_DE_UNIDAD,
} from '@/lib/unidades';

describe('J.9 regiones y árbol de unidades', () => {
  test('J.9 hay una región por cada código oficial, del 01 al 16', () => {
    expect([...CODIGOS_DE_REGION].sort()).toEqual(
      Array.from({ length: 16 }, (_, indice) => String(indice + 1).padStart(2, '0')),
    );
  });

  test('J.9 cada dirección regional lleva el nombre de su región', () => {
    expect(nombreDeDireccionRegional('08')).toBe('Dirección Regional del Biobío');
    expect(nombreDeDireccionRegional('05')).toBe('Dirección Regional de Valparaíso');
    expect(nombreDeDireccionRegional('13')).toBe('Dirección Regional Metropolitana');
    expect(nombreDeDireccionRegional('06')).toBe(
      "Dirección Regional del Libertador General Bernardo O'Higgins",
    );
  });

  test('L.5 reconoce la región por su código, su nombre o un nombre corriente', () => {
    const casos: [string, string | null][] = [
      ['8', '08'],
      ['08', '08'],
      ['BIOBIO', '08'],
      ['Región del Biobío', '08'],
      ['Bío Bío', '08'],
      ['Región Metropolitana', '13'],
      ['RM', '13'],
      ['Región de Ñuble', '16'],
      ['O’Higgins', '06'],
      ['Los Rios', '14'],
      ['17', null],
      ['Mendoza', null],
      ['', null],
    ];
    for (const [texto, esperado] of casos) expect(regionDesdeTexto(texto), texto).toBe(esperado);
  });

  test('J.9 la ruta materializada sigue el árbol y da el nivel de cada unidad', () => {
    expect(rutaHija('/nac/', 'R08')).toBe('/nac/r08/');
    expect(rutaHija('/nac/r08/', 'RF-041')).toBe('/nac/r08/rf-041/');
    expect(['/nac/', '/nac/r08/', '/nac/r08/rf-041/'].map(nivelEnElArbol)).toEqual([0, 1, 2]);
  });

  test('J.9 el código de una unidad va en mayúsculas, sin espacios y con hasta 20 caracteres', () => {
    expect(codigo.parse(' rf-041 ')).toBe('RF-041');
    expect(codigo.safeParse('RF 041').success).toBe(false);
    expect(codigo.safeParse('-RF').success).toBe(false);
    expect(codigo.safeParse('A'.repeat(20)).success).toBe(true);
    expect(codigo.safeParse('A'.repeat(21)).success).toBe(false);
  });

  test('J.9 una dirección regional exige su región', () => {
    const base = {
      codigo: 'DR-1',
      nombre: 'Dirección de prueba',
      padreId: '0190a000-0000-7000-8000-000000000000',
    };

    const sinRegion = esquemaDeUnidadNueva.safeParse({ ...base, tipo: 'DIRECCION_REGIONAL' });

    expect(sinRegion.error?.issues.map((error) => [error.path.join('.'), error.message])).toEqual([
      ['regionCodigo', 'Elija la región de la dirección regional.'],
    ]);
    expect(
      esquemaDeUnidadNueva.safeParse({ ...base, tipo: 'DIRECCION_REGIONAL', regionCodigo: '08' })
        .success,
    ).toBe(true);
    expect(esquemaDeUnidadNueva.safeParse({ ...base, tipo: 'RESIDENCIA_FAMILIAR' }).success).toBe(
      true,
    );
  });

  test('J.9 solo la Dirección Nacional queda en la raíz del árbol', () => {
    for (const tipo of TIPOS_DE_UNIDAD) {
      expect(SUPERIORES_PERMITIDOS[tipo].length === 0, tipo).toBe(tipo === 'NACIONAL');
    }
  });
});
