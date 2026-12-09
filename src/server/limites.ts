import { RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';

import { ErrorLimiteExcedido } from './errores';

/**
 * Límites de uso (docs/08-seguridad.md, sección 9). Se cuentan en la memoria del proceso: sirven
 * para un servidor con un solo proceso de aplicación, como la DEMO, y vuelven a cero al reiniciarlo.
 */
export const LIMITES = {
  /** Intentos fallidos de ingreso por IP. Los ingresos correctos no cuentan. */
  ingreso: { puntos: 10, segundos: 15 * 60 },
  /** Solicitudes de recuperación de acceso por IP. */
  recuperacion: { puntos: 5, segundos: 60 * 60 },
  /** Archivos subidos por usuario. */
  subida: { puntos: 60, segundos: 60 * 60 },
  /** Exportaciones por usuario. */
  exportacion: { puntos: 30, segundos: 60 * 60 },
  /** Códigos de verificación de documentos por usuario (O.4). */
  verificacion: { puntos: 60, segundos: 60 * 60 },
  /** Alertas de prueba por correo por usuario (O.14). */
  alertaDePrueba: { puntos: 10, segundos: 60 * 60 },
} as const;

export type NombreDeLimite = keyof typeof LIMITES;

/** Función que descuenta una solicitud de `clave` y lanza `ErrorLimiteExcedido` si no quedan. */
export type Limitador = (clave: string) => Promise<void>;

export function crearLimitador(
  limite: { puntos: number; segundos: number },
  nombre = 'limite',
): Limitador {
  const contador = new RateLimiterMemory({
    keyPrefix: nombre,
    points: limite.puntos,
    duration: limite.segundos,
  });
  return async (clave) => {
    try {
      await contador.consume(clave);
    } catch (rechazo) {
      // Sin solicitudes disponibles, rate-limiter-flexible rechaza con un RateLimiterRes.
      if (rechazo instanceof RateLimiterRes) throw new ErrorLimiteExcedido(rechazo.msBeforeNext);
      throw rechazo;
    }
  };
}

/**
 * Límite que cuenta solo los fallos (el de ingreso): se comprueba antes de intentar, sin
 * descontar, y descuenta un punto cuando el intento falla.
 */
export type LimitadorDeFallos = {
  /** Lanza `ErrorLimiteExcedido` si `clave` ya agotó sus fallos. */
  comprobar(clave: string): Promise<void>;
  contarFallo(clave: string): Promise<void>;
};

export function crearLimitadorDeFallos(
  limite: { puntos: number; segundos: number },
  nombre = 'fallos',
): LimitadorDeFallos {
  const contador = new RateLimiterMemory({
    keyPrefix: nombre,
    points: limite.puntos,
    duration: limite.segundos,
  });
  return {
    async comprobar(clave) {
      const estado = await contador.get(clave);
      if (estado && estado.consumedPoints >= limite.puntos) {
        throw new ErrorLimiteExcedido(estado.msBeforeNext);
      }
    },
    async contarFallo(clave) {
      try {
        await contador.consume(clave);
      } catch (rechazo) {
        // Ya estaba agotado: el fallo no cambia nada.
        if (!(rechazo instanceof RateLimiterRes)) throw rechazo;
      }
    },
  };
}

// Un contador por límite y por proceso, también con la recarga en caliente de `next dev`.
const proceso = globalThis as typeof globalThis & {
  limitadores?: Map<NombreDeLimite, Limitador>;
  limiteDeIngreso?: LimitadorDeFallos;
};
const limitadores = (proceso.limitadores ??= new Map());

/** Intentos fallidos de ingreso por IP (docs/08-seguridad.md, sección 9). */
export const limiteDeIngreso: LimitadorDeFallos = (proceso.limiteDeIngreso ??=
  crearLimitadorDeFallos(LIMITES.ingreso, 'ingreso'));

/** Descuenta una solicitud del límite `nombre` para `clave` (una IP o un usuario). */
export async function exigirLimite(nombre: NombreDeLimite, clave: string): Promise<void> {
  let limitador = limitadores.get(nombre);
  if (!limitador) {
    limitador = crearLimitador(LIMITES[nombre], nombre);
    limitadores.set(nombre, limitador);
  }
  await limitador(clave);
}
