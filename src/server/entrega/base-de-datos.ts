import type { ClienteDeTransaccion } from '@/server/acciones/cliente';

import type { ArchivoEnEscritura, Paquete } from './archivos';
import { lineaCsv, lineaCsvNeutralizada, neutralizarFormula } from './csv';

/**
 * La base de datos en la entrega de información (K.24): un archivo SQL con la estructura y los datos,
 * y un CSV por tabla. Todo se lee del catálogo de PostgreSQL, así que una tabla nueva entra sola.
 *
 * El SQL crea los tipos enumerados y las tablas, inserta los datos y recién entonces agrega las claves
 * primarias, los índices únicos, las restricciones CHECK y las claves foráneas: así se carga en una
 * base vacía sin importar el orden de las tablas. No trae lo que es funcionamiento de la plataforma y
 * no información: valores por omisión, funciones, disparadores, secuencias, índices de búsqueda ni
 * privilegios.
 *
 * Es el único lugar de la entrega con SQL manual (docs/07, «Entrega de información»): Prisma no lee
 * el catálogo de PostgreSQL ni una tabla cualquiera. Solo lee, dentro de una transacción de solo
 * lectura; los nombres de tablas y columnas salen del catálogo y van entre comillas, y los valores van
 * como parámetros. No recibe texto de un usuario.
 */

/** Tablas que no se entregan, con el motivo que lo explica en el LEEME. */
export const TABLAS_EXCLUIDAS: Readonly<Record<string, string>> = {
  _prisma_migrations:
    'el registro de las migraciones de la plataforma, que no es información del Servicio',
  session: 'las sesiones abiertas, que guardan el código con que se identifica cada sesión',
  verification: 'los enlaces de recuperación de contraseña, que guardan su código de un solo uso',
};

/** Columnas que no se entregan porque guardan credenciales: el hash de la contraseña y los tokens. */
export const COLUMNAS_EXCLUIDAS: Readonly<Record<string, readonly string[]>> = {
  account: ['password', 'accessToken', 'refreshToken', 'idToken'],
};

type Columna = { nombre: string; tipo: string; noNula: boolean; esTexto: boolean };

type Tabla = {
  nombre: string;
  columnas: Columna[];
  /** Columnas de la clave primaria, en su orden: dan el orden de las filas. */
  clave: Columna[];
  omitidas: string[];
};

type Restriccion = {
  tabla: string;
  nombre: string;
  tipo: string;
  definicion: string;
  referida: string | null;
};

export type TablaEntregada = { nombre: string; filas: number; omitidas: readonly string[] };

export type ResumenDeLaBase = {
  tablas: TablaEntregada[];
  /** Tablas que existen en la base y no se entregan. */
  excluidas: string[];
  version: string;
};

export const RUTA_DEL_SQL = 'base-de-datos/esquema-y-datos.sql';

/** Cómo se escriben los valores como texto: fechas en UTC e ISO, y la barra invertida literal. */
const AJUSTES_DE_LA_LECTURA = [
  "SET LOCAL TimeZone = 'UTC'",
  "SET LOCAL DateStyle = 'ISO, YMD'",
  "SET LOCAL IntervalStyle = 'iso_8601'",
  'SET LOCAL extra_float_digits = 3',
  "SET LOCAL bytea_output = 'hex'",
  'SET LOCAL search_path = public',
];

/**
 * Deja la transacción de la entrega en solo lectura, con lectura repetible y los ajustes con que se
 * escriben los valores: todo lo que lee sale de la misma foto de la base.
 */
export async function prepararLecturaDeLaBase(tx: ClienteDeTransaccion): Promise<void> {
  await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
  for (const ajuste of AJUSTES_DE_LA_LECTURA) await tx.$executeRawUnsafe(ajuste);
  const [modo] = await tx.$queryRaw<{ aislamiento: string; solo_lectura: string }[]>`
    SELECT current_setting('transaction_isolation') AS aislamiento,
      current_setting('transaction_read_only') AS solo_lectura`;
  if (modo?.aislamiento !== 'repeatable read' || modo.solo_lectura !== 'on') {
    throw new Error(
      'La entrega debe leer la base en una transacción de solo lectura y lectura repetible.',
    );
  }
}

/** Filas que se leen por consulta, y filas por cada INSERT del SQL. */
const FILAS_POR_LECTURA = 2_000;
const FILAS_POR_INSERT = 200;

export function identificador(nombre: string): string {
  return `"${nombre.replaceAll('"', '""')}"`;
}

/** Un valor como literal de SQL. Va con `standard_conforming_strings`: la barra invertida es literal. */
export function literal(valor: string | null): string {
  return valor === null ? 'NULL' : `'${valor.replaceAll("'", "''")}'`;
}

async function leerTablas(
  tx: ClienteDeTransaccion,
): Promise<{ tablas: Tabla[]; excluidas: string[] }> {
  const columnas = await tx.$queryRaw<
    { tabla: string; columna: string; tipo: string; no_nula: boolean; categoria: string }[]
  >`
    SELECT c.relname::text AS tabla, a.attname::text AS columna,
      format_type(a.atttypid, a.atttypmod) AS tipo, a.attnotnull AS no_nula,
      t.typcategory::text AS categoria
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_type t ON t.oid = a.atttypid
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
    ORDER BY c.relname, a.attnum`;
  const claves = await tx.$queryRaw<{ tabla: string; columna: string }[]>`
    SELECT c.relname::text AS tabla, a.attname::text AS columna
    FROM pg_constraint k
    JOIN pg_class c ON c.oid = k.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL unnest(k.conkey) WITH ORDINALITY AS u(numero, orden)
    JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.numero
    WHERE n.nspname = 'public' AND k.contype = 'p'
    ORDER BY c.relname, u.orden`;

  const tablas = new Map<string, Tabla>();
  const excluidas = new Set<string>();
  for (const fila of columnas) {
    if (fila.tabla in TABLAS_EXCLUIDAS) {
      excluidas.add(fila.tabla);
      continue;
    }
    const tabla = tablas.get(fila.tabla) ?? {
      nombre: fila.tabla,
      columnas: [],
      clave: [],
      omitidas: [],
    };
    tablas.set(fila.tabla, tabla);
    if (COLUMNAS_EXCLUIDAS[fila.tabla]?.includes(fila.columna)) {
      tabla.omitidas.push(fila.columna);
      continue;
    }
    // Texto (`S`): los demás tipos no pueden empezar como una fórmula.
    tabla.columnas.push({
      nombre: fila.columna,
      tipo: fila.tipo,
      noNula: fila.no_nula,
      esTexto: fila.categoria === 'S',
    });
  }
  for (const { tabla, columna } of claves) {
    const encontrada = tablas.get(tabla);
    const definida = encontrada?.columnas.find((c) => c.nombre === columna);
    if (encontrada && definida) encontrada.clave.push(definida);
  }
  return { tablas: [...tablas.values()], excluidas: [...excluidas] };
}

function crearTabla(tabla: Tabla): string {
  const columnas = tabla.columnas.map(
    (columna) =>
      `  ${identificador(columna.nombre)} ${columna.tipo}${columna.noNula ? ' NOT NULL' : ''}`,
  );
  return `\nCREATE TABLE ${identificador(tabla.nombre)} (\n${columnas.join(',\n')}\n);\n`;
}

/**
 * Las filas de una tabla, de a lotes por su clave primaria (o por su ubicación, si no tiene), con
 * cada valor como texto: el CSV y los INSERT del SQL salen de la misma lectura.
 */
async function entregarFilas(
  tx: ClienteDeTransaccion,
  tabla: Tabla,
  paquete: Paquete,
  sql: ArchivoEnEscritura,
  valoresExactos: boolean,
): Promise<number> {
  const csv = await paquete.abrir(`base-de-datos/tablas/${tabla.nombre}.csv`);
  await csv.escribir(lineaCsv(tabla.columnas.map((columna) => columna.nombre)));

  const lista = tabla.columnas
    .map((columna, indice) => `${identificador(columna.nombre)}::text AS c${indice}`)
    .join(', ');
  const nombres = tabla.columnas.map((columna) => identificador(columna.nombre)).join(', ');
  const sinClave = tabla.clave.length === 0;
  const orden = sinClave ? 'ctid' : tabla.clave.map((c) => identificador(c.nombre)).join(', ');
  const posiciones = tabla.clave.map((columna) => tabla.columnas.indexOf(columna));

  let ultima: string[] | null = null;
  let total = 0;
  for (;;) {
    const desde =
      ultima === null
        ? ''
        : sinClave
          ? 'WHERE ctid > $1::tid'
          : `WHERE (${orden}) > (${tabla.clave.map((c, i) => `$${i + 1}::${c.tipo}`).join(', ')})`;
    const filas: Record<string, string | null>[] = await tx.$queryRawUnsafe(
      `SELECT ${lista}${sinClave ? ', ctid::text AS ubicacion' : ''} FROM ${identificador(tabla.nombre)} ${desde} ORDER BY ${orden} LIMIT ${FILAS_POR_LECTURA}`,
      ...(ultima ?? []),
    );
    if (filas.length === 0) break;

    const valores = filas.map((fila) =>
      tabla.columnas.map((_, indice) => fila[`c${indice}`] ?? null),
    );
    await csv.escribir(
      valores
        .map((fila) =>
          lineaCsv(
            fila.map((valor, indice) =>
              valor !== null && !valoresExactos && tabla.columnas[indice]?.esTexto
                ? neutralizarFormula(valor)
                : valor,
            ),
          ),
        )
        .join(''),
    );
    for (let inicio = 0; inicio < valores.length; inicio += FILAS_POR_INSERT) {
      const parte = valores.slice(inicio, inicio + FILAS_POR_INSERT);
      const tuplas = parte.map((fila) => `  (${fila.map(literal).join(', ')})`).join(',\n');
      await sql.escribir(
        `INSERT INTO ${identificador(tabla.nombre)} (${nombres}) VALUES\n${tuplas};\n`,
      );
    }

    total += filas.length;
    const final: Record<string, string | null> = filas[filas.length - 1] ?? {};
    ultima = sinClave
      ? [final.ubicacion ?? '']
      : posiciones.map((posicion) => final[`c${posicion}`] ?? '');
    if (filas.length < FILAS_POR_LECTURA) break;
  }
  await csv.cerrar();
  return total;
}

/** El encabezado del SQL: qué es, cómo se carga y qué no trae. */
function encabezadoDelSql(generado: string, version: string): string {
  return [
    '-- Plataforma de gestión de tarjetas Gift Card',
    '-- Entrega de información al término del contrato (K.23, K.24): estructura y datos de la base.',
    `-- Generado el ${generado} (hora de Chile), desde PostgreSQL ${version}.`,
    '--',
    '-- Se carga en una base vacía de PostgreSQL 18 o posterior:',
    '--   psql --set ON_ERROR_STOP=1 --dbname <base> --file esquema-y-datos.sql',
    '-- Las fechas y horas van en UTC. No trae los valores por omisión, las funciones, los',
    '-- disparadores, las secuencias, los índices de búsqueda ni los privilegios de la plataforma.',
    '',
    "SET client_encoding = 'UTF8';",
    'SET standard_conforming_strings = on;',
    'BEGIN;',
    '',
  ].join('\n');
}

/**
 * Escribe la base de datos en el paquete. Corre dentro de la transacción de la entrega: todas las
 * tablas salen de la misma foto de la base.
 */
export async function entregarBaseDeDatos(
  tx: ClienteDeTransaccion,
  paquete: Paquete,
  { generado, valoresExactos }: { generado: string; valoresExactos: boolean },
): Promise<ResumenDeLaBase> {
  const [{ version } = { version: '' }] = await tx.$queryRaw<{ version: string }[]>`
    SELECT current_setting('server_version') AS version`;
  const { tablas, excluidas } = await leerTablas(tx);
  const enumeraciones = await tx.$queryRaw<{ nombre: string; valores: string[] }[]>`
    SELECT t.typname::text AS nombre, json_agg(e.enumlabel ORDER BY e.enumsortorder) AS valores
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
    GROUP BY t.typname
    ORDER BY t.typname`;
  const restricciones = await tx.$queryRaw<Restriccion[]>`
    SELECT c.relname::text AS tabla, k.conname::text AS nombre, k.contype::text AS tipo,
      pg_get_constraintdef(k.oid) AS definicion, r.relname::text AS referida
    FROM pg_constraint k
    JOIN pg_class c ON c.oid = k.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_class r ON r.oid = k.confrelid
    WHERE n.nspname = 'public' AND k.contype IN ('p', 'c', 'f')
    ORDER BY c.relname, k.conname`;
  // Los índices únicos que no son de una restricción: Prisma crea así los campos `@unique`. La
  // definición nombra la tabla con su esquema; se deja sin él, para cargarla en cualquiera.
  const indices = await tx.$queryRaw<{ tabla: string; definicion: string }[]>`
    SELECT c.relname::text AS tabla,
      replace(
        pg_get_indexdef(i.indexrelid),
        ' ON ' || quote_ident(n.nspname) || '.' || quote_ident(c.relname) || ' ',
        ' ON ' || quote_ident(c.relname) || ' '
      ) AS definicion
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indrelid
    JOIN pg_class ic ON ic.oid = i.indexrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND i.indisunique
      AND NOT EXISTS (
        SELECT 1 FROM pg_constraint k
        WHERE k.conindid = i.indexrelid AND k.conrelid = i.indrelid AND k.contype IN ('p', 'u', 'x')
      )
    ORDER BY c.relname, ic.relname`;

  const entregadas = new Set(tablas.map((tabla) => tabla.nombre));
  const sql = await paquete.abrir(RUTA_DEL_SQL);
  await sql.escribir(encabezadoDelSql(generado, version));
  for (const { nombre, valores } of enumeraciones) {
    await sql.escribir(
      `CREATE TYPE ${identificador(nombre)} AS ENUM (${valores.map(literal).join(', ')});\n`,
    );
  }
  for (const tabla of tablas) await sql.escribir(crearTabla(tabla));

  const resumen: TablaEntregada[] = [];
  for (const tabla of tablas) {
    await sql.escribir(`\n-- Datos de ${tabla.nombre}\n`);
    const filas = await entregarFilas(tx, tabla, paquete, sql, valoresExactos);
    resumen.push({ nombre: tabla.nombre, filas, omitidas: tabla.omitidas });
  }

  const deTabla = (tipo: string) =>
    restricciones.filter(
      (r) =>
        r.tipo === tipo &&
        entregadas.has(r.tabla) &&
        (r.referida === null || entregadas.has(r.referida)),
    );
  const alterar = (r: Restriccion) =>
    `ALTER TABLE ${identificador(r.tabla)} ADD CONSTRAINT ${identificador(r.nombre)} ${r.definicion};\n`;
  await sql.escribir('\n-- Claves primarias\n');
  for (const restriccion of deTabla('p')) await sql.escribir(alterar(restriccion));
  await sql.escribir('\n-- Índices únicos\n');
  for (const indice of indices) {
    if (entregadas.has(indice.tabla)) await sql.escribir(`${indice.definicion};\n`);
  }
  await sql.escribir('\n-- Restricciones de los datos\n');
  for (const restriccion of deTabla('c')) await sql.escribir(alterar(restriccion));
  await sql.escribir('\n-- Claves foráneas\n');
  for (const restriccion of deTabla('f')) await sql.escribir(alterar(restriccion));
  await sql.escribir('\nCOMMIT;\n');
  await sql.cerrar();

  const resumenCsv = await paquete.abrir('base-de-datos/tablas.csv');
  await resumenCsv.escribir(lineaCsv(['Tabla', 'Filas', 'Columnas omitidas']));
  for (const { nombre, filas, omitidas } of resumen) {
    await resumenCsv.escribir(
      lineaCsvNeutralizada([nombre, String(filas), omitidas.join(', ') || null]),
    );
  }
  await resumenCsv.cerrar();

  return { tablas: resumen, excluidas, version };
}
