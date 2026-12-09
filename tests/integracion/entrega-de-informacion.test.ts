import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { PrismaPg } from '@prisma/adapter-pg';
import { readSheet } from 'read-excel-file/node';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import { Prisma, PrismaClient } from '@/generated/prisma/client';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeCargaDeDocumentos } from '@/server/acciones/definiciones/carga-de-documentos';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { almacen, reemplazarAlmacen, type Almacen } from '@/server/almacenamiento';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { registrarAcceso } from '@/server/auditoria/registro-de-accesos';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { db } from '@/server/db';
import {
  COLUMNAS_EXCLUIDAS,
  prepararLecturaDeLaBase,
  RUTA_DEL_SQL,
  TABLAS_EXCLUIDAS,
} from '@/server/entrega/base-de-datos';
import {
  COLUMNAS_DE_LOS_MOVIMIENTOS,
  RUTA_DE_LA_BITACORA,
  RUTA_DE_LOS_ACCESOS,
  RUTA_DE_LOS_MOVIMIENTOS,
} from '@/server/entrega/bitacoras';
import {
  COMPROBACIONES,
  REFERENCIAS_QUE_NO_SON_VINCULO,
  RUTA_DEL_INDICE_DE_DOCUMENTOS,
  VINCULOS_DEL_DOCUMENTO,
} from '@/server/entrega/documentos';
import {
  generarEntrega,
  RUTA_DE_LAS_SUMAS,
  RUTA_DEL_INDICE,
  RUTA_DEL_LEEME,
  type ResultadoDeLaEntrega,
} from '@/server/entrega/generar';
import type { ResultadoDeAccion } from '@/server/errores';
import { COLUMNAS_DE_ACCESOS, COLUMNAS_DE_LA_BITACORA } from '@/server/exportaciones/columnas';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { generarInformeDelMesAnterior } from '@/server/servicios/informes-de-disponibilidad';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Entrega de información al término del contrato (T10.4: K.23 a K.27): el paquete que genera
 * `scripts/exportar-todo.ts`, sobre una base con dos tarjetas (adquiridas en 2025 y en 2026), tres
 * documentos (uno correcto, uno que el almacén devuelve alterado y uno que falta), dos accesos, una
 * sesión abierta, un código de recuperación y el informe de disponibilidad de noviembre. El reloj
 * queda fijo el 09-12-2026 a mediodía en Chile.
 */

const T0 = new Date('2026-12-09T15:00:00.000Z');
const MINUTO = 60 * 1000;
const TODO_EL_PAIS = ['/nac/'];
const CLAVE = 'clave-de-prueba-larga';
const NOMBRE_CON_FORMULA = '=1+1 Persona de prueba';
const CORREO_CON_FORMULA = '=cmd|calc@ejemplo.cl';
const TOKEN_DE_SESION = 'token-de-sesion-que-no-se-entrega-1234567890';
const CODIGO_DE_RECUPERACION = 'codigo-de-recuperacion-que-no-se-entrega-0987654321';
const ESQUEMA_DE_CARGA = 'entrega_de_prueba';
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

type Persona = { id: string; nombre: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };
type DocumentoCargado = {
  id: string;
  nombreOriginal: string;
  sha256: string;
  claveAlmacen: string;
};
type Celdas = (string | null)[];

const almacenReal = almacen();
const CONTENIDO_ALTERADO = pdf('contenido cambiado en el almacén');

let carpetaDeEntregas = '';
let resultado: ResultadoDeLaEntrega;
let documentos: Record<'correcto' | 'alterado' | 'perdido', DocumentoCargado>;
let tarjeta2026: { id: string; identificador: string };
let eventosAntes: bigint[] = [];
let accesosAntes = 0;
let movimientosAntes = 0;
let hashDeLaClave = '';

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(T0.getTime() - 60 * MINUTO));
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  const r08 = await db.unidadOrganizacional.findUniqueOrThrow({
    where: { codigo: 'R08' },
    select: { id: true },
  });
  const administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  const gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  const encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08.id);
  const conFormula = await persona(NOMBRE_CON_FORMULA, 'formula@ejemplo.cl');
  // Un texto vacío, distinto de un nulo: las demás personas no tienen imagen.
  await clienteDueno().user.update({ where: { id: conFormula.id }, data: { image: '' } });
  const cuenta = await clienteDueno().account.findFirstOrThrow({
    where: { userId: conFormula.id },
    select: { password: true },
  });
  hashDeLaClave = cuenta.password ?? '';

  const catalogos = await crearCatalogos(administracion);
  await registrar(gestion, catalogos, 'GC-ENTREGA-2025', '2025-11-20', r08.id);
  tarjeta2026 = await registrar(gestion, catalogos, 'GC-ENTREGA-2026', '2026-11-25', r08.id);

  const nombres = ['boleta-almuerzo.pdf', 'factura-alterada.pdf', 'respaldo-perdido.pdf'];
  for (const [indice, nombre] of nombres.entries()) {
    vi.setSystemTime(new Date(T0.getTime() - (30 - indice) * MINUTO));
    await cargar(encargado, tarjeta2026.id, nombre);
  }
  documentos = {
    correcto: await documentoLlamado('boleta-almuerzo.pdf'),
    alterado: await documentoLlamado('factura-alterada.pdf'),
    perdido: await documentoLlamado('respaldo-perdido.pdf'),
  };

  vi.setSystemTime(new Date(T0.getTime() - 10 * MINUTO));
  await registrarAcceso(db, {
    evento: 'INGRESO_OK',
    usuarioId: encargado.id,
    metodo: 'CLAVE',
    ip: '203.0.113.7',
    agenteUsuario: 'Navegador de prueba',
    fecha: new Date(),
  });
  await registrarAcceso(db, {
    evento: 'INGRESO_FALLIDO',
    correoIntentado: CORREO_CON_FORMULA,
    metodo: 'CLAVE',
    ip: '203.0.113.8',
    agenteUsuario: 'Navegador de prueba',
    fecha: new Date(),
  });
  await db.session.create({
    data: {
      token: TOKEN_DE_SESION,
      userId: encargado.id,
      expiresAt: new Date(T0.getTime() + 24 * 60 * MINUTO),
      ipAddress: '203.0.113.7',
      userAgent: 'Navegador de prueba',
    },
  });
  await db.verification.create({
    data: {
      identifier: 'reset-password:prueba',
      value: CODIGO_DE_RECUPERACION,
      expiresAt: new Date(T0.getTime() + 60 * MINUTO),
    },
  });
  await db.$transaction((tx) => generarInformeDelMesAnterior(tx, T0));

  vi.setSystemTime(T0);
  eventosAntes = (
    await db.eventoAuditoria.findMany({ select: { id: true }, orderBy: { id: 'asc' } })
  ).map((evento) => evento.id);
  accesosAntes = await db.registroAcceso.count();
  movimientosAntes = await db.movimientoTarjeta.count();
  carpetaDeEntregas = await mkdtemp(path.join(tmpdir(), 'giftcard-entrega-'));
  reemplazarAlmacen(almacenConProblemas());
  try {
    resultado = await generarEntrega({ destino: carpetaDeEntregas, ahora: T0 });
  } finally {
    reemplazarAlmacen(almacenReal);
  }
}, 300_000);

afterAll(async () => {
  vi.useRealTimers();
  reemplazarAlmacen(almacenReal);
  if (carpetaDeEntregas) await rm(carpetaDeEntregas, { recursive: true, force: true });
  await desconectarDueno();
  await db.$disconnect();
});

// --- Preparación ---------------------------------------------------------------------------------

function pdf(nota: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(
    `%PDF-1.4\n% ${nota}\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`,
  );
}

async function persona(
  nombre: string,
  correo: string,
  unidadPrincipalId?: string,
): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({ nombre, correo, clave: CLAVE, unidadPrincipalId });
  return { id, nombre };
}

function contexto(quien: Persona, permisos: readonly ClaveDePermiso[]): ContextoDeUsuario {
  return {
    id: quien.id,
    nombre: quien.nombre,
    rol: 'Rol de prueba',
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, TODO_EL_PAIS])),
  };
}

function accionesComo(usuario: ContextoDeUsuario) {
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => Promise.resolve(usuario),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
  const adquisicion = accionesDeCatalogosDeAdquisicion;
  return {
    cargar: definirAccion(accionesDeCargaDeDocumentos.cargarDocumento),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    crearProveedor: definirAccion(adquisicion.crearProveedor),
    crearOrigen: definirAccion(adquisicion.crearOrigen),
    crearImputacion: definirAccion(adquisicion.crearImputacion),
    crearCuenta: definirAccion(adquisicion.crearCuenta),
  };
}

function datos<T>(respuesta: ResultadoDeAccion<T>): T {
  if (!respuesta.ok) {
    throw new Error(`Acción rechazada: ${respuesta.error.tipo} ${JSON.stringify(respuesta.error)}`);
  }
  return respuesta.datos;
}

async function crearCatalogos(administracion: Persona): Promise<Catalogos> {
  const acciones = accionesComo(contexto(administracion, ['admin.catalogos']));
  const { id: proveedorId } = datos(
    await acciones.crearProveedor({
      rut: '76.123.456-0',
      razonSocial: 'Tarjetas del Sur SpA',
      nombreFantasia: 'SurCard',
    }),
  );
  const { id: origenId } = datos(
    await acciones.crearOrigen({
      tipo: 'ORDEN_COMPRA',
      numero: '4512-118-SE25',
      descripcion: 'Compra de tarjetas para residencias',
      fecha: '2025-11-01',
      proveedorId,
      montoTotal: '15.000.000',
    }),
  );
  const { id: imputacionId } = datos(
    await acciones.crearImputacion({
      codigo: '24.01.004',
      subtitulo: '24',
      item: '01',
      asignacion: '004',
      denominacion: 'Programa de apoyo a residencias',
    }),
  );
  const { id: cuentaId } = datos(
    await acciones.crearCuenta({ codigo: '5310101', nombre: 'Gastos en bienes de consumo' }),
  );
  return { proveedorId, origenId, imputacionId, cuentaId };
}

async function registrar(
  gestion: Persona,
  catalogos: Catalogos,
  identificador: string,
  fechaAdquisicion: string,
  unidadCustodiaId: string,
): Promise<{ id: string; identificador: string }> {
  const { id } = datos(
    await accionesComo(contexto(gestion, ['tarjetas.ver', 'tarjetas.crear'])).registrarTarjeta({
      identificador,
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      montoInicial: '50.000',
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
      fechaAdquisicion,
      fechaVencimiento: '2027-12-31',
      unidadCustodiaId,
    }),
  );
  return { id, identificador };
}

async function cargar(quien: Persona, tarjetaId: string, nombre: string): Promise<void> {
  const tipo = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'TIPO_DOCUMENTAL' }, codigo: 'BOLETA' },
    select: { id: true },
  });
  datos(
    await accionesComo(
      contexto(quien, ['documentos.cargar', 'documentos.ver', 'tarjetas.ver']),
    ).cargar({
      archivo: new File([pdf(nombre)], nombre, { type: 'application/pdf' }),
      vinculo: 'TARJETA',
      vinculoId: tarjetaId,
      tipoDocumentalId: tipo.id,
      origen: 'CARGA',
    }),
  );
}

function documentoLlamado(nombreOriginal: string): Promise<DocumentoCargado> {
  return db.documento.findFirstOrThrow({
    where: { nombreOriginal },
    select: { id: true, nombreOriginal: true, sha256: true, claveAlmacen: true },
  });
}

/** El almacén devuelve otro contenido para el documento alterado y no encuentra el perdido. */
function almacenConProblemas(): Almacen {
  return {
    guardar: (clave, contenido) => almacenReal.guardar(clave, contenido),
    leer: (clave) => {
      if (clave === documentos.alterado.claveAlmacen) return Promise.resolve(CONTENIDO_ALTERADO);
      if (clave === documentos.perdido.claveAlmacen) {
        return Promise.reject(new Error('El archivo no está en el almacén.'));
      }
      return almacenReal.leer(clave);
    },
    eliminar: (clave) => almacenReal.eliminar(clave),
  };
}

// --- Lectura del paquete -------------------------------------------------------------------------

const sha256 = (contenido: Uint8Array) => createHash('sha256').update(contenido).digest('hex');

/** El orden del índice de archivos: por la ruta, comparada carácter a carácter. */
const enOrden = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Las rutas de todos los archivos de una carpeta, separadas con `/`, en el orden del índice. */
async function archivosDe(carpeta: string): Promise<string[]> {
  const entradas = await readdir(carpeta, { recursive: true, withFileTypes: true });
  return entradas
    .filter((entrada) => entrada.isFile())
    .map((entrada) =>
      path.relative(carpeta, path.join(entrada.parentPath, entrada.name)).split(path.sep).join('/'),
    )
    .sort(enOrden);
}

function leer(ruta: string, carpeta = resultado.carpeta): Promise<Buffer> {
  return readFile(path.join(carpeta, ...ruta.split('/')));
}

async function texto(ruta: string, carpeta = resultado.carpeta): Promise<string> {
  return (await leer(ruta, carpeta)).toString('utf8');
}

/**
 * Lee un CSV según RFC 4180 y rechaza lo que no lo cumple: un salto de línea que no sea CRLF fuera
 * de las comillas, o una línea sin CRLF al final. Un campo vacío sin comillas es un nulo, y entre
 * comillas, un texto vacío.
 */
function parsearCsv(contenido: string): Celdas[] {
  const filas: Celdas[] = [];
  let fila: Celdas = [];
  let posicion = 0;
  while (posicion < contenido.length) {
    let valor: string | null;
    if (contenido[posicion] === '"') {
      let acumulado = '';
      let desde = posicion + 1;
      for (;;) {
        const comilla = contenido.indexOf('"', desde);
        if (comilla === -1) throw new Error('Comillas sin cerrar.');
        acumulado += contenido.slice(desde, comilla);
        if (contenido[comilla + 1] === '"') {
          acumulado += '"';
          desde = comilla + 2;
          continue;
        }
        posicion = comilla + 1;
        break;
      }
      valor = acumulado;
    } else {
      let fin = posicion;
      while (fin < contenido.length && !',\r\n"'.includes(contenido[fin] ?? '')) fin += 1;
      valor = fin === posicion ? null : contenido.slice(posicion, fin);
      posicion = fin;
    }
    fila.push(valor);
    if (contenido.startsWith(',', posicion)) {
      posicion += 1;
    } else if (contenido.startsWith('\r\n', posicion)) {
      filas.push(fila);
      fila = [];
      posicion += 2;
    } else {
      throw new Error(`Se esperaba una coma o CRLF en la posición ${posicion}.`);
    }
  }
  if (fila.length > 0) throw new Error('La última línea no termina en CRLF.');
  return filas;
}

async function csv(ruta: string, carpeta = resultado.carpeta): Promise<Celdas[]> {
  return parsearCsv(await texto(ruta, carpeta));
}

/** Las filas de una lista, ordenadas, para compararlas sin depender del orden de lectura. */
function ordenadas(filas: readonly Celdas[]): Celdas[] {
  return [...filas].sort((a, b) => enOrden(JSON.stringify(a), JSON.stringify(b)));
}

const comillas = (nombre: string) => `"${nombre.replaceAll('"', '""')}"`;

/** Las tablas de la base que entran en la entrega, con sus columnas, según el catálogo. */
async function tablasDeLaBase(): Promise<{ tabla: string; columnas: string[] }[]> {
  const filas = await clienteDueno().$queryRaw<{ tabla: string; columna: string }[]>`
    SELECT c.table_name::text AS tabla, c.column_name::text AS columna
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
    ORDER BY c.table_name, c.ordinal_position`;
  const tablas = new Map<string, string[]>();
  for (const { tabla, columna } of filas) {
    if (tabla in TABLAS_EXCLUIDAS || COLUMNAS_EXCLUIDAS[tabla]?.includes(columna)) continue;
    tablas.set(tabla, [...(tablas.get(tabla) ?? []), columna]);
  }
  return [...tablas].map(([tabla, columnas]) => ({ tabla, columnas }));
}

/**
 * Cada fila de cada tabla con sus valores como texto, con los ajustes con que los escribe la
 * entrega (fechas en UTC). `cliente` lee la base de pruebas o el esquema donde se cargó el SQL.
 */
async function filasComoTexto(
  cliente: PrismaClient,
  tablas: readonly { tabla: string; columnas: readonly string[] }[],
): Promise<Map<string, Celdas[]>> {
  return cliente.$transaction(
    async (tx) => {
      await prepararLecturaDeLaBase(tx);
      // El esquema de la carga, si el cliente lo trae en su conexión.
      await tx.$executeRawUnsafe('SET LOCAL search_path TO DEFAULT');
      const resultadoPorTabla = new Map<string, Celdas[]>();
      for (const { tabla, columnas } of tablas) {
        const lista = columnas
          .map((columna, i) => `${comillas(columna)}::text AS c${i}`)
          .join(', ');
        const filas = await tx.$queryRawUnsafe<Record<string, string | null>[]>(
          `SELECT ${lista} FROM ${comillas(tabla)}`,
        );
        resultadoPorTabla.set(
          tabla,
          ordenadas(filas.map((fila) => columnas.map((_, i) => fila[`c${i}`] ?? null))),
        );
      }
      return resultadoPorTabla;
    },
    { isolationLevel: 'RepeatableRead', timeout: 60_000 },
  );
}

/** Cuántas claves primarias, restricciones CHECK, claves foráneas e índices únicos tiene un esquema. */
async function restriccionesDe(esquema: string): Promise<Record<string, number>> {
  const excluidas = Object.keys(TABLAS_EXCLUIDAS);
  const filas = await clienteDueno().$queryRaw<{ tipo: string; cantidad: number }[]>`
    SELECT k.contype::text AS tipo, count(*)::int AS cantidad
    FROM pg_constraint k
    JOIN pg_class c ON c.oid = k.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_class r ON r.oid = k.confrelid
    WHERE n.nspname = ${esquema} AND k.contype IN ('p', 'c', 'f')
      AND c.relname::text <> ALL(${excluidas}::text[])
      AND (r.relname IS NULL OR r.relname::text <> ALL(${excluidas}::text[]))
    GROUP BY k.contype
    UNION ALL
    SELECT 'u', count(*)::int
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = ${esquema} AND i.indisunique AND NOT i.indisprimary
      AND c.relname::text <> ALL(${excluidas}::text[])`;
  return Object.fromEntries(filas.map(({ tipo, cantidad }) => [tipo, cantidad]));
}

// --- Pruebas -------------------------------------------------------------------------------------

describe('K.23 paquete de la entrega', () => {
  test('K.23 el script entrega en una carpeta la base, los documentos, los reportes, las bitácoras y el índice de archivos', async () => {
    expect(path.basename(resultado.carpeta)).toBe('entrega-2026-12-09-1200');
    const archivos = await archivosDe(resultado.carpeta);
    expect(resultado.archivos).toBe(archivos.length);

    const tablas = await tablasDeLaBase();
    expect(resultado.tablas).toBe(tablas.length);
    expect(archivos).toEqual(
      expect.arrayContaining([
        RUTA_DEL_LEEME,
        RUTA_DEL_SQL,
        'base-de-datos/tablas.csv',
        ...tablas.map(({ tabla }) => `base-de-datos/tablas/${tabla}.csv`),
        RUTA_DEL_INDICE_DE_DOCUMENTOS,
        RUTA_DE_LA_BITACORA,
        RUTA_DE_LOS_ACCESOS,
        RUTA_DE_LOS_MOVIMIENTOS,
        RUTA_DE_LAS_SUMAS,
        RUTA_DEL_INDICE,
      ]),
    );
    for (const tabla of Object.keys(TABLAS_EXCLUIDAS)) {
      expect(archivos).not.toContain(`base-de-datos/tablas/${tabla}.csv`);
    }

    const leeme = (await texto(RUTA_DEL_LEEME)).split('\r\n');
    expect(leeme.find((linea) => linea.startsWith('Generada el '))).toMatch(
      /^Generada el 09-12-2026 12:00 \(hora de Chile\), desde PostgreSQL \d+/,
    );
    expect(leeme).toEqual(
      expect.arrayContaining([
        'CONTENIDO',
        'FORMATO DE LOS CSV',
        'QUÉ NO SE ENTREGA',
        'INTEGRIDAD',
      ]),
    );
    // Los dos documentos con problemas quedan anotados al final del LEEME.
    const problemas = leeme.slice(leeme.indexOf('PROBLEMAS ENCONTRADOS') + 1).filter(Boolean);
    expect(problemas).toEqual(resultado.problemas.map((problema) => `- ${problema}`));
  });

  test('K.23 el índice de archivos y las sumas SHA-256 coinciden con cada archivo del paquete', async () => {
    const [encabezado, ...filas] = await csv(RUTA_DEL_INDICE);
    expect(encabezado).toEqual(['Archivo', 'Tamaño en bytes', 'SHA-256']);
    const archivos = await archivosDe(resultado.carpeta);
    expect(filas.map(([ruta]) => ruta)).toEqual(
      archivos.filter((ruta) => ruta !== RUTA_DEL_INDICE),
    );

    let bytes = 0;
    for (const [ruta, tamano, huella] of filas) {
      const contenido = await leer(ruta ?? '');
      bytes += contenido.length;
      expect({ ruta, tamano: Number(tamano), huella }).toEqual({
        ruta,
        tamano: contenido.length,
        huella: sha256(contenido),
      });
    }
    expect(await texto(RUTA_DE_LAS_SUMAS)).toBe(
      filas
        .filter(([ruta]) => ruta !== RUTA_DE_LAS_SUMAS)
        .map(([ruta, , huella]) => `${huella}  ${ruta}\n`)
        .join(''),
    );
    const indice = await leer(RUTA_DEL_INDICE);
    expect(resultado.huellaDelIndice).toBe(sha256(indice));
    expect(resultado.bytes).toBe(bytes + indice.length);
  });

  test('K.23 una entrega no reemplaza la carpeta de otra', async () => {
    const entregas = () =>
      db.eventoAuditoria.count({ where: { modulo: 'soporte', accion: 'EXPORTAR' } });
    const antes = await entregas();

    await expect(generarEntrega({ destino: carpetaDeEntregas, ahora: T0 })).rejects.toThrow(
      'ya existe y la entrega no la reemplaza',
    );

    expect(sha256(await leer(RUTA_DEL_INDICE))).toBe(resultado.huellaDelIndice);
    expect(await entregas()).toBe(antes);
  });
});

describe('K.24 base de datos en SQL y en CSV', () => {
  test('K.24 el SQL se carga en un esquema vacío con sus restricciones, y el SQL y los CSV traen las mismas filas que la base', async () => {
    const tablas = await tablasDeLaBase();
    // La base tal como la lee la entrega: nada cambia entre esta lectura y la de la entrega.
    const enLaBase = await filasComoTexto(db, tablas);
    vi.setSystemTime(new Date(T0.getTime() + MINUTO));
    const exacta = await generarEntrega({
      destino: carpetaDeEntregas,
      ahora: new Date(),
      valoresExactos: true,
    });
    vi.setSystemTime(T0);

    // Cada CSV, con los valores exactos, trae las filas de su tabla.
    const resumen = (await csv('base-de-datos/tablas.csv', exacta.carpeta)).slice(1);
    expect(resumen.map(([tabla]) => tabla ?? '').sort(enOrden)).toEqual(
      tablas.map(({ tabla }) => tabla).sort(enOrden),
    );
    for (const { tabla, columnas } of tablas) {
      const bruto = await leer(`base-de-datos/tablas/${tabla}.csv`, exacta.carpeta);
      expect(bruto.subarray(0, 3).equals(BOM)).toBe(false);
      const [encabezado, ...filas] = parsearCsv(bruto.toString('utf8'));
      expect({ tabla, encabezado }).toEqual({ tabla, encabezado: columnas });
      expect({ tabla, filas: ordenadas(filas) }).toEqual({ tabla, filas: enLaBase.get(tabla) });
      expect(resumen.find(([nombre]) => nombre === tabla)?.[1]).toBe(String(filas.length));
    }

    // El SQL se carga en un esquema vacío, sin errores, con las mismas filas y restricciones.
    const sql = await texto(RUTA_DEL_SQL, exacta.carpeta);
    const dueno = clienteDueno();
    await dueno.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${ESQUEMA_DE_CARGA} CASCADE`);
    await dueno.$executeRawUnsafe(`CREATE SCHEMA ${ESQUEMA_DE_CARGA}`);
    const url = new URL(process.env.DATABASE_URL_MIGRACIONES ?? '');
    url.searchParams.set('options', `-c search_path=${ESQUEMA_DE_CARGA}`);
    const cargador = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url.toString() }),
    });
    try {
      await cargador.$executeRawUnsafe(sql);
      const cargadas = await filasComoTexto(cargador, tablas);
      for (const { tabla } of tablas) {
        expect({ tabla, filas: cargadas.get(tabla) }).toEqual({
          tabla,
          filas: enLaBase.get(tabla),
        });
      }
      expect(await restriccionesDe(ESQUEMA_DE_CARGA)).toEqual(await restriccionesDe('public'));
    } finally {
      await cargador.$disconnect();
      await dueno.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${ESQUEMA_DE_CARGA} CASCADE`);
    }
  }, 300_000);

  test('K.24 en los CSV un nulo va vacío, un texto vacío entre comillas y una fórmula con un apóstrofo, y el SQL trae el texto exacto', async () => {
    const [encabezado = [], ...personas] = await csv('base-de-datos/tablas/user.csv');
    const nombre = encabezado.indexOf('name');
    const imagen = encabezado.indexOf('image');
    const conFormula = personas.filter((fila) => fila[nombre] === `'${NOMBRE_CON_FORMULA}`);
    expect(conFormula).toHaveLength(1);
    expect(conFormula[0]?.[imagen]).toBe('');
    const demas = personas.filter((fila) => fila[nombre] !== `'${NOMBRE_CON_FORMULA}`);
    expect(demas.map((fila) => fila[imagen])).toEqual(demas.map(() => null));

    const sql = await texto(RUTA_DEL_SQL);
    expect(sql).toMatch(/[(,] '=1\+1 Persona de prueba'[,)]/);
    expect(sql).not.toContain(`'''${NOMBRE_CON_FORMULA}`);
  });

  test('K.24 la entrega no trae el hash de las contraseñas, las sesiones ni los códigos de recuperación', async () => {
    expect(hashDeLaClave.length).toBeGreaterThan(20);
    for (const ruta of await archivosDe(resultado.carpeta)) {
      const contenido = await leer(ruta);
      for (const secreto of [hashDeLaClave, TOKEN_DE_SESION, CODIGO_DE_RECUPERACION]) {
        expect({ ruta, contiene: contenido.includes(secreto) }).toEqual({ ruta, contiene: false });
      }
    }
    const [encabezado = []] = await csv('base-de-datos/tablas/account.csv');
    expect(encabezado).not.toEqual(expect.arrayContaining(['password']));
    const cuenta = (await csv('base-de-datos/tablas.csv')).find(([tabla]) => tabla === 'account');
    expect(cuenta?.[2]?.split(', ').sort(enOrden)).toEqual(
      [...(COLUMNAS_EXCLUIDAS.account ?? [])].sort(enOrden),
    );
  });

  test('K.24 toda columna que guarda una credencial queda fuera de la entrega', async () => {
    const columnas = await clienteDueno().$queryRaw<{ tabla: string; columna: string }[]>`
      SELECT table_name::text AS tabla, column_name::text AS columna
      FROM information_schema.columns WHERE table_schema = 'public'`;
    const credenciales = columnas.filter(({ columna }) =>
      /(password|secret|token|pin|cvv|cvc|canje|backupcodes)$/i.test(columna.replaceAll('_', '')),
    );
    expect(credenciales.length).toBeGreaterThan(0);
    const entregadas = credenciales.filter(
      ({ tabla, columna }) =>
        !(tabla in TABLAS_EXCLUIDAS) && !COLUMNAS_EXCLUIDAS[tabla]?.includes(columna),
    );
    expect(entregadas).toEqual([]);
  });
});

describe('K.25 documentos', () => {
  test('K.25 cada documento va en la carpeta de su registro, con un índice que lo vincula y su huella comprobada', async () => {
    const [encabezado = [], ...filas] = await csv(RUTA_DEL_INDICE_DE_DOCUMENTOS);
    const columna = (titulo: string) => encabezado.indexOf(titulo);
    expect(encabezado).toEqual(
      expect.arrayContaining([
        'Archivo',
        'Documento',
        ...VINCULOS_DEL_DOCUMENTO.map((vinculo) => vinculo.titulo),
        'SHA-256',
        'Huella comprobada',
      ]),
    );
    expect(filas).toHaveLength(3);
    expect(resultado.documentos).toBe(3);
    const fila = (documento: DocumentoCargado) =>
      filas.find((celdas) => celdas[columna('Documento')] === documento.id) ?? [];

    const correcto = fila(documentos.correcto);
    expect(correcto[columna('Archivo')]).toBe(
      `tarjetas/${tarjeta2026.identificador}/01-boleta-almuerzo.pdf`,
    );
    expect(correcto[columna('Tarjeta')]).toBe(tarjeta2026.identificador);
    expect(correcto[columna('Huella comprobada')]).toBe(COMPROBACIONES.correcta);
    const copia = await leer(`documentos/${correcto[columna('Archivo')] ?? ''}`);
    expect(sha256(copia)).toBe(documentos.correcto.sha256);

    const alterado = fila(documentos.alterado);
    expect(alterado[columna('Archivo')]).toBe(
      `tarjetas/${tarjeta2026.identificador}/02-factura-alterada.pdf`,
    );
    expect(alterado[columna('SHA-256')]).toBe(documentos.alterado.sha256);
    expect(alterado[columna('Huella comprobada')]).toBe(COMPROBACIONES.distinta);
    expect(Buffer.from(await leer(`documentos/${alterado[columna('Archivo')] ?? ''}`))).toEqual(
      Buffer.from(CONTENIDO_ALTERADO),
    );

    const perdido = fila(documentos.perdido);
    expect(perdido[columna('Archivo')]).toBeNull();
    expect(perdido[columna('Huella comprobada')]).toBe(COMPROBACIONES.falta);
    expect(
      await archivosDe(
        path.join(resultado.carpeta, 'documentos', 'tarjetas', tarjeta2026.identificador),
      ),
    ).toEqual(['01-boleta-almuerzo.pdf', '02-factura-alterada.pdf']);

    expect(resultado.problemas).toEqual([
      `El documento ${documentos.alterado.id} («factura-alterada.pdf»): no coincide con su huella.`,
      `El documento ${documentos.perdido.id} («respaldo-perdido.pdf»): falta en el almacén.`,
    ]);
  });

  test('K.25 todo campo de Documento que apunta a otro registro es un vínculo de la entrega o una referencia conocida', () => {
    const conocidos = new Set<string>([
      ...VINCULOS_DEL_DOCUMENTO.map((vinculo) => vinculo.campo),
      ...REFERENCIAS_QUE_NO_SON_VINCULO,
    ]);
    const referencias = Object.values(Prisma.DocumentoScalarFieldEnum).filter((campo) =>
      campo.endsWith('Id'),
    );
    expect(referencias.filter((campo) => !conocidos.has(campo))).toEqual([]);
    expect(
      VINCULOS_DEL_DOCUMENTO.map((vinculo) => vinculo.campo).every((campo) =>
        referencias.includes(campo),
      ),
    ).toBe(true);
  });
});

describe('K.26 reportes históricos', () => {
  test('K.26 cada reporte va por año en Excel y en PDF con su fila «Total», y cada informe de disponibilidad en PDF', async () => {
    const reportes = (await archivosDe(resultado.carpeta)).filter((ruta) =>
      ruta.startsWith('reportes/'),
    );
    // Las tarjetas asignadas no tienen filas en ningún año: su reporte no genera archivos.
    expect(reportes).toEqual([
      'reportes/disponibilidad/informe-de-disponibilidad-2026-11.pdf',
      'reportes/tarjetas-adquiridas/tarjetas-adquiridas-2025.pdf',
      'reportes/tarjetas-adquiridas/tarjetas-adquiridas-2025.xlsx',
      'reportes/tarjetas-adquiridas/tarjetas-adquiridas-2026.pdf',
      'reportes/tarjetas-adquiridas/tarjetas-adquiridas-2026.xlsx',
      'reportes/tarjetas-disponibles/tarjetas-disponibles-2025.pdf',
      'reportes/tarjetas-disponibles/tarjetas-disponibles-2025.xlsx',
      'reportes/tarjetas-disponibles/tarjetas-disponibles-2026.pdf',
      'reportes/tarjetas-disponibles/tarjetas-disponibles-2026.xlsx',
    ]);
    expect(resultado.reportes).toBe(8);
    expect(resultado.informes).toBe(1);

    for (const ruta of reportes.filter((archivo) => archivo.endsWith('.pdf'))) {
      expect((await leer(ruta)).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    }
    for (const anio of [2025, 2026]) {
      const hoja = await readSheet(
        await leer(`reportes/tarjetas-adquiridas/tarjetas-adquiridas-${anio}.xlsx`),
      );
      expect(hoja[0]?.[0]).toBe('Reporte de tarjetas adquiridas');
      const titulos = hoja.findIndex((fila) => fila[0] === 'Proveedor');
      expect(JSON.stringify(hoja.slice(0, titulos))).toContain(`01-01-${anio}`);
      const cuerpo = hoja.slice(titulos + 1);
      // Una fila por proveedor y orden de compra, con su tarjeta del año, y la fila «Total».
      expect(cuerpo).toHaveLength(2);
      expect(String(cuerpo[0]?.[1])).toContain('4512-118-SE25');
      expect(cuerpo[0]?.slice(2)).toEqual([1, 50000]);
      expect(cuerpo[1]?.[0]).toBe('Total');
      expect(cuerpo[1]?.slice(2)).toEqual([1, 50000]);
    }
  });
});

describe('K.27 bitácoras', () => {
  test('K.27 la bitácora completa, el registro de accesos y los movimientos de las tarjetas van en CSV, con la cadena íntegra, y la entrega queda en la bitácora', async () => {
    const [encabezado, ...eventos] = await csv(RUTA_DE_LA_BITACORA);
    expect(encabezado).toEqual(COLUMNAS_DE_LA_BITACORA.map((columna) => columna.titulo));
    expect(eventos.map(([numero]) => numero)).toEqual(eventosAntes.map((id) => id.toString()));
    expect(resultado.eventos).toBe(eventosAntes.length);
    expect(resultado.cadena).toMatchObject({ integra: true, eventos: eventosAntes.length });

    const [encabezadoDeAccesos, ...accesos] = await csv(RUTA_DE_LOS_ACCESOS);
    expect(encabezadoDeAccesos).toEqual(COLUMNAS_DE_ACCESOS.map((columna) => columna.titulo));
    expect(accesos).toHaveLength(accesosAntes);
    expect(resultado.accesos).toBe(accesosAntes);
    // Un correo intentado que empieza como fórmula lleva un apóstrofo, y la hora va en Chile.
    const correo = encabezadoDeAccesos?.indexOf('Correo') ?? -1;
    const fallido = accesos.find((fila) => fila[correo] === `'${CORREO_CON_FORMULA}`);
    expect(fallido?.[0]).toBe('09-12-2026 11:50:00');

    // La trazabilidad de las tarjetas: cada movimiento, con los nombres de unidades y personas.
    const [encabezadoDeMovimientos = [], ...movimientos] = await csv(RUTA_DE_LOS_MOVIMIENTOS);
    expect(encabezadoDeMovimientos).toEqual([...COLUMNAS_DE_LOS_MOVIMIENTOS]);
    expect(movimientos).toHaveLength(movimientosAntes);
    expect(resultado.movimientos).toBe(movimientosAntes);
    const biobio = await db.unidadOrganizacional.findUniqueOrThrow({
      where: { codigo: 'R08' },
      select: { nombre: true },
    });
    const columnaDe = (titulo: (typeof COLUMNAS_DE_LOS_MOVIMIENTOS)[number]) =>
      encabezadoDeMovimientos.indexOf(titulo);
    const registros = movimientos
      .filter((fila) => fila[columnaDe('Movimiento')] === 'Registro')
      .map((fila) =>
        (['Tarjeta', 'Estado nuevo', 'Unidad de destino', 'Monto', 'Registrado por'] as const).map(
          (titulo) => fila[columnaDe(titulo)],
        ),
      );
    expect(registros).toEqual([
      ['GC-ENTREGA-2025', 'Disponible', biobio.nombre, '50000', 'Gestión nacional de prueba'],
      ['GC-ENTREGA-2026', 'Disponible', biobio.nombre, '50000', 'Gestión nacional de prueba'],
    ]);

    // La entrega queda en la bitácora, a nombre de la plataforma, después de la foto de la base.
    const entrega = await db.eventoAuditoria.findFirstOrThrow({
      where: { modulo: 'soporte', accion: 'EXPORTAR' },
      orderBy: { id: 'asc' },
    });
    expect(entrega.id).toBeGreaterThan(eventosAntes.at(-1) ?? 0n);
    expect(entrega).toMatchObject({
      usuarioId: null,
      resultado: 'OK',
      datosDespues: {
        archivos: resultado.archivos,
        filas: resultado.filas,
        documentos: 3,
        huella: resultado.huellaDelIndice,
        problemas: 2,
      },
    });
  });
});
