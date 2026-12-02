import { z } from 'zod';

import {
  esquemaDeCentroNuevo,
  esquemaDeEdicionDeCentro,
  esquemaDeEdicionDeUnidad,
  esquemaDeEstado,
  esquemaDeUnidadNueva,
} from '@/lib/unidades';
import {
  cargarUnidades,
  leerArchivoDeUnidades,
  revisarCarga,
} from '@/server/servicios/carga-de-unidades';
import { cambiarEstadoDeCentro, crearCentro, editarCentro } from '@/server/servicios/centros';
import { cambiarEstadoDeUnidad, crearUnidad, editarUnidad } from '@/server/servicios/unidades';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de unidades organizacionales y centros de responsabilidad (J.9, D.1, L.5). Todas exigen
 * `admin.unidades`. Las define este módulo y las publica src/server/acciones/unidades.ts: así las
 * pruebas las ejecutan con un usuario de prueba.
 */

const esquemaDeArchivo = z.object({
  archivo: z.instanceof(File, { error: 'Elija un archivo Excel (.xlsx) o CSV (.csv).' }),
});

async function filasDelArchivo(archivo: File) {
  return leerArchivoDeUnidades({
    nombre: archivo.name,
    contenido: new Uint8Array(await archivo.arrayBuffer()),
  });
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
    esquema: esquemaDeArchivo,
    servicio: async ({ archivo }, ctx) => revisarCarga(await filasDelArchivo(archivo), ctx),
  }),
  cargarUnidades: definicion({
    modulo: 'unidades',
    accion: 'CARGA_MASIVA',
    descripcion: 'Cargó unidades organizacionales desde un archivo',
    permiso: 'admin.unidades',
    esquema: esquemaDeArchivo,
    servicio: async ({ archivo }, ctx) => cargarUnidades(await filasDelArchivo(archivo), ctx),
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
