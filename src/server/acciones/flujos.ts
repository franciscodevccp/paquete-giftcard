'use server';

import type { ResultadoDeAccion } from '@/server/errores';

import { definirAccion } from './cliente';
import { accionesDeFlujos as definiciones } from './definiciones/flujos';

/** Acciones de los flujos de aprobación de las rendiciones (G.1, L.3, J.12). */

const crear = definirAccion(definiciones.crearFlujo);
const editar = definirAccion(definiciones.editarFlujo);
const cambiarEstado = definirAccion(definiciones.cambiarEstadoDeFlujo);

export async function crearFlujo(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return crear(entrada);
}

export async function editarFlujo(entrada: unknown): Promise<ResultadoDeAccion<{ id: string }>> {
  return editar(entrada);
}

export async function cambiarEstadoDeFlujo(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return cambiarEstado(entrada);
}
