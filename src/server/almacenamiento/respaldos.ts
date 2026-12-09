import { crearAlmacenDeRespaldosLocal } from './respaldos-local';

/**
 * Almacén de los respaldos de la base (docs/07-arquitectura-y-stack.md, «Respaldo y recuperación»;
 * docs/operacion/respaldo.md): una interfaz y sus adaptadores, como el de documentos.
 *
 * Está separado del almacén de documentos a propósito: los respaldos se listan y se borran al
 * vencer su retención, y los documentos nunca se borran (CLAUDE.md, regla 7). Por eso el almacén
 * de documentos no tiene `listar` ni `borrar`.
 */

/** Un archivo del almacén de respaldos. */
export type ArchivoDeRespaldo = {
  nombre: string;
  bytes: number;
};

export type AlmacenDeRespaldos = {
  /**
   * Guarda un archivo nuevo. Lo escribe completo antes de publicarlo con su nombre: si el contenido
   * falla a mitad de camino, no queda nada. Falla si ya existe un archivo con ese nombre.
   */
  guardar(nombre: string, contenido: AsyncIterable<Uint8Array>): Promise<void>;
  /** El contenido de un archivo, en trozos. Falla al leerlo si el archivo no existe. */
  leer(nombre: string): AsyncIterable<Uint8Array>;
  /** Los archivos guardados, en cualquier orden. */
  listar(): Promise<ArchivoDeRespaldo[]>;
  /** Borra un archivo. Lo usan solo la retención y el respaldo que no pasó su verificación. */
  borrar(nombre: string): Promise<void>;
};

export type ConfiguracionDelAlmacenDeRespaldos =
  { proveedor: 'local'; carpeta: string } | { proveedor: 'gcs'; bucket: string };

/**
 * El almacén de respaldos que eligen las variables de entorno (`src/server/respaldo/entorno.ts`).
 * El adaptador de Google Cloud Storage se agrega cuando la tarea T4.1 traiga el de documentos.
 */
export function crearAlmacenDeRespaldos(
  configuracion: ConfiguracionDelAlmacenDeRespaldos,
): AlmacenDeRespaldos {
  if (configuracion.proveedor === 'gcs') {
    const pendiente = () =>
      new Error(
        'El almacén de respaldos en Google Cloud Storage llega después de la tarea T4.1: ' +
          'use ALMACEN_PROVEEDOR=local con RESPALDO_RUTA_LOCAL',
      );
    return {
      guardar: () => Promise.reject(pendiente()),
      leer: () => ({
        [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(pendiente()) }),
      }),
      listar: () => Promise.reject(pendiente()),
      borrar: () => Promise.reject(pendiente()),
    };
  }
  return crearAlmacenDeRespaldosLocal(configuracion.carpeta);
}
