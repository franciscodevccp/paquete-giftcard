import { z } from 'zod';

import type { AlmacenDeRespaldos } from '@/server/almacenamiento/respaldos';

import {
  cifrar,
  descifrar,
  exigirVolcadoDePgDump,
  Medidor,
  VERSION_DEL_FORMATO,
  type Huella,
} from './cifrado';
import { ErrorDeRespaldo } from './errores';
import { RETENCION_DE_RESPALDOS, respaldosVencidos, type Retencion } from './retencion';

/**
 * Respaldos de la base (I.9, K.19, K.20, K.22; docs/operacion/respaldo.md). Cada respaldo es un
 * volcado de `pg_dump --format=custom`, cifrado (`cifrado.ts`), en el almacén de respaldos, con dos
 * archivos:
 *
 * - `<nombre>.cifrado`: el volcado cifrado.
 * - `<nombre>.json`: su ficha, con la fecha, el tipo y el tamaño y la huella SHA-256 del volcado y
 *   del archivo cifrado. Se escribe solo después de verificar el respaldo, así que un respaldo sin
 *   ficha no se verificó.
 *
 * El nombre lleva la fecha en UTC, al segundo, y el tipo: `20261209T050000Z-diario`.
 */

export const TIPOS_DE_RESPALDO = ['diario', 'manual'] as const;
export type TipoDeRespaldo = (typeof TIPOS_DE_RESPALDO)[number];

const EXTENSION_DEL_CIFRADO = '.cifrado';
const EXTENSION_DE_LA_FICHA = '.json';

const PATRON_DE_NOMBRE = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-([a-z]+)$/;

/** Nombre de un respaldo: su fecha en UTC, al segundo, y su tipo. Ordenarlos es ordenarlos por fecha. */
export function nombreDeRespaldo(fecha: Date, tipo: TipoDeRespaldo): string {
  return `${fecha.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z-${tipo}`;
}

/** La fecha y el tipo de un nombre de respaldo, o null si no es un nombre válido. */
export function leerNombreDeRespaldo(nombre: string): { fecha: Date; tipo: TipoDeRespaldo } | null {
  const partes = PATRON_DE_NOMBRE.exec(nombre);
  const tipo = TIPOS_DE_RESPALDO.find((valor) => valor === partes?.[7]);
  if (!partes || !tipo) return null;
  const [anio, mes, dia, hora, minuto, segundo] = partes.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia, hora, minuto, segundo));
  // Una fecha que no existe, como el 31 de febrero, no vuelve a dar el mismo nombre.
  return nombreDeRespaldo(fecha, tipo) === nombre ? { fecha, tipo } : null;
}

const esquemaDeHuella = z.object({
  bytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

const esquemaDeFicha = z.object({
  formato: z.number().int(),
  nombre: z.string(),
  tipo: z.enum(TIPOS_DE_RESPALDO),
  fecha: z.iso.datetime(),
  volcado: esquemaDeHuella,
  cifrado: esquemaDeHuella,
  verificadoEn: z.iso.datetime(),
});

/** Ficha de un respaldo verificado. No lleva la clave ni ningún dato de la base. */
export type FichaDeRespaldo = z.infer<typeof esquemaDeFicha>;

export type Respaldo = {
  nombre: string;
  fecha: Date;
  tipo: TipoDeRespaldo;
  /** Tamaño del archivo cifrado. */
  bytes: number;
  /** Null si el respaldo no tiene ficha: no se verificó al guardarlo. */
  ficha: FichaDeRespaldo | null;
};

type Dependencias = {
  almacen: AlmacenDeRespaldos;
  /** `RESPALDO_CLAVE`. */
  clave: string;
};

async function* unTrozo(contenido: Uint8Array): AsyncGenerator<Uint8Array> {
  yield contenido;
}

async function leerTodo(contenido: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const trozos: Uint8Array[] = [];
  for await (const trozo of contenido) trozos.push(trozo);
  return Buffer.concat(trozos);
}

/** Recorre un contenido hasta el final sin guardarlo. */
async function recorrer(contenido: AsyncIterable<Uint8Array>): Promise<void> {
  for await (const trozo of contenido) void trozo;
}

/** La ficha de un respaldo, o null si no tiene una o la que tiene no es válida. */
async function leerFicha(
  almacen: AlmacenDeRespaldos,
  nombre: string,
): Promise<FichaDeRespaldo | null> {
  try {
    const texto = (await leerTodo(almacen.leer(nombre + EXTENSION_DE_LA_FICHA))).toString('utf8');
    const ficha = esquemaDeFicha.safeParse(JSON.parse(texto));
    return ficha.success && ficha.data.nombre === nombre ? ficha.data : null;
  } catch {
    return null;
  }
}

/** Los respaldos del almacén, del más reciente al más antiguo. */
export async function listarRespaldos(almacen: AlmacenDeRespaldos): Promise<Respaldo[]> {
  const archivos = await almacen.listar();
  const conFicha = new Set(
    archivos
      .filter((archivo) => archivo.nombre.endsWith(EXTENSION_DE_LA_FICHA))
      .map((archivo) => archivo.nombre.slice(0, -EXTENSION_DE_LA_FICHA.length)),
  );

  const respaldos: Respaldo[] = [];
  for (const archivo of archivos) {
    if (!archivo.nombre.endsWith(EXTENSION_DEL_CIFRADO)) continue;
    const nombre = archivo.nombre.slice(0, -EXTENSION_DEL_CIFRADO.length);
    const datos = leerNombreDeRespaldo(nombre);
    if (!datos) continue;
    const ficha = conFicha.has(nombre) ? await leerFicha(almacen, nombre) : null;
    respaldos.push({ nombre, ...datos, bytes: archivo.bytes, ficha });
  }
  return respaldos.sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
}

async function buscarRespaldo(almacen: AlmacenDeRespaldos, nombre: string): Promise<Respaldo> {
  const respaldo = (await listarRespaldos(almacen)).find((guardado) => guardado.nombre === nombre);
  if (!respaldo) {
    throw new ErrorDeRespaldo(
      `No existe el respaldo «${nombre}». Los respaldos guardados se ven con «respaldo listar».`,
    );
  }
  return respaldo;
}

/**
 * Lee un respaldo del almacén y lo descifra completo, sin entregar el contenido. Devuelve la huella
 * del archivo cifrado y la del volcado descifrado. Falla si el respaldo no se puede autenticar.
 */
async function releer(
  dependencias: Dependencias,
  nombre: string,
): Promise<{ cifrado: Huella; volcado: Huella }> {
  const cifrado = new Medidor();
  const volcado = new Medidor();
  await recorrer(
    volcado.medir(
      descifrar(
        cifrado.medir(dependencias.almacen.leer(nombre + EXTENSION_DEL_CIFRADO)),
        dependencias.clave,
      ),
    ),
  );
  return { cifrado: cifrado.huella, volcado: volcado.huella };
}

const mismaHuella = (a: Huella, b: Huella) => a.bytes === b.bytes && a.sha256 === b.sha256;

export type ResultadoDeLaRetencion = {
  /** Nombres de los respaldos que se borraron, del más antiguo al más reciente. */
  borrados: string[];
  /** Cuántos respaldos quedaron. */
  conservados: number;
};

/**
 * Aplica la retención (`retencion.ts`): borra los respaldos vencidos, cada uno con su ficha, y las
 * fichas que perdieron su respaldo.
 */
export async function aplicarRetencion(
  almacen: AlmacenDeRespaldos,
  ahora: Date,
  retencion: Retencion = RETENCION_DE_RESPALDOS,
): Promise<ResultadoDeLaRetencion> {
  const archivos = new Set((await almacen.listar()).map((archivo) => archivo.nombre));
  const respaldos = await listarRespaldos(almacen);
  const borrados = respaldosVencidos(
    respaldos.map(({ nombre, fecha, ficha }) => ({ nombre, fecha, verificado: ficha !== null })),
    ahora,
    retencion,
  );

  for (const nombre of borrados) {
    // Primero el respaldo: si algo falla entre medio, queda una ficha sin respaldo, que la próxima
    // retención borra, y nunca un respaldo que parezca no verificado.
    await almacen.borrar(nombre + EXTENSION_DEL_CIFRADO);
    if (archivos.has(nombre + EXTENSION_DE_LA_FICHA)) {
      await almacen.borrar(nombre + EXTENSION_DE_LA_FICHA);
    }
  }
  for (const archivo of archivos) {
    if (!archivo.endsWith(EXTENSION_DE_LA_FICHA)) continue;
    const nombre = archivo.slice(0, -EXTENSION_DE_LA_FICHA.length);
    if (!archivos.has(nombre + EXTENSION_DEL_CIFRADO)) await almacen.borrar(archivo);
  }

  return { borrados, conservados: respaldos.length - borrados.length };
}

export type ResultadoDelRespaldo = ResultadoDeLaRetencion & { ficha: FichaDeRespaldo };

/**
 * Guarda un respaldo (K.20, K.22):
 *
 * 1. Comprueba que la entrada sea un volcado de `pg_dump --format=custom`, lo cifra y lo guarda,
 *    calculando la huella del volcado y la del archivo cifrado.
 * 2. Lo vuelve a leer del almacén y lo descifra completo: las dos huellas deben coincidir. Si no
 *    coinciden, lo borra y falla.
 * 3. Guarda su ficha y aplica la retención.
 */
export async function guardarRespaldo({
  almacen,
  clave,
  tipo,
  volcado,
  ahora = () => new Date(),
}: Dependencias & {
  tipo: TipoDeRespaldo;
  /** El volcado de `pg_dump --format=custom`, en trozos. */
  volcado: AsyncIterable<Uint8Array>;
  ahora?: () => Date;
}): Promise<ResultadoDelRespaldo> {
  const fecha = new Date(Math.floor(ahora().getTime() / 1000) * 1000);
  const nombre = nombreDeRespaldo(fecha, tipo);

  const original = new Medidor();
  const guardado = new Medidor();
  await almacen.guardar(
    nombre + EXTENSION_DEL_CIFRADO,
    guardado.medir(cifrar(original.medir(exigirVolcadoDePgDump(volcado)), clave)),
  );

  try {
    const releido = await releer({ almacen, clave }, nombre);
    if (
      !mismaHuella(releido.cifrado, guardado.huella) ||
      !mismaHuella(releido.volcado, original.huella)
    ) {
      throw new ErrorDeRespaldo(
        `El respaldo «${nombre}» no coincide con el volcado al volver a leerlo del almacén.`,
      );
    }
  } catch (error) {
    // Un respaldo que no pasa su verificación no se conserva.
    await almacen.borrar(nombre + EXTENSION_DEL_CIFRADO).catch(() => undefined);
    throw error;
  }

  const ficha: FichaDeRespaldo = {
    formato: VERSION_DEL_FORMATO,
    nombre,
    tipo,
    fecha: fecha.toISOString(),
    volcado: original.huella,
    cifrado: guardado.huella,
    verificadoEn: ahora().toISOString(),
  };
  await almacen.guardar(
    nombre + EXTENSION_DE_LA_FICHA,
    unTrozo(Buffer.from(`${JSON.stringify(ficha, null, 2)}\n`, 'utf8')),
  );

  return { ficha, ...(await aplicarRetencion(almacen, ahora())) };
}

/**
 * Verifica un respaldo guardado (K.22): lo lee, lo descifra completo y compara las huellas con las
 * de su ficha. Sin ficha, solo comprueba que se pueda autenticar. Devuelve el respaldo verificado.
 */
export async function verificarRespaldo(
  dependencias: Dependencias & { nombre: string },
): Promise<Respaldo> {
  const respaldo = await buscarRespaldo(dependencias.almacen, dependencias.nombre);
  const releido = await releer(dependencias, respaldo.nombre);
  if (
    respaldo.ficha &&
    (!mismaHuella(releido.cifrado, respaldo.ficha.cifrado) ||
      !mismaHuella(releido.volcado, respaldo.ficha.volcado))
  ) {
    throw new ErrorDeRespaldo(
      `El respaldo «${respaldo.nombre}» no coincide con las huellas de su ficha.`,
    );
  }
  return respaldo;
}

/**
 * Lee y descifra un respaldo (K.19): entrega el volcado de `pg_dump`, en trozos. Como `descifrar`,
 * solo al final sabe si es auténtico y si coincide con la huella de su ficha: si no, lanza
 * `ErrorDeRespaldo` después del último trozo, y quien lo usa descarta lo recibido.
 */
export async function* leerRespaldo(
  dependencias: Dependencias & { nombre: string },
): AsyncGenerator<Uint8Array> {
  const respaldo = await buscarRespaldo(dependencias.almacen, dependencias.nombre);
  const volcado = new Medidor();
  yield* volcado.medir(
    descifrar(
      dependencias.almacen.leer(respaldo.nombre + EXTENSION_DEL_CIFRADO),
      dependencias.clave,
    ),
  );
  if (respaldo.ficha && !mismaHuella(volcado.huella, respaldo.ficha.volcado)) {
    throw new ErrorDeRespaldo(
      `El volcado del respaldo «${respaldo.nombre}» no coincide con la huella de su ficha.`,
    );
  }
}
