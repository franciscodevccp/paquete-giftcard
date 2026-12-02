import { readFileSync } from 'node:fs';

import { parse } from 'dotenv';

/** Sesión guardada por la preparación (tests/e2e/sesion.setup.ts) para las demás pruebas. */
export const ARCHIVO_DE_SESION = 'playwright/.auth/sesion.json';

/** Estado de un navegador sin sesión, para las pruebas del ingreso. */
export const SIN_SESION = { cookies: [], origins: [] };

/**
 * Cuenta con la que ingresan las pruebas. En el equipo, la del administrador que crea la semilla con
 * los valores de `.env.example`. Contra otro servidor (`E2E_URL`), la de `E2E_CORREO` y `E2E_CLAVE`
 * si están definidas; si no, las pruebas que necesitan una sesión se omiten.
 */
export function credencialesDePrueba(): { correo: string; clave: string } | null {
  if (process.env.E2E_URL) {
    const { E2E_CORREO: correo, E2E_CLAVE: clave } = process.env;
    return correo && clave ? { correo, clave } : null;
  }
  const ejemplo = parse(readFileSync('.env.example', 'utf8'));
  return {
    correo: ejemplo.SEMILLA_ADMINISTRADOR_CORREO ?? '',
    clave: ejemplo.SEMILLA_ADMINISTRADOR_CLAVE ?? '',
  };
}

export const MOTIVO_SIN_CREDENCIALES =
  'Sin credenciales de prueba para este servidor (E2E_CORREO y E2E_CLAVE)';
