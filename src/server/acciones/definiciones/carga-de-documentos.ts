import { esquemaDeCarga, esquemaDeNuevaVersion } from '@/lib/documentos';
import { cargarDocumento } from '@/server/servicios/carga-de-documentos';
import { nuevaVersionDeDocumento } from '@/server/servicios/versiones-de-documentos';

import type { DefinicionDeAccion } from '../cliente';

/**
 * «Cargar documento» (E.4, E.5, I.5): exige `documentos.cargar`, con el límite de uso de las
 * subidas (docs/08-seguridad.md, sección 9). El servicio comprueba el alcance sobre el registro, el
 * tipo documental y el archivo. Está aparte de las demás acciones de documentos porque prepara las
 * imágenes con `sharp`, que solo carga quien sube archivos. Su transacción tiene 30 segundos: el
 * archivo se prepara y se guarda dentro de ella. «Nueva versión» (I.8, T8.2) sigue las mismas reglas.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeCargaDeDocumentos = {
  cargarDocumento: definicion({
    modulo: 'documentos',
    accion: 'CARGAR_DOCUMENTO',
    descripcion: 'Cargó un documento',
    permiso: 'documentos.cargar',
    esquema: esquemaDeCarga,
    servicio: cargarDocumento,
    limite: 'subida',
    tiempoMaximo: 30_000,
  }),
  nuevaVersionDeDocumento: definicion({
    modulo: 'documentos',
    accion: 'NUEVA_VERSION',
    descripcion: 'Cargó una versión nueva de un documento',
    permiso: 'documentos.cargar',
    esquema: esquemaDeNuevaVersion,
    servicio: nuevaVersionDeDocumento,
    limite: 'subida',
    tiempoMaximo: 30_000,
  }),
};
