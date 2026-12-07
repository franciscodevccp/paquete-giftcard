import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import readXlsxFile from 'read-excel-file/node';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import {
  COLUMNAS_DE_LA_CARGA_DE_TARJETAS,
  esquemaDeAnulacionDeLote,
  leerFechaDelArchivo,
  leerTipoDeOrigen,
  rutaComun,
} from '@/lib/carga-de-tarjetas';
import { nuevaClaveDeAlmacen } from '@/server/almacenamiento';
import { crearAlmacenLocal } from '@/server/almacenamiento/local';
import { armarPlantillaDeTarjetas } from '@/server/exportaciones/plantillas';

const ID = '0193a5b2-7c1d-7e3f-8a4b-5c6d7e8f9a0b';

describe('C.2 lectura de las filas', () => {
  test('C.2 RN-20 acepta las fechas como dd-mm-aaaa, dd/mm/aaaa, aaaa-mm-dd o fecha de Excel', () => {
    expect(leerFechaDelArchivo('02-11-2026')).toBe('2026-11-02');
    expect(leerFechaDelArchivo('2/11/2026')).toBe('2026-11-02');
    expect(leerFechaDelArchivo(' 2026-11-02 ')).toBe('2026-11-02');
    // Una celda de fecha de Excel llega a medianoche en UTC.
    expect(leerFechaDelArchivo('2026-11-02T00:00:00.000Z')).toBe('2026-11-02');
    expect(leerFechaDelArchivo('2028-12-31T00:00:00Z')).toBe('2028-12-31');
  });

  test('C.2 RN-20 rechaza las fechas que no existen o que no se pueden leer', () => {
    for (const texto of [
      '31-02-2026',
      '2026-13-01',
      '02-11-26',
      '11/2026',
      'mañana',
      '2026-11-02T15:30:00.000Z',
    ]) {
      expect(leerFechaDelArchivo(texto), texto).toBeNull();
    }
  });

  test('C.2 RN-20 reconoce el tipo de origen por su nombre o su código, sin importar mayúsculas ni tildes', () => {
    expect(leerTipoDeOrigen('Orden de compra')).toBe('ORDEN_COMPRA');
    expect(leerTipoDeOrigen(' ORDEN DE COMPRA ')).toBe('ORDEN_COMPRA');
    expect(leerTipoDeOrigen('ORDEN_COMPRA')).toBe('ORDEN_COMPRA');
    expect(leerTipoDeOrigen('convenio')).toBe('CONVENIO');
    expect(leerTipoDeOrigen('Proyecto')).toBe('PROYECTO');
    expect(leerTipoDeOrigen('Compra')).toBeNull();
    expect(leerTipoDeOrigen('')).toBeNull();
  });
});

describe('C.2 lote de carga', () => {
  test('C.2 RN-24 la unidad del lote es la común más baja de sus tarjetas, por segmentos de la ruta', () => {
    expect(rutaComun(['/nac/r08/rf-041/', '/nac/r08/rf-042/'])).toBe('/nac/r08/');
    expect(rutaComun(['/nac/r08/rf-041/', '/nac/r08/'])).toBe('/nac/r08/');
    expect(rutaComun(['/nac/r08/rf-041/'])).toBe('/nac/r08/rf-041/');
    expect(rutaComun(['/nac/r08/', '/nac/r13/'])).toBe('/nac/');
    // «r1» no es la unidad superior de «r10»: se comparan segmentos, no letras.
    expect(rutaComun(['/nac/r1/', '/nac/r10/'])).toBe('/nac/');
  });

  test('C.2 RN-24 anular un lote exige elegir el motivo y limita el detalle', () => {
    const pedido = { loteId: ID, version: 0, motivoId: ID, detalle: '' };
    expect(esquemaDeAnulacionDeLote.safeParse(pedido).success).toBe(true);
    const sinMotivo = esquemaDeAnulacionDeLote.safeParse({ ...pedido, motivoId: '' });
    expect(sinMotivo.error?.issues.map((problema) => problema.message)).toEqual([
      'Elija el motivo de la anulación.',
    ]);
    const largo = esquemaDeAnulacionDeLote.safeParse({ ...pedido, detalle: 'x'.repeat(501) });
    expect(largo.success).toBe(false);
  });
});

describe('C.2 plantilla de la carga masiva', () => {
  test('C.2 RN-19 RN-20 la plantilla trae la hoja «Tarjetas» solo con los encabezados y la hoja «Instrucciones» con cada columna', async () => {
    const archivo = await armarPlantillaDeTarjetas(5000);

    const hojas = await readXlsxFile(Buffer.from(archivo));

    expect(hojas.map((hoja) => hoja.sheet)).toEqual(['Tarjetas', 'Instrucciones']);
    const [tarjetas, instrucciones] = hojas;
    // Sin filas de ejemplo: nada se carga por error.
    expect(tarjetas?.data).toEqual([
      COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => columna.titulo),
    ]);
    expect(tarjetas?.data[0]).toEqual([
      'Identificador',
      'RUT del proveedor',
      'Tipo de origen',
      'Número de origen',
      'Monto',
      'Código de imputación',
      'Código de cuenta contable',
      'Fecha de adquisición',
      'Fecha de vencimiento',
      'Código de unidad',
    ]);
    const filas = instrucciones?.data ?? [];
    expect(filas.flat()).toContain(
      'Nunca escriba la clave, el PIN ni el código de canje de una tarjeta.',
    );
    expect(String(filas[1]?.[0])).toContain('hasta 5.000 filas');
    const columnas = filas.slice(-COLUMNAS_DE_LA_CARGA_DE_TARJETAS.length);
    expect(columnas.map((fila) => [fila[0], fila[1], fila[3]])).toEqual(
      COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => [
        columna.titulo,
        columna.obligatoria ? 'Sí' : 'No',
        columna.ejemplo,
      ]),
    );
  });
});

describe('BASE almacén de documentos en disco', () => {
  let carpeta: string;

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'almacen-'));
  });

  afterEach(async () => {
    await rm(carpeta, { recursive: true, force: true });
  });

  test('BASE la clave lleva año, mes y un identificador aleatorio, sin el nombre del archivo', () => {
    const clave = nuevaClaveDeAlmacen(new Date('2026-12-07T15:00:00.000Z'));
    expect(clave).toMatch(
      /^2026\/12\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(nuevaClaveDeAlmacen(new Date('2026-12-07T15:00:00.000Z'))).not.toBe(clave);
  });

  test('BASE guarda y lee un archivo sin cambiarlo, y nunca reemplaza uno guardado', async () => {
    const almacen = crearAlmacenLocal(carpeta);
    const clave = nuevaClaveDeAlmacen(new Date('2026-12-07T15:00:00.000Z'));
    const contenido = new TextEncoder().encode('identificador;monto\nGC-0001;50000\n');

    await almacen.guardar(clave, contenido);

    expect(await almacen.leer(clave)).toEqual(contenido);
    expect(new Uint8Array(await readFile(join(carpeta, ...clave.split('/'))))).toEqual(contenido);
    await expect(almacen.guardar(clave, new Uint8Array([1, 2, 3]))).rejects.toThrow();
    expect(await almacen.leer(clave)).toEqual(contenido);
  });

  test('BASE rechaza las claves que no generó la plataforma, para no escribir fuera de su carpeta', async () => {
    const almacen = crearAlmacenLocal(carpeta);
    for (const clave of [
      '../afuera.txt',
      '2026/12/../../afuera',
      'C:/Windows/afuera',
      '2026/12/nombre-del-archivo.xlsx',
      '',
    ]) {
      await expect(almacen.guardar(clave, new Uint8Array([1])), clave).rejects.toThrow(
        'Clave de almacén inválida',
      );
      await expect(almacen.leer(clave), clave).rejects.toThrow('Clave de almacén inválida');
    }
  });
});
