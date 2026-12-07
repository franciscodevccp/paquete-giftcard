import { esquemaDeOrigenNuevo, esquemaDeProveedorNuevo } from '@/lib/catalogos-de-adquisicion';
import {
  esquemaDeAnulacion,
  esquemaDeBloqueo,
  esquemaDeCambioDeSubestado,
  esquemaDeDesbloqueo,
} from '@/lib/estados-de-tarjeta';
import { esquemaDeTarjetaNueva } from '@/lib/tarjetas';
import {
  crearOrigenAlRegistrarTarjeta,
  crearProveedorAlRegistrarTarjeta,
} from '@/server/servicios/catalogos-de-adquisicion';
import {
  anularTarjeta,
  bloquearTarjeta,
  cambiarSubestadoDeTarjeta,
  desbloquearTarjeta,
} from '@/server/servicios/estados-de-tarjeta';
import { registrarTarjeta } from '@/server/servicios/tarjetas';

import type { DefinicionDeAccion } from '../cliente';

/**
 * Acciones de las tarjetas. El registro (C.1, C.3 a C.7) exige `tarjetas.crear`; bloquear,
 * desbloquear, anular y cambiar el subestado (C.8, L.4) exigen `tarjetas.cambiar_estado`, y el
 * servicio lo comprueba sobre la unidad que custodia la tarjeta. Las define este módulo y las publica
 * src/server/acciones/tarjetas.ts: así las pruebas las ejecutan con un usuario de prueba.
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
  bloquearTarjeta: definicion({
    modulo: 'tarjetas',
    accion: 'BLOQUEAR',
    descripcion: 'Bloqueó una tarjeta',
    permiso: 'tarjetas.cambiar_estado',
    esquema: esquemaDeBloqueo,
    servicio: (entrada, ctx) => bloquearTarjeta(entrada, ctx),
  }),
  desbloquearTarjeta: definicion({
    modulo: 'tarjetas',
    accion: 'DESBLOQUEAR',
    descripcion: 'Desbloqueó una tarjeta',
    permiso: 'tarjetas.cambiar_estado',
    esquema: esquemaDeDesbloqueo,
    servicio: (entrada, ctx) => desbloquearTarjeta(entrada, ctx),
  }),
  anularTarjeta: definicion({
    modulo: 'tarjetas',
    accion: 'ANULAR',
    descripcion: 'Anuló una tarjeta',
    permiso: 'tarjetas.cambiar_estado',
    esquema: esquemaDeAnulacion,
    servicio: (entrada, ctx) => anularTarjeta(entrada, ctx),
  }),
  cambiarSubestado: definicion({
    modulo: 'tarjetas',
    accion: 'CAMBIAR_SUBESTADO',
    descripcion: 'Cambió el subestado de una tarjeta',
    permiso: 'tarjetas.cambiar_estado',
    esquema: esquemaDeCambioDeSubestado,
    servicio: (entrada, ctx) => cambiarSubestadoDeTarjeta(entrada, ctx),
  }),
};
