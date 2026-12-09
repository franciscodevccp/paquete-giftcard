import { entorno } from '@/server/entorno';

import { bucketDelEntorno, crearAlmacenGcs } from './gcs';
import { crearAlmacenLocal } from './local';

export { nuevaClaveDeAlmacen } from './claves';

/**
 * Almacén de documentos (docs/07-arquitectura-y-stack.md, «Adaptadores»; docs/08-seguridad.md,
 * sección 5): una interfaz y sus adaptadores. El de carpeta en disco sirve al desarrollo, a las
 * pruebas y a la DEMO, con el volumen de su contenedor; el de Google Cloud Storage, desde T4.1, a
 * producción. Las pruebas usan siempre el de disco.
 */

export type Almacen = {
  /** Guarda el contenido con esa clave. Nunca reemplaza un archivo: cada clave se usa una vez. */
  guardar(clave: string, contenido: Uint8Array): Promise<void>;
  leer(clave: string): Promise<Uint8Array>;
  /**
   * Borra el archivo, si existe. Solo para un archivo cuyo documento no llegó a guardarse: el de un
   * documento guardado nunca se borra (docs/08-seguridad.md, «Archivos sueltos»).
   */
  eliminar(clave: string): Promise<void>;
};

function crearAlmacen(): Almacen {
  const { ALMACEN_PROVEEDOR, ALMACEN_RUTA_LOCAL, GCS_BUCKET } = entorno();
  // La validación del entorno exige GCS_BUCKET con ALMACEN_PROVEEDOR=gcs y ALMACEN_RUTA_LOCAL con
  // ALMACEN_PROVEEDOR=local.
  if (ALMACEN_PROVEEDOR === 'gcs') {
    const bucket = GCS_BUCKET ?? '';
    return crearAlmacenGcs(() => bucketDelEntorno(bucket));
  }
  return crearAlmacenLocal(ALMACEN_RUTA_LOCAL ?? '');
}

// Uno por proceso. Las pruebas pueden reemplazarlo.
const proceso = globalThis as typeof globalThis & { almacenDeLaPlataforma?: Almacen };

export function almacen(): Almacen {
  proceso.almacenDeLaPlataforma ??= crearAlmacen();
  return proceso.almacenDeLaPlataforma;
}

/** Solo para las pruebas: reemplaza el adaptador del proceso. */
export function reemplazarAlmacen(adaptador: Almacen | undefined): void {
  proceso.almacenDeLaPlataforma = adaptador;
}
