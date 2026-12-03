import {
  esquemaDeEdicionDeEstado,
  esquemaDeEdicionDeParametro,
  esquemaDeEdicionDeValor,
  esquemaDeEstadoDeValor,
  esquemaDeTransiciones,
  esquemaDeValorNuevo,
} from '@/lib/configuracion';
import {
  cambiarEstadoDeValor,
  crearValorDeCatalogo,
  editarValorDeCatalogo,
} from '@/server/servicios/catalogos';
import { editarEstado, editarTransiciones } from '@/server/servicios/estados';
import { editarParametro } from '@/server/servicios/parametros';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de catálogos, estados, transiciones y parámetros (L.1, L.4, J.12). Los catálogos, los
 * estados y las transiciones exigen `admin.catalogos`, y los parámetros `admin.parametros`; los
 * servicios exigen además el alcance nacional. Las define este módulo y las publica
 * src/server/acciones/configuracion.ts: así las pruebas las ejecutan con un usuario de prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeConfiguracion = {
  crearValorDeCatalogo: definicion({
    modulo: 'catalogos',
    accion: 'CREAR',
    descripcion: 'Agregó un valor a un catálogo',
    permiso: 'admin.catalogos',
    esquema: esquemaDeValorNuevo,
    servicio: crearValorDeCatalogo,
  }),
  editarValorDeCatalogo: definicion({
    modulo: 'catalogos',
    accion: 'EDITAR',
    descripcion: 'Editó un valor de un catálogo',
    permiso: 'admin.catalogos',
    esquema: esquemaDeEdicionDeValor,
    servicio: editarValorDeCatalogo,
  }),
  cambiarEstadoDeValor: definicion({
    modulo: 'catalogos',
    accion: 'CAMBIO_ESTADO',
    descripcion: 'Cambió el estado de un valor de un catálogo',
    permiso: 'admin.catalogos',
    esquema: esquemaDeEstadoDeValor,
    servicio: cambiarEstadoDeValor,
  }),
  editarEstado: definicion({
    modulo: 'estados',
    accion: 'EDITAR',
    descripcion: 'Editó un estado',
    permiso: 'admin.catalogos',
    esquema: esquemaDeEdicionDeEstado,
    servicio: editarEstado,
  }),
  editarTransiciones: definicion({
    modulo: 'estados',
    accion: 'EDITAR',
    descripcion: 'Editó las transiciones de la tarjeta',
    permiso: 'admin.catalogos',
    esquema: esquemaDeTransiciones,
    servicio: editarTransiciones,
  }),
  editarParametro: definicion({
    modulo: 'parametros',
    accion: 'EDITAR',
    descripcion: 'Editó un parámetro',
    permiso: 'admin.parametros',
    esquema: esquemaDeEdicionDeParametro,
    servicio: editarParametro,
  }),
};
