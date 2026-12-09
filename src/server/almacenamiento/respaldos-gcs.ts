import { pipeline } from 'node:stream/promises';

import type { Bucket } from '@google-cloud/storage';

import { esNombreDeRespaldo, exigirNombreDeRespaldo } from './nombres-de-respaldo';
import type { AlmacenDeRespaldos } from './respaldos';

/**
 * Carpeta del bucket con los respaldos. Las claves de los documentos (`2026/12/<uuid>`) no llegan a
 * ella, y un nombre de respaldo no lleva «/», así que tampoco sale de ella.
 */
export const CARPETA_DE_RESPALDOS = 'respaldos/';

/**
 * Tamaño de cada trozo de la subida: 16 MiB, múltiplo de 256 KiB, como pide la biblioteca, que
 * recomienda al menos 8 MiB. Con trozos, la biblioteca guarda en memoria el trozo en curso y lo
 * vuelve a enviar si una petición falla. En una sola petición, un corte a mitad de camino no se
 * retoma, porque el respaldo cifrado se produce mientras se sube y no se puede volver a leer.
 */
export const TAMANO_DEL_TROZO_DE_SUBIDA = 16 * 1024 * 1024;

/** Lo que el adaptador usa del bucket. Las pruebas pasan uno propio. */
export type BucketDeRespaldos = Pick<Bucket, 'file' | 'getFiles'>;

/**
 * Almacén de respaldos en la carpeta `respaldos/` del bucket de Google Cloud Storage
 * (docs/07-arquitectura-y-stack.md, «Respaldo y recuperación»): el bucket de los documentos,
 * privado y con versionado de objetos. La credencial llega por GOOGLE_APPLICATION_CREDENTIALS.
 *
 * - `guardar` usa una subida reanudable: el objeto se publica solo cuando la subida termina, así
 *   que un contenido que falla a mitad de camino no deja nada. Con la precondición
 *   `ifGenerationMatch: 0`, la subida falla si el objeto ya existe: un respaldo nunca se reemplaza.
 * - `borrar` borra la versión actual. Con el versionado, el bucket la conserva como versión no
 *   actual durante el plazo de su regla de ciclo de vida (docs/operacion/respaldo.md).
 *
 * El bucket se pide la primera vez que se usa, como en el almacén de documentos.
 */
export function crearAlmacenDeRespaldosGcs(
  obtenerBucket: () => Promise<BucketDeRespaldos>,
): AlmacenDeRespaldos {
  let bucket: Promise<BucketDeRespaldos> | undefined;
  const elBucket = () => (bucket ??= obtenerBucket());

  async function objeto(nombre: string) {
    const valido = exigirNombreDeRespaldo(nombre);
    return (await elBucket()).file(CARPETA_DE_RESPALDOS + valido);
  }

  return {
    async guardar(nombre, contenido) {
      const destino = await objeto(nombre);
      await pipeline(
        contenido,
        destino.createWriteStream({
          resumable: true,
          chunkSize: TAMANO_DEL_TROZO_DE_SUBIDA,
          contentType: 'application/octet-stream',
          preconditionOpts: { ifGenerationMatch: 0 },
        }),
      );
    },

    leer(nombre) {
      // El nombre se revisa al pedir el contenido, como en el almacén en disco.
      const valido = exigirNombreDeRespaldo(nombre);
      return (async function* () {
        yield* (await elBucket()).file(CARPETA_DE_RESPALDOS + valido).createReadStream();
      })();
    },

    async listar() {
      const [archivos] = await (
        await elBucket()
      ).getFiles({
        prefix: CARPETA_DE_RESPALDOS,
        autoPaginate: true,
      });
      return archivos.flatMap((archivo) => {
        const nombre = archivo.name.slice(CARPETA_DE_RESPALDOS.length);
        if (!esNombreDeRespaldo(nombre)) return [];
        return [{ nombre, bytes: Number(archivo.metadata.size ?? 0) }];
      });
    },

    async borrar(nombre) {
      await (await objeto(nombre)).delete();
    },
  };
}
