import { readdir, rm, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

import { formatearEntero } from '@/lib/formato';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import { exigirClaveDeAlmacen } from '@/server/almacenamiento/claves';
import { eventoDeLaPlataforma, registrarEnBitacora } from '@/server/auditoria/bitacora';
import { verificarClave } from '@/server/claves';
import type { db as baseDeDatos } from '@/server/db';

/**
 * Reinicio diario de la DEMO (T14.2; docs/09-datos-demo.md, «Reinicio diario», y
 * docs/operacion/reinicio-diario.md). El servidor arma cada noche una base nueva con las migraciones
 * y la semilla y la cambia por la del día (docker/demo/reiniciar-demo.sh). Aquí va la parte que
 * necesita el código de la plataforma, en dos órdenes del servicio `reinicio`:
 *
 * - `comprobar`, antes del cambio y sobre la base nueva: cada cuenta de demostración puede ingresar.
 *   Si no, el servidor no cambia la base y la DEMO sigue con la del día.
 * - `cerrar`, después del cambio: borra del almacén los archivos que la base nueva no usa y registra
 *   el reinicio en la bitácora, a nombre de la plataforma.
 */

/** Una cuenta de demostración con su contraseña, como la recibe la semilla en semilla.env. */
export type CuentaConClave = { variable: string; correo: string; clave: string };

const VARIABLE_DE_CORREO = /^SEMILLA_([A-Z0-9_]+)_CORREO$/;
const VARIABLE_DE_CLAVE = /^SEMILLA_([A-Z0-9_]+)_CLAVE$/;

function cantidad(valor: number, singular: string, plural: string): string {
  return `${formatearEntero(valor)} ${valor === 1 ? singular : plural}`;
}

/**
 * Las cuentas de demostración con su contraseña: cada par `SEMILLA_<CUENTA>_CORREO` y
 * `SEMILLA_<CUENTA>_CLAVE`, como el del administrador. Un correo sin su contraseña, o al revés, es
 * un problema: la semilla no podría crear esa cuenta como se publicó.
 */
export function cuentasDeLasVariables(variables: Record<string, string | undefined>): {
  cuentas: CuentaConClave[];
  problemas: string[];
} {
  const cuentas: CuentaConClave[] = [];
  const problemas: string[] = [];
  for (const nombre of Object.keys(variables).sort()) {
    const cuenta = VARIABLE_DE_CORREO.exec(nombre)?.[1];
    if (cuenta) {
      const correo = variables[nombre]?.trim() ?? '';
      const clave = variables[`SEMILLA_${cuenta}_CLAVE`] ?? '';
      if (correo === '') problemas.push(`${nombre} está vacía.`);
      else if (clave === '')
        problemas.push(`Falta SEMILLA_${cuenta}_CLAVE, la contraseña de ${correo}.`);
      else cuentas.push({ variable: cuenta, correo, clave });
      continue;
    }
    const sinCorreo = VARIABLE_DE_CLAVE.exec(nombre)?.[1];
    if (sinCorreo && variables[`SEMILLA_${sinCorreo}_CORREO`] === undefined) {
      problemas.push(`Falta SEMILLA_${sinCorreo}_CORREO, el correo de la contraseña ${nombre}.`);
    }
  }
  return { cuentas, problemas };
}

export type ResultadoDeLaComprobacion = {
  /** Cuentas de demostración de la base. */
  cuentas: number;
  /** Cuentas cuya contraseña se comprobó contra la de semilla.env. */
  comprobadas: number;
  /** Cuentas que pueden ingresar, pero cuya contraseña no está en semilla.env. */
  sinClave: string[];
  problemas: string[];
};

/** Lo que impediría ingresar a una cuenta, con las mismas reglas de `ingresar` (B.5, B.8). */
function impedimentoParaIngresar(
  usuario: {
    estado: string;
    bloqueadoHasta: Date | null;
    debeCambiarClave: boolean;
    accounts: { password: string | null }[];
  },
  ahora: Date,
): string | null {
  if (usuario.estado !== 'ACTIVO') return `está ${usuario.estado.toLowerCase()}.`;
  if (usuario.bloqueadoHasta && usuario.bloqueadoHasta > ahora) {
    return 'está bloqueada por intentos fallidos.';
  }
  if (usuario.debeCambiarClave) {
    return 'debe cambiar su contraseña, y una cuenta de demostración no puede cambiarla.';
  }
  if (!usuario.accounts.some((cuenta) => cuenta.password)) return 'no tiene contraseña.';
  return null;
}

/**
 * Comprueba que cada cuenta de demostración de la base pueda ingresar (T14.2: «Tras el reinicio,
 * todas las cuentas de demostración ingresan»): activa, sin bloqueo, sin cambio de contraseña
 * pendiente y con la contraseña de semilla.env. Una cuenta de semilla.env que no existe o que no es
 * de demostración también es un problema. Solo lee.
 */
export async function comprobarCuentasDeDemostracion(
  tx: ClienteDeTransaccion,
  cuentasConClave: readonly CuentaConClave[],
  ahora: Date,
): Promise<ResultadoDeLaComprobacion> {
  const problemas: string[] = [];
  const usuarios = await tx.user.findMany({
    where: { esCuentaDemo: true },
    select: {
      email: true,
      estado: true,
      bloqueadoHasta: true,
      debeCambiarClave: true,
      accounts: { where: { providerId: 'credential' }, select: { password: true } },
    },
    orderBy: { email: 'asc' },
  });
  if (usuarios.length === 0) problemas.push('La base no tiene cuentas de demostración.');

  const demo = new Set(usuarios.map((usuario) => usuario.email.toLowerCase()));
  const claves = new Map<string, string>();
  for (const { correo, clave } of cuentasConClave) {
    if (demo.has(correo.toLowerCase())) {
      claves.set(correo.toLowerCase(), clave);
      continue;
    }
    // Una tras otra: dentro de una transacción, las consultas no van en paralelo (docs/07).
    const existe = await tx.user.findFirst({
      where: { email: { equals: correo, mode: 'insensitive' } },
      select: { id: true },
    });
    problemas.push(
      existe
        ? `${correo} existe, pero no es una cuenta de demostración.`
        : `No existe la cuenta ${correo}.`,
    );
  }

  let comprobadas = 0;
  const sinClave: string[] = [];
  for (const usuario of usuarios) {
    const impedimento = impedimentoParaIngresar(usuario, ahora);
    if (impedimento) {
      problemas.push(`${usuario.email} ${impedimento}`);
      continue;
    }
    const clave = claves.get(usuario.email.toLowerCase());
    if (clave === undefined) {
      sinClave.push(usuario.email);
      continue;
    }
    const hashes = usuario.accounts.flatMap((cuenta) => (cuenta.password ? [cuenta.password] : []));
    let coincide = false;
    for (const hash of hashes) coincide ||= await verificarClave(hash, clave);
    if (coincide) comprobadas++;
    else problemas.push(`La contraseña de ${usuario.email} no es la de semilla.env.`);
  }
  return { cuentas: usuarios.length, comprobadas, sinClave, problemas };
}

/** Las claves del almacén que usa algún documento de la base. */
export async function clavesEnUso(tx: ClienteDeTransaccion): Promise<Set<string>> {
  const filas = await tx.documento.findMany({ select: { claveAlmacen: true } });
  return new Set(filas.map((fila) => fila.claveAlmacen));
}

export type ResultadoDeLaLimpieza = {
  /** Archivos revisados en la carpeta del almacén. */
  archivos: number;
  borrados: number;
  /** Archivos cuyo nombre no es una clave de la plataforma: no se tocan. */
  ajenos: number;
  problemas: string[];
};

function esClaveDeAlmacen(clave: string): boolean {
  try {
    exigirClaveDeAlmacen(clave);
    return true;
  } catch {
    return false;
  }
}

/**
 * Borra del almacén en disco los archivos que la base no usa y que se guardaron antes de `antesDe`,
 * el momento en que el reinicio detuvo la aplicación: lo que suban o generen después es de la base
 * nueva. Solo toca archivos cuyo nombre es una clave de la plataforma (`2026/12/<uuid>`), y no sigue
 * enlaces. Un archivo que no se puede borrar queda como problema, y la limpieza sigue.
 */
export async function limpiarAlmacenLocal(
  carpeta: string,
  enUso: ReadonlySet<string>,
  antesDe: Date,
): Promise<ResultadoDeLaLimpieza> {
  const raiz = resolve(carpeta);
  const resultado: ResultadoDeLaLimpieza = { archivos: 0, borrados: 0, ajenos: 0, problemas: [] };
  let entradas;
  try {
    entradas = await readdir(raiz, { recursive: true, withFileTypes: true });
  } catch (error) {
    // Un almacén que todavía no existe no tiene nada que limpiar.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return resultado;
    throw error;
  }
  for (const entrada of entradas) {
    if (!entrada.isFile()) continue;
    resultado.archivos++;
    const ruta = join(entrada.parentPath, entrada.name);
    const clave = relative(raiz, ruta).split(sep).join('/');
    if (!esClaveDeAlmacen(clave)) {
      resultado.ajenos++;
      continue;
    }
    if (enUso.has(clave)) continue;
    try {
      if ((await stat(ruta)).mtime >= antesDe) continue;
      await rm(ruta);
      resultado.borrados++;
    } catch (error) {
      resultado.problemas.push(`No se pudo borrar ${clave}: ${(error as Error).message}`);
    }
  }
  return resultado;
}

export type DatosDelReinicio = {
  /** Base del día, que queda como respaldo hasta el reinicio siguiente. */
  baseAnterior: string;
  /** Minutos de medición de disponibilidad que pasaron a la base nueva. */
  minutos: number;
  /** Informes de disponibilidad que pasaron a la base nueva. */
  informes: number;
  /** Archivos borrados del almacén, o null si el almacén no se limpió. */
  archivosBorrados: number | null;
};

/** Registra el reinicio en la bitácora de la base nueva, a nombre de la plataforma. */
export async function registrarReinicio(
  tx: ClienteDeTransaccion,
  datos: DatosDelReinicio,
): Promise<void> {
  const limpieza =
    datos.archivosBorrados === null
      ? 'el almacén no se limpió'
      : `${datos.archivosBorrados === 1 ? 'se borró' : 'se borraron'} ${cantidad(datos.archivosBorrados, 'archivo', 'archivos')} del almacén`;
  await registrarEnBitacora(tx, [
    eventoDeLaPlataforma('soporte', 'REINICIAR_DEMO', {
      descripcion: `Reinició la DEMO con los datos de la semilla. Se conservaron ${cantidad(datos.minutos, 'minuto', 'minutos')} de medición y ${cantidad(datos.informes, 'informe', 'informes')} de disponibilidad, y ${limpieza}`,
      datosDespues: {
        baseAnterior: datos.baseAnterior,
        minutosDeMedicion: datos.minutos,
        informesDeDisponibilidad: datos.informes,
        archivosBorrados: datos.archivosBorrados,
      },
    }),
  ]);
}

/** Lo que necesitan las órdenes del reinicio. Las pruebas pasan los suyos. */
export type ConsolaDelReinicio = {
  variables: Record<string, string | undefined>;
  db: typeof baseDeDatos;
  ahora: () => Date;
  escribir: (texto: string) => void;
  avisar: (texto: string) => void;
};

const USO = [
  'Uso: pnpm reinicio-demo comprobar',
  '     pnpm reinicio-demo cerrar --desde <fecha ISO> --base-anterior <nombre> --minutos <n> --informes <n>',
].join('\n');

const BASE_ANTERIOR = /^giftcard_anterior_\d{8}_\d{4}$/;

function entero(texto: string | undefined): number | null {
  return texto !== undefined && /^\d{1,9}$/.test(texto) ? Number(texto) : null;
}

async function comprobar(consola: ConsolaDelReinicio): Promise<number> {
  const { cuentas, problemas: deLasVariables } = cuentasDeLasVariables(consola.variables);
  const resultado = await comprobarCuentasDeDemostracion(consola.db, cuentas, consola.ahora());
  const problemas = [...deLasVariables, ...resultado.problemas];
  consola.escribir(
    `Cuentas de demostración: ${formatearEntero(resultado.cuentas)}; contraseñas comprobadas: ${formatearEntero(resultado.comprobadas)}.`,
  );
  if (resultado.sinClave.length > 0) {
    consola.avisar(
      `Pueden ingresar, pero su contraseña no está en semilla.env para comprobarla: ${resultado.sinClave.join(', ')}.`,
    );
  }
  if (problemas.length === 0) return 0;
  consola.avisar(
    [
      `Las cuentas de demostración de la base nueva no podrían ingresar (${formatearEntero(problemas.length)}):`,
      ...problemas.map((problema) => `- ${problema}`),
    ].join('\n'),
  );
  return 1;
}

async function cerrar(argumentos: string[], consola: ConsolaDelReinicio): Promise<number> {
  const { values } = parseArgs({
    args: argumentos,
    options: {
      desde: { type: 'string' },
      'base-anterior': { type: 'string' },
      minutos: { type: 'string' },
      informes: { type: 'string' },
    },
    strict: true,
    allowPositionals: false,
  });
  const desde = values.desde ? new Date(values.desde) : null;
  const baseAnterior = values['base-anterior'] ?? '';
  const minutos = entero(values.minutos);
  const informes = entero(values.informes);
  if (
    !desde ||
    Number.isNaN(desde.getTime()) ||
    !BASE_ANTERIOR.test(baseAnterior) ||
    minutos === null ||
    informes === null
  ) {
    consola.avisar(USO);
    return 2;
  }

  const { ALMACEN_PROVEEDOR, ALMACEN_RUTA_LOCAL } = consola.variables;
  let limpieza: ResultadoDeLaLimpieza | null = null;
  if (ALMACEN_PROVEEDOR === 'local' && ALMACEN_RUTA_LOCAL) {
    limpieza = await limpiarAlmacenLocal(ALMACEN_RUTA_LOCAL, await clavesEnUso(consola.db), desde);
    consola.escribir(
      `Almacén: ${cantidad(limpieza.archivos, 'archivo revisado', 'archivos revisados')}, ${cantidad(limpieza.borrados, 'borrado', 'borrados')}` +
        (limpieza.ajenos > 0 ? `, ${cantidad(limpieza.ajenos, 'ajeno', 'ajenos')} sin tocar` : '') +
        '.',
    );
  } else {
    consola.avisar('El almacén no está en el disco del servidor: el reinicio no lo limpia.');
  }

  await consola.db.$transaction((tx) =>
    registrarReinicio(tx, {
      baseAnterior,
      minutos,
      informes,
      archivosBorrados: limpieza?.borrados ?? null,
    }),
  );
  consola.escribir('Reinicio registrado en la bitácora.');

  if (!limpieza || limpieza.problemas.length === 0) return 0;
  consola.avisar(
    [
      `Problemas al limpiar el almacén (${formatearEntero(limpieza.problemas.length)}):`,
      ...limpieza.problemas.map((problema) => `- ${problema}`),
    ].join('\n'),
  );
  return 1;
}

/**
 * Ejecuta una orden del reinicio y devuelve el código de salida: 0 si salió bien, 1 si encontró
 * problemas y 2 si la orden no es válida. Solo en la DEMO: en otro ambiente no hace nada.
 */
export async function ejecutarOrdenDeReinicio(
  argumentos: string[],
  consola: ConsolaDelReinicio,
): Promise<number> {
  // pnpm puede pasar el separador `--` antes de los argumentos del script.
  const [orden, ...resto] = argumentos[0] === '--' ? argumentos.slice(1) : argumentos;
  if (consola.variables.ENTORNO !== 'demo') {
    consola.avisar('El reinicio diario es solo de la DEMO (ENTORNO=demo): no se hizo nada.');
    return 1;
  }
  try {
    if (orden === 'comprobar' && resto.length === 0) return await comprobar(consola);
    if (orden === 'cerrar') return await cerrar(resto, consola);
  } catch (error) {
    if ((error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) {
      consola.avisar(USO);
      return 2;
    }
    throw error;
  }
  consola.avisar(USO);
  return 2;
}
