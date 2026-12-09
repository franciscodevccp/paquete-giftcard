import {
  esquemaDeAutorizacion,
  esquemaDeAviso,
  esquemaDeCancelacion,
  esquemaDeDescargaDeInforme,
  esquemaDeFinalizacion,
  esquemaDeInforme,
} from '@/lib/mantenciones';
import { descargarInformeDeDisponibilidad } from '@/server/servicios/descarga-de-informes';
import { generarInformeDeDisponibilidad } from '@/server/servicios/informes-de-disponibilidad';
import {
  cancelarAviso,
  finalizarMantencion,
  publicarAviso,
  registrarAutorizacion,
} from '@/server/servicios/mantenciones';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de los avisos de mantención y de los informes de disponibilidad (K.14 a K.17; RN-122 y
 * RN-123). Los avisos y la generación de un informe exigen `soporte.publicar_avisos`, y los
 * servicios, además, el alcance nacional. La descarga de un informe exige `soporte.crear_ticket`.
 * Quedan en la bitácora con el módulo «Soporte». Las define este módulo y las publican
 * src/server/acciones/mantenciones.ts y, la descarga, src/server/acciones/descargas.ts.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeMantenciones = {
  publicarAviso: definicion({
    modulo: 'soporte',
    accion: 'PUBLICAR_AVISO',
    descripcion: 'Publicó un aviso de mantención',
    permiso: 'soporte.publicar_avisos',
    esquema: esquemaDeAviso,
    servicio: publicarAviso,
  }),
  registrarAutorizacion: definicion({
    modulo: 'soporte',
    accion: 'REGISTRAR_AUTORIZACION',
    descripcion: 'Registró la autorización de una mantención',
    permiso: 'soporte.publicar_avisos',
    esquema: esquemaDeAutorizacion,
    servicio: registrarAutorizacion,
  }),
  cancelarAviso: definicion({
    modulo: 'soporte',
    accion: 'CANCELAR_AVISO',
    descripcion: 'Canceló un aviso de mantención',
    permiso: 'soporte.publicar_avisos',
    esquema: esquemaDeCancelacion,
    servicio: cancelarAviso,
  }),
  finalizarMantencion: definicion({
    modulo: 'soporte',
    accion: 'FINALIZAR_MANTENCION',
    descripcion: 'Finalizó una mantención',
    permiso: 'soporte.publicar_avisos',
    esquema: esquemaDeFinalizacion,
    servicio: finalizarMantencion,
  }),
  generarInformeDeDisponibilidad: definicion({
    modulo: 'soporte',
    accion: 'GENERAR_INFORME',
    descripcion: 'Generó un informe de disponibilidad',
    permiso: 'soporte.publicar_avisos',
    esquema: esquemaDeInforme,
    servicio: generarInformeDeDisponibilidad,
    // Lee los minutos del monitor del mes: unos 44.640.
    tiempoMaximo: 60_000,
  }),
  descargarInformeDeDisponibilidad: definicion({
    modulo: 'soporte',
    accion: 'DESCARGAR_INFORME',
    descripcion: 'Descargó un informe de disponibilidad',
    permiso: 'soporte.crear_ticket',
    esquema: esquemaDeDescargaDeInforme,
    servicio: descargarInformeDeDisponibilidad,
  }),
};
