import { hash, verify } from '@node-rs/argon2';

/**
 * Hash de contraseñas con Argon2id (B.5; docs/08-seguridad.md, sección 1). Los parámetros son los
 * mínimos que recomienda OWASP: 19 MiB de memoria, 2 pasadas y un hilo. Así cada ingreso usa poca
 * memoria, también en el contenedor de la DEMO. La contraseña nunca se guarda ni se registra en claro.
 */
const OPCIONES_DE_ARGON2 = {
  algorithm: 2, // Argon2id
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function calcularHashDeClave(clave: string): Promise<string> {
  return hash(clave, OPCIONES_DE_ARGON2);
}

/** Compara una contraseña con su hash. Los parámetros salen del propio hash. */
export function verificarClave(hashGuardado: string, clave: string): Promise<boolean> {
  return verify(hashGuardado, clave);
}
