import { ejecutarOrden } from '@/server/respaldo/consola';

/**
 * Punto de entrada del respaldo de la base (docs/operacion/respaldo.md). En desarrollo:
 * `pnpm respaldo <orden>`, con las variables del carril (`pnpm entorno pnpm respaldo <orden>`). En
 * la imagen: `node respaldo.mjs <orden>`, empaquetado con esbuild, que corre el servicio `respaldo`
 * de docker/demo/compose.yml.
 */
ejecutarOrden(process.argv.slice(2), {
  variables: process.env,
  entrada: process.stdin,
  entradaEsTerminal: process.stdin.isTTY === true,
  salida: process.stdout,
  errores: process.stderr,
}).then(
  (codigo) => {
    // Sin process.exit: así la salida estándar termina de escribirse antes de salir.
    process.exitCode = codigo;
  },
  (error: unknown) => {
    console.error('Error inesperado:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  },
);
