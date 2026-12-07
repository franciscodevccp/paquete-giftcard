'use server';

import type { ResultadoDeAccion } from '@/server/errores';

import { definirAccion } from './cliente';
import { accionesDeCatalogosDeAdquisicion as definiciones } from './definiciones/catalogos-de-adquisicion';

/** Acciones de proveedores, orígenes de adquisición, imputaciones y cuentas contables (C.3, C.4, C.6). */

const crearProveedorDefinida = definirAccion(definiciones.crearProveedor);
const editarProveedorDefinida = definirAccion(definiciones.editarProveedor);
const cambiarEstadoDeProveedorDefinida = definirAccion(definiciones.cambiarEstadoDeProveedor);
const crearOrigenDefinida = definirAccion(definiciones.crearOrigen);
const editarOrigenDefinida = definirAccion(definiciones.editarOrigen);
const cambiarEstadoDeOrigenDefinida = definirAccion(definiciones.cambiarEstadoDeOrigen);
const crearImputacionDefinida = definirAccion(definiciones.crearImputacion);
const editarImputacionDefinida = definirAccion(definiciones.editarImputacion);
const cambiarEstadoDeImputacionDefinida = definirAccion(definiciones.cambiarEstadoDeImputacion);
const crearCuentaDefinida = definirAccion(definiciones.crearCuenta);
const editarCuentaDefinida = definirAccion(definiciones.editarCuenta);
const cambiarEstadoDeCuentaDefinida = definirAccion(definiciones.cambiarEstadoDeCuenta);

export async function crearProveedor(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return crearProveedorDefinida(entrada);
}

export async function editarProveedor(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return editarProveedorDefinida(entrada);
}

export async function cambiarEstadoDeProveedor(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return cambiarEstadoDeProveedorDefinida(entrada);
}

export async function crearOrigenDeAdquisicion(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return crearOrigenDefinida(entrada);
}

export async function editarOrigenDeAdquisicion(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return editarOrigenDefinida(entrada);
}

export async function cambiarEstadoDeOrigenDeAdquisicion(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return cambiarEstadoDeOrigenDefinida(entrada);
}

export async function crearImputacionPresupuestaria(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return crearImputacionDefinida(entrada);
}

export async function editarImputacionPresupuestaria(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return editarImputacionDefinida(entrada);
}

export async function cambiarEstadoDeImputacionPresupuestaria(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return cambiarEstadoDeImputacionDefinida(entrada);
}

export async function crearCuentaContable(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return crearCuentaDefinida(entrada);
}

export async function editarCuentaContable(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return editarCuentaDefinida(entrada);
}

export async function cambiarEstadoDeCuentaContable(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return cambiarEstadoDeCuentaDefinida(entrada);
}
