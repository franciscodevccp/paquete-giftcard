/**
 * Parámetros de la plataforma (docs/05-reglas-de-negocio.md, sección 11). Hasta que la tarea T1.7
 * los guarde en la base y los haga editables en `/administracion/parametros`, rigen sus valores
 * iniciales. Quien los usa los pide con estas funciones, así el cambio no lo afecta.
 */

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

export const PARAMETROS_DE_SEGURIDAD_INICIALES: Readonly<ParametrosDeSeguridad> = {
  intentosFallidosMax: 5,
  bloqueoMinutos: 15,
  sesionInactividadMinutos: 30,
  claveLargoMinimo: 12,
};

export function leerParametrosDeSeguridad(): Promise<ParametrosDeSeguridad> {
  return Promise.resolve({ ...PARAMETROS_DE_SEGURIDAD_INICIALES });
}

export type ParametrosDeCarga = {
  /** `carga.max_filas`: filas por archivo de carga masiva. */
  maxFilas: number;
};

export const PARAMETROS_DE_CARGA_INICIALES: Readonly<ParametrosDeCarga> = { maxFilas: 5000 };

export function leerParametrosDeCarga(): Promise<ParametrosDeCarga> {
  return Promise.resolve({ ...PARAMETROS_DE_CARGA_INICIALES });
}
