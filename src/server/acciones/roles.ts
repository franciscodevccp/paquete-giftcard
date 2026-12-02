'use server';

import type { ResultadoDeAccion } from '@/server/errores';

import { definirAccion } from './cliente';
import { accionesDeRoles as definiciones } from './definiciones/roles';

/** Acciones de roles y de su asignación a usuarios (B.1, B.2, L.2). */

const crear = definirAccion(definiciones.crearRol);
const editar = definirAccion(definiciones.editarRol);
const cambiarEstado = definirAccion(definiciones.cambiarEstadoDeRol);
const asignar = definirAccion(definiciones.asignarRol);
const quitar = definirAccion(definiciones.quitarRol);

export async function crearRol(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return crear(entrada);
}

export async function editarRol(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return editar(entrada);
}

export async function cambiarEstadoDeRol(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return cambiarEstado(entrada);
}

export async function asignarRol(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return asignar(entrada);
}

export async function quitarRol(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return quitar(entrada);
}
