import {
  esquemaDeEdicionDeFeriado,
  esquemaDeEstadoDeFeriado,
  esquemaDeFeriadoNuevo,
  esquemaDeNivelDeServicio,
} from '@/lib/niveles-de-servicio';
import {
  agregarFeriado,
  cambiarEstadoDeFeriado,
  editarFeriado,
  editarNivelDeServicio,
} from '@/server/servicios/niveles-de-servicio';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de la tabla de niveles de servicio y de los feriados (K.8, K.10 a K.13). Exigen
 * `admin.parametros`, y los servicios exigen además el alcance nacional: valen para toda la
 * institución. Quedan en la bitácora con el módulo de los parámetros. Las define este módulo y las
 * publica src/server/acciones/niveles-de-servicio.ts: así las pruebas las ejecutan con un usuario de
 * prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeNivelesDeServicio = {
  editarNivelDeServicio: definicion({
    modulo: 'parametros',
    accion: 'EDITAR',
    descripcion: 'Editó un nivel de servicio',
    permiso: 'admin.parametros',
    esquema: esquemaDeNivelDeServicio,
    servicio: editarNivelDeServicio,
  }),
  agregarFeriado: definicion({
    modulo: 'parametros',
    accion: 'CREAR',
    descripcion: 'Agregó un feriado',
    permiso: 'admin.parametros',
    esquema: esquemaDeFeriadoNuevo,
    servicio: agregarFeriado,
  }),
  editarFeriado: definicion({
    modulo: 'parametros',
    accion: 'EDITAR',
    descripcion: 'Editó un feriado',
    permiso: 'admin.parametros',
    esquema: esquemaDeEdicionDeFeriado,
    servicio: editarFeriado,
  }),
  cambiarEstadoDeFeriado: definicion({
    modulo: 'parametros',
    accion: 'CAMBIO_ESTADO',
    descripcion: 'Cambió el estado de un feriado',
    permiso: 'admin.parametros',
    esquema: esquemaDeEstadoDeFeriado,
    servicio: cambiarEstadoDeFeriado,
  }),
};
