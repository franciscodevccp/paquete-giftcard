import { formatearEntero } from '@/lib/formato';
import { entorno } from '@/server/entorno';

/**
 * Límites del correo en la DEMO (O.14; docs/08-seguridad.md, «Protección de la DEMO»): solo se envía
 * a los dominios de `DEMO_DOMINIOS_CORREO_PERMITIDOS` y hasta `DEMO_TOPE_CORREOS_DIA` correos por día
 * de Chile. Así un tercero con las credenciales públicas no puede usar la DEMO para enviar correo a
 * cualquiera. El intento bloqueado queda en la bandeja de salida con su motivo. Fuera de la DEMO no
 * hay límites.
 */
export type LimitesDeCorreo = {
  /** Dominios en minúsculas. El del destinatario debe ser uno de ellos, exacto. */
  dominiosPermitidos: readonly string[];
  /** Correos por día de Chile, sin contar los bloqueados. */
  topeDiario: number;
};

// Las pruebas fijan los límites de la DEMO sin cambiar el entorno del proceso.
const proceso = globalThis as typeof globalThis & {
  limitesDeCorreoDePrueba?: { limites: LimitesDeCorreo | null };
};

/** Los límites vigentes: los de la DEMO, o ninguno en los demás ambientes. */
export function limitesDeCorreo(): LimitesDeCorreo | null {
  if (proceso.limitesDeCorreoDePrueba) return proceso.limitesDeCorreoDePrueba.limites;
  const { ENTORNO, DEMO_DOMINIOS_CORREO_PERMITIDOS, DEMO_TOPE_CORREOS_DIA } = entorno();
  if (ENTORNO !== 'demo') return null;
  // La validación del entorno exige las dos variables con ENTORNO=demo.
  return {
    dominiosPermitidos: DEMO_DOMINIOS_CORREO_PERMITIDOS ?? [],
    topeDiario: DEMO_TOPE_CORREOS_DIA ?? 0,
  };
}

/** Solo para las pruebas: fija los límites del correo, o vuelve a los del entorno con `undefined`. */
export function reemplazarLimitesDeCorreo(limites: LimitesDeCorreo | null | undefined): void {
  proceso.limitesDeCorreoDePrueba = limites === undefined ? undefined : { limites };
}

/** El dominio de un correo, en minúsculas. */
export function dominioDe(correo: string): string {
  return correo
    .slice(correo.lastIndexOf('@') + 1)
    .trim()
    .toLowerCase();
}

/**
 * Por qué la DEMO no envía un correo a `para`, o `null` si lo puede enviar. `enviadosHoy` cuenta los
 * correos del día de Chile que no quedaron bloqueados.
 */
export function motivoDeBloqueo(
  para: string,
  limites: LimitesDeCorreo | null,
  enviadosHoy: number,
): string | null {
  if (!limites) return null;
  if (!limites.dominiosPermitidos.includes(dominioDe(para))) {
    return limites.dominiosPermitidos.length === 0
      ? 'En la DEMO no hay dominios permitidos para enviar correos.'
      : `En la DEMO solo se envían correos a los dominios permitidos: ${limites.dominiosPermitidos.join(', ')}.`;
  }
  if (enviadosHoy >= limites.topeDiario) {
    const tope =
      limites.topeDiario === 1 ? '1 correo' : `${formatearEntero(limites.topeDiario)} correos`;
    return `En la DEMO se envían hasta ${tope} por día, y hoy ya se alcanzó el tope.`;
  }
  return null;
}
