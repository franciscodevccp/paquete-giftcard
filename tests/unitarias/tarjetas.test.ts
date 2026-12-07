import { describe, expect, test } from 'vitest';
import type { z } from 'zod';

import {
  esquemaDeCuentaNueva,
  esquemaDeImputacionNueva,
  esquemaDeOrigenNuevo,
  esquemaDeProveedorNuevo,
  etiquetaDeImputacion,
  etiquetaDeOrigen,
  etiquetaDeProveedor,
} from '@/lib/catalogos-de-adquisicion';
import { digitoVerificador, formatearRut, normalizarRut } from '@/lib/rut';
import {
  aFechaSinHora,
  aTextoDeDia,
  esquemaDeTarjetaNueva,
  identificadorDeTarjeta,
  leerMonto,
  montoEnPesos,
  normalizarIdentificador,
} from '@/lib/tarjetas';

const ID = '0193a5b2-7c1d-7e3f-8a4b-5c6d7e8f9a0b';

function mensajes(resultado: z.ZodSafeParseResult<unknown>): string[] {
  return resultado.success ? [] : resultado.error.issues.map((problema) => problema.message);
}

/** Una tarjeta nueva válida, como la lee el formulario. */
const TARJETA = {
  identificador: 'GC-0001',
  proveedorId: ID,
  origenId: ID,
  montoInicial: '50.000',
  imputacionId: ID,
  cuentaContableId: ID,
  fechaAdquisicion: '2026-12-01',
  fechaVencimiento: '2027-12-31',
  unidadCustodiaId: ID,
};

describe('C.4 RUT del proveedor', () => {
  test('C.4 calcula el dígito verificador con módulo 11', () => {
    expect(digitoVerificador(76123456)).toBe('0');
    expect(digitoVerificador(12345678)).toBe('5');
    expect(digitoVerificador(6)).toBe('K');
  });

  test('C.4 acepta el RUT con o sin puntos y guion, y lo guarda sin puntos y con guion', () => {
    expect(normalizarRut('76.123.456-0')).toBe('76123456-0');
    expect(normalizarRut('761234560')).toBe('76123456-0');
    expect(normalizarRut(' 12.345.678-5 ')).toBe('12345678-5');
    expect(normalizarRut('6-k')).toBe('6-K');
  });

  test('C.4 rechaza un RUT con el dígito verificador equivocado o mal escrito', () => {
    expect(normalizarRut('76.123.456-1')).toBeNull();
    expect(normalizarRut('0-0')).toBeNull();
    expect(normalizarRut('123456789-0')).toBeNull();
    expect(normalizarRut('76.123.456-X')).toBeNull();
    expect(normalizarRut('')).toBeNull();
    expect(
      mensajes(
        esquemaDeProveedorNuevo.safeParse({
          rut: ' ',
          razonSocial: 'Tarjetas del Sur SpA',
          nombreFantasia: '',
        }),
      ),
    ).toEqual(['Ingrese el RUT del proveedor.']);
    expect(
      mensajes(
        esquemaDeProveedorNuevo.safeParse({
          rut: '76.123.456-1',
          razonSocial: 'Tarjetas del Sur SpA',
          nombreFantasia: '',
        }),
      ),
    ).toEqual(['El RUT no es válido: revise el número y el dígito verificador.']);
  });

  test('C.4 muestra el RUT con puntos y la etiqueta del proveedor con su nombre de fantasía', () => {
    expect(formatearRut('76123456-0')).toBe('76.123.456-0');
    expect(formatearRut('6-K')).toBe('6-K');
    expect(
      etiquetaDeProveedor({
        rut: '76123456-0',
        razonSocial: 'Tarjetas del Sur SpA',
        nombreFantasia: 'SurCard',
      }),
    ).toBe('SurCard · 76.123.456-0');
    expect(
      etiquetaDeProveedor({
        rut: '76123456-0',
        razonSocial: 'Tarjetas del Sur SpA',
        nombreFantasia: null,
      }),
    ).toBe('Tarjetas del Sur SpA · 76.123.456-0');
  });
});

describe('C.7 identificador de la tarjeta', () => {
  test('C.7 normaliza el identificador: sin espacios y en mayúsculas', () => {
    expect(normalizarIdentificador(' gc 0001 ')).toBe('GC0001');
    expect(identificadorDeTarjeta.parse('gc-00 01')).toBe('GC-0001');
    expect(identificadorDeTarjeta.parse(' GC-0001 ')).toBe('GC-0001');
  });

  test('C.7 rechaza un identificador vacío, muy corto o con caracteres que no son de un número de serie', () => {
    expect(mensajes(identificadorDeTarjeta.safeParse('   '))).toEqual([
      'Ingrese el identificador de la tarjeta.',
    ]);
    for (const invalido of ['ab', 'GC_0001', 'ñandú-01', `G${'1'.repeat(50)}`]) {
      expect(mensajes(identificadorDeTarjeta.safeParse(invalido)), invalido).toEqual([
        'Use de 3 a 50 letras sin tilde, números, puntos, guiones o barras.',
      ]);
    }
  });

  test('C.7 el registro no tiene campo para la clave, el PIN ni el código de canje, y descarta esos datos', () => {
    const campos = Object.keys(esquemaDeTarjetaNueva.shape);
    expect(campos).toEqual([
      'identificador',
      'proveedorId',
      'origenId',
      'montoInicial',
      'imputacionId',
      'cuentaContableId',
      'fechaAdquisicion',
      'fechaVencimiento',
      'unidadCustodiaId',
    ]);
    expect(campos.filter((campo) => /clave|pin|canje/i.test(campo))).toEqual([]);

    const leida = esquemaDeTarjetaNueva.parse({
      ...TARJETA,
      clave: '1234-5678',
      pin: '4321',
      codigoDeCanje: 'CANJE-9999',
    });
    expect(Object.keys(leida)).toEqual(campos);
  });
});

describe('C.5 monto asignado', () => {
  test('C.5 lee el monto escrito en pesos, con o sin puntos de miles y signo peso', () => {
    expect(leerMonto('50000')).toBe(50000);
    expect(leerMonto('50.000')).toBe(50000);
    expect(leerMonto('$50.000')).toBe(50000);
    expect(leerMonto(' $ 1.234.567 ')).toBe(1234567);
    for (const invalido of ['50.000,5', '50,000', '5.00', '-5000', '1.0000', 'cincuenta']) {
      expect(leerMonto(invalido), invalido).toBeNull();
    }
  });

  test('C.5 el monto es obligatorio, entero, en pesos y mayor que cero', () => {
    const monto = montoEnPesos('Ingrese el monto asignado.');
    expect(monto.parse('50.000')).toBe(50000);
    // La acción vuelve a validar lo que el formulario ya leyó como número.
    expect(monto.parse(50000)).toBe(50000);
    expect(mensajes(monto.safeParse(''))).toEqual(['Ingrese el monto asignado.']);
    expect(mensajes(monto.safeParse(undefined))).toEqual(['Ingrese el monto asignado.']);
    expect(mensajes(monto.safeParse('0'))).toEqual(['El monto debe ser mayor que cero.']);
    expect(mensajes(monto.safeParse('12.500,50'))).toEqual([
      'Escriba el monto en pesos, sin decimales: por ejemplo 50000 o 50.000.',
    ]);
    expect(mensajes(monto.safeParse(1.5))).toEqual(['Escriba el monto en pesos, sin decimales.']);
    expect(mensajes(monto.safeParse('1.000.000.000'))).toEqual([
      'El monto puede ser de hasta $999.999.999.',
    ]);
  });
});

describe('C.1 fechas de la tarjeta', () => {
  test('C.1 la fecha de vencimiento es opcional y no puede ser anterior a la de adquisición', () => {
    expect(esquemaDeTarjetaNueva.parse({ ...TARJETA, fechaVencimiento: '' }).fechaVencimiento).toBe(
      '',
    );
    expect(
      esquemaDeTarjetaNueva.safeParse({ ...TARJETA, fechaVencimiento: '2026-11-30' }).error?.issues,
    ).toEqual([
      expect.objectContaining({
        path: ['fechaVencimiento'],
        message: 'La fecha de vencimiento no puede ser anterior a la de adquisición.',
      }),
    ]);
    expect(mensajes(esquemaDeTarjetaNueva.safeParse({ ...TARJETA, fechaAdquisicion: '' }))).toEqual(
      ['Ingrese la fecha de adquisición.'],
    );
    expect(
      mensajes(esquemaDeTarjetaNueva.safeParse({ ...TARJETA, fechaAdquisicion: '2026-02-30' })),
    ).toEqual(['Ingrese una fecha válida.']);
  });

  test('C.1 una fecha sin hora se guarda a medianoche UTC y vuelve igual al formulario', () => {
    const fecha = aFechaSinHora('2026-12-07');
    expect(fecha.toISOString()).toBe('2026-12-07T00:00:00.000Z');
    expect(aTextoDeDia(fecha)).toBe('2026-12-07');
  });
});

describe('C.3 C.6 catálogos de la tarjeta', () => {
  test('C.3 el número del origen se normaliza como el identificador, y el proveedor, la fecha y el monto son opcionales', () => {
    expect(
      esquemaDeOrigenNuevo.parse({
        tipo: 'ORDEN_COMPRA',
        numero: ' 4512-118-se26 ',
        descripcion: '  ',
        fecha: '',
        proveedorId: '',
        montoTotal: '',
      }),
    ).toEqual({
      tipo: 'ORDEN_COMPRA',
      numero: '4512-118-SE26',
      descripcion: '',
      fecha: '',
      proveedorId: '',
      montoTotal: null,
    });
    expect(
      esquemaDeOrigenNuevo.parse({
        tipo: 'CONVENIO',
        numero: 'CONV 15',
        descripcion: 'Convenio de transferencia',
        fecha: '2026-03-01',
        proveedorId: ID,
        montoTotal: '$12.000.000',
      }),
    ).toMatchObject({ numero: 'CONV15', proveedorId: ID, montoTotal: 12000000 });
    expect(
      mensajes(
        esquemaDeOrigenNuevo.safeParse({
          tipo: 'PROYECTO',
          numero: '  ',
          descripcion: '',
          fecha: '',
          proveedorId: '',
          montoTotal: '',
        }),
      ),
    ).toEqual(['Ingrese el número.']);
    expect(etiquetaDeOrigen({ tipo: 'PROYECTO', numero: 'P-2026-03' })).toBe('Proyecto P-2026-03');
  });

  test('C.6 la imputación lleva código, subtítulo, ítem y asignación del clasificador', () => {
    const imputacion = esquemaDeImputacionNueva.parse({
      codigo: ' 24.01.004 ',
      subtitulo: '24',
      item: '01',
      asignacion: '004',
      denominacion: ' Programa de apoyo ',
    });
    expect(imputacion).toEqual({
      codigo: '24.01.004',
      subtitulo: '24',
      item: '01',
      asignacion: '004',
      denominacion: 'Programa de apoyo',
    });
    expect(etiquetaDeImputacion(imputacion)).toBe('24.01.004 · Programa de apoyo (24-01-004)');
    expect(
      mensajes(esquemaDeImputacionNueva.safeParse({ ...imputacion, subtitulo: '2401' })),
    ).toEqual(['Ingrese el subtítulo: de 1 a 3 dígitos.']);
    expect(mensajes(esquemaDeCuentaNueva.safeParse({ codigo: '53 10', nombre: 'Gastos' }))).toEqual(
      ['Use de 2 a 20 letras sin tilde, números, puntos o guiones, sin espacios.'],
    );
    expect(
      esquemaDeCuentaNueva.parse({ codigo: 'cc-5310101', nombre: 'Gastos en bienes' }),
    ).toEqual({
      codigo: 'CC-5310101',
      nombre: 'Gastos en bienes',
    });
  });
});
