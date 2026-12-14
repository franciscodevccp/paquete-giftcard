import {
  esquemaDeAnulacionDeDocumento,
  esquemaDeDescarga,
  esquemaDeVerificacion,
} from '@/lib/documentos';
import { anularDocumento, anularRespaldo } from '@/server/servicios/documentos-cargados';
import {
  descargarDocumento,
  verDocumento,
  verificarDocumento,
} from '@/server/servicios/documentos';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de los documentos (RN-103, O.4): descargar uno, con `documentos.descargar`; verlo en el
 * navegador (vista previa), con `documentos.ver`, y verificar el código de uno que generó la
 * plataforma, con `documentos.ver` y el límite de uso de las verificaciones
 * (docs/08-seguridad.md, sección 9). El servicio comprueba el alcance sobre el registro del
 * documento. La carga está en carga-de-documentos.ts.
 *
 * «Anular» (I.8, RN-101, T8.2): un documento de una tarjeta, con `documentos.anular` sobre la unidad
 * que la custodia; un respaldo de una rendición, solo quien rinde y en borrador, con
 * `documentos.cargar`, como la carga.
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
  verDocumento: definicion({
    modulo: 'documentos',
    accion: 'VER_DOCUMENTO',
    descripcion: 'Vio un documento',
    permiso: 'documentos.ver',
    esquema: esquemaDeDescarga,
    servicio: verDocumento,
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
  anularDocumento: definicion({
    modulo: 'documentos',
    accion: 'ANULAR',
    descripcion: 'Anuló un documento',
    permiso: 'documentos.anular',
    esquema: esquemaDeAnulacionDeDocumento,
    servicio: anularDocumento,
  }),
  anularRespaldo: definicion({
    modulo: 'documentos',
    accion: 'ANULAR',
    descripcion: 'Anuló un respaldo',
    permiso: 'documentos.cargar',
    esquema: esquemaDeAnulacionDeDocumento,
    servicio: anularRespaldo,
  }),
};
