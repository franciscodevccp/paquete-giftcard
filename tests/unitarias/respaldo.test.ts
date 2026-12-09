import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Writable } from 'node:stream';

import { parse } from 'dotenv';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { AlmacenDeRespaldos } from '@/server/almacenamiento/respaldos';
import {
  crearAlmacenDeRespaldosGcs,
  TAMANO_DEL_TROZO_DE_SUBIDA,
  type BucketDeRespaldos,
} from '@/server/almacenamiento/respaldos-gcs';
import { crearAlmacenDeRespaldosLocal } from '@/server/almacenamiento/respaldos-local';
import { ErrorDeEntorno } from '@/server/entorno';
import {
  cifrar,
  descifrar,
  exigirVolcadoDePgDump,
  LARGO_DE_CABECERA,
  Medidor,
} from '@/server/respaldo/cifrado';
import { ejecutarOrden, formatearTamano, type Consola } from '@/server/respaldo/consola';
import { configuracionDeRespaldo } from '@/server/respaldo/entorno';
import { ErrorDeRespaldo } from '@/server/respaldo/errores';
import {
  aplicarRetencion,
  guardarRespaldo,
  leerNombreDeRespaldo,
  leerRespaldo,
  listarRespaldos,
  nombreDeRespaldo,
  verificarRespaldo,
} from '@/server/respaldo/respaldos';
import { respaldosVencidos, type RespaldoParaRetener } from '@/server/respaldo/retencion';

// Las pruebas nunca llaman al servicio real: con ALMACEN_PROVEEDOR=gcs, el bucket del entorno es el
// bucket de mentira que entrega cada prueba.
const { bucketDelEntorno } = vi.hoisted(() => ({ bucketDelEntorno: vi.fn() }));
vi.mock('@/server/almacenamiento/gcs', async (importarOriginal) => ({
  ...(await importarOriginal<Record<string, unknown>>()),
  bucketDelEntorno,
}));

const CLAVE = 'clave-de-las-pruebas-del-respaldo-de-la-base';
const OTRA_CLAVE = 'otra-clave-de-las-pruebas-del-respaldo-de-la-base';
const LARGO_DE_ETIQUETA = 16;
const UN_DIA = 24 * 60 * 60 * 1000;

/** 02:00 de Chile del 09-12-2026, la hora del respaldo diario. */
const AHORA = new Date('2026-12-09T05:00:00Z');
const NOMBRE = '20261209T050000Z-manual';

/** Texto que repite el volcado de prueba, para comprobar que no queda legible en el respaldo. */
const TEXTO_DEL_VOLCADO = 'COPY public.tarjeta (identificador) FROM stdin;\nGC-DEMO-0001\n';

/** Un volcado de prueba: empieza como los de `pg_dump --format=custom`. */
function volcadoDePrueba(repeticiones = 1000): Buffer {
  return Buffer.concat([
    Buffer.from('PGDMP', 'ascii'),
    Buffer.from(TEXTO_DEL_VOLCADO.repeat(repeticiones), 'utf8'),
    randomBytes(4096),
  ]);
}

/** Entrega un contenido en trozos de los tamaños indicados, que se repiten hasta el final. */
async function* enTrozos(
  contenido: Buffer,
  tamanos: readonly number[] = [Math.max(contenido.length, 1)],
): AsyncGenerator<Uint8Array> {
  let inicio = 0;
  for (let vuelta = 0; inicio < contenido.length; vuelta++) {
    const largo = tamanos[vuelta % tamanos.length] ?? contenido.length;
    yield contenido.subarray(inicio, inicio + largo);
    inicio += largo;
  }
}

async function juntar(contenido: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const trozos: Uint8Array[] = [];
  for await (const trozo of contenido) trozos.push(trozo);
  return Buffer.concat(trozos);
}

const sha256 = (contenido: Uint8Array) => createHash('sha256').update(contenido).digest('hex');

/** Copia de un contenido con un bit cambiado en la posición indicada. */
function conUnBitCambiado(contenido: Buffer, posicion: number): Buffer {
  const copia = Buffer.from(contenido);
  copia.writeUInt8(copia.readUInt8(posicion) ^ 0x01, posicion);
  return copia;
}

/**
 * Un bucket en memoria con lo que usa el almacén de respaldos, que anota cada llamada, con la
 * semántica de Google Cloud Storage: un objeto se publica solo cuando su subida termina, y la
 * precondición `ifGenerationMatch: 0` rechaza la subida si el objeto ya existe.
 */
function bucketDeRespaldosDePrueba(objetosIniciales: Record<string, string> = {}) {
  const objetos = new Map(
    Object.entries(objetosIniciales).map(([clave, texto]) => [clave, Buffer.from(texto)]),
  );
  const llamadas: { metodo: string; clave: string; opciones?: unknown }[] = [];
  const noExiste = () => new Error('404 No such object');
  const bucket = {
    file(clave: string) {
      return {
        createWriteStream(opciones: { preconditionOpts?: { ifGenerationMatch?: number } }) {
          llamadas.push({ metodo: 'createWriteStream', clave, opciones });
          const trozos: Buffer[] = [];
          return new Writable({
            write(trozo: Buffer, _codificacion, listo) {
              trozos.push(Buffer.from(trozo));
              listo();
            },
            final(listo) {
              if (opciones.preconditionOpts?.ifGenerationMatch === 0 && objetos.has(clave)) {
                listo(new Error('412 Precondition Failed'));
                return;
              }
              objetos.set(clave, Buffer.concat(trozos));
              listo();
            },
          });
        },
        createReadStream() {
          llamadas.push({ metodo: 'createReadStream', clave });
          const contenido = objetos.get(clave);
          if (contenido) return Readable.from([contenido]);
          return new Readable({
            read() {
              this.destroy(noExiste());
            },
          });
        },
        delete() {
          llamadas.push({ metodo: 'delete', clave });
          return objetos.delete(clave) ? Promise.resolve([{}]) : Promise.reject(noExiste());
        },
      };
    },
    getFiles(opciones: { prefix?: string }) {
      llamadas.push({ metodo: 'getFiles', clave: opciones.prefix ?? '', opciones });
      const archivos = [...objetos]
        .filter(([clave]) => clave.startsWith(opciones.prefix ?? ''))
        .map(([name, contenido]) => ({ name, metadata: { size: String(contenido.length) } }));
      return Promise.resolve([archivos]);
    },
  } as unknown as BucketDeRespaldos;
  return { bucket, objetos, llamadas };
}

/**
 * Plazo de los grupos que cifran o descifran: scrypt deriva la llave con unos 32 MiB de memoria a
 * propósito, alrededor de una décima de segundo por archivo, y cada prueba la deriva varias veces.
 * Con el equipo cargado por varios carriles, K.22 superó el plazo de 5 s de Vitest. No es una prueba
 * de rendimiento: el plazo solo evita que la carga del equipo la haga fallar.
 */
const PLAZO_CON_SCRYPT = { timeout: 30_000 };

describe('K.22 cifrado de los respaldos', PLAZO_CON_SCRYPT, () => {
  test('K.19 K.22 descifra lo que cifró, aunque el contenido llegue en trozos de cualquier tamaño', async () => {
    const volcado = volcadoDePrueba();
    const cifrado = await juntar(cifrar(enTrozos(volcado, [1, 7, 4096, 65_536]), CLAVE));

    expect(cifrado.length).toBe(LARGO_DE_CABECERA + volcado.length + LARGO_DE_ETIQUETA);
    expect(cifrado.subarray(0, 8).toString('ascii')).toBe('RESPALDO');
    // El contenido no queda legible en el archivo cifrado.
    expect(cifrado.includes(Buffer.from('GC-DEMO-0001'))).toBe(false);

    for (const tamanos of [[1], [5, 40], [LARGO_DE_CABECERA], [53, 16], [cifrado.length]]) {
      const descifrado = await juntar(descifrar(enTrozos(cifrado, tamanos), CLAVE));
      expect(descifrado.equals(volcado), `trozos de ${tamanos.join(', ')} bytes`).toBe(true);
    }
  });

  test('K.22 cada archivo lleva su propia sal y su propio vector inicial', async () => {
    const volcado = volcadoDePrueba(10);
    const primero = await juntar(cifrar(enTrozos(volcado), CLAVE));
    const segundo = await juntar(cifrar(enTrozos(volcado), CLAVE));

    expect(primero.subarray(0, 9).equals(segundo.subarray(0, 9))).toBe(true);
    expect(
      primero.subarray(9, LARGO_DE_CABECERA).equals(segundo.subarray(9, LARGO_DE_CABECERA)),
    ).toBe(false);
    expect(primero.subarray(LARGO_DE_CABECERA).equals(segundo.subarray(LARGO_DE_CABECERA))).toBe(
      false,
    );
  });

  test('K.22 rechaza un respaldo alterado, incompleto o leído con otra clave', async () => {
    const cifrado = await juntar(cifrar(enTrozos(volcadoDePrueba(50)), CLAVE));
    const casos: [string, Buffer, string][] = [
      ['un bit de la sal', conUnBitCambiado(cifrado, 10), CLAVE],
      ['un bit del vector inicial', conUnBitCambiado(cifrado, 30), CLAVE],
      ['un bit de los datos', conUnBitCambiado(cifrado, LARGO_DE_CABECERA + 100), CLAVE],
      ['un bit de la etiqueta', conUnBitCambiado(cifrado, cifrado.length - 1), CLAVE],
      ['sin su último byte', cifrado.subarray(0, -1), CLAVE],
      ['sin su último trozo', cifrado.subarray(0, -500), CLAVE],
      ['con un byte de más', Buffer.concat([cifrado, Buffer.of(0)]), CLAVE],
      ['con otra clave', cifrado, OTRA_CLAVE],
    ];
    for (const [caso, archivo, clave] of casos) {
      await expect(juntar(descifrar(enTrozos(archivo, [1000]), clave)), caso).rejects.toThrow(
        'El respaldo no se pudo autenticar',
      );
    }
  });

  test('K.22 rechaza un archivo que no es un respaldo cifrado de la plataforma', async () => {
    const cifrado = await juntar(cifrar(enTrozos(volcadoDePrueba(10)), CLAVE));
    const casos: [string, Buffer, string][] = [
      ['vacío', Buffer.alloc(0), 'está vacío o incompleto'],
      ['sin cabecera completa', cifrado.subarray(0, LARGO_DE_CABECERA - 1), 'vacío o incompleto'],
      ['solo la cabecera', cifrado.subarray(0, LARGO_DE_CABECERA), 'le falta su etiqueta'],
      ['un volcado sin cifrar', volcadoDePrueba(10), 'no es un respaldo cifrado'],
      ['otra marca', conUnBitCambiado(cifrado, 0), 'no es un respaldo cifrado'],
      ['otra versión', conUnBitCambiado(cifrado, 8), 'versión de formato desconocida (0)'],
    ];
    for (const [caso, archivo, mensaje] of casos) {
      const descifrado = juntar(descifrar(enTrozos(archivo), CLAVE));
      await expect(descifrado, caso).rejects.toThrow(ErrorDeRespaldo);
      await expect(juntar(descifrar(enTrozos(archivo), CLAVE)), caso).rejects.toThrow(mensaje);
    }
  });

  test('K.22 mide el tamaño y la huella SHA-256 de lo que pasa, sin cambiarlo', async () => {
    const volcado = volcadoDePrueba(10);
    const medidor = new Medidor();
    expect(() => medidor.huella).toThrow('todavía no termina');
    const pasado = await juntar(medidor.medir(enTrozos(volcado, [100])));
    expect(pasado.equals(volcado)).toBe(true);
    expect(medidor.huella).toEqual({ bytes: volcado.length, sha256: sha256(volcado) });
  });
});

describe('K.20 volcado que recibe el respaldo', () => {
  test('K.20 deja pasar un volcado de pg_dump sin cambiarlo, aunque llegue de a un byte', async () => {
    const volcado = volcadoDePrueba(3);
    const pasado = await juntar(exigirVolcadoDePgDump(enTrozos(volcado, [1])));
    expect(pasado.equals(volcado)).toBe(true);
  });

  test('K.20 rechaza una entrada vacía o que no es un volcado de pg_dump en formato personalizado', async () => {
    const casos: [Buffer, string][] = [
      [Buffer.alloc(0), 'El volcado está vacío o incompleto'],
      [Buffer.from('PGD'), 'El volcado está vacío o incompleto'],
      [Buffer.from('pg_dump: error: connection to server failed'), 'no es un volcado de pg_dump'],
      // Un volcado en texto (--format=plain) tampoco sirve: la restauración usa pg_restore.
      [Buffer.from('--\n-- PostgreSQL database dump\n--\n'), 'no es un volcado de pg_dump'],
    ];
    for (const [entrada, mensaje] of casos) {
      await expect(juntar(exigirVolcadoDePgDump(enTrozos(entrada, [2])))).rejects.toThrow(mensaje);
    }
  });
});

describe('I.9 K.20 retención de los respaldos', () => {
  /** Un respaldo diario a las 02:00 de Chile de cada día, entre las dos fechas. */
  function respaldosDiarios(desde: string, hasta: string): RespaldoParaRetener[] {
    const respaldos: RespaldoParaRetener[] = [];
    const fin = new Date(`${hasta}T05:00:00Z`).getTime();
    for (
      let instante = new Date(`${desde}T05:00:00Z`).getTime();
      instante <= fin;
      instante += UN_DIA
    ) {
      const fecha = new Date(instante);
      respaldos.push({ nombre: nombreDeRespaldo(fecha, 'diario'), fecha, verificado: true });
    }
    return respaldos;
  }

  const dia = (fecha: Date) => fecha.toISOString().slice(0, 10);

  test('I.9 K.20 conserva los respaldos de los últimos 35 días y el primero de cada mes durante 24 meses', () => {
    const respaldos = respaldosDiarios('2024-06-01', '2026-12-09');
    const vencidos = respaldosVencidos(respaldos, new Date('2026-12-09T05:30:00Z'));
    const conservados = respaldos.filter((respaldo) => !vencidos.includes(respaldo.nombre));

    // El primero de cada mes, de enero de 2025 a noviembre de 2026: con diciembre, 24 meses.
    const mensuales = Array.from({ length: 23 }, (_, mes) => dia(new Date(Date.UTC(2025, mes, 1))));
    // Los 35 días que terminan hoy: del 05-11-2026 al 09-12-2026.
    const diarios = Array.from({ length: 35 }, (_, n) => dia(new Date(Date.UTC(2026, 10, 5 + n))));
    expect(conservados.map((respaldo) => dia(respaldo.fecha))).toEqual([...mensuales, ...diarios]);

    // Se borran del más antiguo al más reciente, y el mes 25 ya no se conserva.
    expect(vencidos[0]).toBe('20240601T050000Z-diario');
    expect(vencidos).toContain('20241201T050000Z-diario');
    expect(vencidos).toEqual([...vencidos].sort());
    expect(vencidos).toHaveLength(respaldos.length - 58);
  });

  test('I.9 K.20 el mes de cada respaldo es el de Chile', () => {
    // El 01-01-2026 a las 02:30 UTC todavía es 31-12-2025 en Chile.
    const respaldos = [
      { nombre: 'diciembre', fecha: new Date('2025-12-15T05:00:00Z'), verificado: true },
      { nombre: 'fin-de-anio', fecha: new Date('2026-01-01T02:30:00Z'), verificado: true },
      { nombre: 'enero', fecha: new Date('2026-01-01T05:00:00Z'), verificado: true },
    ];
    expect(respaldosVencidos(respaldos, AHORA)).toEqual(['fin-de-anio']);
  });

  test('I.9 K.20 el respaldo de cada mes es el primero que se verificó', () => {
    const respaldos = [
      { nombre: 'marzo-sin-verificar', fecha: new Date('2026-03-01T05:00:00Z'), verificado: false },
      { nombre: 'marzo-verificado', fecha: new Date('2026-03-02T05:00:00Z'), verificado: true },
      { nombre: 'marzo-siguiente', fecha: new Date('2026-03-03T05:00:00Z'), verificado: true },
      // Si ninguno del mes se verificó, se conserva el primero.
      { nombre: 'abril-primero', fecha: new Date('2026-04-01T05:00:00Z'), verificado: false },
      { nombre: 'abril-segundo', fecha: new Date('2026-04-02T05:00:00Z'), verificado: false },
    ];
    expect(respaldosVencidos(respaldos, AHORA)).toEqual([
      'marzo-sin-verificar',
      'marzo-siguiente',
      'abril-segundo',
    ]);
  });

  test('K.20 el nombre de cada respaldo lleva su fecha en UTC y su tipo', () => {
    expect(nombreDeRespaldo(new Date('2026-12-09T05:00:07.900Z'), 'diario')).toBe(
      '20261209T050007Z-diario',
    );
    expect(leerNombreDeRespaldo('20261209T050007Z-manual')).toEqual({
      fecha: new Date('2026-12-09T05:00:07Z'),
      tipo: 'manual',
    });
    for (const nombre of [
      '20260231T050000Z-diario',
      '20261209T050000Z-semanal',
      '20261209T050000-diario',
      '20261209T050000Z-diario.cifrado',
      '../20261209T050000Z-diario',
    ]) {
      expect(leerNombreDeRespaldo(nombre), nombre).toBeNull();
    }
  });
});

describe('K.19 K.20 K.22 respaldos en el almacén', PLAZO_CON_SCRYPT, () => {
  let carpeta: string;
  let almacen: AlmacenDeRespaldos;

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'respaldos-'));
    almacen = crearAlmacenDeRespaldosLocal(carpeta);
  });

  afterEach(async () => {
    await rm(carpeta, { recursive: true, force: true });
  });

  function guardar(volcado: Buffer, ahora = AHORA, destino = almacen) {
    return guardarRespaldo({
      almacen: destino,
      clave: CLAVE,
      tipo: 'diario',
      volcado: enTrozos(volcado, [65_536]),
      ahora: () => ahora,
    });
  }

  test('K.20 K.22 guarda el respaldo cifrado, lo verifica y escribe su ficha', async () => {
    const volcado = volcadoDePrueba(5000);
    const { ficha, borrados, conservados } = await guardar(volcado);

    expect(ficha).toEqual({
      formato: 1,
      nombre: '20261209T050000Z-diario',
      tipo: 'diario',
      fecha: AHORA.toISOString(),
      volcado: { bytes: volcado.length, sha256: sha256(volcado) },
      cifrado: {
        bytes: LARGO_DE_CABECERA + volcado.length + LARGO_DE_ETIQUETA,
        sha256: ficha.cifrado.sha256,
      },
      verificadoEn: AHORA.toISOString(),
    });
    expect({ borrados, conservados }).toEqual({ borrados: [], conservados: 1 });
    expect((await readdir(carpeta)).sort()).toEqual([
      '20261209T050000Z-diario.cifrado',
      '20261209T050000Z-diario.json',
    ]);

    const cifrado = await readFile(join(carpeta, '20261209T050000Z-diario.cifrado'));
    expect(sha256(cifrado)).toBe(ficha.cifrado.sha256);
    expect(cifrado.includes(Buffer.from('GC-DEMO-0001'))).toBe(false);
    // Ni el respaldo ni su ficha guardan la clave.
    const textoDeLaFicha = await readFile(join(carpeta, '20261209T050000Z-diario.json'), 'utf8');
    expect(JSON.parse(textoDeLaFicha)).toEqual(ficha);
    expect(textoDeLaFicha).not.toContain(CLAVE);
    expect(cifrado.includes(Buffer.from(CLAVE))).toBe(false);

    expect(await listarRespaldos(almacen)).toEqual([
      { nombre: ficha.nombre, fecha: AHORA, tipo: 'diario', bytes: cifrado.length, ficha },
    ]);
  });

  test('K.19 entrega el volcado original de un respaldo verificado', async () => {
    const volcado = volcadoDePrueba();
    const { ficha } = await guardar(volcado);

    await expect(
      verificarRespaldo({ almacen, clave: CLAVE, nombre: ficha.nombre }),
    ).resolves.toMatchObject({ nombre: ficha.nombre, ficha });
    const leido = await juntar(leerRespaldo({ almacen, clave: CLAVE, nombre: ficha.nombre }));
    expect(leido.equals(volcado)).toBe(true);
    await expect(
      juntar(leerRespaldo({ almacen, clave: CLAVE, nombre: '20261209T050000Z-manual' })),
    ).rejects.toThrow('No existe el respaldo «20261209T050000Z-manual»');
  });

  test('K.22 la verificación detecta un respaldo alterado en el almacén o una ficha que no coincide', async () => {
    const { ficha } = await guardar(volcadoDePrueba());
    const rutaDelRespaldo = join(carpeta, `${ficha.nombre}.cifrado`);
    const original = await readFile(rutaDelRespaldo);
    const dependencias = { almacen, clave: CLAVE, nombre: ficha.nombre };

    await writeFile(rutaDelRespaldo, conUnBitCambiado(original, LARGO_DE_CABECERA + 10));
    await expect(verificarRespaldo(dependencias)).rejects.toThrow('no se pudo autenticar');
    await expect(juntar(leerRespaldo(dependencias))).rejects.toThrow('no se pudo autenticar');

    await writeFile(rutaDelRespaldo, original);
    await expect(verificarRespaldo({ ...dependencias, clave: OTRA_CLAVE })).rejects.toThrow(
      'no se pudo autenticar',
    );

    const otraHuella = { ...ficha, volcado: { ...ficha.volcado, sha256: '0'.repeat(64) } };
    await writeFile(join(carpeta, `${ficha.nombre}.json`), JSON.stringify(otraHuella));
    await expect(verificarRespaldo(dependencias)).rejects.toThrow(
      'no coincide con las huellas de su ficha',
    );
    await expect(juntar(leerRespaldo(dependencias))).rejects.toThrow(
      'no coincide con la huella de su ficha',
    );
  });

  test('K.20 no guarda una entrada que no es un volcado de pg_dump', async () => {
    await expect(
      guardar(Buffer.from('pg_dump: error: connection to server failed')),
    ).rejects.toThrow('no es un volcado de pg_dump');
    await expect(guardar(Buffer.alloc(0))).rejects.toThrow('El volcado está vacío o incompleto');
    expect(await readdir(carpeta)).toEqual([]);
  });

  test('K.20 K.22 un respaldo que no pasa su verificación se borra y no deja ficha', async () => {
    // Un almacén que, al volver a leer, entrega alterado lo que guardó.
    const defectuoso: AlmacenDeRespaldos = {
      ...almacen,
      leer: async function* (nombre) {
        for await (const trozo of almacen.leer(nombre)) {
          yield conUnBitCambiado(Buffer.from(trozo), 0x30);
        }
      },
    };
    await expect(guardar(volcadoDePrueba(), AHORA, defectuoso)).rejects.toThrow(ErrorDeRespaldo);
    expect(await readdir(carpeta)).toEqual([]);
  });

  test('I.9 K.20 al guardar aplica la retención y borra cada respaldo vencido con su ficha', async () => {
    const primeroDeEnero = (await guardar(volcadoDePrueba(10), new Date('2026-01-10T05:00:00Z')))
      .ficha.nombre;
    const vencido = (await guardar(volcadoDePrueba(10), new Date('2026-01-20T05:00:00Z'))).ficha
      .nombre;

    const { ficha, borrados, conservados } = await guardar(volcadoDePrueba(10));
    expect({ borrados, conservados }).toEqual({ borrados: [vencido], conservados: 2 });
    expect((await readdir(carpeta)).sort()).toEqual(
      [primeroDeEnero, ficha.nombre].flatMap((nombre) => [`${nombre}.cifrado`, `${nombre}.json`]),
    );
  });

  test('K.20 la retención borra las fichas que perdieron su respaldo', async () => {
    const { ficha } = await guardar(volcadoDePrueba(10));
    await writeFile(join(carpeta, '20260101T050000Z-diario.json'), '{}');

    await expect(aplicarRetencion(almacen, AHORA)).resolves.toEqual({
      borrados: [],
      conservados: 1,
    });
    expect((await readdir(carpeta)).sort()).toEqual([
      `${ficha.nombre}.cifrado`,
      `${ficha.nombre}.json`,
    ]);
  });
});

describe('BASE almacén de respaldos en disco', () => {
  let carpeta: string;
  let almacen: AlmacenDeRespaldos;

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'respaldos-'));
    almacen = crearAlmacenDeRespaldosLocal(carpeta);
  });

  afterEach(async () => {
    await rm(carpeta, { recursive: true, force: true });
  });

  test('BASE no reemplaza un archivo guardado ni deja archivos a medias', async () => {
    await almacen.guardar('a.cifrado', enTrozos(Buffer.from('uno')));
    await expect(almacen.guardar('a.cifrado', enTrozos(Buffer.from('otro')))).rejects.toThrow();
    expect((await juntar(almacen.leer('a.cifrado'))).toString()).toBe('uno');

    async function* seCorta(): AsyncGenerator<Uint8Array> {
      yield Buffer.from('una parte');
      throw new Error('La entrada se cortó.');
    }
    await expect(almacen.guardar('b.cifrado', seCorta())).rejects.toThrow('La entrada se cortó.');
    expect(await readdir(carpeta)).toEqual(['a.cifrado']);
    expect(await almacen.listar()).toEqual([{ nombre: 'a.cifrado', bytes: 3 }]);

    await almacen.borrar('a.cifrado');
    expect(await almacen.listar()).toEqual([]);
  });

  test('BASE rechaza los nombres que salen de su carpeta y no lista los archivos temporales', async () => {
    for (const nombre of ['../fuera', '..', 'a..b', '.oculto', 'a/b', 'a\\b', '']) {
      await expect(almacen.guardar(nombre, enTrozos(Buffer.from('x'))), nombre).rejects.toThrow(
        'Nombre de archivo de respaldo inválido',
      );
    }
    await writeFile(join(carpeta, '.a.cifrado.parcial'), 'x');
    await mkdir(join(carpeta, 'subcarpeta'));
    expect(await almacen.listar()).toEqual([]);
    expect(await crearAlmacenDeRespaldosLocal(join(carpeta, 'no-existe')).listar()).toEqual([]);
  });
});

describe('I.9 K.20 almacén de respaldos en el bucket', PLAZO_CON_SCRYPT, () => {
  test('K.20 guarda cada respaldo en la carpeta respaldos/ del bucket y nunca reemplaza un objeto', async () => {
    const { bucket, objetos, llamadas } = bucketDeRespaldosDePrueba();
    let pedidos = 0;
    const almacen = crearAlmacenDeRespaldosGcs(() => {
      pedidos += 1;
      return Promise.resolve(bucket);
    });

    await almacen.guardar('a.cifrado', enTrozos(Buffer.from('uno')));
    expect(llamadas).toEqual([
      {
        metodo: 'createWriteStream',
        clave: 'respaldos/a.cifrado',
        opciones: {
          resumable: true,
          chunkSize: TAMANO_DEL_TROZO_DE_SUBIDA,
          contentType: 'application/octet-stream',
          preconditionOpts: { ifGenerationMatch: 0 },
        },
      },
    ]);
    // Trozos de 16 MiB: múltiplo de 256 KiB y al menos 8 MiB, como pide la biblioteca.
    expect(TAMANO_DEL_TROZO_DE_SUBIDA % (256 * 1024)).toBe(0);
    expect(TAMANO_DEL_TROZO_DE_SUBIDA).toBeGreaterThanOrEqual(8 * 1024 * 1024);
    expect(objetos.get('respaldos/a.cifrado')?.toString()).toBe('uno');
    expect((await juntar(almacen.leer('a.cifrado'))).toString()).toBe('uno');

    // Con el mismo nombre, la precondición impide reemplazarlo.
    await expect(almacen.guardar('a.cifrado', enTrozos(Buffer.from('otro')))).rejects.toThrow(
      '412',
    );
    expect((await juntar(almacen.leer('a.cifrado'))).toString()).toBe('uno');

    // El bucket se pidió una sola vez, al primer uso.
    expect(pedidos).toBe(1);
  });

  test('K.20 una subida que se corta a mitad de camino no deja nada en el bucket', async () => {
    const { bucket, objetos } = bucketDeRespaldosDePrueba();
    const almacen = crearAlmacenDeRespaldosGcs(() => Promise.resolve(bucket));

    async function* seCorta(): AsyncGenerator<Uint8Array> {
      yield Buffer.from('una parte');
      throw new Error('La entrada se cortó.');
    }
    await expect(almacen.guardar('b.cifrado', seCorta())).rejects.toThrow('La entrada se cortó.');
    expect([...objetos.keys()]).toEqual([]);
    expect(await almacen.listar()).toEqual([]);
  });

  test('K.20 lista y borra solo los respaldos de su carpeta, con su tamaño', async () => {
    const { bucket } = bucketDeRespaldosDePrueba({
      '2026/12/6f1d1c52-6a43-4c1e-9d1a-2a7c4f7e8b90': 'un documento',
      'respaldos/': '',
      'respaldos/sub/x.cifrado': 'en otra carpeta',
      'respaldos/.a.cifrado.parcial': 'un archivo temporal',
      'respaldos/a.cifrado': 'uno',
      'respaldos/a.json': '{}',
    });
    const almacen = crearAlmacenDeRespaldosGcs(() => Promise.resolve(bucket));

    expect(await almacen.listar()).toEqual([
      { nombre: 'a.cifrado', bytes: 3 },
      { nombre: 'a.json', bytes: 2 },
    ]);

    await almacen.borrar('a.json');
    expect(await almacen.listar()).toEqual([{ nombre: 'a.cifrado', bytes: 3 }]);
    await expect(almacen.borrar('a.json')).rejects.toThrow('404');
    await expect(juntar(almacen.leer('a.json'))).rejects.toThrow('404');
  });

  test('K.20 rechaza los nombres que salen de su carpeta sin llamar al bucket', async () => {
    const { bucket, llamadas } = bucketDeRespaldosDePrueba();
    let pedidos = 0;
    const almacen = crearAlmacenDeRespaldosGcs(() => {
      pedidos += 1;
      return Promise.resolve(bucket);
    });

    for (const nombre of ['../fuera', '..', 'a..b', '.oculto', 'a/b', 'a\\b', '']) {
      await expect(almacen.guardar(nombre, enTrozos(Buffer.from('x'))), nombre).rejects.toThrow(
        'Nombre de archivo de respaldo inválido',
      );
      expect(() => almacen.leer(nombre), nombre).toThrow('Nombre de archivo de respaldo inválido');
      await expect(almacen.borrar(nombre), nombre).rejects.toThrow(
        'Nombre de archivo de respaldo inválido',
      );
    }
    expect({ pedidos, llamadas }).toEqual({ pedidos: 0, llamadas: [] });
  });

  test('I.9 K.20 K.22 el respaldo diario se guarda cifrado, se verifica y se retiene en el bucket', async () => {
    const { bucket, objetos } = bucketDeRespaldosDePrueba();
    const almacen = crearAlmacenDeRespaldosGcs(() => Promise.resolve(bucket));
    const guardar = (volcado: Buffer, ahora: Date) =>
      guardarRespaldo({
        almacen,
        clave: CLAVE,
        tipo: 'diario',
        volcado: enTrozos(volcado, [65_536]),
        ahora: () => ahora,
      });

    const primeroDeEnero = (await guardar(volcadoDePrueba(10), new Date('2026-01-10T05:00:00Z')))
      .ficha.nombre;
    const vencido = (await guardar(volcadoDePrueba(10), new Date('2026-01-20T05:00:00Z'))).ficha
      .nombre;
    const volcado = volcadoDePrueba(5000);
    const { ficha, borrados, conservados } = await guardar(volcado, AHORA);

    expect({ borrados, conservados }).toEqual({ borrados: [vencido], conservados: 2 });
    expect([...objetos.keys()].sort()).toEqual(
      [primeroDeEnero, ficha.nombre].flatMap((nombre) => [
        `respaldos/${nombre}.cifrado`,
        `respaldos/${nombre}.json`,
      ]),
    );
    // En el bucket queda cifrado y sin la clave.
    const cifrado = objetos.get(`respaldos/${ficha.nombre}.cifrado`) ?? Buffer.alloc(0);
    expect(sha256(cifrado)).toBe(ficha.cifrado.sha256);
    expect(cifrado.includes(Buffer.from('GC-DEMO-0001'))).toBe(false);
    expect(cifrado.includes(Buffer.from(CLAVE))).toBe(false);

    await expect(
      verificarRespaldo({ almacen, clave: CLAVE, nombre: ficha.nombre }),
    ).resolves.toMatchObject({ nombre: ficha.nombre, ficha });
    const leido = await juntar(leerRespaldo({ almacen, clave: CLAVE, nombre: ficha.nombre }));
    expect(leido.equals(volcado)).toBe(true);
  });
});

describe('K.19 variables del respaldo', () => {
  const ejemplo = parse(readFileSync('.env.example', 'utf8'));

  function problemas(variables: Record<string, string | undefined>): string[] {
    try {
      configuracionDeRespaldo(variables);
      return [];
    } catch (error) {
      if (error instanceof ErrorDeEntorno) return error.problemas;
      throw error;
    }
  }

  test('K.19 acepta la configuración de .env.example en desarrollo', () => {
    expect(configuracionDeRespaldo(ejemplo)).toEqual({
      clave: ejemplo.RESPALDO_CLAVE,
      almacen: { proveedor: 'local', carpeta: './respaldos-local' },
    });
  });

  test('K.19 exige la clave y la ubicación del almacén de respaldos', () => {
    expect(problemas({ ...ejemplo, RESPALDO_CLAVE: undefined })).toEqual([
      'RESPALDO_CLAVE: es obligatoria',
    ]);
    expect(problemas({ ...ejemplo, RESPALDO_CLAVE: '   ' })).toEqual([
      'RESPALDO_CLAVE: es obligatoria',
    ]);
    expect(problemas({ ...ejemplo, RESPALDO_CLAVE: 'clave-corta' })).toEqual([
      'RESPALDO_CLAVE: debe tener al menos 32 caracteres',
    ]);
    expect(problemas({ ...ejemplo, RESPALDO_RUTA_LOCAL: '' })).toEqual([
      'RESPALDO_RUTA_LOCAL: es obligatoria con ALMACEN_PROVEEDOR=local',
    ]);
    // Con el bucket, su nombre y la credencial, como en el almacén de documentos.
    expect(problemas({ ...ejemplo, ALMACEN_PROVEEDOR: 'gcs' })).toEqual([
      'GCS_BUCKET: es obligatoria con ALMACEN_PROVEEDOR=gcs',
      'GOOGLE_APPLICATION_CREDENTIALS: es obligatoria con ALMACEN_PROVEEDOR=gcs',
    ]);
    const enElBucket = {
      ...ejemplo,
      ALMACEN_PROVEEDOR: 'gcs',
      GCS_BUCKET: 'bucket-de-la-plataforma',
      GOOGLE_APPLICATION_CREDENTIALS: '/run/secrets/gcs-respaldos',
    };
    expect(configuracionDeRespaldo(enElBucket)).toEqual({
      clave: ejemplo.RESPALDO_CLAVE,
      almacen: { proveedor: 'gcs', bucket: 'bucket-de-la-plataforma' },
    });
  });

  test('K.19 fuera de desarrollo exige una clave propia, sin mostrar su valor', () => {
    const demo = { ...ejemplo, ENTORNO: 'demo' };
    expect(() => configuracionDeRespaldo(demo)).toThrow(
      'RESPALDO_CLAVE: usa el valor de ejemplo; fuera de desarrollo se exige una clave propia',
    );
    expect(() => configuracionDeRespaldo(demo)).not.toThrow(ejemplo.RESPALDO_CLAVE);
    expect(problemas({ ...demo, RESPALDO_CLAVE: CLAVE })).toEqual([]);
    expect(problemas({ ...demo, ENTORNO: 'pruebas' })).toEqual([
      'ENTORNO: debe ser desarrollo, demo, produccion',
    ]);
  });
});

describe('K.19 órdenes del respaldo', PLAZO_CON_SCRYPT, () => {
  let raiz: string;
  let carpeta: string;

  beforeEach(async () => {
    raiz = await mkdtemp(join(tmpdir(), 'respaldos-'));
    carpeta = join(raiz, 'almacen');
  });

  afterEach(async () => {
    await rm(raiz, { recursive: true, force: true });
  });

  const variables = () => ({
    ENTORNO: 'desarrollo',
    ALMACEN_PROVEEDOR: 'local',
    RESPALDO_CLAVE: CLAVE,
    RESPALDO_RUTA_LOCAL: carpeta,
  });

  /** Una salida que guarda lo que recibe. */
  function salidaDePrueba() {
    const trozos: Buffer[] = [];
    const salida = new Writable({
      write(trozo: Buffer, _codificacion, listo) {
        trozos.push(Buffer.from(trozo));
        listo();
      },
    });
    return { salida, contenido: () => Buffer.concat(trozos) };
  }

  async function orden(argumentos: string[], cambios: Partial<Consola> = {}) {
    const salida = salidaDePrueba();
    const errores = salidaDePrueba();
    const codigo = await ejecutarOrden(argumentos, {
      variables: variables(),
      entrada: Readable.from([]),
      salida: salida.salida,
      errores: errores.salida,
      ahora: () => AHORA,
      ...cambios,
    });
    return {
      codigo,
      volcado: salida.contenido(),
      salida: salida.contenido().toString('utf8'),
      errores: errores.contenido().toString('utf8'),
    };
  }

  test('K.19 guarda, lista, verifica y lee un respaldo', async () => {
    const volcado = volcadoDePrueba();

    const guardado = await orden(['guardar', 'manual'], { entrada: Readable.from([volcado]) });
    expect(guardado).toMatchObject({ codigo: 0, errores: '' });
    expect(guardado.salida).toContain(`Respaldo ${NOMBRE} guardado y verificado.`);
    expect(guardado.salida).toContain(`SHA-256 ${sha256(volcado)}`);
    expect(guardado.salida).toContain('Retención: se conserva 1 respaldo y no venció ninguno.');

    const listado = await orden(['listar']);
    expect(listado.codigo).toBe(0);
    expect(listado.salida).toContain('Respaldos guardados: 1. Fechas en hora de Chile.');
    expect(listado.salida).toMatch(
      /20261209T050000Z-manual\s+09-12-2026 02:00\s+.+ KB\s+verificado/,
    );

    const verificado = await orden(['verificar', NOMBRE]);
    expect(verificado.codigo).toBe(0);
    expect(verificado.salida).toContain(`Respaldo ${NOMBRE} verificado`);

    const leido = await orden(['leer', NOMBRE]);
    expect(leido.codigo).toBe(0);
    expect(leido.volcado.equals(volcado)).toBe(true);
    expect(leido.errores).toContain(`Respaldo ${NOMBRE} descifrado y verificado.`);

    const destino = join(raiz, 'volcado.dump');
    const enArchivo = await orden(['leer', NOMBRE, '--salida', destino]);
    expect(enArchivo).toMatchObject({ codigo: 0, salida: '' });
    expect((await readFile(destino)).equals(volcado)).toBe(true);

    const desdeArchivo = await orden(['guardar', 'diario', '--entrada', destino], {
      entradaEsTerminal: true,
      ahora: () => new Date(AHORA.getTime() + 60_000),
    });
    expect(desdeArchivo.codigo).toBe(0);
    expect(desdeArchivo.salida).toContain(
      'Retención: se conservan 2 respaldos y no venció ninguno.',
    );
  });

  test('K.19 K.20 con ALMACEN_PROVEEDOR=gcs guarda, lista y lee en la carpeta respaldos/ del bucket', async () => {
    const { bucket, objetos } = bucketDeRespaldosDePrueba();
    bucketDelEntorno.mockReset();
    bucketDelEntorno.mockResolvedValue(bucket);
    const enElBucket = {
      variables: {
        ENTORNO: 'demo',
        ALMACEN_PROVEEDOR: 'gcs',
        RESPALDO_CLAVE: CLAVE,
        GCS_BUCKET: 'bucket-de-la-plataforma',
        GOOGLE_APPLICATION_CREDENTIALS: '/run/secrets/gcs-respaldos',
      },
    };
    const volcado = volcadoDePrueba();

    const guardado = await orden(['guardar', 'diario'], {
      ...enElBucket,
      entrada: Readable.from([volcado]),
    });
    expect(guardado).toMatchObject({ codigo: 0, errores: '' });
    expect(guardado.salida).toContain('Respaldo 20261209T050000Z-diario guardado y verificado.');
    expect([...objetos.keys()].sort()).toEqual([
      'respaldos/20261209T050000Z-diario.cifrado',
      'respaldos/20261209T050000Z-diario.json',
    ]);

    const listado = await orden(['listar'], enElBucket);
    expect(listado.salida).toMatch(
      /20261209T050000Z-diario\s+09-12-2026 02:00\s+.+ KB\s+verificado/,
    );
    const leido = await orden(['leer', '20261209T050000Z-diario'], enElBucket);
    expect(leido.codigo).toBe(0);
    expect(leido.volcado.equals(volcado)).toBe(true);

    // Cada orden pide el bucket de GCS_BUCKET, y en el disco no queda nada.
    expect(bucketDelEntorno.mock.calls).toEqual([
      ['bucket-de-la-plataforma'],
      ['bucket-de-la-plataforma'],
      ['bucket-de-la-plataforma'],
    ]);
    expect(await crearAlmacenDeRespaldosLocal(carpeta).listar()).toEqual([]);
  });

  test('K.19 muestra el uso y termina con el código 2 si la orden no es válida', async () => {
    for (const argumentos of [
      [],
      ['borrar', NOMBRE],
      ['guardar'],
      ['guardar', 'semanal'],
      ['listar', 'todos'],
      ['verificar'],
      ['leer'],
      ['leer', NOMBRE, 'otro'],
      ['listar', '--clave', CLAVE],
    ]) {
      const resultado = await orden(argumentos);
      expect(resultado.codigo, argumentos.join(' ')).toBe(2);
      expect(resultado.errores).toContain('Uso: respaldo <orden>');
      expect(resultado.salida).toBe('');
    }
    // Sin volcado por la entrada estándar, no espera a que se escriba en la terminal.
    const desdeLaTerminal = await orden(['guardar', 'diario'], { entradaEsTerminal: true });
    expect(desdeLaTerminal.codigo).toBe(2);
    expect(desdeLaTerminal.errores).toContain('El volcado llega por la entrada estándar');
  });

  test('K.19 un error termina con el código 1 y su mensaje, sin mostrar la clave', async () => {
    const sinRespaldo = await orden(['leer', NOMBRE]);
    expect(sinRespaldo).toMatchObject({ codigo: 1, salida: '' });
    expect(sinRespaldo.errores).toContain(`No existe el respaldo «${NOMBRE}»`);

    const noEsVolcado = await orden(['guardar', 'manual'], {
      entrada: Readable.from([Buffer.from('pg_dump: error: connection to server failed')]),
    });
    expect(noEsVolcado.codigo).toBe(1);
    expect(noEsVolcado.errores).toContain('no es un volcado de pg_dump');

    await orden(['guardar', 'manual'], { entrada: Readable.from([volcadoDePrueba(10)]) });
    const otraClave = await orden(['verificar', NOMBRE], {
      variables: { ...variables(), RESPALDO_CLAVE: OTRA_CLAVE },
    });
    expect(otraClave.codigo).toBe(1);
    expect(otraClave.errores).toContain('El respaldo no se pudo autenticar');

    const sinClave = await orden(['listar'], {
      variables: { ...variables(), RESPALDO_CLAVE: undefined },
    });
    expect(sinClave.codigo).toBe(1);
    expect(sinClave.errores).toContain('RESPALDO_CLAVE: es obligatoria');

    for (const resultado of [sinRespaldo, noEsVolcado, otraClave, sinClave]) {
      expect(resultado.errores).not.toContain(CLAVE);
      expect(resultado.errores).not.toContain(OTRA_CLAVE);
    }
  });

  test('K.19 leer no deja el archivo de salida si el respaldo está alterado', async () => {
    await orden(['guardar', 'manual'], { entrada: Readable.from([volcadoDePrueba()]) });
    const ruta = join(carpeta, `${NOMBRE}.cifrado`);
    await writeFile(ruta, conUnBitCambiado(await readFile(ruta), LARGO_DE_CABECERA + 5));

    const resultado = await orden(['leer', NOMBRE, '--salida', join(raiz, 'volcado.dump')]);
    expect(resultado.codigo).toBe(1);
    expect(resultado.errores).toContain('El respaldo no se pudo autenticar');
    // Ni el volcado ni su archivo parcial.
    expect(await readdir(raiz)).toEqual(['almacen']);
  });

  test('K.19 muestra los tamaños en bytes, KB y MB', () => {
    expect(formatearTamano(850)).toBe('850 bytes');
    expect(formatearTamano(12_595)).toBe('12,3 KB');
    expect(formatearTamano(4_718_592)).toBe('4,5 MB');
  });
});

describe('K.18 K.20 scripts del servidor de la DEMO', () => {
  const leer = (ruta: string) => readFileSync(ruta, 'utf8');

  /** Las posiciones de cada paso en el script. Fallan si falta alguno. */
  function posiciones(script: string, pasos: string[]): number[] {
    return pasos.map((paso) => {
      const posicion = script.indexOf(paso);
      expect(posicion, paso).toBeGreaterThan(0);
      return posicion;
    });
  }

  test('K.18 cada despliegue respalda la base antes de aplicar las migraciones', () => {
    const despliegue = leer('docker/demo/desplegar-en-servidor.sh');
    expect(despliegue).toContain('set -euo pipefail');
    const pasos = posiciones(despliegue, [
      'asegurar_clave RESPALDO_CLAVE',
      'paso "Respaldo previo"',
      'pg_dump --username=postgres --format=custom giftcard > "$respaldo"',
      // El respaldo cifrado y verificado: si falla, el despliegue se detiene antes de migrar.
      'bash "$BASE/respaldar.sh" manual',
      'paso "Migraciones"',
      '--profile migraciones run --rm migraciones',
    ]);
    expect(pasos).toEqual([...pasos].sort((a, b) => a - b));
  });

  test('K.20 el despliegue instala el respaldo diario solo después de quedar sano', () => {
    const despliegue = leer('docker/demo/desplegar-en-servidor.sh');
    const pasos = posiciones(despliegue, [
      'install -m 700 "$FUENTE/docker/demo/respaldar.sh" "$FUENTE/docker/demo/restaurar.sh"',
      '"$FUENTE/docker/demo/respaldo.sh" .',
      'install -m 644 "$FUENTE/docker/demo/compose.bucket.yml" compose.bucket.yml',
      'paso "Cambio de versión"',
      'sed -i "s/^VERSION=.*/VERSION=$VERSION/" .env',
      'paso "Respaldo diario"',
      '"$FUENTE/docker/demo/giftcard-respaldo.timer" /etc/systemd/system/',
      'systemctl enable giftcard-respaldo.timer',
      'systemctl restart giftcard-respaldo.timer',
    ]);
    expect(pasos).toEqual([...pasos].sort((a, b) => a - b));
  });

  test('K.20 el servidor respalda cada día la base, cifrada y verificada', () => {
    expect(leer('docker/demo/giftcard-respaldo.timer')).toMatch(
      /^OnCalendar=\*-\*-\* 02:00:00 America\/Santiago$/m,
    );
    expect(leer('docker/demo/giftcard-respaldo.timer')).toMatch(/^Persistent=true$/m);
    expect(leer('docker/demo/giftcard-respaldo.service')).toMatch(
      /^ExecStart=\/bin\/bash \/srv\/giftcard\/respaldar\.sh diario$/m,
    );

    const respaldo = leer('docker/demo/respaldar.sh');
    expect(respaldo).toContain('set -euo pipefail');
    const pasos = posiciones(respaldo, [
      'pg_dump --username=postgres --format=custom giftcard > "$volcado"',
      'pg_restore --file=/dev/null < "$volcado"',
      'bash "$BASE/respaldo.sh" guardar "$TIPO" < "$volcado"',
    ]);
    expect(pasos).toEqual([...pasos].sort((a, b) => a - b));
  });

  test('K.19 K.21 la restauración lee el respaldo completo antes de borrar la base', () => {
    const restauracion = leer('docker/demo/restaurar.sh');
    expect(restauracion).toContain('set -euo pipefail');
    const pasos = posiciones(restauracion, [
      'bash "$BASE/respaldo.sh" leer "$NOMBRE" > "$volcado"',
      'pg_restore --file=/dev/null < "$volcado"',
      'Escriba RESTAURAR para continuar',
      'bash "$BASE/respaldar.sh" manual',
      'compose stop app worker',
      'DROP DATABASE IF EXISTS giftcard WITH (FORCE)',
      'pg_restore --username=postgres --dbname=postgres --create --exit-on-error',
      '--profile migraciones run --rm migraciones',
      'compose up --detach --wait --wait-timeout 120 app worker',
    ]);
    expect(pasos).toEqual([...pasos].sort((a, b) => a - b));
  });

  test('K.20 el servicio de respaldo no tiene red ni recibe los secretos de la aplicación', () => {
    const compose = leer('docker/demo/compose.yml');
    const servicio = compose.slice(compose.indexOf('\n  respaldo:'), compose.indexOf('\nvolumes:'));
    expect(servicio).toContain("entrypoint: ['node', 'respaldo.mjs']");
    expect(servicio).toContain('network_mode: none');
    expect(servicio).toContain('read_only: true');
    expect(servicio).toContain('RESPALDO_CLAVE: ${RESPALDO_CLAVE:-}');
    expect(servicio).not.toContain('env_file');
  });

  test('K.20 con la credencial del bucket, los respaldos salen del servidor sin llegar a la base ni a los secretos de la aplicación', () => {
    const ordenes = leer('docker/demo/respaldo.sh');
    expect(ordenes).toContain('set -euo pipefail');
    const pasos = posiciones(ordenes, [
      'archivos=(--file "$BASE/compose.yml")',
      'if [ -f "$BASE/gcs-respaldos.json" ]; then',
      'archivos+=(--file "$BASE/compose.bucket.yml")',
      'exec docker compose "${archivos[@]}" --profile respaldo run --rm -T respaldo "$@"',
    ]);
    expect(pasos).toEqual([...pasos].sort((a, b) => a - b));

    const enElBucket = leer('docker/demo/compose.bucket.yml');
    expect(enElBucket).toContain('ALMACEN_PROVEEDOR: gcs');
    expect(enElBucket).toContain(
      'GCS_BUCKET: ${RESPALDO_GCS_BUCKET:?falta RESPALDO_GCS_BUCKET en .env}',
    );
    expect(enElBucket).toContain('GOOGLE_APPLICATION_CREDENTIALS: /run/secrets/gcs-respaldos');
    expect(enElBucket).toContain('file: /srv/giftcard/gcs-respaldos.json');
    // La red por omisión de Docker sale a internet; la base está solo en la red del proyecto.
    expect(enElBucket).toContain('network_mode: bridge');
    expect(enElBucket).not.toContain('networks:');
    expect(enElBucket).not.toContain('env_file');
    // Cambia solo el servicio `respaldo`, y su único secreto es la credencial del bucket.
    expect([...enElBucket.matchAll(/^ {2}([\w-]+):$/gm)].map(([, clave]) => clave)).toEqual([
      'respaldo',
      'gcs-respaldos',
    ]);
  });
});
