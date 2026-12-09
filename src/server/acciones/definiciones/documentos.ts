import { esquemaDeDescarga, esquemaDeVerificacion } from '@/lib/documentos';
import {
  descargarAdjuntoDeTicket,
  descargarDocumento,
  verAdjuntoDeTicket,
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
 * Los adjuntos de un ticket (K.4) se ven y se descargan con `soporte.crear_ticket`, quienes ven el
 * ticket, y sus eventos van al módulo de soporte. Las acciones de los documentos no los entregan.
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
  verAdjuntoDeTicket: definicion({
    modulo: 'soporte',
    accion: 'VER_DOCUMENTO',
    descripcion: 'Vio un adjunto de un ticket',
    permiso: 'soporte.crear_ticket',
    esquema: esquemaDeDescarga,
    servicio: verAdjuntoDeTicket,
  }),
  descargarAdjuntoDeTicket: definicion({
    modulo: 'soporte',
    accion: 'DESCARGAR',
    descripcion: 'Descargó un adjunto de un ticket',
    permiso: 'soporte.crear_ticket',
    esquema: esquemaDeDescarga,
    servicio: descargarAdjuntoDeTicket,
  }),
};
