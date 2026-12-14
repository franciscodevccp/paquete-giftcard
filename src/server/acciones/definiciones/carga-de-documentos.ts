import { esquemaDeCarga } from '@/lib/documentos';
import { esquemaDeAdjuntoDeTicket } from '@/lib/tickets';
import { adjuntarAlTicket, cargarDocumento } from '@/server/servicios/carga-de-documentos';

import type { DefinicionDeAccion } from '../cliente';

/**
 * «Cargar documento» (E.4, E.5, I.5): exige `documentos.cargar`, con el límite de uso de las
 * subidas (docs/08-seguridad.md, sección 9). El servicio comprueba el alcance sobre el registro, el
 * tipo documental y el archivo. Está aparte de las demás acciones de documentos porque prepara las
 * imágenes con `sharp`, que solo carga quien sube archivos. Su transacción tiene 30 segundos: el
 * archivo se prepara y se guarda dentro de ella.
 *
 * «Adjuntar archivos» a un ticket (K.4) exige `soporte.crear_ticket`, que tienen todos los roles, y
 * no los permisos de documentos: su servicio comprueba que el usuario registró el ticket o lo atiende
 * con `soporte.gestionar`, y deja el evento en el módulo de soporte.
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
  adjuntarAlTicket: definicion({
    modulo: 'soporte',
    accion: 'CARGAR_DOCUMENTO',
    descripcion: 'Adjuntó un archivo a un ticket',
    permiso: 'soporte.crear_ticket',
    esquema: esquemaDeAdjuntoDeTicket,
    servicio: adjuntarAlTicket,
    limite: 'subida',
    tiempoMaximo: 30_000,
  }),
};
