import Papa from 'papaparse';
import { readSheet } from 'read-excel-file/node';
import { z } from 'zod';

import { normalizarTexto } from '@/lib/regiones';
import { ErrorDeValidacion } from '@/server/errores';
import { leerParametrosDeCarga, type LectorDeParametros } from '@/server/parametros';

/**
 * Lectura de los archivos de carga masiva, Excel o CSV (L.5). La usan la carga de unidades y la de
 * usuarios: cada una define sus columnas y revisa sus filas.
 */

/** Tamaño máximo del archivo. Next.js acepta hasta 1 MB por acción de servidor. */
export const TAMANO_MAXIMO_DE_CARGA = 1024 * 1024;

/**
 * Plazo de la transacción de una carga masiva, en milisegundos. Guarda hasta 5.000 filas con un
 * evento de bitácora por fila, y el plazo de Prisma (5 segundos) le deja poco margen (docs/07).
 */
export const PLAZO_DE_LA_CARGA_MASIVA = 30_000;

export type ArchivoDeCarga = { nombre: string; contenido: Uint8Array };

/** Entrada de las acciones de carga masiva: el archivo que sube el usuario. */
export const esquemaDeArchivoDeCarga = z.object({
  archivo: z.instanceof(File, { error: 'Elija un archivo Excel (.xlsx) o CSV (.csv).' }),
});

/** Contenido del archivo subido, para leerlo. */
export async function contenidoDe(archivo: File): Promise<ArchivoDeCarga> {
  return { nombre: archivo.name, contenido: new Uint8Array(await archivo.arrayBuffer()) };
}

/** Columnas de un tipo de carga. */
export type FormatoDeCarga<C extends string> = {
  /** Encabezados aceptados, ya normalizados (sin tildes, en minúsculas), y su columna. */
  encabezados: Readonly<Record<string, C>>;
  /** Columnas que deben venir en la primera fila. Una fila sin ninguna de ellas se ignora. */
  obligatorias: readonly C[];
  /** Nombre de cada columna en los mensajes. */
  nombres: Readonly<Record<C, string>>;
  /**
   * Columnas que el archivo no puede traer: si una palabra de un encabezado, sin tildes ni
   * mayúsculas, es una de estas, se rechaza el archivo completo con el motivo.
   */
  prohibidas?: { palabras: readonly string[]; motivo: string };
};

/** Fila del archivo con su número tal como se ve en la planilla, y el texto de cada columna. */
export type FilaDelArchivo<C extends string> = { fila: number; valores: Record<C, string> };

export function errorDeArchivo(mensaje: string): ErrorDeValidacion {
  return new ErrorDeValidacion({ archivo: [mensaje] });
}

function texto(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (valor instanceof Date) return valor.toISOString();
  return String(valor).trim();
}

async function leerCeldas(archivo: ArchivoDeCarga): Promise<unknown[][]> {
  const extension = archivo.nombre.toLowerCase().split('.').at(-1);
  if (archivo.contenido.byteLength > TAMANO_MAXIMO_DE_CARGA) {
    throw errorDeArchivo('El archivo puede pesar hasta 1 MB.');
  }

  if (extension === 'xlsx') {
    // Un .xlsx es un archivo ZIP: empieza con «PK».
    const [p, k] = archivo.contenido;
    if (p !== 0x50 || k !== 0x4b) throw errorDeArchivo('El archivo no es un Excel válido (.xlsx).');
    try {
      return await readSheet(Buffer.from(archivo.contenido));
    } catch {
      throw errorDeArchivo('No se pudo leer el archivo Excel. Revise que no esté dañado.');
    }
  }

  if (extension === 'csv') {
    let contenido: string;
    try {
      contenido = new TextDecoder('utf-8', { fatal: true }).decode(archivo.contenido);
    } catch {
      throw errorDeArchivo('El archivo CSV debe estar guardado en UTF-8.');
    }
    const resultado = Papa.parse<string[]>(contenido.replace(/^﻿/, ''), {
      skipEmptyLines: 'greedy',
    });
    return resultado.data;
  }

  throw errorDeArchivo('Suba un archivo Excel (.xlsx) o CSV (.csv).');
}

/**
 * Lee el archivo y devuelve sus filas con el texto de cada columna. Las columnas se reconocen por su
 * encabezado, con o sin tildes y en cualquier orden. Un archivo que no se puede usar es un error del
 * campo «archivo». El máximo de filas se lee con `cliente`: dentro de una acción, su transacción.
 */
export async function leerFilasDelArchivo<C extends string>(
  archivo: ArchivoDeCarga,
  formato: FormatoDeCarga<C>,
  cliente: LectorDeParametros,
): Promise<FilaDelArchivo<C>[]> {
  const [encabezado = [], ...datos] = await leerCeldas(archivo);

  const { prohibidas } = formato;
  const prohibida = prohibidas
    ? encabezado.map(texto).find((titulo) =>
        normalizarTexto(titulo)
          .split(/[^a-z0-9]+/)
          .some((palabra) => prohibidas.palabras.includes(palabra)),
      )
    : undefined;
  if (prohibidas && prohibida) {
    throw errorDeArchivo(`El archivo trae la columna «${prohibida}». ${prohibidas.motivo}`);
  }

  const posiciones = new Map<C, number>();
  encabezado.forEach((celda, posicion) => {
    const columna = formato.encabezados[normalizarTexto(texto(celda))];
    if (columna && !posiciones.has(columna)) posiciones.set(columna, posicion);
  });
  const faltantes = formato.obligatorias.filter((columna) => !posiciones.has(columna));
  if (faltantes.length > 0) {
    throw errorDeArchivo(
      `Faltan columnas en la primera fila: ${faltantes.map((columna) => formato.nombres[columna]).join(', ')}.`,
    );
  }

  const columnas = Object.keys(formato.nombres) as C[];
  const filas = datos
    .map((celdas, indice) => {
      const valores = Object.fromEntries(
        columnas.map((columna) => {
          const posicion = posiciones.get(columna);
          return [columna, posicion === undefined ? '' : texto(celdas[posicion])];
        }),
      ) as Record<C, string>;
      return { fila: indice + 2, valores };
    })
    .filter((fila) => formato.obligatorias.some((columna) => fila.valores[columna] !== ''));

  if (filas.length === 0) throw errorDeArchivo('El archivo no tiene filas para cargar.');
  const { maxFilas } = await leerParametrosDeCarga(cliente);
  if (filas.length > maxFilas) {
    throw errorDeArchivo(`El archivo tiene ${filas.length} filas: el máximo es ${maxFilas}.`);
  }
  return filas;
}
