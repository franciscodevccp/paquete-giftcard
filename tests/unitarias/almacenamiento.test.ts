import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { nuevaClaveDeAlmacen } from '@/server/almacenamiento';
import { crearAlmacenGcs, type BucketDelAlmacen } from '@/server/almacenamiento/gcs';
import { crearAlmacenLocal } from '@/server/almacenamiento/local';

/**
 * Adaptadores del almacén de documentos (T4.1: I.5; docs/07-arquitectura-y-stack.md, «Adaptadores»).
 * El de Google Cloud Storage se prueba con un bucket de mentira: las pruebas nunca llaman al
 * servicio real.
 */

const AHORA = new Date('2026-12-09T15:00:00.000Z');
const CLAVES_AJENAS = ['../afuera.txt', '2026/12/../../afuera', 'C:/Windows/afuera', ''];

let carpeta: string;

beforeEach(async () => {
  carpeta = await mkdtemp(join(tmpdir(), 'almacen-'));
});

afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

/** Un bucket en memoria que anota cada llamada, con la semántica de las precondiciones de GCS. */
function bucketDePrueba() {
  const objetos = new Map<string, Uint8Array>();
  const llamadas: { metodo: string; clave: string; opciones?: unknown }[] = [];
  const bucket = {
    file(clave: string) {
      return {
        save(
          contenido: Uint8Array,
          opciones: { preconditionOpts?: { ifGenerationMatch?: number } },
        ) {
          llamadas.push({ metodo: 'save', clave, opciones });
          // `ifGenerationMatch: 0`: falla si el objeto ya existe.
          if (opciones.preconditionOpts?.ifGenerationMatch === 0 && objetos.has(clave)) {
            return Promise.reject(new Error('412 Precondition Failed'));
          }
          objetos.set(clave, new Uint8Array(contenido));
          return Promise.resolve();
        },
        download() {
          llamadas.push({ metodo: 'download', clave });
          const contenido = objetos.get(clave);
          if (!contenido) return Promise.reject(new Error('404 No such object'));
          return Promise.resolve([Buffer.from(contenido)]);
        },
        delete(opciones: { ignoreNotFound?: boolean }) {
          llamadas.push({ metodo: 'delete', clave, opciones });
          if (!objetos.delete(clave) && !opciones.ignoreNotFound) {
            return Promise.reject(new Error('404 No such object'));
          }
          return Promise.resolve([{}]);
        },
      };
    },
  } as unknown as BucketDelAlmacen;
  return { bucket, objetos, llamadas };
}

describe('I.5 almacén en disco', () => {
  test('I.5 borra el archivo de un documento que no llegó a guardarse, y no falla si ya no está', async () => {
    const almacen = crearAlmacenLocal(carpeta);
    const clave = nuevaClaveDeAlmacen(AHORA);
    await almacen.guardar(clave, new Uint8Array([1, 2, 3]));

    await almacen.eliminar(clave);

    await expect(almacen.leer(clave)).rejects.toThrow();
    expect(await readdir(join(carpeta, '2026', '12'))).toEqual([]);
    await expect(almacen.eliminar(clave)).resolves.toBeUndefined();
  });

  test('I.5 no borra fuera de su carpeta: rechaza las claves que no generó la plataforma', async () => {
    const almacen = crearAlmacenLocal(carpeta);
    for (const clave of CLAVES_AJENAS) {
      await expect(almacen.eliminar(clave), clave).rejects.toThrow('Clave de almacén inválida');
    }
  });
});

describe('I.5 almacén en Google Cloud Storage', () => {
  test('I.5 guarda sin reemplazar nunca un objeto, lee y borra, siempre con claves de la plataforma', async () => {
    const { bucket, objetos, llamadas } = bucketDePrueba();
    let pedidos = 0;
    const almacen = crearAlmacenGcs(() => {
      pedidos += 1;
      return Promise.resolve(bucket);
    });
    const clave = nuevaClaveDeAlmacen(AHORA);
    const contenido = new Uint8Array([37, 80, 68, 70]);

    await almacen.guardar(clave, contenido);
    expect(llamadas[0]).toEqual({
      metodo: 'save',
      clave,
      opciones: {
        resumable: false,
        contentType: 'application/octet-stream',
        preconditionOpts: { ifGenerationMatch: 0 },
      },
    });
    expect(await almacen.leer(clave)).toEqual(contenido);

    // Con la misma clave, la precondición impide reemplazarlo.
    await expect(almacen.guardar(clave, new Uint8Array([1]))).rejects.toThrow('412');
    expect(await almacen.leer(clave)).toEqual(contenido);

    await almacen.eliminar(clave);
    expect(objetos.has(clave)).toBe(false);
    await expect(almacen.eliminar(clave)).resolves.toBeUndefined();

    // El bucket se pidió una sola vez, al primer uso.
    expect(pedidos).toBe(1);
  });

  test('I.5 rechaza las claves que no generó la plataforma sin llamar al bucket', async () => {
    const { bucket, llamadas } = bucketDePrueba();
    const almacen = crearAlmacenGcs(() => Promise.resolve(bucket));
    for (const clave of [...CLAVES_AJENAS, '2026/12/nombre-del-archivo.pdf']) {
      await expect(almacen.guardar(clave, new Uint8Array([1])), clave).rejects.toThrow(
        'Clave de almacén inválida',
      );
      await expect(almacen.leer(clave), clave).rejects.toThrow('Clave de almacén inválida');
      await expect(almacen.eliminar(clave), clave).rejects.toThrow('Clave de almacén inválida');
    }
    expect(llamadas).toEqual([]);
  });
});
