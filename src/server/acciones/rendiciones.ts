'use server';

import type { ResultadoDeAccion } from '@/server/errores';
import type {
  GastoGuardado,
  RendicionAnulada,
  RendicionCreada,
} from '@/server/servicios/rendiciones';

import { definirAccion } from './cliente';
import { accionesDeRendiciones as definiciones } from './definiciones/rendiciones';

/**
 * Acciones de la rendición de gastos: crear la rendición (E.1, RN-32, RN-47), agregar, editar y
 * quitar gastos (E.1 a E.3, RN-35, RN-36, RN-40) y anular un borrador.
 */

const crear = definirAccion(definiciones.crearRendicion);
const agregar = definirAccion(definiciones.agregarGasto);
const editar = definirAccion(definiciones.editarGasto);
const quitar = definirAccion(definiciones.quitarGasto);
const anular = definirAccion(definiciones.anularRendicion);

/** «Crear rendición» de `/rendiciones/nueva`. */
export async function crearRendicion(
  entrada: unknown,
): Promise<ResultadoDeAccion<RendicionCreada>> {
  return crear(entrada);
}

/** «Agregar gasto» del detalle de una rendición en borrador. */
export async function agregarGasto(entrada: unknown): Promise<ResultadoDeAccion<GastoGuardado>> {
  return agregar(entrada);
}

/** «Editar» un gasto de una rendición en borrador. */
export async function editarGasto(entrada: unknown): Promise<ResultadoDeAccion<GastoGuardado>> {
  return editar(entrada);
}

/** «Quitar» un gasto de una rendición en borrador. */
export async function quitarGasto(entrada: unknown): Promise<ResultadoDeAccion<GastoGuardado>> {
  return quitar(entrada);
}

/** «Anular» una rendición en borrador. */
export async function anularRendicion(
  entrada: unknown,
): Promise<ResultadoDeAccion<RendicionAnulada>> {
  return anular(entrada);
}
