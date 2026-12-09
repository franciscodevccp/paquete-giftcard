import { readSheet } from 'read-excel-file/node';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { REGIONES } from '@/lib/regiones';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeReportes } from '@/server/acciones/definiciones/reportes';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { LISTADO_DE_ASIGNACIONES, listarAsignaciones } from '@/server/consultas/asignaciones';
import { LISTADO_DE_TARJETAS, listarTarjetas } from '@/server/consultas/listado-de-tarjetas';
import { consultarReporte, opcionesDeReporte } from '@/server/consultas/reportes';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import { archivoDelReporte } from '@/server/exportaciones/reportes';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { buscarReporte, REPORTES } from '@/server/reportes/catalogo';
import type { FilaDeReporte, Reporte } from '@/server/reportes/definicion';
import { leerParametrosDeReporte } from '@/server/reportes/parametros';
import { REPORTE_DE_TARJETAS_ADQUIRIDAS } from '@/server/reportes/tarjetas-adquiridas';
import { REPORTE_DE_TARJETAS_ASIGNADAS } from '@/server/reportes/tarjetas-asignadas';
import { REPORTE_DE_TARJETAS_DISPONIBLES } from '@/server/reportes/tarjetas-disponibles';
import { motivoParaNoExportarReporte } from '@/server/servicios/exportacion-de-reportes';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { anularAsignacionDePrueba, asignarDePrueba } from './utilidades/asignaciones';
import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Reportes de tarjetas (T9.2: H.1, H.2, H.3; RN-125, RN-126, RN-129): cada uno compara sus filas y
 * sus totales con un cálculo independiente sobre la base y con el listado equivalente, respeta el
 * alcance de `reportes.ver` y responde en menos de 5 segundos con 32.500 tarjetas. Cada uno se exporta
 * a Excel y a PDF con las mismas filas y totales (T9.3: H.12, H.13; RN-127, RN-128). Las tarjetas se
 * cargan directo en la base; las asignaciones, la entrega y la anulación pasan por los servicios. El
 * reloj queda fijo el 07-12-2026 a mediodía en Chile, salvo al asignar.
 */

const T0 = new Date('2026-12-07T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const SURCARD = 'SurCard · 76.123.456-0';
const NORTE = 'Regalos del Norte Limitada · 77.654.321-7';
const ORDEN_DE_COMPRA = 'Orden de compra 4512-118-SE26';
const CONVENIO = 'Convenio CONV-2026-07';

type Persona = { id: string; nombre: string };
type Ids = Record<string, string>;

let administracion: Persona;
let gestion: Persona;
let entregadora: Persona;
let proveedores: { sur: string; norte: string };
let origenes: { orden: string; convenio: string };
let catalogos: { imputacionId: string; cuentaContableId: string };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  entregadora = await persona('Encargada de entregas', 'entregas@ejemplo.cl');
  await crearCatalogos();
  await crearResidencia('RF-041');
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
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

/** Ve los reportes, las tarjetas y las asignaciones de todo el país. */
function nacional(): ContextoDeUsuario {
  return contexto(gestion, ['reportes.ver', 'tarjetas.ver', 'asignaciones.ver']);
}

/** Ve los reportes solo del Biobío. */
function delBiobio(): ContextoDeUsuario {
  return contexto(gestion, ['reportes.ver'], BIOBIO);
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
  return {
    crearUnidad: definirAccion(accionesDeUnidades.crearUnidad),
    crearProveedor: definirAccion(accionesDeCatalogosDeAdquisicion.crearProveedor),
    crearOrigen: definirAccion(accionesDeCatalogosDeAdquisicion.crearOrigen),
    crearImputacion: definirAccion(accionesDeCatalogosDeAdquisicion.crearImputacion),
    crearCuenta: definirAccion(accionesDeCatalogosDeAdquisicion.crearCuenta),
    registrarEntrega: definirAccion(accionesDeAsignaciones.registrarEntrega),
    exportarReporte: definirAccion(accionesDeReportes.exportarReporte),
    exportarTarjetas: definirAccion(accionesDeTarjetas.exportarTarjetas),
  };
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

async function crearCatalogos(): Promise<void> {
  const acciones = accionesComo(contexto(administracion, ['admin.catalogos']));
  const sur = datos(
    await acciones.crearProveedor({
      rut: '76.123.456-0',
      razonSocial: 'Tarjetas del Sur SpA',
      nombreFantasia: 'SurCard',
    }),
  ).id;
  const norte = datos(
    await acciones.crearProveedor({
      rut: '77.654.321-7',
      razonSocial: 'Regalos del Norte Limitada',
      nombreFantasia: '',
    }),
  ).id;
  proveedores = { sur, norte };
  const orden = datos(
    await acciones.crearOrigen({
      tipo: 'ORDEN_COMPRA',
      numero: '4512-118-SE26',
      descripcion: 'Compra de tarjetas para el segundo semestre',
      fecha: '2026-09-01',
      proveedorId: sur,
      montoTotal: '15.000.000',
    }),
  ).id;
  const convenio = datos(
    await acciones.crearOrigen({
      tipo: 'CONVENIO',
      numero: 'CONV-2026-07',
      descripcion: 'Convenio de suministro de tarjetas',
      fecha: '2026-09-15',
      proveedorId: norte,
      montoTotal: '',
    }),
  ).id;
  origenes = { orden, convenio };
  const { id: imputacionId } = datos(
    await acciones.crearImputacion({
      codigo: '24.01.004',
      subtitulo: '24',
      item: '01',
      asignacion: '004',
      denominacion: 'Programa de apoyo a residencias',
    }),
  );
  const { id: cuentaContableId } = datos(
    await acciones.crearCuenta({ codigo: '5310101', nombre: 'Gastos en bienes de consumo' }),
  );
  catalogos = { imputacionId, cuentaContableId };
}

async function crearResidencia(codigo: string): Promise<string> {
  const r08 = await unidad('R08');
  return datos(
    await accionesComo(contexto(administracion, ['admin.unidades'])).crearUnidad({
      tipo: 'RESIDENCIA_FAMILIAR',
      codigo,
      nombre: `Residencia Familiar ${codigo}`,
      padreId: r08.id,
    }),
  ).id;
}

function unidad(codigo: string) {
  return db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo } });
}

type TarjetaNueva = {
  identificador: string;
  unidad: string;
  proveedor: 'sur' | 'norte';
  monto: number;
  adquisicion: string;
  vencimiento: string;
  estado?: 'DISPONIBLE' | 'BLOQUEADA' | 'VENCIDA';
};

/** Las tarjetas de la mayoría de las pruebas: el Biobío con una residencia, la RM y la Nacional. */
const TARJETAS: TarjetaNueva[] = [
  {
    identificador: 'GC-A1',
    unidad: 'R08',
    proveedor: 'sur',
    monto: 10_000,
    adquisicion: '2026-11-01',
    vencimiento: '2027-06-30',
  },
  {
    identificador: 'GC-A2',
    unidad: 'R08',
    proveedor: 'sur',
    monto: 20_000,
    adquisicion: '2026-11-15',
    vencimiento: '2027-03-31',
  },
  {
    identificador: 'GC-A3',
    unidad: 'RF-041',
    proveedor: 'sur',
    monto: 30_000,
    adquisicion: '2026-11-20',
    vencimiento: '2028-01-31',
  },
  {
    identificador: 'GC-A4',
    unidad: 'RF-041',
    proveedor: 'norte',
    monto: 40_000,
    adquisicion: '2026-10-05',
    vencimiento: '2027-12-31',
  },
  {
    identificador: 'GC-A5',
    unidad: 'RF-041',
    proveedor: 'norte',
    monto: 50_000,
    adquisicion: '2026-10-05',
    vencimiento: '2027-12-31',
  },
  {
    identificador: 'GC-A6',
    unidad: 'R13',
    proveedor: 'sur',
    monto: 60_000,
    adquisicion: '2026-11-30',
    vencimiento: '2027-12-31',
  },
  {
    identificador: 'GC-A7',
    unidad: 'R13',
    proveedor: 'norte',
    monto: 70_000,
    adquisicion: '2026-12-01',
    vencimiento: '2027-12-31',
    estado: 'BLOQUEADA',
  },
  {
    identificador: 'GC-A8',
    unidad: 'NAC',
    proveedor: 'sur',
    monto: 80_000,
    adquisicion: '2026-09-10',
    vencimiento: '2026-11-30',
    estado: 'VENCIDA',
  },
];

/** Carga las tarjetas directo en la base. Devuelve sus ids por identificador. */
async function crearTarjetas(tarjetas: readonly TarjetaNueva[]): Promise<Ids> {
  const unidades = new Map(
    (await db.unidadOrganizacional.findMany({ select: { id: true, codigo: true } })).map((fila) => [
      fila.codigo,
      fila.id,
    ]),
  );
  const creadas = await db.tarjeta.createManyAndReturn({
    data: tarjetas.map((tarjeta) => ({
      identificador: tarjeta.identificador,
      proveedorId: proveedores[tarjeta.proveedor],
      origenId: tarjeta.proveedor === 'sur' ? origenes.orden : origenes.convenio,
      ...catalogos,
      montoInicial: tarjeta.monto,
      fechaAdquisicion: new Date(`${tarjeta.adquisicion}T00:00:00Z`),
      fechaVencimiento: new Date(`${tarjeta.vencimiento}T00:00:00Z`),
      estado: tarjeta.estado ?? 'DISPONIBLE',
      ...(tarjeta.estado === 'BLOQUEADA' ? { estadoPrevio: 'DISPONIBLE' as const } : {}),
      unidadCustodiaId: unidades.get(tarjeta.unidad) ?? '',
      creadoPorId: administracion.id,
    })),
    select: { id: true, identificador: true },
  });
  return Object.fromEntries(creadas.map((tarjeta) => [tarjeta.identificador, tarjeta.id]));
}

/**
 * Las asignaciones de las pruebas, con el servicio real: la 1 (A4 y A5, en la residencia) el 30-11
 * a las 23:30 de Chile, entregada el 02-12; la 2 (A6, en la RM) el 01-12 a las 00:30, sin entregar;
 * y la 3 (A1, en el Biobío), anulada: A1 vuelve a estar Disponible.
 */
async function asignar(ids: Ids): Promise<{ primera: string; segunda: string }> {
  const tarjeta = (identificador: string) => ids[identificador] ?? '';
  vi.setSystemTime(new Date('2026-12-01T02:30:00.000Z'));
  const primera = await asignarDePrueba(gestion, [tarjeta('GC-A4'), tarjeta('GC-A5')]);
  vi.setSystemTime(new Date('2026-12-01T03:30:00.000Z'));
  const segunda = await asignarDePrueba(gestion, [tarjeta('GC-A6')]);
  vi.setSystemTime(new Date('2026-12-03T15:00:00.000Z'));
  const tercera = await asignarDePrueba(gestion, [tarjeta('GC-A1')]);
  await anularAsignacionDePrueba(gestion, tercera);
  vi.setSystemTime(T0);
  datos(
    await accionesComo(
      contexto(administracion, ['asignaciones.registrar_entrega']),
    ).registrarEntrega({
      asignacionId: primera.id,
      version: primera.version,
      fechaEntrega: '2026-12-02',
      entregadoPorId: entregadora.id,
    }),
  );
  return { primera: primera.id, segunda: segunda.id };
}

/** El reporte con los parámetros de la URL, como lo pide la pantalla. */
async function calcular(
  reporte: Reporte,
  usuario: ContextoDeUsuario = nacional(),
  busqueda: ParametrosDeBusqueda = {},
) {
  const { resultado } = await consultarReporte(
    usuario,
    reporte,
    leerParametrosDeReporte(busqueda, reporte),
  );
  return resultado;
}

/** Las celdas de las filas, para compararlas completas. */
function celdas(filas: readonly FilaDeReporte[]) {
  return filas.map((fila) => fila.celdas);
}

describe('RN-124 catálogo de reportes', () => {
  test('RN-124 los reportes tienen el nombre exacto de las bases y la dirección de docs/06', () => {
    expect(REPORTES.map((reporte) => [reporte.clave, reporte.titulo, reporte.requisitos])).toEqual([
      ['tarjetas-adquiridas', 'Reporte de tarjetas adquiridas', ['H.1']],
      ['tarjetas-disponibles', 'Reporte de tarjetas disponibles', ['H.2']],
      ['tarjetas-asignadas', 'Reporte de tarjetas asignadas', ['H.3']],
    ]);
    expect(buscarReporte('tarjetas-adquiridas')).toBe(REPORTE_DE_TARJETAS_ADQUIRIDAS);
    expect(buscarReporte('no-existe')).toBe(null);
  });
});

describe('H.1 reporte de tarjetas adquiridas', () => {
  test('H.1 RN-129 suma por proveedor y orden de compra las mismas tarjetas que un cálculo independiente y que el listado', async () => {
    const ids = await crearTarjetas(TARJETAS);
    await asignar(ids);

    const resultado = await calcular(REPORTE_DE_TARJETAS_ADQUIRIDAS);
    expect(celdas(resultado.filas)).toEqual([
      { proveedor: NORTE, origen: CONVENIO, cantidad: 3, monto: 160_000 },
      { proveedor: SURCARD, origen: ORDEN_DE_COMPRA, cantidad: 5, monto: 200_000 },
    ]);
    expect(resultado.total).toBe(2);

    // Cálculo independiente: todas las tarjetas registradas, en cualquier estado.
    const todas = await db.tarjeta.findMany({ select: { montoInicial: true } });
    expect(resultado.totales).toEqual({
      cantidad: todas.length,
      monto: todas.reduce((suma, tarjeta) => suma + tarjeta.montoInicial, 0),
    });

    // El listado de tarjetas con el mismo proveedor y la misma orden de compra.
    const listado = await listarTarjetas(
      nacional(),
      leerParametrosDeListado(
        { proveedor: proveedores.sur, origen: '4512-118-SE26' },
        LISTADO_DE_TARJETAS,
      ),
    );
    expect(listado.total).toBe(5);
    expect(listado.filas.reduce((suma, fila) => suma + fila.montoInicial, 0)).toBe(200_000);
  });

  test('H.1 filtra por la fecha de adquisición, el proveedor y el tipo de origen', async () => {
    await crearTarjetas(TARJETAS);

    const noviembre = await calcular(REPORTE_DE_TARJETAS_ADQUIRIDAS, nacional(), {
      desde: '2026-11-01',
      hasta: '2026-11-30',
    });
    expect(celdas(noviembre.filas)).toEqual([
      { proveedor: SURCARD, origen: ORDEN_DE_COMPRA, cantidad: 4, monto: 120_000 },
    ]);

    const delNorte = await calcular(REPORTE_DE_TARJETAS_ADQUIRIDAS, nacional(), {
      proveedor: proveedores.norte,
    });
    expect(celdas(delNorte.filas)).toEqual([
      { proveedor: NORTE, origen: CONVENIO, cantidad: 3, monto: 160_000 },
    ]);
    const convenios = await calcular(REPORTE_DE_TARJETAS_ADQUIRIDAS, nacional(), {
      tipoDeOrigen: 'CONVENIO',
    });
    expect(convenios.totales).toEqual({ cantidad: 3, monto: 160_000 });
    const proyectos = await calcular(REPORTE_DE_TARJETAS_ADQUIRIDAS, nacional(), {
      tipoDeOrigen: 'PROYECTO',
    });
    expect(proyectos).toEqual({ filas: [], total: 0, totales: { cantidad: 0, monto: 0 } });

    const opciones = await opcionesDeReporte(nacional(), REPORTE_DE_TARJETAS_ADQUIRIDAS);
    expect(opciones.propias).toEqual({
      proveedor: [
        { valor: proveedores.norte, etiqueta: NORTE },
        { valor: proveedores.sur, etiqueta: SURCARD },
      ],
      tipoDeOrigen: [
        { valor: 'ORDEN_COMPRA', etiqueta: 'Orden de compra' },
        { valor: 'CONVENIO', etiqueta: 'Convenio' },
        { valor: 'PROYECTO', etiqueta: 'Proyecto' },
      ],
    });
  });
});

describe('H.2 reporte de tarjetas disponibles', () => {
  test('H.2 RN-129 cuenta por unidad que custodia las tarjetas Disponibles de hoy, igual que el listado con el estado Disponible', async () => {
    const ids = await crearTarjetas(TARJETAS);
    await asignar(ids);
    const r08 = await unidad('R08');
    const rf041 = await unidad('RF-041');

    const resultado = await calcular(REPORTE_DE_TARJETAS_DISPONIBLES);
    expect(celdas(resultado.filas)).toEqual([
      {
        unidad: 'R08 · Dirección Regional del Biobío',
        region: 'Biobío',
        cantidad: 2,
        monto: 30_000,
        vencimiento: new Date('2027-03-31T00:00:00Z'),
      },
      {
        unidad: 'RF-041 · Residencia Familiar RF-041',
        region: 'Biobío',
        cantidad: 1,
        monto: 30_000,
        vencimiento: new Date('2028-01-31T00:00:00Z'),
      },
    ]);
    expect(resultado.filas[0]?.enlaces).toEqual({
      unidad: `/tarjetas?estado=DISPONIBLE&unidad=${r08.id}`,
    });

    // Cálculo independiente: las tarjetas en estado Disponible.
    const disponibles = await db.tarjeta.findMany({
      where: { estado: 'DISPONIBLE' },
      select: { montoInicial: true },
    });
    expect(resultado.totales).toEqual({
      cantidad: disponibles.length,
      monto: disponibles.reduce((suma, tarjeta) => suma + tarjeta.montoInicial, 0),
    });

    // El listado de tarjetas con el estado Disponible y la misma unidad.
    for (const [id, esperadas] of [
      [r08.id, 2],
      [rf041.id, 1],
    ] as const) {
      const listado = await listarTarjetas(
        nacional(),
        leerParametrosDeListado({ estado: 'DISPONIBLE', unidad: id }, LISTADO_DE_TARJETAS),
      );
      expect(listado.total).toBe(esperadas);
    }
  });

  test('H.2 el período se aplica a la fecha de adquisición, y el enlace al listado lo conserva', async () => {
    await crearTarjetas(TARJETAS);
    const r08 = await unidad('R08');

    const resultado = await calcular(REPORTE_DE_TARJETAS_DISPONIBLES, nacional(), {
      desde: '2026-11-10',
      hasta: '2026-11-30',
    });
    expect(
      resultado.filas.map((fila) => [fila.celdas.unidad, fila.celdas.cantidad, fila.celdas.monto]),
    ).toEqual([
      ['R08 · Dirección Regional del Biobío', 1, 20_000],
      ['R13 · Dirección Regional Metropolitana', 1, 60_000],
      ['RF-041 · Residencia Familiar RF-041', 1, 30_000],
    ]);
    expect(resultado.filas[0]?.enlaces.unidad).toBe(
      `/tarjetas?estado=DISPONIBLE&unidad=${r08.id}&desde=2026-11-10&hasta=2026-11-30`,
    );
  });
});

describe('H.3 reporte de tarjetas asignadas', () => {
  test('H.3 RN-129 trae las tarjetas de las asignaciones vigentes con su responsable, su centro y su fecha de entrega', async () => {
    const ids = await crearTarjetas(TARJETAS);
    const { primera, segunda } = await asignar(ids);

    const resultado = await calcular(REPORTE_DE_TARJETAS_ASIGNADAS);
    expect(
      celdas(resultado.filas).map((fila) => ({
        ...fila,
        estado: (fila.estado as { etiqueta: string }).etiqueta,
      })),
    ).toEqual([
      {
        identificador: 'GC-A6',
        folio: 'ASG-2026-000002',
        fecha: new Date('2026-12-01T03:30:00.000Z'),
        responsable: 'Gestión nacional de prueba',
        centro: 'CR-PRUEBA-R13 · Centro de prueba de R13',
        estado: 'Emitida',
        entrega: null,
        monto: 60_000,
      },
      {
        identificador: 'GC-A4',
        folio: 'ASG-2026-000001',
        fecha: new Date('2026-12-01T02:30:00.000Z'),
        responsable: 'Gestión nacional de prueba',
        centro: 'CR-PRUEBA-RF-041 · Centro de prueba de RF-041',
        estado: 'Entregada',
        entrega: new Date('2026-12-02T00:00:00.000Z'),
        monto: 40_000,
      },
      {
        identificador: 'GC-A5',
        folio: 'ASG-2026-000001',
        fecha: new Date('2026-12-01T02:30:00.000Z'),
        responsable: 'Gestión nacional de prueba',
        centro: 'CR-PRUEBA-RF-041 · Centro de prueba de RF-041',
        estado: 'Entregada',
        entrega: new Date('2026-12-02T00:00:00.000Z'),
        monto: 50_000,
      },
    ]);
    expect(resultado.filas[0]?.enlaces).toEqual({
      identificador: `/tarjetas/${ids['GC-A6']}`,
      folio: `/asignaciones/${segunda}`,
    });
    expect(resultado.filas[1]?.enlaces.folio).toBe(`/asignaciones/${primera}`);

    // Cálculo independiente: las tarjetas vigentes de las asignaciones que no se anularon.
    const vigentes = await db.asignacionTarjeta.findMany({
      where: { activa: true, asignacion: { estado: { not: 'ANULADA' } } },
      select: { monto: true },
    });
    expect(resultado.total).toBe(vigentes.length);
    expect(resultado.totales).toEqual({
      monto: vigentes.reduce((suma, fila) => suma + fila.monto, 0),
    });

    // El listado de asignaciones, sin la anulada: los mismos montos.
    const listado = await listarAsignaciones(
      nacional(),
      leerParametrosDeListado({}, LISTADO_DE_ASIGNACIONES),
    );
    const noAnuladas = listado.filas.filter((fila) => fila.estado.etiqueta !== 'Anulada');
    expect(noAnuladas.reduce((suma, fila) => suma + fila.montoTotal, 0)).toBe(150_000);
    expect(noAnuladas.reduce((suma, fila) => suma + fila.tarjetas, 0)).toBe(3);
  });

  test('H.3 filtra por la fecha de asignación en días de Chile, el estado y el centro, y ordena por columna', async () => {
    const ids = await crearTarjetas(TARJETAS);
    await asignar(ids);
    const identificadores = (resultado: Awaited<ReturnType<typeof calcular>>) =>
      resultado.filas.map((fila) => fila.celdas.identificador);

    // La 1 se registró el 30-11 a las 23:30 de Chile, aunque en UTC ya era el 01-12.
    expect(
      identificadores(
        await calcular(REPORTE_DE_TARJETAS_ASIGNADAS, nacional(), {
          desde: '2026-11-30',
          hasta: '2026-11-30',
        }),
      ),
    ).toEqual(['GC-A4', 'GC-A5']);
    expect(
      identificadores(
        await calcular(REPORTE_DE_TARJETAS_ASIGNADAS, nacional(), {
          desde: '2026-12-01',
          hasta: '2026-12-01',
        }),
      ),
    ).toEqual(['GC-A6']);

    const entregadas = await calcular(REPORTE_DE_TARJETAS_ASIGNADAS, nacional(), {
      estado: 'ENTREGADA',
    });
    expect(identificadores(entregadas)).toEqual(['GC-A4', 'GC-A5']);
    expect(entregadas.totales).toEqual({ monto: 90_000 });
    // La anulada no es un estado que se pueda elegir.
    expect(
      (await calcular(REPORTE_DE_TARJETAS_ASIGNADAS, nacional(), { estado: 'ANULADA' })).total,
    ).toBe(3);

    const centro = await db.centroResponsabilidad.findUniqueOrThrow({
      where: { codigo: 'CR-PRUEBA-R13' },
    });
    expect(
      identificadores(
        await calcular(REPORTE_DE_TARJETAS_ASIGNADAS, nacional(), { centro: centro.id }),
      ),
    ).toEqual(['GC-A6']);

    expect(
      identificadores(
        await calcular(REPORTE_DE_TARJETAS_ASIGNADAS, nacional(), { orden: 'monto', dir: 'desc' }),
      ),
    ).toEqual(['GC-A6', 'GC-A5', 'GC-A4']);
    // Las que no se entregaron van al final, en los dos sentidos.
    expect(
      identificadores(
        await calcular(REPORTE_DE_TARJETAS_ASIGNADAS, nacional(), {
          orden: 'entrega',
          dir: 'asc',
        }),
      ),
    ).toEqual(['GC-A4', 'GC-A5', 'GC-A6']);

    const opciones = await opcionesDeReporte(nacional(), REPORTE_DE_TARJETAS_ASIGNADAS);
    expect(opciones.propias.estado).toEqual([
      { valor: 'EMITIDA', etiqueta: 'Emitida' },
      { valor: 'ENTREGADA', etiqueta: 'Entregada' },
      { valor: 'RECIBIDA', etiqueta: 'Recibida' },
    ]);
    expect(opciones.propias.centro?.map((opcion) => opcion.etiqueta)).toEqual([
      'CR-PRUEBA-R08 · Centro de prueba de R08',
      'CR-PRUEBA-R13 · Centro de prueba de R13',
      'CR-PRUEBA-RF-041 · Centro de prueba de RF-041',
    ]);
  });
});

describe('RN-125 alcance de los reportes de tarjetas', () => {
  test('RN-125 con alcance en el Biobío, cada reporte cuenta solo el Biobío y sus residencias', async () => {
    const ids = await crearTarjetas(TARJETAS);
    await asignar(ids);

    const adquiridas = await calcular(REPORTE_DE_TARJETAS_ADQUIRIDAS, delBiobio());
    expect(celdas(adquiridas.filas)).toEqual([
      { proveedor: NORTE, origen: CONVENIO, cantidad: 2, monto: 90_000 },
      { proveedor: SURCARD, origen: ORDEN_DE_COMPRA, cantidad: 3, monto: 60_000 },
    ]);
    expect((await calcular(REPORTE_DE_TARJETAS_DISPONIBLES, delBiobio())).totales).toEqual({
      cantidad: 3,
      monto: 60_000,
    });
    const asignadas = await calcular(REPORTE_DE_TARJETAS_ASIGNADAS, delBiobio());
    expect(asignadas.filas.map((fila) => fila.celdas.identificador)).toEqual(['GC-A4', 'GC-A5']);
    expect(asignadas.totales).toEqual({ monto: 90_000 });

    // Los centros que ofrece son solo los de su alcance.
    const opciones = await opcionesDeReporte(delBiobio(), REPORTE_DE_TARJETAS_ASIGNADAS);
    expect(opciones.propias.centro?.map((opcion) => opcion.etiqueta)).toEqual([
      'CR-PRUEBA-R08 · Centro de prueba de R08',
      'CR-PRUEBA-RF-041 · Centro de prueba de RF-041',
    ]);
  });
});

describe('H.1 H.2 H.3 volumen', () => {
  test(
    'H.1 H.2 H.3 cada reporte responde en menos de 5 s con 32.500 tarjetas y 10.834 asignadas',
    { timeout: 240_000 },
    async () => {
      const unidades = await db.unidadOrganizacional.findMany({
        where: { tipo: 'DIRECCION_REGIONAL' },
        select: { id: true, codigo: true },
        orderBy: { codigo: 'asc' },
      });
      const finalidad = await db.itemCatalogo.findFirstOrThrow({
        where: { catalogo: { clave: 'FINALIDAD_ASIGNACION' }, codigo: 'ALIMENTACION' },
        select: { id: true },
      });
      const centros = await db.centroResponsabilidad.createManyAndReturn({
        data: unidades.map((fila) => ({
          codigo: `CR-VOL-${fila.codigo}`,
          nombre: `Centro de volumen de ${fila.codigo}`,
          unidadId: fila.id,
        })),
        select: { id: true, unidadId: true },
      });
      const centroDe = new Map(centros.map((centro) => [centro.unidadId, centro.id]));

      const total = 32_500;
      for (let inicio = 0; inicio < total; inicio += 2_500) {
        const tarjetas = await db.tarjeta.createManyAndReturn({
          data: Array.from({ length: 2_500 }, (_, indice) => {
            const numero = inicio + indice;
            return {
              identificador: `GC-${String(numero).padStart(6, '0')}`,
              proveedorId: numero % 2 === 0 ? proveedores.sur : proveedores.norte,
              origenId: numero % 2 === 0 ? origenes.orden : origenes.convenio,
              ...catalogos,
              montoInicial: 10_000 + (numero % 50) * 1_000,
              fechaAdquisicion: new Date(Date.UTC(2026, numero % 11, 1 + (numero % 28))),
              fechaVencimiento: new Date(Date.UTC(2028, numero % 12, 1 + (numero % 28))),
              estado: numero % 3 === 0 ? ('ASIGNADA' as const) : ('DISPONIBLE' as const),
              unidadCustodiaId: unidades[numero % unidades.length]?.id ?? '',
              creadoPorId: administracion.id,
            };
          }),
          select: { id: true, identificador: true, unidadCustodiaId: true, montoInicial: true },
        });
        const asignadas = tarjetas.filter((_, indice) => (inicio + indice) % 3 === 0);
        const asignaciones = await db.asignacion.createManyAndReturn({
          data: asignadas.map((tarjeta, indice) => ({
            centroResponsabilidadId: centroDe.get(tarjeta.unidadCustodiaId) ?? '',
            unidadOrigenId: tarjeta.unidadCustodiaId,
            unidadDestinoId: tarjeta.unidadCustodiaId,
            responsableId: gestion.id,
            finalidadId: finalidad.id,
            fechaAsignacion: new Date(Date.UTC(2026, 10, 1 + (indice % 30), 15)),
            creadoPorId: gestion.id,
          })),
          select: { id: true },
        });
        await db.asignacionTarjeta.createMany({
          data: asignadas.map((tarjeta, indice) => ({
            asignacionId: asignaciones[indice]?.id ?? '',
            tarjetaId: tarjeta.id,
            monto: tarjeta.montoInicial,
          })),
        });
      }

      const consultas: [Reporte, ParametrosDeBusqueda][] = [
        [REPORTE_DE_TARJETAS_ADQUIRIDAS, {}],
        [
          REPORTE_DE_TARJETAS_ADQUIRIDAS,
          { desde: '2026-03-01', hasta: '2026-06-30', region: '08' },
        ],
        [REPORTE_DE_TARJETAS_DISPONIBLES, {}],
        [REPORTE_DE_TARJETAS_DISPONIBLES, { orden: 'cantidad', dir: 'desc' }],
        [REPORTE_DE_TARJETAS_ASIGNADAS, {}],
        [REPORTE_DE_TARJETAS_ASIGNADAS, { pagina: '400', orden: 'responsable' }],
        [REPORTE_DE_TARJETAS_ASIGNADAS, { desde: '2026-11-10', hasta: '2026-11-20', tamano: '50' }],
      ];
      for (const [reporte, busqueda] of consultas) {
        const inicio = performance.now();
        const [resultado] = await Promise.all([
          calcular(reporte, nacional(), busqueda),
          opcionesDeReporte(nacional(), reporte),
        ]);
        const demora = performance.now() - inicio;
        const caso = `${reporte.clave} ${JSON.stringify(busqueda)}`;
        expect(demora, caso).toBeLessThan(5_000);
        expect(resultado.total, caso).toBeGreaterThan(0);
      }

      const asignadas = Math.ceil(total / 3);
      expect((await calcular(REPORTE_DE_TARJETAS_ADQUIRIDAS)).totales.cantidad).toBe(total);
      expect((await calcular(REPORTE_DE_TARJETAS_DISPONIBLES)).totales.cantidad).toBe(
        total - asignadas,
      );
      expect((await calcular(REPORTE_DE_TARJETAS_ASIGNADAS)).total).toBe(asignadas);
    },
  );
});

describe('H.12 H.13 exportación de los reportes', () => {
  /** Ve y exporta los reportes de todo el país. */
  function exportadora(): ContextoDeUsuario {
    return contexto(gestion, ['reportes.ver', 'reportes.exportar']);
  }

  /** Ve los reportes de todo el país, pero exporta solo los del Biobío. */
  function exportaSoloElBiobio(permisos: readonly ClaveDePermiso[]): ContextoDeUsuario {
    return {
      ...contexto(gestion, [...permisos, 'reportes.exportar']),
      alcances: new Map([
        ...permisos.map((permiso): [ClaveDePermiso, readonly string[]] => [permiso, TODO_EL_PAIS]),
        ['reportes.exportar', BIOBIO],
      ]),
    };
  }

  /** El reporte exportado con los parámetros de la URL, como lo pide el botón. */
  function exportar(
    usuario: ContextoDeUsuario,
    reporte: Reporte,
    formato: string,
    parametros: Record<string, string> = {},
  ) {
    return accionesComo(usuario).exportarReporte({ reporte: reporte.clave, formato, parametros });
  }

  function eventosDeReportes() {
    return db.eventoAuditoria.findMany({
      where: { modulo: 'reportes' },
      orderBy: { id: 'asc' },
      select: { accion: true, resultado: true, descripcion: true, datosDespues: true },
    });
  }

  test('H.12 RN-126 RN-129 cada reporte se exporta a Excel con las mismas filas, en el mismo orden, y los mismos totales que la pantalla, de todas sus páginas', async () => {
    const ids = await crearTarjetas(TARJETAS);
    await asignar(ids);

    for (const reporte of REPORTES) {
      const [primera] = reporte.columnas;
      const orden = reporte.columnas.filter((columna) => columna.ordenable).at(-1)?.clave ?? '';
      const parametros = { orden, dir: 'asc' };
      const pantalla = await calcular(reporte, nacional(), parametros);
      expect(pantalla.total, reporte.clave).toBeGreaterThan(1);

      // Pedida desde la página 2: la exportación trae todas las páginas.
      const exportado = datos(
        await exportar(exportadora(), reporte, 'excel', { ...parametros, pagina: '2' }),
      );
      expect(exportado.filas, reporte.clave).toEqual(pantalla.filas);
      expect(exportado.totales, reporte.clave).toEqual(pantalla.totales);

      const { archivo, nombre, mime } = await archivoDelReporte(exportado, { demo: false });
      expect(nombre).toBe(`reporte-${reporte.clave}-2026-12-07-1200.xlsx`);
      expect(mime).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      const hoja = await readSheet(Buffer.from(archivo));
      expect(hoja[0]?.[0]).toBe(reporte.titulo);
      const titulos = hoja.findIndex((fila) => fila[0] === primera?.titulo);
      expect(hoja[titulos]).toEqual(reporte.columnas.map((columna) => columna.titulo));
      const cuerpo = hoja.slice(titulos + 1);
      expect(cuerpo).toHaveLength(pantalla.total + 1);
      expect(cuerpo.slice(0, -1).map((fila) => fila[0])).toEqual(
        pantalla.filas.map((fila) => fila.celdas[primera?.clave ?? '']),
      );
      // La fila «Total», al final, con los totales de la pantalla.
      const total = cuerpo.at(-1) ?? [];
      expect(total[0]).toBe('Total');
      reporte.columnas.forEach((columna, indice) => {
        if (columna.totalizar) expect(total[indice]).toBe(pantalla.totales[columna.clave]);
      });
    }
  });

  test('H.13 RN-126 el reporte se exporta a PDF con las mismas filas y totales que la pantalla', async () => {
    const ids = await crearTarjetas(TARJETAS);
    await asignar(ids);
    const pantalla = await calcular(REPORTE_DE_TARJETAS_ASIGNADAS);

    const exportado = datos(await exportar(exportadora(), REPORTE_DE_TARJETAS_ASIGNADAS, 'pdf'));
    expect(exportado.filas).toEqual(pantalla.filas);
    expect(exportado.totales).toEqual(pantalla.totales);

    const { archivo, nombre, mime } = await archivoDelReporte(exportado, { demo: false });
    expect(nombre).toBe('reporte-tarjetas-asignadas-2026-12-07-1200.pdf');
    expect(mime).toBe('application/pdf');
    expect(Buffer.from(archivo.subarray(0, 5)).toString('latin1')).toBe('%PDF-');
  });

  test('H.12 H.13 RN-127 RN-128 el encabezado nombra los parámetros aplicados, la fecha de emisión y el usuario, y cada exportación deja su evento en la bitácora', async () => {
    const ids = await crearTarjetas(TARJETAS);
    await asignar(ids);
    const r13 = await unidad('R13');
    const region = r13.regionCodigo ?? '';
    const centro = await db.centroResponsabilidad.findFirstOrThrow({
      where: { codigo: 'CR-PRUEBA-R13' },
    });

    const exportado = datos(
      await exportar(exportadora(), REPORTE_DE_TARJETAS_ASIGNADAS, 'excel', {
        desde: '2026-12-01',
        hasta: '2026-12-07',
        region,
        unidad: r13.id,
        estado: 'EMITIDA',
        centro: centro.id,
      }),
    );
    const filtros = [
      'Período según la fecha de asignación: del 01-12-2026 al 07-12-2026',
      `Región: ${REGIONES.find((valor) => valor.codigo === region)?.nombre}`,
      `Unidad: R13 · ${r13.nombre}`,
      'Estado de la asignación: Emitida',
      'Centro de responsabilidad: CR-PRUEBA-R13 · Centro de prueba de R13',
    ];
    expect(exportado.encabezado).toEqual({ filtros, emitidoEn: T0, emitidoPor: gestion.nombre });
    expect(exportado.filas.map((fila) => fila.celdas.identificador)).toEqual(['GC-A6']);

    datos(await exportar(exportadora(), REPORTE_DE_TARJETAS_DISPONIBLES, 'pdf'));
    expect(await eventosDeReportes()).toEqual([
      {
        accion: 'EXPORTAR',
        resultado: 'OK',
        descripcion: 'Exportó el reporte de tarjetas asignadas a Excel: 1 fila',
        datosDespues: { formato: 'Excel', filas: 1, filtros: filtros.join('; ') },
      },
      {
        accion: 'EXPORTAR',
        resultado: 'OK',
        descripcion: 'Exportó el reporte de tarjetas disponibles a PDF: 2 filas',
        datosDespues: { formato: 'PDF', filas: 2, filtros: 'Sin filtros' },
      },
    ]);
  });

  test('H.12 RN-125 el archivo trae solo las unidades del alcance de reportes.ver y de reportes.exportar a la vez', async () => {
    await crearTarjetas(TARJETAS);
    const usuario = exportaSoloElBiobio(['reportes.ver']);
    const [r08, rf041, r13] = await Promise.all([unidad('R08'), unidad('RF-041'), unidad('R13')]);

    // La pantalla muestra todo el país; el archivo, solo el Biobío.
    const pantalla = await calcular(REPORTE_DE_TARJETAS_DISPONIBLES, usuario);
    expect(pantalla.totales).toEqual({ cantidad: 6, monto: 210_000 });
    const exportado = datos(await exportar(usuario, REPORTE_DE_TARJETAS_DISPONIBLES, 'excel'));
    expect(exportado.filas.map((fila) => fila.celdas.unidad).sort()).toEqual(
      [`R08 · ${r08.nombre}`, `RF-041 · ${rf041.nombre}`].sort(),
    );
    expect(exportado.totales).toEqual({ cantidad: 5, monto: 150_000 });

    // Una unidad que ve, pero que no puede exportar, no trae filas.
    const fuera = datos(
      await exportar(usuario, REPORTE_DE_TARJETAS_DISPONIBLES, 'pdf', { unidad: r13.id }),
    );
    expect(fuera.filas).toEqual([]);
    expect(fuera.totales).toEqual({ cantidad: 0, monto: 0 });
  });

  test('H.12 H.13 sin reportes.exportar, o sin reportes.ver, la exportación se rechaza y queda como denegada', async () => {
    const sinExportar = await exportar(
      contexto(gestion, ['reportes.ver']),
      REPORTE_DE_TARJETAS_ADQUIRIDAS,
      'excel',
    );
    const sinVer = await exportar(
      contexto(gestion, ['reportes.exportar']),
      REPORTE_DE_TARJETAS_ADQUIRIDAS,
      'pdf',
    );

    expect(sinExportar).toMatchObject({ ok: false, error: { tipo: 'SIN_PERMISO' } });
    expect(sinVer).toMatchObject({ ok: false, error: { tipo: 'SIN_PERMISO' } });
    expect(
      (await eventosDeReportes()).map(({ accion, resultado }) => ({ accion, resultado })),
    ).toEqual([
      { accion: 'EXPORTAR', resultado: 'DENEGADO' },
      { accion: 'EXPORTAR', resultado: 'DENEGADO' },
    ]);
  });

  test('H.12 H.13 un reporte que no existe responde «no encontrado», un formato desconocido se rechaza y un período invertido pide corregirlo', async () => {
    const acciones = accionesComo(exportadora());

    expect(
      await acciones.exportarReporte({ reporte: 'no-existe', formato: 'excel', parametros: {} }),
    ).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
    expect(await exportar(exportadora(), REPORTE_DE_TARJETAS_ADQUIRIDAS, 'csv')).toMatchObject({
      ok: false,
      error: { tipo: 'VALIDACION' },
    });
    expect(
      await exportar(exportadora(), REPORTE_DE_TARJETAS_ADQUIRIDAS, 'excel', {
        desde: '2026-12-07',
        hasta: '2026-12-01',
      }),
    ).toMatchObject({
      ok: false,
      error: {
        tipo: 'REGLA_DE_NEGOCIO',
        mensaje:
          'La fecha «Desde» es posterior a la fecha «Hasta». Corrija el período para exportar el reporte.',
      },
    });
  });

  test('H.12 H.13 el Excel admite hasta 30.000 filas y el PDF hasta 5.000: con más, pide acotar los parámetros y no arma el archivo', async () => {
    const espia = vi.spyOn(REPORTE_DE_TARJETAS_ASIGNADAS, 'ejecutar');
    try {
      espia.mockResolvedValue({ filas: [], total: 5_001, totales: { monto: 0 } });
      expect(await exportar(exportadora(), REPORTE_DE_TARJETAS_ASIGNADAS, 'pdf')).toMatchObject({
        ok: false,
        error: {
          tipo: 'REGLA_DE_NEGOCIO',
          mensaje:
            'El PDF admite hasta 5.000 filas y el reporte tiene 5.001. Acote el período u otro parámetro, o expórtelo a Excel.',
        },
      });
      // Se pide una sola página con todas las filas, hasta el máximo del formato.
      expect(espia).toHaveBeenLastCalledWith(
        expect.anything(),
        { clave: 'fecha', direccion: 'desc' },
        { saltar: 0, tomar: 5_000 },
      );

      espia.mockResolvedValue({ filas: [], total: 30_001, totales: { monto: 0 } });
      expect(await exportar(exportadora(), REPORTE_DE_TARJETAS_ASIGNADAS, 'excel')).toMatchObject({
        ok: false,
        error: {
          tipo: 'REGLA_DE_NEGOCIO',
          mensaje:
            'El archivo de Excel admite hasta 30.000 filas y el reporte tiene 30.001. Acote el período u otro parámetro.',
        },
      });
      expect(espia).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), {
        saltar: 0,
        tomar: 30_000,
      });
    } finally {
      espia.mockRestore();
    }
    expect(
      (await eventosDeReportes()).map(({ accion, resultado }) => ({ accion, resultado })),
    ).toEqual([
      { accion: 'EXPORTAR', resultado: 'ERROR' },
      { accion: 'EXPORTAR', resultado: 'ERROR' },
    ]);

    // Lo que la pantalla dice junto a cada botón desactivado.
    expect(motivoParaNoExportarReporte('excel', 0, false)).toBe(
      'No hay filas que exportar con estos parámetros.',
    );
    expect(motivoParaNoExportarReporte('pdf', 3, true)).toBe(
      'Corrija el período para exportar el reporte.',
    );
    expect(motivoParaNoExportarReporte('pdf', 5_000, false)).toBeNull();
    expect(motivoParaNoExportarReporte('excel', 30_000, false)).toBeNull();
    expect(motivoParaNoExportarReporte('pdf', 30_001, false)).toBe(
      'El PDF admite hasta 5.000 filas y el reporte tiene 30.001. Acote el período u otro parámetro.',
    );
  });

  test('C.8 RN-127 el listado de tarjetas se exporta solo con las tarjetas que el usuario ve con tarjetas.ver y con reportes.exportar a la vez', async () => {
    await crearTarjetas(TARJETAS);
    const usuario = exportaSoloElBiobio(['tarjetas.ver']);

    const listado = await listarTarjetas(usuario, leerParametrosDeListado({}, LISTADO_DE_TARJETAS));
    expect(listado.total).toBe(TARJETAS.length);
    const { filas } = datos(
      await accionesComo(usuario).exportarTarjetas({ orden: 'identificador', dir: 'asc' }),
    );
    expect(filas.map((fila) => fila.identificador)).toEqual([
      'GC-A1',
      'GC-A2',
      'GC-A3',
      'GC-A4',
      'GC-A5',
    ]);
  });
});
