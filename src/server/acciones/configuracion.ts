'use server';

import type { ResultadoDeAccion } from '@/server/errores';

import { definirAccion } from './cliente';
import { accionesDeConfiguracion as definiciones } from './definiciones/configuracion';

/** Acciones de catálogos, estados, transiciones y parámetros (L.1, L.4, J.12). */

const crearValor = definirAccion(definiciones.crearValorDeCatalogo);
const editarValor = definirAccion(definiciones.editarValorDeCatalogo);
const cambiarEstadoValor = definirAccion(definiciones.cambiarEstadoDeValor);
const editarUnEstado = definirAccion(definiciones.editarEstado);
const editarLasTransiciones = definirAccion(definiciones.editarTransiciones);
const editarUnParametro = definirAccion(definiciones.editarParametro);

export async function crearValorDeCatalogo(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return crearValor(entrada);
}

export async function editarValorDeCatalogo(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return editarValor(entrada);
}

export async function cambiarEstadoDeValor(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return cambiarEstadoValor(entrada);
}

export async function editarEstado(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return editarUnEstado(entrada);
}

export async function editarTransiciones(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ cambios: number }>> {
  return editarLasTransiciones(entrada);
}

export async function editarParametro(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return editarUnParametro(entrada);
}
