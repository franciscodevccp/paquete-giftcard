import type { Bucket } from '@google-cloud/storage';

import { exigirClaveDeAlmacen } from './claves';
import type { Almacen } from './index';

/** Lo que el adaptador usa del bucket. Las pruebas pasan uno propio. */
export type BucketDelAlmacen = Pick<Bucket, 'file'>;

/**
 * Almacén en un bucket de Google Cloud Storage (docs/07-arquitectura-y-stack.md, «Adaptadores»).
 * El bucket es privado y con versionado (docs/08-seguridad.md, sección 5), y la credencial llega por
 * GOOGLE_APPLICATION_CREDENTIALS. Un objeto guardado nunca se reemplaza: se guarda con la
 * precondición de que no exista (`ifGenerationMatch: 0`). Su tipo es siempre
 * `application/octet-stream`: la plataforma entrega cada archivo con el tipo que comprobó al
 * recibirlo, y el objeto, por sí solo, no se abre en un navegador.
 *
 * El bucket se pide la primera vez que se usa: con el adaptador de disco, la biblioteca de Google
 * Cloud no se carga.
 */
export function crearAlmacenGcs(obtenerBucket: () => Promise<BucketDelAlmacen>): Almacen {
  let bucket: Promise<BucketDelAlmacen> | undefined;

  async function archivo(clave: string) {
    const valida = exigirClaveDeAlmacen(clave);
    bucket ??= obtenerBucket();
    return (await bucket).file(valida);
  }

  return {
    async guardar(clave, contenido) {
      const destino = await archivo(clave);
      await destino.save(contenido, {
        resumable: false,
        contentType: 'application/octet-stream',
        preconditionOpts: { ifGenerationMatch: 0 },
      });
    },
    async leer(clave) {
      const [contenido] = await (await archivo(clave)).download();
      return new Uint8Array(contenido);
    },
    async eliminar(clave) {
      await (await archivo(clave)).delete({ ignoreNotFound: true });
    },
  };
}

/** El bucket del entorno, con la credencial de GOOGLE_APPLICATION_CREDENTIALS. */
export async function bucketDelEntorno(nombre: string): Promise<Bucket> {
  const { Storage } = await import('@google-cloud/storage');
  return new Storage().bucket(nombre);
}
