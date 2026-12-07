'use server';

import type { ResultadoDeAccion } from '@/server/errores';
import type { RevisionDeCargaDeTarjetas } from '@/server/servicios/carga-de-tarjetas';
import type { ResultadoDelCambio } from '@/server/servicios/estados-de-tarjeta';

import { definirAccion } from './cliente';
import { accionesDeTarjetas as definiciones } from './definiciones/tarjetas';

/**
 * Acciones de las tarjetas: registro (C.1, C.3 a C.7), cambios de estado (C.8, L.4) y carga masiva
 * (C.2, L.5).
 */

const registrar = definirAccion(definiciones.registrarTarjeta);
const crearUnProveedor = definirAccion(definiciones.crearProveedor);
const crearUnOrigen = definirAccion(definiciones.crearOrigen);
const bloquear = definirAccion(definiciones.bloquearTarjeta);
const desbloquear = definirAccion(definiciones.desbloquearTarjeta);
const anular = definirAccion(definiciones.anularTarjeta);
const cambiarElSubestado = definirAccion(definiciones.cambiarSubestado);
const revisarCarga = definirAccion(definiciones.revisarCargaDeTarjetas);
const cargar = definirAccion(definiciones.cargarTarjetas);
const anularLote = definirAccion(definiciones.anularLoteDeCarga);

type CambioDeEstado = Promise<ResultadoDeAccion<ResultadoDelCambio>>;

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

/** «Bloquear» de la ficha (RN-04). */
export async function bloquearTarjeta(entrada: unknown): CambioDeEstado {
  return bloquear(entrada);
}

/** «Desbloquear» de la ficha (RN-05). */
export async function desbloquearTarjeta(entrada: unknown): CambioDeEstado {
  return desbloquear(entrada);
}

/** «Anular» de la ficha (RN-03, RN-06). */
export async function anularTarjeta(entrada: unknown): CambioDeEstado {
  return anular(entrada);
}

/** «Cambiar subestado» de la ficha (L.4). */
export async function cambiarSubestadoDeTarjeta(entrada: unknown): CambioDeEstado {
  return cambiarElSubestado(entrada);
}

/** «Revisar archivo» de la carga masiva: la vista previa, sin guardar nada (RN-21). */
export async function revisarArchivoDeTarjetas(
  entrada: unknown,
): Promise<ResultadoDeAccion<RevisionDeCargaDeTarjetas>> {
  return revisarCarga(entrada);
}

/** «Cargar» de la carga masiva: el lote, su archivo y todas las tarjetas, o nada (RN-22, RN-24). */
export async function cargarArchivoDeTarjetas(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ loteId: string; creadas: number }>> {
  return cargar(entrada);
}

/** «Anular lote» (RN-24). */
export async function anularLoteDeCarga(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ id: string; version: number; anuladas: number }>> {
  return anularLote(entrada);
}
