import {
  esquemaDeCentroNuevo,
  esquemaDeEdicionDeCentro,
  esquemaDeEdicionDeUnidad,
  esquemaDeEstado,
  esquemaDeUnidadNueva,
} from '@/lib/unidades';
import {
  contenidoDe,
  esquemaDeArchivoDeCarga,
  PLAZO_DE_LA_CARGA_MASIVA,
} from '@/server/servicios/archivos-de-carga';
import {
  cargarUnidades,
  leerArchivoDeUnidades,
  revisarCarga,
} from '@/server/servicios/carga-de-unidades';
import { cambiarEstadoDeCentro, crearCentro, editarCentro } from '@/server/servicios/centros';
import { cambiarEstadoDeUnidad, crearUnidad, editarUnidad } from '@/server/servicios/unidades';

import type { ClienteDeTransaccion, DefinicionDeAccion } from '../cliente';

/**
 * Acciones de unidades organizacionales y centros de responsabilidad (J.9, D.1, L.5). Todas exigen
 * `admin.unidades`. Las define este módulo y las publica src/server/acciones/unidades.ts: así las
 * pruebas las ejecutan con un usuario de prueba.
 */

/** Filas del archivo. El máximo de filas se lee con la transacción de la acción. */
async function filasDelArchivo(archivo: File, tx: ClienteDeTransaccion) {
  return leerArchivoDeUnidades(await contenidoDe(archivo), tx);
}

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeUnidades = {
  crearUnidad: definicion({
    modulo: 'unidades',
    accion: 'CREAR',
    descripcion: 'Creó una unidad organizacional',
    permiso: 'admin.unidades',
    esquema: esquemaDeUnidadNueva,
    servicio: crearUnidad,
  }),
  editarUnidad: definicion({
    modulo: 'unidades',
    accion: 'EDITAR',
    descripcion: 'Editó una unidad organizacional',
    permiso: 'admin.unidades',
    esquema: esquemaDeEdicionDeUnidad,
    servicio: editarUnidad,
  }),
  cambiarEstadoDeUnidad: definicion({
    modulo: 'unidades',
    accion: 'CAMBIO_ESTADO',
    descripcion: 'Cambió el estado de una unidad organizacional',
    permiso: 'admin.unidades',
    esquema: esquemaDeEstado,
    servicio: cambiarEstadoDeUnidad,
  }),
  revisarCargaDeUnidades: definicion({
    modulo: 'unidades',
    accion: 'REVISAR_CARGA',
    descripcion: 'Revisó un archivo de carga masiva de unidades',
    permiso: 'admin.unidades',
    esquema: esquemaDeArchivoDeCarga,
    servicio: async ({ archivo }, ctx) => revisarCarga(await filasDelArchivo(archivo, ctx.tx), ctx),
  }),
  cargarUnidades: definicion({
    modulo: 'unidades',
    accion: 'CARGA_MASIVA',
    descripcion: 'Cargó unidades organizacionales desde un archivo',
    permiso: 'admin.unidades',
    esquema: esquemaDeArchivoDeCarga,
    servicio: async ({ archivo }, ctx) =>
      cargarUnidades(await filasDelArchivo(archivo, ctx.tx), ctx),
    tiempoMaximo: PLAZO_DE_LA_CARGA_MASIVA,
  }),
  crearCentro: definicion({
    modulo: 'centros_responsabilidad',
    accion: 'CREAR',
    descripcion: 'Creó un centro de responsabilidad',
    permiso: 'admin.unidades',
    esquema: esquemaDeCentroNuevo,
    servicio: crearCentro,
  }),
  editarCentro: definicion({
    modulo: 'centros_responsabilidad',
    accion: 'EDITAR',
    descripcion: 'Editó un centro de responsabilidad',
    permiso: 'admin.unidades',
    esquema: esquemaDeEdicionDeCentro,
    servicio: editarCentro,
  }),
  cambiarEstadoDeCentro: definicion({
    modulo: 'centros_responsabilidad',
    accion: 'CAMBIO_ESTADO',
    descripcion: 'Cambió el estado de un centro de responsabilidad',
    permiso: 'admin.unidades',
    esquema: esquemaDeEstado,
    servicio: cambiarEstadoDeCentro,
  }),
};
