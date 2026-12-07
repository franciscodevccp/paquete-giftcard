import { esquemaDeTarjetaNueva } from '@/lib/tarjetas';
import { esquemaDeOrigenNuevo, esquemaDeProveedorNuevo } from '@/lib/catalogos-de-adquisicion';
import {
  crearOrigenAlRegistrarTarjeta,
  crearProveedorAlRegistrarTarjeta,
} from '@/server/servicios/catalogos-de-adquisicion';
import { registrarTarjeta } from '@/server/servicios/tarjetas';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones del registro de tarjetas (C.1, C.3 a C.7). Exigen `tarjetas.crear`. Las define este
 * módulo y las publica src/server/acciones/tarjetas.ts: así las pruebas las ejecutan con un usuario
 * de prueba.
 */

function definicion<E, S>(def: DefinicionDeAccion<E, S>): DefinicionDeAccion<E, S> {
  return def;
}

export const accionesDeTarjetas = {
  registrarTarjeta: definicion({
    modulo: 'tarjetas',
    accion: 'REGISTRAR',
    descripcion: 'Registró una tarjeta',
    permiso: 'tarjetas.crear',
    esquema: esquemaDeTarjetaNueva,
    servicio: (entrada, ctx) => registrarTarjeta(entrada, ctx),
  }),
  crearProveedor: definicion({
    modulo: 'catalogos',
    accion: 'CREAR',
    descripcion: 'Creó un proveedor al registrar una tarjeta',
    permiso: 'tarjetas.crear',
    esquema: esquemaDeProveedorNuevo,
    servicio: crearProveedorAlRegistrarTarjeta,
  }),
  crearOrigen: definicion({
    modulo: 'catalogos',
    accion: 'CREAR',
    descripcion: 'Creó un origen de adquisición al registrar una tarjeta',
    permiso: 'tarjetas.crear',
    esquema: esquemaDeOrigenNuevo,
    servicio: crearOrigenAlRegistrarTarjeta,
  }),
};
