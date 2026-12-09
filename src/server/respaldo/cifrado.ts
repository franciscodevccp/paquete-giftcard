import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scrypt,
  type DecipherGCM,
} from 'node:crypto';

import { ErrorDeRespaldo } from './errores';

/**
 * Cifrado de los respaldos de la base (K.22; docs/operacion/respaldo.md, «Formato del archivo
 * cifrado»). Usa la biblioteca criptográfica de Node.js, sin dependencias nuevas: AES-256-GCM, con
 * una llave que se deriva de `RESPALDO_CLAVE` con scrypt.
 *
 * Formato, versión 1:
 *
 *   «RESPALDO» (8 bytes) · versión (1 byte) · sal (16 bytes) · vector inicial (12 bytes)
 *   · datos cifrados · etiqueta de autenticación de GCM (16 bytes)
 *
 * La sal y el vector inicial son aleatorios en cada archivo, y la cabecera (los primeros 37 bytes)
 * entra en la autenticación: cambiar, quitar o agregar un solo byte, o usar otra clave, hace fallar
 * el descifrado completo.
 */

export const MARCA_DEL_FORMATO = Buffer.from('RESPALDO', 'ascii');
export const VERSION_DEL_FORMATO = 1;

const LARGO_DE_SAL = 16;
const LARGO_DE_VECTOR = 12;
const LARGO_DE_ETIQUETA = 16;
export const LARGO_DE_CABECERA = MARCA_DEL_FORMATO.length + 1 + LARGO_DE_SAL + LARGO_DE_VECTOR;

/** scrypt con unos 32 MiB de memoria: alrededor de una décima de segundo por archivo. */
const PARAMETROS_DE_SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function derivarLlave(clave: string, sal: Buffer): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    scrypt(clave, sal, 32, PARAMETROS_DE_SCRYPT, (error, llave) =>
      error ? rechazar(error) : resolver(llave),
    );
  });
}

/** Cifra un contenido que llega en trozos. Devuelve el archivo cifrado, también en trozos. */
export async function* cifrar(
  entrada: AsyncIterable<Uint8Array>,
  clave: string,
): AsyncGenerator<Buffer> {
  const sal = randomBytes(LARGO_DE_SAL);
  const vector = randomBytes(LARGO_DE_VECTOR);
  const cabecera = Buffer.concat([MARCA_DEL_FORMATO, Buffer.of(VERSION_DEL_FORMATO), sal, vector]);
  const cifrador = createCipheriv('aes-256-gcm', await derivarLlave(clave, sal), vector);
  cifrador.setAAD(cabecera);

  yield cabecera;
  for await (const trozo of entrada) {
    const cifrado = cifrador.update(trozo);
    if (cifrado.length > 0) yield cifrado;
  }
  const final = cifrador.final();
  if (final.length > 0) yield final;
  yield cifrador.getAuthTag();
}

async function abrirCabecera(cabecera: Buffer, clave: string): Promise<DecipherGCM> {
  if (!cabecera.subarray(0, MARCA_DEL_FORMATO.length).equals(MARCA_DEL_FORMATO)) {
    throw new ErrorDeRespaldo('El archivo no es un respaldo cifrado de la plataforma.');
  }
  const version = cabecera[MARCA_DEL_FORMATO.length];
  if (version !== VERSION_DEL_FORMATO) {
    throw new ErrorDeRespaldo(`El respaldo usa una versión de formato desconocida (${version}).`);
  }
  const inicioDeSal = MARCA_DEL_FORMATO.length + 1;
  const sal = cabecera.subarray(inicioDeSal, inicioDeSal + LARGO_DE_SAL);
  const vector = cabecera.subarray(inicioDeSal + LARGO_DE_SAL, LARGO_DE_CABECERA);
  const descifrador = createDecipheriv('aes-256-gcm', await derivarLlave(clave, sal), vector);
  descifrador.setAAD(cabecera);
  return descifrador;
}

/**
 * Descifra un respaldo que llega en trozos. Entrega el contenido a medida que lo descifra, pero
 * solo al final sabe si es auténtico: si el archivo está alterado, incompleto o la clave no es la
 * que lo cifró, lanza `ErrorDeRespaldo` después del último trozo. Quien lo usa no confía en lo
 * entregado hasta que el recorrido termina sin error.
 */
export async function* descifrar(
  entrada: AsyncIterable<Uint8Array>,
  clave: string,
): AsyncGenerator<Buffer> {
  let pendiente = Buffer.alloc(0);
  let descifrador: DecipherGCM | undefined;

  for await (const trozo of entrada) {
    pendiente = pendiente.length === 0 ? Buffer.from(trozo) : Buffer.concat([pendiente, trozo]);
    if (!descifrador) {
      if (pendiente.length < LARGO_DE_CABECERA) continue;
      descifrador = await abrirCabecera(pendiente.subarray(0, LARGO_DE_CABECERA), clave);
      pendiente = pendiente.subarray(LARGO_DE_CABECERA);
    }
    // Los últimos 16 bytes pueden ser la etiqueta: se retienen hasta saber si viene algo más.
    if (pendiente.length > LARGO_DE_ETIQUETA) {
      const corte = pendiente.length - LARGO_DE_ETIQUETA;
      const claro = descifrador.update(pendiente.subarray(0, corte));
      pendiente = Buffer.from(pendiente.subarray(corte));
      if (claro.length > 0) yield claro;
    }
  }

  if (!descifrador) {
    throw new ErrorDeRespaldo('El respaldo está vacío o incompleto: no tiene su cabecera.');
  }
  if (pendiente.length < LARGO_DE_ETIQUETA) {
    throw new ErrorDeRespaldo(
      'El respaldo está incompleto: le falta su etiqueta de autenticación.',
    );
  }
  descifrador.setAuthTag(pendiente);
  let final: Buffer;
  try {
    final = descifrador.final();
  } catch {
    throw new ErrorDeRespaldo(
      'El respaldo no se pudo autenticar: la clave no es la que lo cifró, o el archivo está ' +
        'alterado o incompleto.',
    );
  }
  if (final.length > 0) yield final;
}

/** Tamaño y huella SHA-256 de un contenido. */
export type Huella = {
  bytes: number;
  sha256: string;
};

/** Deja pasar un contenido sin cambiarlo y calcula su tamaño y su huella SHA-256. */
export class Medidor {
  readonly #sha256 = createHash('sha256');
  #bytes = 0;
  #huella: Huella | undefined;

  async *medir(entrada: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
    for await (const trozo of entrada) {
      this.#sha256.update(trozo);
      this.#bytes += trozo.length;
      yield trozo;
    }
    this.#huella = { bytes: this.#bytes, sha256: this.#sha256.digest('hex') };
  }

  /** La huella del contenido. Existe solo cuando el contenido terminó de pasar. */
  get huella(): Huella {
    if (!this.#huella) throw new Error('El contenido todavía no termina de pasar por el medidor.');
    return this.#huella;
  }
}

/** Los volcados de `pg_dump --format=custom` empiezan con «PGDMP». */
const MARCA_DE_PG_DUMP = Buffer.from('PGDMP', 'ascii');

/**
 * Deja pasar un volcado de `pg_dump --format=custom` y rechaza cualquier otra cosa: una entrada
 * vacía, porque `pg_dump` falló, o un texto que no es un volcado. Así un error del volcado nunca
 * queda guardado como si fuera un respaldo.
 */
export async function* exigirVolcadoDePgDump(
  entrada: AsyncIterable<Uint8Array>,
): AsyncGenerator<Uint8Array> {
  let inicio = Buffer.alloc(0);
  let revisado = false;
  for await (const trozo of entrada) {
    if (revisado) {
      yield trozo;
      continue;
    }
    inicio = Buffer.concat([inicio, trozo]);
    if (inicio.length < MARCA_DE_PG_DUMP.length) continue;
    if (!inicio.subarray(0, MARCA_DE_PG_DUMP.length).equals(MARCA_DE_PG_DUMP)) {
      throw new ErrorDeRespaldo(
        'La entrada no es un volcado de pg_dump en formato personalizado (--format=custom).',
      );
    }
    revisado = true;
    yield inicio;
  }
  if (!revisado) {
    throw new ErrorDeRespaldo('El volcado está vacío o incompleto: pg_dump no entregó un volcado.');
  }
}
