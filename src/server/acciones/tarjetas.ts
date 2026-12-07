'use server';

import type { ResultadoDeAccion } from '@/server/errores';

import { definirAccion } from './cliente';
import { accionesDeTarjetas as definiciones } from './definiciones/tarjetas';

/** Acciones del registro de tarjetas (C.1, C.3 a C.7). */

const registrar = definirAccion(definiciones.registrarTarjeta);
const crearUnProveedor = definirAccion(definiciones.crearProveedor);
const crearUnOrigen = definirAccion(definiciones.crearOrigen);

export async function registrarTarjeta(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string; identificador: string }>> {
  return registrar(entrada);
}

/** «Crear proveedor» del formulario de registro. */
export async function crearProveedorDesdeElRegistro(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return crearUnProveedor(entrada);
}

/** «Crear origen» del formulario de registro. */
export async function crearOrigenDesdeElRegistro(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return crearUnOrigen(entrada);
}
