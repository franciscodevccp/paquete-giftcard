import { existsSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parse } from 'dotenv';

/**
 * Variables del equipo local para las pruebas y el desarrollo: las de `.env.example`, que traen
 * valores falsos. Si la copia es un carril de trabajo en paralelo
 * (docs/operacion/trabajo-en-paralelo.md), usa sus propias bases y su propio puerto, para que las
 * sesiones que trabajan a la vez no se pisen los datos de prueba ni el servidor.
 */

/** Archivo que marca la copia como carril. Lo escribe `pnpm carril:preparar` y no se sube. */
export const ARCHIVO_DEL_CARRIL = 'carril.local.json';

/** La copia principal usa las bases y el puerto de `.env.example`. Los carriles van del 2 al 9. */
export const PRIMER_CARRIL = 2;
export const ULTIMO_CARRIL = 9;

/** Puerto de la copia principal. El carril N usa el 3000 + N. */
export const PUERTO_PRINCIPAL = 3000;

export type Carril = {
  numero: number;
  /** Base de desarrollo y de las pruebas de extremo a extremo. */
  base: string;
  /** Base de las pruebas de integración: su nombre termina en «_pruebas», como exige su preparación. */
  baseDePruebas: string;
  /** Puerto del servidor de desarrollo. */
  puerto: number;
};

/** Las bases y el puerto de un carril. Rechaza un número fuera del 2 al 9. */
export function datosDelCarril(numero: number): Carril {
  if (!Number.isInteger(numero) || numero < PRIMER_CARRIL || numero > ULTIMO_CARRIL) {
    throw new Error(`El carril debe ser un número del ${PRIMER_CARRIL} al ${ULTIMO_CARRIL}.`);
  }
  return {
    numero,
    base: `giftcard_c${numero}`,
    baseDePruebas: `giftcard_c${numero}_pruebas`,
    puerto: PUERTO_PRINCIPAL + numero,
  };
}

/** La misma conexión con otra base: cambia solo el nombre de la base. */
export function conOtraBase(url: string, base: string): string {
  const direccion = new URL(url);
  direccion.pathname = `/${base}`;
  return direccion.toString();
}

/** La misma dirección con otro puerto, sin agregarle una barra final. */
export function conOtroPuerto(url: string, puerto: number): string {
  const direccion = new URL(url);
  direccion.port = String(puerto);
  const resultado = direccion.toString();
  return url.endsWith('/') ? resultado : resultado.replace(/\/$/, '');
}

function exigir(variables: Record<string, string>, clave: string): string {
  const valor = variables[clave];
  if (!valor) throw new Error(`Falta ${clave} en .env.example.`);
  return valor;
}

/** Las variables de `.env.example`. */
export function variablesDelEjemplo(): Record<string, string> {
  return parse(readFileSync('.env.example', 'utf8'));
}

/**
 * Variables del servidor de desarrollo, la semilla, las migraciones y la preparación de datos de las
 * pruebas de extremo a extremo. En un carril, las conexiones van a sus bases y las direcciones de la
 * plataforma a su puerto.
 */
export function entornoDeDesarrollo(
  ejemplo: Record<string, string>,
  carril: Carril | null,
): Record<string, string> {
  if (!carril) return { ...ejemplo };
  const base = (clave: string) => conOtraBase(exigir(ejemplo, clave), carril.base);
  const pruebas = (clave: string) => conOtraBase(exigir(ejemplo, clave), carril.baseDePruebas);
  return {
    ...ejemplo,
    DATABASE_URL: base('DATABASE_URL'),
    DATABASE_URL_MIGRACIONES: base('DATABASE_URL_MIGRACIONES'),
    DATABASE_URL_TRABAJOS: base('DATABASE_URL_TRABAJOS'),
    DATABASE_URL_PRUEBAS: pruebas('DATABASE_URL_PRUEBAS'),
    DATABASE_URL_MIGRACIONES_PRUEBAS: pruebas('DATABASE_URL_MIGRACIONES_PRUEBAS'),
    DATABASE_URL_TRABAJOS_PRUEBAS: pruebas('DATABASE_URL_TRABAJOS_PRUEBAS'),
    APP_URL: conOtroPuerto(exigir(ejemplo, 'APP_URL'), carril.puerto),
    BETTER_AUTH_URL: conOtroPuerto(exigir(ejemplo, 'BETTER_AUTH_URL'), carril.puerto),
    PORT: String(carril.puerto),
  };
}

/**
 * Variables de las pruebas de integración (docs/07-arquitectura-y-stack.md, «Pruebas»): las tres
 * conexiones apuntan a la base de pruebas, y los archivos van a una carpeta temporal, fuera del
 * proyecto. `DATABASE_URL_PRUEBAS`, `DATABASE_URL_MIGRACIONES_PRUEBAS` y
 * `DATABASE_URL_TRABAJOS_PRUEBAS` del entorno permiten apuntar a otra base de pruebas. Las
 * direcciones de la plataforma no cambian en un carril: las pruebas no levantan un servidor.
 */
export function entornoDePruebas(
  ejemplo: Record<string, string>,
  carril: Carril | null,
  externo: Record<string, string | undefined>,
): Record<string, string> {
  const deLaBase = (clave: string) =>
    externo[clave] ||
    (carril ? conOtraBase(exigir(ejemplo, clave), carril.baseDePruebas) : exigir(ejemplo, clave));
  const conexion = deLaBase('DATABASE_URL_PRUEBAS');
  const migraciones = deLaBase('DATABASE_URL_MIGRACIONES_PRUEBAS');
  const trabajos = deLaBase('DATABASE_URL_TRABAJOS_PRUEBAS');
  return {
    ...ejemplo,
    DATABASE_URL: conexion,
    DATABASE_URL_MIGRACIONES: migraciones,
    DATABASE_URL_TRABAJOS: trabajos,
    DATABASE_URL_PRUEBAS: conexion,
    DATABASE_URL_MIGRACIONES_PRUEBAS: migraciones,
    DATABASE_URL_TRABAJOS_PRUEBAS: trabajos,
    ALMACEN_PROVEEDOR: 'local',
    ALMACEN_RUTA_LOCAL: join(
      tmpdir(),
      carril ? `giftcard-almacen-pruebas-c${carril.numero}` : 'giftcard-almacen-pruebas',
    ),
  };
}

/** Si la carpeta es una copia de trabajo de Git (`git worktree`): su `.git` es un archivo. */
export function esCopiaDeTrabajo(raiz = '.'): boolean {
  const git = join(raiz, '.git');
  return existsSync(git) && statSync(git).isFile();
}

/** El número de carril que dejó escrito `pnpm carril:preparar`, o null si la carpeta no tiene. */
export function numeroDelCarrilEn(raiz: string): number | null {
  const archivo = join(raiz, ARCHIVO_DEL_CARRIL);
  if (!existsSync(archivo)) return null;
  const { numero } = JSON.parse(readFileSync(archivo, 'utf8')) as { numero?: unknown };
  return typeof numero === 'number' ? numero : Number.NaN;
}

/**
 * El carril de esta copia, o null en la copia principal. Una copia de trabajo sin carril se detiene:
 * usaría las bases de la copia principal, y sus pruebas borrarían los datos de las que corren allí.
 */
export function carrilDeLaCopia(raiz = '.'): Carril | null {
  const numero = numeroDelCarrilEn(raiz);
  if (numero === null) {
    if (esCopiaDeTrabajo(raiz)) {
      throw new Error(
        'Esta copia de trabajo no tiene carril: sus pruebas usarían las bases de la copia ' +
          'principal. Prepáralo con «pnpm carril:preparar <número>» ' +
          '(docs/operacion/trabajo-en-paralelo.md).',
      );
    }
    return null;
  }
  return datosDelCarril(numero);
}

/** Las variables del servidor de desarrollo para esta copia. */
export function entornoLocalDeDesarrollo(): Record<string, string> {
  return entornoDeDesarrollo(variablesDelEjemplo(), carrilDeLaCopia());
}

/** Las variables de las pruebas de integración para esta copia. */
export function entornoLocalDePruebas(): Record<string, string> {
  return entornoDePruebas(variablesDelEjemplo(), carrilDeLaCopia(), process.env);
}
