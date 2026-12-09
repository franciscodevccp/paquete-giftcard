import { describe, expect, test } from 'vitest';

import {
  describirCondiciones,
  describirNivel,
  describirRangoDeMontos,
  elegirFlujo,
  esquemaDeFlujoNuevo,
  flujosQueNoSeAplican,
  plazoEnPalabras,
  regionEnPalabras,
  type CondicionesDeFlujo,
  type FlujoParaElegir,
} from '@/lib/flujos';

/**
 * Flujos de aprobación (T5.1: G.1, L.3, J.12): la regla que elige el flujo de una rendición (RN-50),
 * las descripciones que ven la pantalla y la bitácora, y el esquema que comparten el formulario y las
 * acciones.
 */

const SIN_CONDICIONES: CondicionesDeFlujo = {
  tipoUnidad: null,
  regionCodigo: null,
  montoDesde: null,
  montoHasta: null,
};

function flujo(
  id: string,
  prioridad: number,
  condiciones: Partial<CondicionesDeFlujo> = {},
  activo = true,
): FlujoParaElegir & { nombre: string } {
  return { id, nombre: `Flujo ${id}`, prioridad, activo, ...SIN_CONDICIONES, ...condiciones };
}

const GENERAL = flujo('general', 1);
const MONTO_ALTO = flujo('monto-alto', 10, { montoDesde: 500_000 });
const RESIDENCIAS_DEL_BIOBIO = flujo('residencias-biobio', 20, {
  tipoUnidad: 'RESIDENCIA_FAMILIAR',
  regionCodigo: '08',
});
const FLUJOS = [GENERAL, MONTO_ALTO, RESIDENCIAS_DEL_BIOBIO];

describe('elegirFlujo', () => {
  test('L.3 elige el flujo activo de mayor prioridad cuyas condiciones cumple la rendición', () => {
    const residencia = { tipoUnidad: 'RESIDENCIA_FAMILIAR', regionCodigo: '08' } as const;
    const fae = { tipoUnidad: 'PROGRAMA_FAE', regionCodigo: '08' } as const;
    expect(elegirFlujo(FLUJOS, { ...residencia, totalDeclarado: 900_000 })?.id).toBe(
      'residencias-biobio',
    );
    expect(elegirFlujo(FLUJOS, { ...fae, totalDeclarado: 600_000 })?.id).toBe('monto-alto');
    expect(elegirFlujo(FLUJOS, { ...fae, totalDeclarado: 100_000 })?.id).toBe('general');
    expect(
      elegirFlujo(FLUJOS, {
        tipoUnidad: 'RESIDENCIA_FAMILIAR',
        regionCodigo: '16',
        totalDeclarado: 100_000,
      })?.id,
    ).toBe('general');
  });

  test('L.3 el rango de montos incluye sus dos extremos', () => {
    const tramo = flujo('tramo', 5, { montoDesde: 100_000, montoHasta: 500_000 });
    const elegido = (totalDeclarado: number) =>
      elegirFlujo([GENERAL, tramo], {
        tipoUnidad: 'OTRA',
        regionCodigo: '13',
        totalDeclarado,
      })?.id;
    expect(elegido(99_999)).toBe('general');
    expect(elegido(100_000)).toBe('tramo');
    expect(elegido(500_000)).toBe('tramo');
    expect(elegido(500_001)).toBe('general');
  });

  test('L.3 un flujo desactivado no se elige, y si ninguno corresponde no hay flujo', () => {
    const rendicion = {
      tipoUnidad: 'PROGRAMA_FAE',
      regionCodigo: '08',
      totalDeclarado: 1,
    } as const;
    const generalDesactivado = flujo('general-desactivado', 50, {}, false);
    expect(elegirFlujo([GENERAL, generalDesactivado], rendicion)?.id).toBe('general');
    expect(elegirFlujo([MONTO_ALTO, RESIDENCIAS_DEL_BIOBIO], rendicion)).toBeNull();
    expect(elegirFlujo([], rendicion)).toBeNull();
  });

  test('L.3 si dos flujos activos empatan en prioridad, decide el identificador y no el orden', () => {
    const rendicion = { tipoUnidad: 'OTRA', regionCodigo: null, totalDeclarado: 1 } as const;
    const a = flujo('a', 7);
    const b = flujo('b', 7);
    expect(elegirFlujo([a, b], rendicion)?.id).toBe('a');
    expect(elegirFlujo([b, a], rendicion)?.id).toBe('a');
  });

  test('L.3 un flujo general de mayor prioridad deja sin efecto a los activos de menor prioridad', () => {
    expect(flujosQueNoSeAplican(FLUJOS).size).toBe(0);
    const generalAlto = flujo('general-alto', 15);
    const desactivado = flujo('desactivado', 3, { montoDesde: 1 }, false);
    const sinEfecto = flujosQueNoSeAplican([...FLUJOS, generalAlto, desactivado]);
    expect([...sinEfecto.entries()].sort()).toEqual([
      ['general', 'Flujo general-alto'],
      ['monto-alto', 'Flujo general-alto'],
    ]);
  });
});

describe('descripciones', () => {
  test('L.3 las condiciones se describen en palabras, y sin condiciones el flujo es general', () => {
    expect(describirCondiciones(SIN_CONDICIONES)).toEqual(['Sin condiciones: flujo general']);
    expect(
      describirCondiciones({
        tipoUnidad: 'RESIDENCIA_FAMILIAR',
        regionCodigo: '08',
        montoDesde: 100_000,
        montoHasta: 500_000,
      }),
    ).toEqual(['Residencia Familiar', 'Región del Biobío', 'Monto de $100.000 a $500.000']);
    expect(describirRangoDeMontos(500_000, null)).toBe('Monto desde $500.000');
    expect(describirRangoDeMontos(null, 100_000)).toBe('Monto hasta $100.000');
    expect(describirRangoDeMontos(null, null)).toBeNull();
    expect(regionEnPalabras('13')).toBe('Región Metropolitana de Santiago');
    expect(regionEnPalabras('16')).toBe('Región de Ñuble');
  });

  test('G.1 cada nivel se describe con su orden, su rol, su alcance, su plazo y su firma', () => {
    expect(
      describirNivel({
        orden: 1,
        nombre: 'Revisión regional',
        rol: 'Revisor',
        alcance: 'DIRECCION_REGIONAL',
        plazoDiasHabiles: 5,
        requiereFirma: false,
      }),
    ).toBe('1. Revisión regional: Revisor · Dirección Regional · 5 días hábiles · sin firma');
    expect(
      describirNivel({
        orden: 3,
        nombre: 'Aprobación nacional',
        rol: 'Aprobador',
        alcance: 'NACIONAL',
        plazoDiasHabiles: 1,
        requiereFirma: true,
      }),
    ).toBe('3. Aprobación nacional: Aprobador · Nacional · 1 día hábil · con firma');
    expect(plazoEnPalabras(1)).toBe('1 día hábil');
    expect(plazoEnPalabras(10)).toBe('10 días hábiles');
  });
});

describe('esquemaDeFlujoNuevo', () => {
  const ROL = '0190a3b2-7c4d-7e8f-9a0b-1c2d3e4f5a6b';
  const nivel = (nombre: string) => ({
    nombre,
    rolId: ROL,
    alcance: 'DIRECCION_REGIONAL',
    plazoDiasHabiles: '5',
    requiereFirma: false,
  });
  const DEL_FORMULARIO = {
    nombre: '  Monto alto del Biobío  ',
    prioridad: '15',
    tipoUnidad: '',
    regionCodigo: '08',
    montoDesde: '500.000',
    montoHasta: '',
    niveles: [nivel('Revisión regional'), nivel('Aprobación regional')],
  };

  function errores(entrada: unknown): Record<string, string[]> {
    const resultado = esquemaDeFlujoNuevo.safeParse(entrada);
    if (resultado.success) return {};
    const porCampo: Record<string, string[]> = {};
    for (const problema of resultado.error.issues) {
      const campo = problema.path.join('.');
      (porCampo[campo] ??= []).push(problema.message);
    }
    return porCampo;
  }

  test('L.3 lee los campos del formulario: vacíos como «Cualquiera» y montos con puntos', () => {
    expect(esquemaDeFlujoNuevo.parse(DEL_FORMULARIO)).toEqual({
      nombre: 'Monto alto del Biobío',
      prioridad: 15,
      tipoUnidad: null,
      regionCodigo: '08',
      montoDesde: 500_000,
      montoHasta: null,
      niveles: [
        { ...nivel('Revisión regional'), plazoDiasHabiles: 5 },
        { ...nivel('Aprobación regional'), plazoDiasHabiles: 5 },
      ],
    });
  });

  test('G.1 exige al menos dos niveles, cada uno con su rol, su alcance y un plazo válido', () => {
    expect(errores({ ...DEL_FORMULARIO, niveles: [nivel('Revisión regional')] })).toEqual({
      niveles: ['Un flujo tiene al menos 2 niveles.'],
    });
    expect(
      errores({
        ...DEL_FORMULARIO,
        niveles: [
          { ...nivel('Revisión regional'), rolId: '', alcance: '' },
          { ...nivel('Aprobación regional'), plazoDiasHabiles: '0' },
        ],
      }),
    ).toEqual({
      'niveles.0.rolId': ['Elija el rol que resuelve el nivel.'],
      'niveles.0.alcance': ['Elija el alcance del nivel.'],
      'niveles.1.plazoDiasHabiles': ['El plazo va de 1 a 60 días hábiles.'],
    });
    expect(
      errores({ ...DEL_FORMULARIO, niveles: Array.from({ length: 11 }, () => nivel('Nivel')) }),
    ).toEqual({ niveles: ['Un flujo puede tener hasta 10 niveles.'] });
  });

  test('L.3 rechaza una prioridad fuera de rango y un rango de montos invertido', () => {
    expect(errores({ ...DEL_FORMULARIO, prioridad: '0' })).toEqual({
      prioridad: ['La prioridad va de 1 a 999.'],
    });
    expect(errores({ ...DEL_FORMULARIO, prioridad: '1000' })).toEqual({
      prioridad: ['La prioridad va de 1 a 999.'],
    });
    expect(errores({ ...DEL_FORMULARIO, montoHasta: '100.000' })).toEqual({
      montoHasta: ['El monto hasta no puede ser menor que el monto desde.'],
    });
    expect(errores({ ...DEL_FORMULARIO, regionCodigo: '99' })).toEqual({
      regionCodigo: ['Elija una región de la lista.'],
    });
  });
});
