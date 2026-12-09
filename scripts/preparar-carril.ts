/**
 * Prepara una copia de trabajo como carril de trabajo en paralelo
 * (docs/operacion/trabajo-en-paralelo.md): crea sus dos bases en la base local de Docker, les aplica
 * las migraciones, siembra la de desarrollo y deja escrito el número del carril.
 *
 *   pnpm carril:preparar <número del 2 al 9>
 *
 * Se puede repetir: solo crea lo que falta y aplica las migraciones pendientes, así que también
 * sirve después de traer `main` al carril. Se niega en la copia principal y con un número que ya usa
 * otra copia de trabajo. Nunca borra una base.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  ARCHIVO_DEL_CARRIL,
  type Carril,
  datosDelCarril,
  entornoDeDesarrollo,
  esCopiaDeTrabajo,
  numeroDelCarrilEn,
  variablesDelEjemplo,
} from '../tests/entorno-local.mts';

/** Contenedor de la base local (`name` y servicio de docker/compose.desarrollo.yml). */
const CONTENEDOR = 'giftcard-desarrollo-db-1';

function detener(mensaje: string): never {
  console.error(mensaje);
  process.exit(1);
}

/** Las carpetas de las copias de trabajo del repositorio, según Git. */
function copiasDeTrabajo(): string[] {
  const salida = execFileSync('git', ['worktree', 'list', '--porcelain'], { encoding: 'utf8' });
  return salida
    .split('\n')
    .filter((linea) => linea.startsWith('worktree '))
    .map((linea) => linea.slice('worktree '.length).trim());
}

const mismaCarpeta = (a: string, b: string) =>
  resolve(a).toLowerCase() === resolve(b).toLowerCase();

/** Crea las bases del carril si faltan, a nombre del usuario de migraciones, como las principales. */
function crearBases(carril: Carril): void {
  // Los nombres salen de un número validado: no llevan nada que escapar.
  const sql = [carril.base, carril.baseDePruebas]
    .map(
      (base) =>
        `SELECT 'CREATE DATABASE ${base} OWNER giftcard_migraciones' ` +
        `WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${base}')\n\\gexec`,
    )
    .join('\n');
  try {
    execFileSync(
      'docker',
      [
        'exec',
        '-i',
        CONTENEDOR,
        'psql',
        '--set=ON_ERROR_STOP=1',
        '--quiet',
        '--username=postgres',
        '--dbname=postgres',
      ],
      { input: sql, stdio: ['pipe', 'inherit', 'inherit'] },
    );
  } catch {
    detener(
      `No se pudieron crear las bases del carril. ¿Está levantada la base local (${CONTENEDOR})? ` +
        'Se levanta desde la copia principal con pnpm db:levantar.',
    );
  }
}

/** Ejecuta la CLI de Prisma con el mismo Node, sin pasar por la consola del sistema. */
function prisma(argumentos: string[], entorno: NodeJS.ProcessEnv): void {
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', ...argumentos], {
    env: entorno,
    stdio: 'inherit',
  });
}

const numero = Number(process.argv[2]);
let carril: Carril;
try {
  carril = datosDelCarril(numero);
} catch (error) {
  detener(`${(error as Error).message}\nUso: pnpm carril:preparar <número del 2 al 9>`);
}
if (!esCopiaDeTrabajo()) {
  detener(
    'El carril se prepara en la copia de trabajo de una sesión en paralelo, no en la copia ' +
      'principal, que usa las bases y el puerto de .env.example.',
  );
}
const propio = numeroDelCarrilEn('.');
if (propio !== null && propio !== numero) {
  detener(`Esta copia ya es el carril ${propio}. Un carril no cambia de número.`);
}
for (const carpeta of copiasDeTrabajo()) {
  if (!mismaCarpeta(carpeta, '.') && numeroDelCarrilEn(carpeta) === numero) {
    detener(`El carril ${numero} ya lo usa la copia ${carpeta}. Elige otro número.`);
  }
}

crearBases(carril);
writeFileSync(ARCHIVO_DEL_CARRIL, `${JSON.stringify({ numero }, null, 2)}\n`);

const desarrollo = { ...process.env, ...entornoDeDesarrollo(variablesDelEjemplo(), carril) };
prisma(['migrate', 'deploy'], desarrollo);
prisma(['migrate', 'deploy'], {
  ...desarrollo,
  DATABASE_URL_MIGRACIONES: desarrollo.DATABASE_URL_MIGRACIONES_PRUEBAS,
});
prisma(['db', 'seed'], desarrollo);

console.log(
  `\nCarril ${carril.numero} listo: base ${carril.base}, base de pruebas ${carril.baseDePruebas} ` +
    `y servidor en http://localhost:${carril.puerto}.`,
);
