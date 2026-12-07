import type { Prisma } from '@/generated/prisma/client';

import {
  esValorValido,
  PARAMETROS,
  type ClaveDeParametro,
  type ValorDeParametro,
} from './configuracion/parametros';
import { db } from './db';
import { registro } from './registro';

/**
 * Lectura de los parámetros de la plataforma (L.1; docs/05-reglas-de-negocio.md, sección 11). Se leen
 * de la base en cada uso, sin guardarlos en memoria: un cambio en /administracion/parametros rige
 * desde la operación siguiente, sin desplegar. Si la fila falta (la base todavía no recibió la copia
 * del código) o su valor no es válido, rige el valor inicial.
 */

export type LectorDeParametros = Pick<Prisma.TransactionClient, 'parametro'>;

export type ValoresDe<C extends readonly ClaveDeParametro[]> = {
  [K in C[number]]: ValorDeParametro<K>;
};

/** Valores vigentes de los parámetros pedidos. Dentro de una transacción, se le pasa su cliente. */
export async function leerParametros<const C extends readonly ClaveDeParametro[]>(
  claves: C,
  cliente: LectorDeParametros = db,
): Promise<ValoresDe<C>> {
  const filas = await cliente.parametro.findMany({
    where: { clave: { in: [...claves] } },
    select: { clave: true, valor: true },
  });
  const guardados = new Map<string, unknown>(filas.map((fila) => [fila.clave, fila.valor]));
  const valores: Record<string, unknown> = {};
  for (const clave of claves) {
    const definicion = PARAMETROS[clave];
    const guardado = guardados.get(clave);
    if (guardado !== undefined && esValorValido(definicion, guardado)) {
      valores[clave] = guardado;
      continue;
    }
    if (guardado !== undefined) {
      registro.warn({ clave }, 'El valor guardado del parámetro no es válido: rige el inicial');
    }
    valores[clave] = definicion.inicial;
  }
  return valores as ValoresDe<C>;
}

export type ParametrosDeSeguridad = {
  /** `seguridad.intentos_fallidos_max`: ingresos fallidos seguidos que bloquean la cuenta. */
  intentosFallidosMax: number;
  /** `seguridad.bloqueo_minutos`: duración del bloqueo temporal. */
  bloqueoMinutos: number;
  /** `seguridad.sesion_inactividad_minutos`: inactividad que cierra la sesión. */
  sesionInactividadMinutos: number;
  /** `seguridad.clave_largo_minimo`: largo mínimo de una contraseña nueva. */
  claveLargoMinimo: number;
};

export async function leerParametrosDeSeguridad(
  cliente?: LectorDeParametros,
): Promise<ParametrosDeSeguridad> {
  const valores = await leerParametros(
    [
      'seguridad.intentos_fallidos_max',
      'seguridad.bloqueo_minutos',
      'seguridad.sesion_inactividad_minutos',
      'seguridad.clave_largo_minimo',
    ],
    cliente,
  );
  return {
    intentosFallidosMax: valores['seguridad.intentos_fallidos_max'],
    bloqueoMinutos: valores['seguridad.bloqueo_minutos'],
    sesionInactividadMinutos: valores['seguridad.sesion_inactividad_minutos'],
    claveLargoMinimo: valores['seguridad.clave_largo_minimo'],
  };
}

export type ParametrosDeCarga = {
  /** `carga.max_filas`: filas por archivo de carga masiva. */
  maxFilas: number;
};

export async function leerParametrosDeCarga(
  cliente?: LectorDeParametros,
): Promise<ParametrosDeCarga> {
  const valores = await leerParametros(['carga.max_filas'], cliente);
  return { maxFilas: valores['carga.max_filas'] };
}
