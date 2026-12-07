import { randomUUID } from 'node:crypto';

import { entorno } from '@/server/entorno';

import { crearAlmacenLocal } from './local';

/**
 * Almacén de documentos (docs/07-arquitectura-y-stack.md, «Adaptadores»; docs/08-seguridad.md,
 * sección 5): una interfaz y sus adaptadores. Desde T2.3, el de carpeta en disco, que usa también la
 * DEMO con el volumen de su contenedor. El de Google Cloud Storage llega con la tarea T4.1.
 */

export type Almacen = {
  /** Guarda el contenido con esa clave. Nunca reemplaza un archivo: cada clave se usa una vez. */
  guardar(clave: string, contenido: Uint8Array): Promise<void>;
  leer(clave: string): Promise<Uint8Array>;
};

function crearAlmacen(): Almacen {
  const { ALMACEN_PROVEEDOR, ALMACEN_RUTA_LOCAL } = entorno();
  if (ALMACEN_PROVEEDOR === 'gcs') {
    const pendiente = () =>
      Promise.reject(
        new Error(
          'El adaptador de Google Cloud Storage llega con la tarea T4.1: use ALMACEN_PROVEEDOR=local',
        ),
      );
    return { guardar: pendiente, leer: pendiente };
  }
  // La validación del entorno exige ALMACEN_RUTA_LOCAL con ALMACEN_PROVEEDOR=local.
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

/**
 * Clave nueva para un archivo: año y mes, y un identificador aleatorio (`2026/12/<uuid>`). No lleva
 * el nombre del archivo ni ningún dato personal: el nombre original se guarda como dato del
 * documento (docs/08-seguridad.md, sección 5).
 */
export function nuevaClaveDeAlmacen(ahora: Date): string {
  const anio = ahora.getUTCFullYear();
  const mes = String(ahora.getUTCMonth() + 1).padStart(2, '0');
  return `${anio}/${mes}/${randomUUID()}`;
}
