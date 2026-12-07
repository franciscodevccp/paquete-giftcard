import {
  esquemaDeCuentaNueva,
  esquemaDeEdicionDeCuenta,
  esquemaDeEdicionDeImputacion,
  esquemaDeEdicionDeOrigen,
  esquemaDeEdicionDeProveedor,
  esquemaDeEstadoDeCatalogo,
  esquemaDeImputacionNueva,
  esquemaDeOrigenNuevo,
  esquemaDeProveedorNuevo,
} from '@/lib/catalogos-de-adquisicion';
import {
  cambiarEstadoDeCuenta,
  cambiarEstadoDeImputacion,
  cambiarEstadoDeOrigen,
  cambiarEstadoDeProveedor,
  crearCuenta,
  crearImputacion,
  crearOrigen,
  crearProveedor,
  editarCuenta,
  editarImputacion,
  editarOrigen,
  editarProveedor,
} from '@/server/servicios/catalogos-de-adquisicion';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de proveedores, orígenes de adquisición, imputaciones presupuestarias y cuentas contables
 * (C.3, C.4, C.6). Exigen `admin.catalogos`, y el servicio exige además el alcance nacional. Las
 * publica src/server/acciones/catalogos-de-adquisicion.ts.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

const PERMISO = 'admin.catalogos';

export const accionesDeCatalogosDeAdquisicion = {
  crearProveedor: definicion({
    modulo: 'catalogos',
    accion: 'CREAR',
    descripcion: 'Creó un proveedor',
    permiso: PERMISO,
    esquema: esquemaDeProveedorNuevo,
    servicio: crearProveedor,
  }),
  editarProveedor: definicion({
    modulo: 'catalogos',
    accion: 'EDITAR',
    descripcion: 'Editó un proveedor',
    permiso: PERMISO,
    esquema: esquemaDeEdicionDeProveedor,
    servicio: editarProveedor,
  }),
  cambiarEstadoDeProveedor: definicion({
    modulo: 'catalogos',
    accion: 'CAMBIO_ESTADO',
    descripcion: 'Cambió el estado de un proveedor',
    permiso: PERMISO,
    esquema: esquemaDeEstadoDeCatalogo,
    servicio: cambiarEstadoDeProveedor,
  }),
  crearOrigen: definicion({
    modulo: 'catalogos',
    accion: 'CREAR',
    descripcion: 'Creó un origen de adquisición',
    permiso: PERMISO,
    esquema: esquemaDeOrigenNuevo,
    servicio: crearOrigen,
  }),
  editarOrigen: definicion({
    modulo: 'catalogos',
    accion: 'EDITAR',
    descripcion: 'Editó un origen de adquisición',
    permiso: PERMISO,
    esquema: esquemaDeEdicionDeOrigen,
    servicio: editarOrigen,
  }),
  cambiarEstadoDeOrigen: definicion({
    modulo: 'catalogos',
    accion: 'CAMBIO_ESTADO',
    descripcion: 'Cambió el estado de un origen de adquisición',
    permiso: PERMISO,
    esquema: esquemaDeEstadoDeCatalogo,
    servicio: cambiarEstadoDeOrigen,
  }),
  crearImputacion: definicion({
    modulo: 'catalogos',
    accion: 'CREAR',
    descripcion: 'Creó una imputación presupuestaria',
    permiso: PERMISO,
    esquema: esquemaDeImputacionNueva,
    servicio: crearImputacion,
  }),
  editarImputacion: definicion({
    modulo: 'catalogos',
    accion: 'EDITAR',
    descripcion: 'Editó una imputación presupuestaria',
    permiso: PERMISO,
    esquema: esquemaDeEdicionDeImputacion,
    servicio: editarImputacion,
  }),
  cambiarEstadoDeImputacion: definicion({
    modulo: 'catalogos',
    accion: 'CAMBIO_ESTADO',
    descripcion: 'Cambió el estado de una imputación presupuestaria',
    permiso: PERMISO,
    esquema: esquemaDeEstadoDeCatalogo,
    servicio: cambiarEstadoDeImputacion,
  }),
  crearCuenta: definicion({
    modulo: 'catalogos',
    accion: 'CREAR',
    descripcion: 'Creó una cuenta contable',
    permiso: PERMISO,
    esquema: esquemaDeCuentaNueva,
    servicio: crearCuenta,
  }),
  editarCuenta: definicion({
    modulo: 'catalogos',
    accion: 'EDITAR',
    descripcion: 'Editó una cuenta contable',
    permiso: PERMISO,
    esquema: esquemaDeEdicionDeCuenta,
    servicio: editarCuenta,
  }),
  cambiarEstadoDeCuenta: definicion({
    modulo: 'catalogos',
    accion: 'CAMBIO_ESTADO',
    descripcion: 'Cambió el estado de una cuenta contable',
    permiso: PERMISO,
    esquema: esquemaDeEstadoDeCatalogo,
    servicio: cambiarEstadoDeCuenta,
  }),
};
