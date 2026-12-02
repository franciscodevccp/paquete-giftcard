import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { validarEntornoAlIniciar } from '@/server/arranque';
import { db } from '@/server/db';
import { ErrorDeEntorno } from '@/server/entorno';
import { registro } from '@/server/registro';
import { conexionDeTrabajos, iniciarProcesoDeTrabajos } from '@/server/trabajos/proceso';
import { TAREAS } from '@/server/trabajos/tareas';

/**
 * Archivo que el proceso toca cada 30 segundos mientras está vivo. El chequeo de salud del
 * contenedor (docker/demo/compose.yml) revisa que sea reciente.
 */
const SENAL_DE_VIDA = join(tmpdir(), 'giftcard-trabajos-vivo');

function marcarVivo(): void {
  writeFileSync(SENAL_DE_VIDA, new Date().toISOString());
}

/**
 * Punto de entrada del proceso de trabajos (docs/07-arquitectura-y-stack.md, «Tareas en segundo
 * plano»). En desarrollo: `pnpm trabajos`. En la imagen: `node trabajos.mjs`, empaquetado con esbuild.
 */
async function principal() {
  // Sin una configuración válida, el proceso no arranca.
  validarEntornoAlIniciar();
  let conexion: string;
  try {
    conexion = conexionDeTrabajos(process.env);
  } catch (error) {
    if (!(error instanceof ErrorDeEntorno)) throw error;
    console.error(error.message);
    process.exit(1);
  }

  const proceso = await iniciarProcesoDeTrabajos({ conexion, tareas: TAREAS, registro });
  marcarVivo();
  setInterval(marcarVivo, 30_000).unref();

  let deteniendo = false;
  const detener = async (senal: string) => {
    if (deteniendo) return;
    deteniendo = true;
    registro.info({ senal }, 'Deteniendo el proceso de trabajos');
    await proceso.detener();
    await db.$disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', () => void detener('SIGTERM'));
  process.on('SIGINT', () => void detener('SIGINT'));
}

principal().catch((error: unknown) => {
  registro.fatal({ err: error }, 'El proceso de trabajos no pudo arrancar');
  process.exit(1);
});
