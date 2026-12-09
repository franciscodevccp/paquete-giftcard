import { esquemaDeDescarga, esquemaDeVerificacion } from '@/lib/documentos';
import { descargarDocumento, verificarDocumento } from '@/server/servicios/documentos';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de los documentos que genera la plataforma (O.4, D.5): descargar uno, con
 * `documentos.descargar`, y verificar un código, con `documentos.ver` y el límite de uso de las
 * verificaciones (docs/08-seguridad.md, sección 9). El servicio comprueba el alcance sobre el
 * registro del documento.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeDocumentos = {
  descargarDocumento: definicion({
    modulo: 'documentos',
    accion: 'DESCARGAR',
    descripcion: 'Descargó un documento',
    permiso: 'documentos.descargar',
    esquema: esquemaDeDescarga,
    servicio: descargarDocumento,
  }),
  verificarDocumento: definicion({
    modulo: 'documentos',
    accion: 'VERIFICAR',
    descripcion: 'Verificó un documento',
    permiso: 'documentos.ver',
    esquema: esquemaDeVerificacion,
    servicio: verificarDocumento,
    limite: 'verificacion',
  }),
};
