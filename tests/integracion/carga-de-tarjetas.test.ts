import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { basename } from 'node:path';

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  COLUMNAS_DE_LA_CARGA_DE_TARJETAS,
  type ColumnaDeCargaDeTarjetas,
} from '@/lib/carga-de-tarjetas';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { almacen } from '@/server/almacenamiento';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { LISTADO_DE_LOTES, listarLotesDeCarga } from '@/server/consultas/lotes-de-carga';
import { motivosParaElegir } from '@/server/consultas/tarjetas';
import { db } from '@/server/db';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { UNIDAD_NO_DISPONIBLE } from '@/server/servicios/carga-de-tarjetas';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Carga masiva de tarjetas (T2.3: C.2, L.5; RN-19 a RN-25): revisar el archivo sin guardar nada,
 * cargarlo completo o nada, con su lote y su archivo original, anular el lote y listar los lotes. Las
 * acciones corren con el cliente de acciones y la bitácora reales, y el almacén de disco guarda en
 * una carpeta temporal. Los archivos C-01 y C-02 son los de docs/09-datos-demo.md. El reloj queda
 * fijo el 07-12-2026 a mediodía en Chile.
 */

const T0 = new Date('2026-12-07T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const METROPOLITANA = ['/nac/r13/'];
const C01 = 'tests/datos/cargas/carga-demo-50-tarjetas.xlsx';
const C02 = 'tests/datos/cargas/carga-demo-con-errores.csv';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MARCA_UTF8 = '﻿';
const CARPETA_DEL_ALMACEN = process.env.ALMACEN_RUTA_LOCAL ?? '';
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
const CON_ERRORES = {
  tipo: 'REGLA_DE_NEGOCIO',
  mensaje:
    'El archivo tiene filas con errores. Corríjalas, revise el archivo de nuevo y vuelva a cargarlo.',
};

/** Puede registrar, cargar y cambiar el estado de las tarjetas, como «Gestión nacional». */
const OPERACION: readonly ClaveDePermiso[] = [
  'tarjetas.ver',
  'tarjetas.crear',
  'tarjetas.cargar_masivo',
  'tarjetas.cambiar_estado',
];

type Persona = { id: string; nombre: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };
type Fila = Record<ColumnaDeCargaDeTarjetas, string>;

let administracion: Persona;
let gestion: Persona;
let encargado: Persona;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await rm(CARPETA_DEL_ALMACEN, { recursive: true, force: true });
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado de prueba', 'encargado@ejemplo.cl');
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await rm(CARPETA_DEL_ALMACEN, { recursive: true, force: true });
  await desconectarDueno();
  await db.$disconnect();
});

async function persona(nombre: string, correo: string): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({ nombre, correo, clave: 'clave-de-prueba-larga' });
  return { id, nombre };
}

function contexto(
  quien: Persona,
  permisos: readonly ClaveDePermiso[],
  alcance: readonly string[] = TODO_EL_PAIS,
): ContextoDeUsuario {
  return {
    id: quien.id,
    nombre: quien.nombre,
    rol: 'Rol de prueba',
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, alcance])),
  };
}

/** Opera las tarjetas en todo el país. */
function gestor(): ContextoDeUsuario {
  return contexto(gestion, OPERACION);
}

/** Opera las tarjetas solo en el Biobío, como un encargado regional. */
function encargadoDelBiobio(): ContextoDeUsuario {
  return contexto(encargado, OPERACION, BIOBIO);
}

/** El instante `minutos` después de T0. */
function minuto(minutos: number): Date {
  return new Date(T0.getTime() + minutos * 60_000);
}

/** Las acciones ejecutadas como `usuario`, con la bitácora de la aplicación. */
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
    revisar: definirAccion(accionesDeTarjetas.revisarCargaDeTarjetas),
    cargar: definirAccion(accionesDeTarjetas.cargarTarjetas),
    anularLote: definirAccion(accionesDeTarjetas.anularLoteDeCarga),
    plantilla: definirAccion(accionesDeTarjetas.descargarPlantillaDeTarjetas),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    bloquear: definirAccion(accionesDeTarjetas.bloquearTarjeta),
    anular: definirAccion(accionesDeTarjetas.anularTarjeta),
    crearProveedor: definirAccion(adquisicion.crearProveedor),
    crearOrigen: definirAccion(adquisicion.crearOrigen),
    crearImputacion: definirAccion(adquisicion.crearImputacion),
    crearCuenta: definirAccion(adquisicion.crearCuenta),
    cambiarEstadoDeProveedor: definirAccion(adquisicion.cambiarEstadoDeProveedor),
    cambiarEstadoDeCuenta: definirAccion(adquisicion.cambiarEstadoDeCuenta),
  };
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

function rechazo(resultado: ResultadoDeAccion<unknown>) {
  if (resultado.ok) throw new Error('Se esperaba que la acción se rechazara.');
  return resultado.error;
}

function unidad(codigo: string) {
  return db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo } });
}

/** Un valor de catálogo por su código, por ejemplo el motivo «Error de registro». */
async function valor(clave: string, codigo: string): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave }, codigo },
    select: { id: true },
  });
  return fila.id;
}

/** Los valores de los archivos C-01 y C-02 (docs/09-datos-demo.md), creados por la administración. */
async function crearCatalogosDeLaDemo(): Promise<Catalogos> {
  const acciones = accionesComo(contexto(administracion, ['admin.catalogos']));
  const { id: proveedorId } = datos(
    await acciones.crearProveedor({
      rut: '76.543.210-3',
      razonSocial: 'Emisora de Tarjetas Demo SpA',
      nombreFantasia: 'Emisora Demo',
    }),
  );
  const { id: origenId } = datos(
    await acciones.crearOrigen({
      tipo: 'ORDEN_COMPRA',
      numero: 'OC-DEMO-2026-01',
      descripcion: 'Compra de tarjetas de la demostración',
      fecha: '2026-10-15',
      proveedorId,
      montoTotal: '25.000.000',
    }),
  );
  const { id: imputacionId } = datos(
    await acciones.crearImputacion({
      codigo: '24-01-008',
      subtitulo: '24',
      item: '01',
      asignacion: '008',
      denominacion: 'Programa de protección especializada',
    }),
  );
  const { id: cuentaId } = datos(
    await acciones.crearCuenta({ codigo: '5310201', nombre: 'Tarjetas de prepago' }),
  );
  return { proveedorId, origenId, imputacionId, cuentaId };
}

/** La tarjeta GC-DEMO-0001 del caso C-03, registrada en el Biobío. */
async function registrarGcDemo0001(catalogos: Catalogos): Promise<void> {
  const biobio = await unidad('R08');
  datos(
    await accionesComo(gestor()).registrarTarjeta({
      identificador: 'GC-DEMO-0001',
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      montoInicial: '50.000',
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
      fechaAdquisicion: '2026-11-02',
      fechaVencimiento: '2028-12-31',
      unidadCustodiaId: biobio.id,
    }),
  );
}

function archivoDelDisco(ruta: string): File {
  return new File([readFileSync(ruta)], basename(ruta));
}

/** Una fila del archivo con los valores de la demostración. */
const FILA_DE_LA_DEMO: Fila = {
  identificador: 'GC-PRUEBA-0001',
  rut_proveedor: '76.543.210-3',
  tipo_origen: 'Orden de compra',
  numero_origen: 'OC-DEMO-2026-01',
  monto: '50.000',
  codigo_imputacion: '24-01-008',
  codigo_cuenta: '5310201',
  fecha_adquisicion: '02-11-2026',
  fecha_vencimiento: '31-12-2028',
  codigo_unidad: 'R08',
};

/** `cantidad` filas de la demostración, con identificadores `prefijo-0001` en adelante. */
function filas(cantidad: number, prefijo: string, cambios: Partial<Fila> = {}): Partial<Fila>[] {
  return Array.from({ length: cantidad }, (_, indice) => ({
    identificador: `${prefijo}-${String(indice + 1).padStart(4, '0')}`,
    ...cambios,
  }));
}

/** CSV en UTF-8 separado por punto y coma, con los encabezados de la plantilla. */
function archivoCsv(contenido: Partial<Fila>[], nombre = 'tarjetas.csv'): File {
  const lineas = [
    COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => columna.titulo).join(';'),
    ...contenido.map((cambios) => {
      const fila = { ...FILA_DE_LA_DEMO, ...cambios };
      return COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => fila[columna.columna]).join(';');
    }),
  ];
  return new File([`${MARCA_UTF8}${lineas.join('\r\n')}\r\n`], nombre, { type: 'text/csv' });
}

/** Archivos guardados en el almacén de las pruebas. */
async function archivosDelAlmacen(): Promise<string[]> {
  try {
    const entradas = await readdir(CARPETA_DEL_ALMACEN, { recursive: true, withFileTypes: true });
    return entradas.filter((entrada) => entrada.isFile()).map((entrada) => entrada.name);
  } catch {
    return [];
  }
}

/** Tarjetas del lote, por identificador. */
function tarjetasDelLote(loteId: string) {
  return db.tarjeta.findMany({ where: { loteCargaId: loteId }, orderBy: { identificador: 'asc' } });
}

/** Eventos de la bitácora de un registro, del más antiguo al más reciente. */
function eventosDe(entidadTipo: string, entidadId: string) {
  return db.eventoAuditoria.findMany({ where: { entidadTipo, entidadId }, orderBy: { id: 'asc' } });
}

function lotes(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DE_LOTES);
}

describe('C.2 revisión del archivo', () => {
  test('C.2 L.5 RN-21 revisar el archivo C-01 muestra sus 50 filas listas para cargar y no guarda nada', async () => {
    await crearCatalogosDeLaDemo();
    const biobio = await unidad('R08');

    const revision = datos(await accionesComo(gestor()).revisar({ archivo: archivoDelDisco(C01) }));

    expect(revision).toMatchObject({ validas: 50, conErrores: 0 });
    expect(revision.filas).toHaveLength(50);
    // Las fechas y el monto vienen como fecha y número de Excel, y se muestran como en la pantalla.
    expect(revision.filas[0]).toEqual({
      fila: 2,
      identificador: 'GC-LOTE-0001',
      rutProveedor: '76.543.210-3',
      tipoOrigen: 'Orden de compra',
      numeroOrigen: 'OC-DEMO-2026-01',
      monto: '$50.000',
      codigoImputacion: '24-01-008',
      codigoCuenta: '5310201',
      fechaAdquisicion: '02-11-2026',
      fechaVencimiento: '31-12-2028',
      codigoUnidad: 'R08',
      unidad: biobio.nombre,
      errores: [],
    });
    expect(revision.filas[49]).toMatchObject({
      fila: 51,
      identificador: 'GC-LOTE-0050',
      monto: '$100.000',
      errores: [],
    });
    expect(revision.filas.filter((fila) => fila.monto === '$50.000')).toHaveLength(40);
    expect(await db.tarjeta.count()).toBe(0);
    expect(await db.loteCarga.count()).toBe(0);
    expect(await db.documento.count()).toBe(0);
    expect(await archivosDelAlmacen()).toEqual([]);
  });

  test('C.2 L.5 RN-21 RN-23 el archivo C-02 muestra sus cinco errores, cada uno en su fila y su columna, y no crea nada', async () => {
    const catalogos = await crearCatalogosDeLaDemo();
    await registrarGcDemo0001(catalogos);
    const acciones = accionesComo(gestor());

    const revision = datos(await acciones.revisar({ archivo: archivoDelDisco(C02) }));

    expect(revision).toMatchObject({ validas: 3, conErrores: 5 });
    expect(revision.filas.map((fila) => [fila.fila, fila.identificador, fila.errores])).toEqual([
      [2, 'GC-ERROR-0001', []],
      [3, 'GC-ERROR-0002', []],
      [4, 'GC-ERROR-0002', ['Identificador: se repite en el archivo: ya está en la fila 3.']],
      [5, 'GC-DEMO-0001', ['Identificador: ya existe una tarjeta con este identificador.']],
      [6, 'GC-ERROR-0005', ['RUT del proveedor: no hay un proveedor con ese RUT.']],
      [
        7,
        'GC-ERROR-0006',
        ['Monto: escriba el monto en pesos, sin decimales: por ejemplo 50000 o 50.000.'],
      ],
      [8, 'GC-ERROR-0007', ['Fecha de vencimiento: no puede ser anterior a la de adquisición.']],
      [9, 'GC-ERROR-0008', []],
    ]);

    // RN-22 Con errores no se carga nada: ni las filas sin errores, ni el lote, ni el archivo.
    expect(rechazo(await acciones.cargar({ archivo: archivoDelDisco(C02) }))).toMatchObject(
      CON_ERRORES,
    );
    expect(await db.tarjeta.count()).toBe(1);
    expect(await db.loteCarga.count()).toBe(0);
    expect(await db.documento.count()).toBe(0);
    expect(await archivosDelAlmacen()).toEqual([]);
  });

  test('C.2 RN-19 RN-20 lee un CSV separado por comas, con los encabezados sin tildes, en otro orden y con los valores escritos de otras formas', async () => {
    await crearCatalogosDeLaDemo();
    const lineas = [
      'codigo unidad,identificador,monto,rut proveedor,tipo origen,numero origen,codigo imputacion,codigo cuenta contable,fecha adquisicion,fecha vencimiento',
      'r08,gc-coma-0001,50000,76543210-3,orden de compra,oc-demo-2026-01,24-01-008,5310201,2026-11-02,',
      'R08,GC-COMA-0002,"$100.000",76.543.210-3,ORDEN_COMPRA,OC-DEMO-2026-01,24-01-008,5310201,2/11/2026,31/12/2028',
    ];
    const archivo = new File([`${lineas.join('\n')}\n`], 'comas.csv', { type: 'text/csv' });

    const revision = datos(await accionesComo(gestor()).revisar({ archivo }));

    expect(revision).toMatchObject({ validas: 2, conErrores: 0 });
    expect(revision.filas).toMatchObject([
      {
        identificador: 'GC-COMA-0001',
        rutProveedor: '76.543.210-3',
        tipoOrigen: 'Orden de compra',
        numeroOrigen: 'OC-DEMO-2026-01',
        monto: '$50.000',
        fechaAdquisicion: '02-11-2026',
        fechaVencimiento: '',
        codigoUnidad: 'R08',
      },
      {
        identificador: 'GC-COMA-0002',
        monto: '$100.000',
        fechaAdquisicion: '02-11-2026',
        fechaVencimiento: '31-12-2028',
      },
    ]);
  });

  test('C.2 C.7 rechaza completo un archivo con una columna para la clave, el PIN o el código de canje, porque el original se guarda', async () => {
    await crearCatalogosDeLaDemo();
    const acciones = accionesComo(gestor());
    const conColumna = (columna: string) => {
      const encabezados = COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((definicion) => definicion.titulo);
      const valores = COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map(
        (definicion) => FILA_DE_LA_DEMO[definicion.columna],
      );
      const lineas = [[...encabezados, columna].join(';'), [...valores, '4821'].join(';')];
      return new File([`${lineas.join('\r\n')}\r\n`], 'con-secreto.csv', { type: 'text/csv' });
    };
    const motivo =
      'Quítela y vuelva a subirlo: la plataforma nunca guarda la clave, el PIN ni el código de canje de una tarjeta.';

    for (const columna of ['PIN de la tarjeta', 'Código de canje', 'Clave', 'CONTRASEÑA']) {
      const archivo = conColumna(columna);
      const esperado = {
        tipo: 'VALIDACION',
        campos: { archivo: [`El archivo trae la columna «${columna}». ${motivo}`] },
      };
      expect(rechazo(await acciones.revisar({ archivo }))).toMatchObject(esperado);
      expect(rechazo(await acciones.cargar({ archivo }))).toMatchObject(esperado);
    }
    expect(await db.tarjeta.count()).toBe(0);
    expect(await db.loteCarga.count()).toBe(0);
    expect(await archivosDelAlmacen()).toEqual([]);
    // Otra columna que no es de la plantilla se ignora.
    const conObservacion = conColumna('Observación');
    expect(datos(await acciones.revisar({ archivo: conObservacion }))).toMatchObject({
      validas: 1,
      conErrores: 0,
    });
  });

  test('C.2 RN-25 rechaza un archivo con más filas que el máximo del parámetro', async () => {
    await crearCatalogosDeLaDemo();
    await db.parametro.update({ where: { clave: 'carga.max_filas' }, data: { valor: 3 } });

    const resultado = await accionesComo(gestor()).revisar({
      archivo: archivoCsv(filas(4, 'GC-MAXIMO')),
    });

    expect(rechazo(resultado)).toMatchObject({
      tipo: 'VALIDACION',
      campos: { archivo: ['El archivo tiene 4 filas: el máximo es 3.'] },
    });
  });

  test('C.2 rechaza los valores desactivados de los catálogos, cada uno en su columna', async () => {
    const catalogos = await crearCatalogosDeLaDemo();
    const administrar = accionesComo(contexto(administracion, ['admin.catalogos']));
    datos(
      await administrar.cambiarEstadoDeProveedor({
        id: catalogos.proveedorId,
        version: 0,
        activo: false,
      }),
    );
    datos(
      await administrar.cambiarEstadoDeCuenta({
        id: catalogos.cuentaId,
        version: 0,
        activo: false,
      }),
    );

    const revision = datos(
      await accionesComo(gestor()).revisar({ archivo: archivoCsv(filas(1, 'GC-INACTIVO')) }),
    );

    expect(revision.filas.map((fila) => fila.errores)).toEqual([
      [
        'RUT del proveedor: el proveedor está desactivado.',
        'Código de cuenta contable: la cuenta contable está desactivada.',
      ],
    ]);
  });

  test('C.2 fuera de su alcance, una unidad es igual que una inexistente y la carga se rechaza', async () => {
    await crearCatalogosDeLaDemo();
    const archivo = archivoCsv([
      { identificador: 'GC-ALCANCE-0001' },
      { identificador: 'GC-ALCANCE-0002', codigo_unidad: 'R13' },
      { identificador: 'GC-ALCANCE-0003', codigo_unidad: 'R99' },
    ]);
    const biobio = accionesComo(encargadoDelBiobio());

    const revision = datos(await biobio.revisar({ archivo }));

    expect(revision.filas.map((fila) => [fila.codigoUnidad, fila.errores])).toEqual([
      ['R08', []],
      ['R13', [UNIDAD_NO_DISPONIBLE]],
      ['R99', [UNIDAD_NO_DISPONIBLE]],
    ]);
    expect(rechazo(await biobio.cargar({ archivo }))).toMatchObject(CON_ERRORES);
    expect(await db.tarjeta.count()).toBe(0);
    // Con alcance nacional, la Región Metropolitana sí está a su alcance.
    const nacional = datos(await accionesComo(gestor()).revisar({ archivo }));
    expect(nacional.filas.map((fila) => fila.errores)).toEqual([[], [], [UNIDAD_NO_DISPONIBLE]]);
  });
});

describe('C.2 carga del archivo', () => {
  test('C.2 L.5 RN-22 RN-24 cargar el archivo C-01 crea las 50 tarjetas, su lote y su archivo original, con sus movimientos y su bitácora', async () => {
    const catalogos = await crearCatalogosDeLaDemo();
    const biobio = await unidad('R08');
    const contenido = readFileSync(C01);

    const resultado = datos(await accionesComo(gestor()).cargar({ archivo: archivoDelDisco(C01) }));

    expect(resultado.creadas).toBe(50);
    const { loteId } = resultado;
    const tarjetas = await tarjetasDelLote(loteId);
    expect(tarjetas.map((tarjeta) => tarjeta.identificador)).toEqual(
      filas(50, 'GC-LOTE').map((fila) => fila.identificador),
    );
    expect(tarjetas.filter((tarjeta) => tarjeta.montoInicial === 50_000)).toHaveLength(40);
    expect(tarjetas.filter((tarjeta) => tarjeta.montoInicial === 100_000)).toHaveLength(10);
    for (const tarjeta of tarjetas) {
      expect(tarjeta).toMatchObject({
        estado: 'DISPONIBLE',
        unidadCustodiaId: biobio.id,
        proveedorId: catalogos.proveedorId,
        origenId: catalogos.origenId,
        imputacionId: catalogos.imputacionId,
        cuentaContableId: catalogos.cuentaId,
        fechaAdquisicion: new Date('2026-11-02T00:00:00.000Z'),
        fechaVencimiento: new Date('2028-12-31T00:00:00.000Z'),
        creadoPorId: gestion.id,
      });
    }

    // RN-24 El lote nace confirmado, en la unidad de sus tarjetas.
    expect(await db.loteCarga.findUniqueOrThrow({ where: { id: loteId } })).toMatchObject({
      tipo: 'TARJETAS',
      totalFilas: 50,
      estado: 'CONFIRMADO',
      unidadId: biobio.id,
      creadoPorId: gestion.id,
      creadoEn: T0,
      version: 0,
      motivoAnulacionId: null,
      anuladoEn: null,
    });

    // RN-24 El archivo original queda guardado, con su huella, sin cambiar un byte.
    const documento = await db.documento.findFirstOrThrow({
      where: { loteCargaId: loteId },
      include: { tipoDocumental: { select: { codigo: true } } },
    });
    expect(documento).toMatchObject({
      origen: 'CARGA',
      nombreOriginal: 'carga-demo-50-tarjetas.xlsx',
      mime: XLSX,
      tamanoBytes: contenido.byteLength,
      sha256: createHash('sha256').update(contenido).digest('hex'),
      unidadId: biobio.id,
      subidoPorId: gestion.id,
      subidoEn: T0,
      tipoDocumental: { codigo: 'ARCHIVO_DE_CARGA' },
    });
    expect(documento.claveAlmacen).toMatch(/^2026\/12\/[0-9a-f-]{36}$/);
    expect(Buffer.from(await almacen().leer(documento.claveAlmacen)).equals(contenido)).toBe(true);
    expect(await archivosDelAlmacen()).toHaveLength(1);

    // C.9 Cada tarjeta empieza su historial con el registro, que apunta al lote.
    const movimientos = await db.movimientoTarjeta.findMany({
      where: { tarjeta: { loteCargaId: loteId } },
    });
    expect(movimientos).toHaveLength(50);
    for (const movimiento of movimientos) {
      expect(movimiento).toMatchObject({
        tipo: 'REGISTRO',
        estadoNuevo: 'DISPONIBLE',
        unidadDestinoId: biobio.id,
        referenciaTipo: 'LoteCarga',
        referenciaId: loteId,
        usuarioId: gestion.id,
        fecha: T0,
      });
    }

    // La bitácora tiene el evento del lote y uno por tarjeta, en la misma transacción.
    expect(await eventosDe('LoteCarga', loteId)).toMatchObject([
      {
        modulo: 'tarjetas',
        accion: 'CARGA_MASIVA',
        descripcion: 'Cargó 50 tarjetas desde el archivo carga-demo-50-tarjetas.xlsx',
        usuarioId: gestion.id,
        resultado: 'OK',
        datosDespues: {
          archivo: 'carga-demo-50-tarjetas.xlsx',
          tarjetas: 50,
          unidad: `R08 · ${biobio.nombre}`,
          sha256: documento.sha256,
          estado: 'Confirmado',
        },
      },
    ]);
    const primera = tarjetas[0];
    if (!primera) throw new Error('Falta la primera tarjeta');
    expect(await eventosDe('Tarjeta', primera.id)).toMatchObject([
      {
        accion: 'CARGA_MASIVA',
        descripcion: 'Registró la tarjeta GC-LOTE-0001 por carga masiva',
        datosDespues: {
          identificador: 'GC-LOTE-0001',
          montoInicial: 50_000,
          imputacion: '24-01-008',
          cuentaContable: '5310201',
          fechaAdquisicion: '2026-11-02',
          fechaVencimiento: '2028-12-31',
          estado: 'Disponible',
          lote: 'carga-demo-50-tarjetas.xlsx',
        },
      },
    ]);
    expect(await db.eventoAuditoria.count({ where: { accion: 'CARGA_MASIVA' } })).toBe(51);
  });

  test('C.2 RN-22 RN-23 si mientras tanto se registra una de sus tarjetas, la carga se rechaza completa', async () => {
    const catalogos = await crearCatalogosDeLaDemo();
    const acciones = accionesComo(gestor());
    const archivo = archivoCsv(filas(3, 'GC-CARRERA'));
    expect(datos(await acciones.revisar({ archivo }))).toMatchObject({ validas: 3 });

    const biobio = await unidad('R08');
    datos(
      await acciones.registrarTarjeta({
        identificador: 'GC-CARRERA-0002',
        proveedorId: catalogos.proveedorId,
        origenId: catalogos.origenId,
        montoInicial: '50.000',
        imputacionId: catalogos.imputacionId,
        cuentaContableId: catalogos.cuentaId,
        fechaAdquisicion: '2026-11-02',
        fechaVencimiento: '',
        unidadCustodiaId: biobio.id,
      }),
    );

    expect(rechazo(await acciones.cargar({ archivo }))).toMatchObject(CON_ERRORES);
    expect(await db.tarjeta.count()).toBe(1);
    expect(await db.loteCarga.count()).toBe(0);
    expect(await db.documento.count()).toBe(0);
    expect(await archivosDelAlmacen()).toEqual([]);
  });

  test('C.2 RN-24 el lote toma la unidad común más baja de sus tarjetas', async () => {
    await crearCatalogosDeLaDemo();
    const acciones = accionesComo(gestor());

    const regional = datos(await acciones.cargar({ archivo: archivoCsv(filas(2, 'GC-UNA')) }));
    const nacional = datos(
      await acciones.cargar({
        archivo: archivoCsv([
          { identificador: 'GC-DOS-0001' },
          { identificador: 'GC-DOS-0002', codigo_unidad: 'R13' },
        ]),
      }),
    );

    const lote = (id: string) =>
      db.loteCarga.findUniqueOrThrow({ where: { id }, select: { unidad: true } });
    expect((await lote(regional.loteId)).unidad.codigo).toBe('R08');
    expect((await lote(nacional.loteId)).unidad.codigo).toBe('NAC');
  });

  test('C.2 RN-25 revisa y carga 5.000 filas en menos de 30 segundos', async () => {
    await crearCatalogosDeLaDemo();
    const archivo = archivoCsv(filas(5_000, 'GC-VOLUMEN'), 'volumen.csv');
    const acciones = accionesComo(gestor());
    const inicio = performance.now();

    const revision = datos(await acciones.revisar({ archivo }));
    const { creadas } = datos(await acciones.cargar({ archivo }));

    const segundos = (performance.now() - inicio) / 1000;
    expect(revision).toMatchObject({ validas: 5_000, conErrores: 0 });
    expect(creadas).toBe(5_000);
    expect(await db.tarjeta.count()).toBe(5_000);
    expect(await db.movimientoTarjeta.count()).toBe(5_000);
    expect(segundos).toBeLessThan(30);
  }, 120_000);
});

describe('C.2 anulación del lote', () => {
  test('C.2 RN-24 anular un lote anula sus tarjetas vigentes por la máquina de estados, con su motivo, sus movimientos y su bitácora', async () => {
    await crearCatalogosDeLaDemo();
    const acciones = accionesComo(gestor());
    const { loteId } = datos(
      await acciones.cargar({ archivo: archivoCsv(filas(3, 'GC-ANULAR'), 'anular.csv') }),
    );
    const [primera, segunda, tercera] = await tarjetasDelLote(loteId);
    if (!primera || !segunda || !tercera) throw new Error('Faltan tarjetas del lote');
    const errorDeRegistro = await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO');
    const otro = await valor('MOTIVO_ANULACION', 'OTRO');

    // La segunda queda bloqueada y la tercera ya estaba anulada.
    vi.setSystemTime(minuto(1));
    datos(
      await acciones.bloquear({
        tarjetaId: segunda.id,
        version: 0,
        motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
        detalle: '',
        subestadoId: '',
      }),
    );
    datos(
      await acciones.anular({
        tarjetaId: tercera.id,
        version: 0,
        motivoId: errorDeRegistro,
        detalle: '',
        subestadoId: '',
      }),
    );

    // Con «Otro», el detalle es obligatorio, como al anular una tarjeta.
    vi.setSystemTime(minuto(2));
    expect(
      rechazo(await acciones.anularLote({ loteId, version: 0, motivoId: otro, detalle: '' })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { detalle: ['Con el motivo «Otro», escriba el detalle.'] },
    });
    const detalle = 'El emisor envió las tarjetas de otro pedido.';
    expect(
      datos(await acciones.anularLote({ loteId, version: 0, motivoId: otro, detalle })),
    ).toEqual({ id: loteId, version: 1, anuladas: 2 });

    const despues = await tarjetasDelLote(loteId);
    expect(despues.map((tarjeta) => [tarjeta.estado, tarjeta.estadoPrevio])).toEqual([
      ['ANULADA', null],
      ['ANULADA', null],
      ['ANULADA', null],
    ]);
    expect(await db.loteCarga.findUniqueOrThrow({ where: { id: loteId } })).toMatchObject({
      estado: 'ANULADO',
      motivoAnulacionId: otro,
      detalleAnulacion: detalle,
      anuladoPorId: gestion.id,
      anuladoEn: minuto(2),
      version: 1,
    });

    // Cada tarjeta anulada por el lote tiene su movimiento, que apunta al lote. La que ya estaba
    // anulada no cambia.
    const delLote = await db.movimientoTarjeta.findMany({
      where: { referenciaTipo: 'LoteCarga', referenciaId: loteId, tipo: 'CAMBIO_ESTADO' },
      orderBy: { tarjeta: { identificador: 'asc' } },
    });
    expect(delLote).toMatchObject([
      {
        tarjetaId: primera.id,
        estadoAnterior: 'DISPONIBLE',
        estadoNuevo: 'ANULADA',
        motivoId: otro,
        detalle,
        usuarioId: gestion.id,
        fecha: minuto(2),
      },
      { tarjetaId: segunda.id, estadoAnterior: 'BLOQUEADA', estadoNuevo: 'ANULADA' },
    ]);
    expect(await db.movimientoTarjeta.count({ where: { tarjetaId: tercera.id } })).toBe(2);

    expect(await eventosDe('LoteCarga', loteId)).toMatchObject([
      { accion: 'CARGA_MASIVA' },
      {
        accion: 'ANULAR_LOTE',
        descripcion: 'Anuló el lote de carga anular.csv y sus 2 tarjetas',
        datosAntes: { estado: 'Confirmado' },
        datosDespues: { estado: 'Anulado', motivo: 'Otro', detalle, tarjetasAnuladas: 2 },
      },
    ]);
    expect((await eventosDe('Tarjeta', primera.id)).at(-1)).toMatchObject({
      accion: 'ANULAR_LOTE',
      descripcion: 'Anuló la tarjeta GC-ANULAR-0001 al anular su lote de carga',
    });
    expect((await eventosDe('Tarjeta', tercera.id)).at(-1)).toMatchObject({ accion: 'ANULAR' });

    // Un lote anulado no se vuelve a anular.
    expect(
      rechazo(await acciones.anularLote({ loteId, version: 1, motivoId: otro, detalle })),
    ).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO', mensaje: 'El lote ya está anulado.' });
  });

  test('C.2 RN-24 un lote con una tarjeta que fue asignada alguna vez no se anula', async () => {
    await crearCatalogosDeLaDemo();
    const acciones = accionesComo(gestor());
    const { loteId } = datos(await acciones.cargar({ archivo: archivoCsv(filas(2, 'GC-ASIG')) }));
    const [asignada] = await tarjetasDelLote(loteId);
    if (!asignada) throw new Error('Falta la tarjeta');
    // La asignación llega con T3.2: aquí se deja su movimiento, como si la hubieran asignado y
    // después anulado la asignación (la tarjeta volvió a Disponible).
    await db.movimientoTarjeta.create({
      data: {
        tarjetaId: asignada.id,
        tipo: 'ASIGNACION',
        estadoAnterior: 'DISPONIBLE',
        estadoNuevo: 'ASIGNADA',
        usuarioId: gestion.id,
        fecha: T0,
      },
    });

    const resultado = await acciones.anularLote({
      loteId,
      version: 0,
      motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
      detalle: '',
    });

    expect(rechazo(resultado)).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta GC-ASIG-0001 ya fue asignada: el lote no se puede anular.',
    });
    expect((await tarjetasDelLote(loteId)).map((tarjeta) => tarjeta.estado)).toEqual([
      'DISPONIBLE',
      'DISPONIBLE',
    ]);
    expect(await db.loteCarga.findUniqueOrThrow({ where: { id: loteId } })).toMatchObject({
      estado: 'CONFIRMADO',
      version: 0,
    });
  });

  test('C.2 RN-24 un lote con una tarjeta en un estado desde el que no se anula se rechaza completo', async () => {
    await crearCatalogosDeLaDemo();
    const acciones = accionesComo(gestor());
    const { loteId } = datos(await acciones.cargar({ archivo: archivoCsv(filas(2, 'GC-VENC')) }));
    const [vencida] = await tarjetasDelLote(loteId);
    if (!vencida) throw new Error('Falta la tarjeta');
    // La vence la tarea diaria (RN-07); aquí se deja en Vencida escribiendo en la base.
    await db.tarjeta.update({ where: { id: vencida.id }, data: { estado: 'VENCIDA' } });

    const resultado = await acciones.anularLote({
      loteId,
      version: 0,
      motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
      detalle: '',
    });

    const error = rechazo(resultado);
    expect(error.tipo).toBe('REGLA_DE_NEGOCIO');
    expect(error.mensaje).toMatch(/^El lote no se puede anular\. Tarjeta GC-VENC-0001: /);
    expect((await tarjetasDelLote(loteId)).map((tarjeta) => tarjeta.estado)).toEqual([
      'VENCIDA',
      'DISPONIBLE',
    ]);
  });

  test('C.2 RN-24 anular un lote con una versión vieja se rechaza y no anula ninguna tarjeta', async () => {
    await crearCatalogosDeLaDemo();
    const acciones = accionesComo(gestor());
    const { loteId } = datos(
      await acciones.cargar({ archivo: archivoCsv(filas(2, 'GC-VERSION')) }),
    );

    const resultado = await acciones.anularLote({
      loteId,
      version: 3,
      motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
      detalle: '',
    });

    expect(rechazo(resultado)).toMatchObject(CONFLICTO);
    expect((await tarjetasDelLote(loteId)).map((tarjeta) => tarjeta.estado)).toEqual([
      'DISPONIBLE',
      'DISPONIBLE',
    ]);
  });

  test('C.2 RN-24 anular un lote exige cambiar el estado de cada una de sus tarjetas, en su unidad', async () => {
    await crearCatalogosDeLaDemo();
    const { loteId } = datos(
      await accionesComo(gestor()).cargar({
        archivo: archivoCsv([
          { identificador: 'GC-ESTADO-0001' },
          { identificador: 'GC-ESTADO-0002', codigo_unidad: 'R13' },
        ]),
      }),
    );
    const motivoId = await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO');
    const pedido = { loteId, version: 0, motivoId, detalle: '' };

    // Sin el permiso para cambiar el estado de las tarjetas, «sin permiso».
    const sinCambiarEstado = contexto(encargado, ['tarjetas.ver', 'tarjetas.cargar_masivo']);
    expect(rechazo(await accionesComo(sinCambiarEstado).anularLote(pedido))).toMatchObject(
      SIN_PERMISO,
    );
    // Con ese permiso solo en el Biobío, la tarjeta de la Región Metropolitana impide anular el lote.
    const soloEnElBiobio: ContextoDeUsuario = {
      ...contexto(encargado, OPERACION),
      alcances: new Map([
        ['tarjetas.ver', TODO_EL_PAIS],
        ['tarjetas.cargar_masivo', TODO_EL_PAIS],
        ['tarjetas.cambiar_estado', BIOBIO],
      ]),
    };
    expect(rechazo(await accionesComo(soloEnElBiobio).anularLote(pedido))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'El lote no se puede anular: la tarjeta GC-ESTADO-0002 está en una unidad fuera de su alcance.',
    });
    expect((await tarjetasDelLote(loteId)).map((tarjeta) => tarjeta.estado)).toEqual([
      'DISPONIBLE',
      'DISPONIBLE',
    ]);
  });
});

describe('C.2 permisos, alcance y listado de lotes', () => {
  test('C.2 sin el permiso de carga masiva no revisa, no carga, no anula un lote ni descarga la plantilla', async () => {
    await crearCatalogosDeLaDemo();
    const { loteId } = datos(
      await accionesComo(gestor()).cargar({ archivo: archivoCsv(filas(1, 'GC-PERMISO')) }),
    );
    const sinCarga = accionesComo(
      contexto(encargado, ['tarjetas.ver', 'tarjetas.crear', 'tarjetas.cambiar_estado']),
    );
    const archivo = archivoCsv(filas(1, 'GC-SIN-PERMISO'));

    expect(rechazo(await sinCarga.revisar({ archivo }))).toMatchObject(SIN_PERMISO);
    expect(rechazo(await sinCarga.cargar({ archivo }))).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(
        await sinCarga.anularLote({
          loteId,
          version: 0,
          motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
          detalle: '',
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(rechazo(await sinCarga.plantilla({}))).toMatchObject(SIN_PERMISO);
    expect(await db.tarjeta.count()).toBe(1);
    expect(await db.loteCarga.findUniqueOrThrow({ where: { id: loteId } })).toMatchObject({
      estado: 'CONFIRMADO',
    });
    expect(await listarLotesDeCarga(contexto(encargado, ['tarjetas.ver']), lotes())).toEqual({
      filas: [],
      total: 0,
    });
    await expect(
      motivosParaElegir(
        contexto(encargado, ['tarjetas.ver']),
        'tarjetas.cargar_masivo',
        'MOTIVO_ANULACION',
      ),
    ).rejects.toThrow(ErrorSinPermiso);
  });

  test('C.2 RN-19 con el permiso, la descarga de la plantilla queda en la bitácora', async () => {
    datos(await accionesComo(gestor()).plantilla({}));

    expect(
      await db.eventoAuditoria.findMany({ where: { accion: 'DESCARGAR_PLANTILLA' } }),
    ).toMatchObject([
      {
        modulo: 'tarjetas',
        descripcion: 'Descargó la plantilla de carga masiva de tarjetas',
        usuarioId: gestion.id,
        resultado: 'OK',
      },
    ]);
  });

  test('C.2 fuera de su alcance un lote no existe: no aparece en el listado ni se anula', async () => {
    await crearCatalogosDeLaDemo();
    const { loteId } = datos(
      await accionesComo(gestor()).cargar({
        archivo: archivoCsv(filas(2, 'GC-AJENO'), 'biobio.csv'),
      }),
    );
    const metropolitana = contexto(encargado, OPERACION, METROPOLITANA);

    const resultado = await accionesComo(metropolitana).anularLote({
      loteId,
      version: 0,
      motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
      detalle: '',
    });

    expect(rechazo(resultado)).toMatchObject(NO_ENCONTRADO);
    expect(await listarLotesDeCarga(metropolitana, lotes())).toEqual({ filas: [], total: 0 });
    expect((await tarjetasDelLote(loteId)).map((tarjeta) => tarjeta.estado)).toEqual([
      'DISPONIBLE',
      'DISPONIBLE',
    ]);
    // El encargado del Biobío sí lo ve y lo puede anular.
    expect(await listarLotesDeCarga(encargadoDelBiobio(), lotes())).toMatchObject({
      total: 1,
      filas: [{ id: loteId, archivo: 'biobio.csv', tarjetas: 2, puedeAnular: true }],
    });
  });

  test('C.2 L.5 el listado de lotes muestra el más reciente primero, busca por archivo y filtra por estado', async () => {
    await crearCatalogosDeLaDemo();
    const acciones = accionesComo(gestor());
    const biobio = await unidad('R08');
    const primero = datos(
      await acciones.cargar({ archivo: archivoCsv(filas(2, 'GC-PRIMERO'), 'primero.csv') }),
    );
    vi.setSystemTime(minuto(1));
    const segundo = datos(
      await acciones.cargar({ archivo: archivoCsv(filas(3, 'GC-SEGUNDO'), 'segundo.csv') }),
    );
    vi.setSystemTime(minuto(2));
    datos(
      await acciones.anularLote({
        loteId: primero.loteId,
        version: 0,
        motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
        detalle: '',
      }),
    );

    expect(await listarLotesDeCarga(gestor(), lotes())).toEqual({
      total: 2,
      filas: [
        {
          id: segundo.loteId,
          version: 0,
          fecha: minuto(1),
          archivo: 'segundo.csv',
          unidad: `R08 · ${biobio.nombre}`,
          tarjetas: 3,
          cargadoPor: gestion.nombre,
          estado: 'CONFIRMADO',
          anulacion: null,
          puedeAnular: true,
        },
        {
          id: primero.loteId,
          version: 1,
          fecha: T0,
          archivo: 'primero.csv',
          unidad: `R08 · ${biobio.nombre}`,
          tarjetas: 2,
          cargadoPor: gestion.nombre,
          estado: 'ANULADO',
          anulacion: {
            motivo: 'Error de registro',
            detalle: null,
            fecha: minuto(2),
            por: gestion.nombre,
          },
          puedeAnular: false,
        },
      ],
    });
    const ids = async (busqueda: ParametrosDeBusqueda) =>
      (await listarLotesDeCarga(gestor(), lotes(busqueda))).filas.map((fila) => fila.id);
    expect(await ids({ q: 'SEGUN' })).toEqual([segundo.loteId]);
    expect(await ids({ estado: 'anulados' })).toEqual([primero.loteId]);
    expect(await ids({ estado: 'confirmados' })).toEqual([segundo.loteId]);
    expect(await ids({ orden: 'fecha', dir: 'asc' })).toEqual([primero.loteId, segundo.loteId]);
    // Sin el permiso para cambiar el estado de las tarjetas, no se le ofrece anular el lote.
    const soloCarga = contexto(gestion, ['tarjetas.ver', 'tarjetas.cargar_masivo']);
    expect(
      (await listarLotesDeCarga(soloCarga, lotes())).filas.map((fila) => fila.puedeAnular),
    ).toEqual([false, false]);
    // Los motivos del diálogo son los de anulación, y «Otro» exige el detalle.
    expect(await motivosParaElegir(gestor(), 'tarjetas.cargar_masivo', 'MOTIVO_ANULACION')).toEqual(
      [
        { valor: expect.any(String), etiqueta: 'Error de registro', exigeDetalle: false },
        { valor: expect.any(String), etiqueta: 'Tarjeta defectuosa', exigeDetalle: false },
        { valor: expect.any(String), etiqueta: 'Otro', exigeDetalle: true },
      ],
    );
  });
});
