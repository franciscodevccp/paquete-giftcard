/**
 * Ejecuta un comando con las variables del equipo local: las de `.env.example`, con las bases y el
 * puerto del carril si la copia es uno (docs/operacion/trabajo-en-paralelo.md). Así un comando
 * manual nunca toca las bases de otra copia.
 *
 *   pnpm entorno pnpm db:desplegar
 *   pnpm entorno pnpm dev
 */
import { spawnSync } from 'node:child_process';

import { entornoLocalDeDesarrollo } from '../tests/entorno-local.mts';

const argumentos = process.argv.slice(2);
if (argumentos.length === 0) {
  console.error('Uso: pnpm entorno <comando> [argumentos]');
  process.exit(2);
}

// En Windows, pnpm es un archivo .cmd y solo se ejecuta a través de la consola del sistema: el
// comando va como una sola línea, con comillas en los argumentos que llevan espacios.
const linea = argumentos
  .map((argumento) =>
    /[\s"]/.test(argumento) ? `"${argumento.replaceAll('"', '\\"')}"` : argumento,
  )
  .join(' ');
const resultado = spawnSync(linea, {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, ...entornoLocalDeDesarrollo() },
});
process.exit(resultado.status ?? 1);
