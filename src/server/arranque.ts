import { entorno, ErrorDeEntorno } from './entorno';

/**
 * Valida el entorno al iniciar el servidor. Si la configuración no es válida, muestra los problemas
 * (nombres de variables, nunca valores) y termina el proceso. Lanzar el error no basta: Next.js lo
 * registra y deja el servidor corriendo sin poder atender.
 */
export function validarEntornoAlIniciar(): void {
  try {
    entorno();
  } catch (error) {
    if (!(error instanceof ErrorDeEntorno)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}
