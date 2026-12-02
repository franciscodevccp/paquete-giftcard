import { readFileSync } from 'node:fs';

import { parse } from 'dotenv';
import { describe, expect, test } from 'vitest';

import { ErrorDeEntorno, validarEntorno, type ResultadoEntorno } from '@/server/entorno';

const ejemplo = parse(readFileSync('.env.example', 'utf8'));

/** Configuración válida de la DEMO: secretos propios, firma real y límites de correo. */
const demo = {
  ...ejemplo,
  ENTORNO: 'demo',
  APP_URL: 'https://demo.plataforma.test',
  BETTER_AUTH_URL: 'https://demo.plataforma.test',
  BETTER_AUTH_SECRET: 'k7Qp2Lx9Vn4Rt8Wm3Zs6Yb1Hd5Jf0Gc2Ua',
  MONITOR_TOKEN: 'Tm4Vb8Nc1Xz5Lk9Jh3Gf7Ds2Ap6Qw0Er4',
  FIRMA_PROVEEDOR: 'firmagob',
  FIRMAGOB_URL: 'https://firma.pruebas.test/api',
  FIRMAGOB_API_TOKEN_KEY: 'token-de-pruebas',
  FIRMAGOB_SECRETO: 'secreto-de-pruebas',
  FIRMAGOB_ENTIDAD: 'Entidad de pruebas',
  FIRMAGOB_PROPOSITO: 'Desatendido',
  FIRMAGOB_RUN: '11111111',
  DEMO_DOMINIOS_CORREO_PERMITIDOS: 'Servicio.test, plataforma.test',
  DEMO_TOPE_CORREOS_DIA: '200',
};

function validar(cambios: Record<string, string | undefined>, base = ejemplo): ResultadoEntorno {
  return validarEntorno({ ...base, ...cambios });
}

function problemas(resultado: ResultadoEntorno): string[] {
  return resultado.valido ? [] : resultado.problemas;
}

describe('BASE validación del entorno', () => {
  test('BASE acepta la configuración de .env.example', () => {
    const resultado = validarEntorno(ejemplo);

    expect(problemas(resultado)).toEqual([]);
    expect(resultado.valido && resultado.entorno.ENTORNO).toBe('desarrollo');
  });

  test('BASE rechaza el entorno si falta una variable obligatoria', () => {
    expect(problemas(validar({ DATABASE_URL: undefined }))).toEqual([
      'DATABASE_URL: es obligatoria',
    ]);
    expect(problemas(validar({ BETTER_AUTH_SECRET: '  ' }))).toEqual([
      'BETTER_AUTH_SECRET: es obligatoria',
    ]);
  });

  test('BASE rechaza valores inválidos sin mostrar el valor', () => {
    const resultado = validar({
      ENTORNO: 'pruebas',
      DATABASE_URL: 'mysql://usuario:clave-oculta@servidor/base',
      BETTER_AUTH_SECRET: 'secreto-corto',
    });

    expect(problemas(resultado)).toEqual([
      'ENTORNO: debe ser desarrollo, demo, produccion',
      'DATABASE_URL: debe ser una URL postgresql://',
      'BETTER_AUTH_SECRET: debe tener al menos 32 caracteres',
    ]);
    const texto = problemas(resultado).join('\n');
    expect(texto).not.toContain('clave-oculta');
    expect(texto).not.toContain('secreto-corto');
  });

  test('BASE exige las variables del proveedor elegido', () => {
    expect(problemas(validar({ ALMACEN_PROVEEDOR: 'gcs', OCR_PROVEEDOR: 'vision' }))).toEqual([
      'GCS_BUCKET: es obligatoria con ALMACEN_PROVEEDOR=gcs',
      'GOOGLE_APPLICATION_CREDENTIALS: es obligatoria con ALMACEN_PROVEEDOR=gcs y OCR_PROVEEDOR=vision',
    ]);
    expect(problemas(validar({ ALMACEN_RUTA_LOCAL: '' }))).toEqual([
      'ALMACEN_RUTA_LOCAL: es obligatoria con ALMACEN_PROVEEDOR=local',
    ]);
    expect(problemas(validar({ CORREO_PROVEEDOR: 'resend' }))).toEqual([
      'RESEND_API_KEY: es obligatoria con CORREO_PROVEEDOR=resend',
    ]);
    expect(problemas(validar({ FIRMA_PROVEEDOR: 'firmagob' }))).toHaveLength(6);
  });

  test('BASE acepta una DEMO con secretos propios, firma real y límites de correo', () => {
    const resultado = validarEntorno(demo);

    expect(problemas(resultado)).toEqual([]);
    expect(resultado.valido && resultado.entorno.DEMO_DOMINIOS_CORREO_PERMITIDOS).toEqual([
      'servicio.test',
      'plataforma.test',
    ]);
    expect(resultado.valido && resultado.entorno.DEMO_TOPE_CORREOS_DIA).toBe(200);
  });

  test('BASE acepta la DEMO con la firma desactivada', () => {
    const resultado = validar({ FIRMA_PROVEEDOR: 'ninguno', FIRMAGOB_URL: undefined }, demo);

    expect(problemas(resultado)).toEqual([]);
    expect(resultado.valido && resultado.entorno.FIRMA_PROVEEDOR).toBe('ninguno');
  });

  test('BASE prohíbe la firma simulada fuera de desarrollo', () => {
    for (const ENTORNO of ['demo', 'produccion']) {
      expect(problemas(validar({ ENTORNO, FIRMA_PROVEEDOR: 'simulada' }, demo))).toEqual([
        'FIRMA_PROVEEDOR: la firma simulada solo se permite con ENTORNO=desarrollo',
      ]);
    }
  });

  test('BASE rechaza los secretos de .env.example fuera de desarrollo', () => {
    const resultado = validar(
      { BETTER_AUTH_SECRET: ejemplo.BETTER_AUTH_SECRET, MONITOR_TOKEN: ejemplo.MONITOR_TOKEN },
      demo,
    );

    expect(problemas(resultado)).toEqual([
      'BETTER_AUTH_SECRET: usa el valor de ejemplo; fuera de desarrollo se exige un secreto propio',
      'MONITOR_TOKEN: usa el valor de ejemplo; fuera de desarrollo se exige un secreto propio',
    ]);
  });

  test('BASE exige los límites de correo en la DEMO', () => {
    expect(
      problemas(validar({ DEMO_DOMINIOS_CORREO_PERMITIDOS: '', DEMO_TOPE_CORREOS_DIA: '' }, demo)),
    ).toEqual([
      'DEMO_DOMINIOS_CORREO_PERMITIDOS: es obligatoria con ENTORNO=demo',
      'DEMO_TOPE_CORREOS_DIA: es obligatoria con ENTORNO=demo',
    ]);
    expect(
      problemas(validar({ DEMO_DOMINIOS_CORREO_PERMITIDOS: 'servicio.test, no es dominio' }, demo)),
    ).toEqual(['DEMO_DOMINIOS_CORREO_PERMITIDOS.1: no es un dominio válido']);
    for (const tope of ['0', '-5', '2.5', 'muchos']) {
      expect(problemas(validar({ DEMO_TOPE_CORREOS_DIA: tope }, demo))).toEqual([
        'DEMO_TOPE_CORREOS_DIA: debe ser un número entero mayor que cero',
      ]);
    }
  });

  test('BASE el error de entorno enumera los problemas', () => {
    const error = new ErrorDeEntorno(['DATABASE_URL: es obligatoria', 'ENTORNO: es obligatoria']);

    expect(error.message).toBe(
      'La configuración del entorno no es válida:\n' +
        '  - DATABASE_URL: es obligatoria\n' +
        '  - ENTORNO: es obligatoria',
    );
  });
});
