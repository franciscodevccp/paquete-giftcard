'use server';

import type { ResultadoDeAccion } from '@/server/errores';
import type { RevisionDeCarga } from '@/server/servicios/carga-de-unidades';

import { definirAccion } from './cliente';
import { accionesDeUnidades as definiciones } from './definiciones/unidades';

/** Acciones de unidades organizacionales y centros de responsabilidad (J.9, D.1, L.5). */

const crearUnidad = definirAccion(definiciones.crearUnidad);
const editarUnidad = definirAccion(definiciones.editarUnidad);
const cambiarEstadoDeUnidad = definirAccion(definiciones.cambiarEstadoDeUnidad);
const revisarCargaDeUnidades = definirAccion(definiciones.revisarCargaDeUnidades);
const cargarUnidades = definirAccion(definiciones.cargarUnidades);
const crearCentro = definirAccion(definiciones.crearCentro);
const editarCentro = definirAccion(definiciones.editarCentro);
const cambiarEstadoDeCentro = definirAccion(definiciones.cambiarEstadoDeCentro);

export async function crearUnidadOrganizacional(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return crearUnidad(entrada);
}

export async function editarUnidadOrganizacional(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return editarUnidad(entrada);
}

export async function cambiarEstadoDeUnidadOrganizacional(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return cambiarEstadoDeUnidad(entrada);
}

export async function revisarArchivoDeUnidades(
  entrada: unknown,
): Promise<ResultadoDeAccion<RevisionDeCarga>> {
  return revisarCargaDeUnidades(entrada);
}

export async function cargarArchivoDeUnidades(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ creadas: number }>> {
  return cargarUnidades(entrada);
}

export async function crearCentroDeResponsabilidad(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return crearCentro(entrada);
}

export async function editarCentroDeResponsabilidad(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return editarCentro(entrada);
}

export async function cambiarEstadoDeCentroDeResponsabilidad(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string }>> {
  return cambiarEstadoDeCentro(entrada);
}
