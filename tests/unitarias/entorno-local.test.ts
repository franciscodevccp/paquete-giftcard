import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  ARCHIVO_DEL_CARRIL,
  carrilDeLaCopia,
  conOtroPuerto,
  datosDelCarril,
  entornoDeDesarrollo,
  entornoDePruebas,
} from '../entorno-local.mts';

/** Variables con la forma de `.env.example`, con valores inventados para la prueba. */
const EJEMPLO = {
  ENTORNO: 'desarrollo',
  APP_URL: 'http://localhost:3000',
  BETTER_AUTH_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://app:x@localhost:5433/giftcard',
  DATABASE_URL_MIGRACIONES: 'postgresql://migraciones:x@localhost:5433/giftcard',
  DATABASE_URL_TRABAJOS: 'postgresql://trabajos:x@localhost:5433/giftcard',
  DATABASE_URL_PRUEBAS: 'postgresql://app:x@localhost:5433/giftcard_pruebas',
  DATABASE_URL_MIGRACIONES_PRUEBAS: 'postgresql://migraciones:x@localhost:5433/giftcard_pruebas',
  DATABASE_URL_TRABAJOS_PRUEBAS: 'postgresql://trabajos:x@localhost:5433/giftcard_pruebas',
  ALMACEN_PROVEEDOR: 'local',
  ALMACEN_RUTA_LOCAL: './almacen-local',
};

describe('BASE trabajo en paralelo: entorno del equipo local', () => {
  const carpetas: string[] = [];
  afterEach(() => {
    for (const carpeta of carpetas.splice(0)) rmSync(carpeta, { recursive: true, force: true });
  });
  function carpetaNueva(): string {
    const carpeta = mkdtempSync(join(tmpdir(), 'carril-'));
    carpetas.push(carpeta);
    return carpeta;
  }

  it('BASE la copia principal usa las bases y las direcciones de .env.example', () => {
    expect(entornoDeDesarrollo(EJEMPLO, null)).toEqual(EJEMPLO);
    const pruebas = entornoDePruebas(EJEMPLO, null, {});
    expect(pruebas.DATABASE_URL).toBe(EJEMPLO.DATABASE_URL_PRUEBAS);
    expect(pruebas.DATABASE_URL_MIGRACIONES).toBe(EJEMPLO.DATABASE_URL_MIGRACIONES_PRUEBAS);
    expect(pruebas.DATABASE_URL_TRABAJOS).toBe(EJEMPLO.DATABASE_URL_TRABAJOS_PRUEBAS);
    expect(pruebas.ALMACEN_RUTA_LOCAL).toBe(join(tmpdir(), 'giftcard-almacen-pruebas'));
  });

  it('BASE el carril 2 tiene sus propias bases y el puerto 3002 para su servidor', () => {
    const carril = datosDelCarril(2);
    expect(carril).toEqual({
      numero: 2,
      base: 'giftcard_c2',
      baseDePruebas: 'giftcard_c2_pruebas',
      puerto: 3002,
    });
    const entorno = entornoDeDesarrollo(EJEMPLO, carril);
    expect(entorno).toMatchObject({
      DATABASE_URL: 'postgresql://app:x@localhost:5433/giftcard_c2',
      DATABASE_URL_MIGRACIONES: 'postgresql://migraciones:x@localhost:5433/giftcard_c2',
      DATABASE_URL_TRABAJOS: 'postgresql://trabajos:x@localhost:5433/giftcard_c2',
      DATABASE_URL_PRUEBAS: 'postgresql://app:x@localhost:5433/giftcard_c2_pruebas',
      DATABASE_URL_MIGRACIONES_PRUEBAS:
        'postgresql://migraciones:x@localhost:5433/giftcard_c2_pruebas',
      DATABASE_URL_TRABAJOS_PRUEBAS: 'postgresql://trabajos:x@localhost:5433/giftcard_c2_pruebas',
      APP_URL: 'http://localhost:3002',
      BETTER_AUTH_URL: 'http://localhost:3002',
      PORT: '3002',
      ENTORNO: 'desarrollo',
    });
  });

  it('BASE las pruebas de integración de un carril usan su base de pruebas y las direcciones de siempre', () => {
    const pruebas = entornoDePruebas(EJEMPLO, datosDelCarril(3), {});
    expect(pruebas).toMatchObject({
      DATABASE_URL: 'postgresql://app:x@localhost:5433/giftcard_c3_pruebas',
      DATABASE_URL_MIGRACIONES: 'postgresql://migraciones:x@localhost:5433/giftcard_c3_pruebas',
      DATABASE_URL_TRABAJOS: 'postgresql://trabajos:x@localhost:5433/giftcard_c3_pruebas',
      DATABASE_URL_PRUEBAS: 'postgresql://app:x@localhost:5433/giftcard_c3_pruebas',
      // Las pruebas no levantan un servidor: los enlaces que arman siguen con el puerto de siempre.
      APP_URL: 'http://localhost:3000',
      BETTER_AUTH_URL: 'http://localhost:3000',
      ALMACEN_PROVEEDOR: 'local',
      ALMACEN_RUTA_LOCAL: join(tmpdir(), 'giftcard-almacen-pruebas-c3'),
    });
  });

  it('BASE una variable del entorno apunta las pruebas a otra base de pruebas', () => {
    const otra = 'postgresql://app:x@localhost:5433/otra_pruebas';
    const pruebas = entornoDePruebas(EJEMPLO, datosDelCarril(2), { DATABASE_URL_PRUEBAS: otra });
    expect(pruebas.DATABASE_URL).toBe(otra);
    expect(pruebas.DATABASE_URL_MIGRACIONES).toBe(
      'postgresql://migraciones:x@localhost:5433/giftcard_c2_pruebas',
    );
  });

  it('BASE un número de carril fuera del 2 al 9 se rechaza', () => {
    for (const numero of [0, 1, 10, 2.5, Number.NaN]) {
      expect(() => datosDelCarril(numero)).toThrow('El carril debe ser un número del 2 al 9.');
    }
  });

  it('BASE una dirección cambia de puerto sin ganar una barra final', () => {
    expect(conOtroPuerto('http://localhost:3000', 3004)).toBe('http://localhost:3004');
    expect(conOtroPuerto('http://localhost:3000/', 3004)).toBe('http://localhost:3004/');
  });

  it('BASE la copia principal no es carril, y una copia de trabajo sin carril se detiene', () => {
    const principal = carpetaNueva();
    mkdirSync(join(principal, '.git'));
    expect(carrilDeLaCopia(principal)).toBeNull();

    const copia = carpetaNueva();
    writeFileSync(join(copia, '.git'), 'gitdir: ../principal/.git/worktrees/copia\n');
    expect(() => carrilDeLaCopia(copia)).toThrow(/Esta copia de trabajo no tiene carril/);

    writeFileSync(join(copia, ARCHIVO_DEL_CARRIL), JSON.stringify({ numero: 4 }));
    expect(carrilDeLaCopia(copia)).toEqual(datosDelCarril(4));

    writeFileSync(join(copia, ARCHIVO_DEL_CARRIL), JSON.stringify({ numero: 'cuatro' }));
    expect(() => carrilDeLaCopia(copia)).toThrow('El carril debe ser un número del 2 al 9.');
  });
});
