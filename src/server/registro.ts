import pino, { type DestinationStream, type Level, type Logger } from 'pino';

/**
 * Registro del servidor (docs/08-seguridad.md, sección 11): JSON por la salida estándar.
 *
 * Nunca registra contraseñas, claves, PIN, códigos de canje, tokens, secretos ni cookies: pino los
 * reemplaza por «[oculto]» en la raíz del objeto y hasta dos niveles de profundidad. Aun así, no se
 * registra la entrada completa de una acción: solo lo necesario para diagnosticar.
 */

const CAMPOS_SENSIBLES = [
  'password',
  'contrasena',
  'clave',
  'pin',
  'codigoCanje',
  'token',
  'secreto',
  'secret',
  'apiKey',
  'authorization',
  'cookie',
];

export const RUTAS_OCULTAS = CAMPOS_SENSIBLES.flatMap((campo) => [
  campo,
  `*.${campo}`,
  `*.*.${campo}`,
]);

export const TEXTO_OCULTO = '[oculto]';

type OpcionesDelRegistro = {
  /** Destino de las líneas; por defecto, la salida estándar. Las pruebas pasan uno propio. */
  destino?: DestinationStream;
  nivel?: Level | 'silent';
};

export function crearRegistro({ destino, nivel }: OpcionesDelRegistro = {}): Logger {
  const opciones = {
    // En las pruebas el registro calla, salvo que la prueba pida otro nivel.
    level: nivel ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: RUTAS_OCULTAS, censor: TEXTO_OCULTO },
  };
  return destino ? pino(opciones, destino) : pino(opciones);
}

/** Registro del proceso. Uno solo, también con la recarga en caliente de `next dev`. */
const proceso = globalThis as typeof globalThis & { registroDelServidor?: Logger };
proceso.registroDelServidor ??= crearRegistro();

export const registro: Logger = proceso.registroDelServidor;
