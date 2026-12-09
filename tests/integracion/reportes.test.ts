import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { Prisma } from '@/generated/prisma/client';
import type { ParametrosDeBusqueda } from '@/lib/listados';
import { nombreDeRegion } from '@/lib/regiones';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { consultarReporte, opcionesDeReporte } from '@/server/consultas/reportes';
import { db } from '@/server/db';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import {
  definirReporte,
  type DefinicionDeDetalle,
  type DireccionDeOrden,
  type Reporte,
} from '@/server/reportes/definicion';
import { leerParametrosDeReporte } from '@/server/reportes/parametros';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Motor de reportes (T9.1: H.8, H.9, H.10; RN-125, RN-126) contra la base: dos reportes que existen
 * solo en esta prueba, uno de detalle y otro de resumen, funcionan con su definición, sin otro
 * código. El motor les aplica el alcance de `reportes.ver`, el período sobre su fecha de referencia,
 * la región y la unidad con las que dependen de ella, y calcula los totales de todas las páginas.
 */

const T0 = new Date('2026-12-07T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];

type Persona = { id: string; nombre: string };

let administracion: Persona;
let consulta: Persona;
let proveedorId: string;
let otroProveedorId: string;
let catalogos: { origenId: string; imputacionId: string; cuentaContableId: string };
let residenciaId: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  consulta = await persona('Consulta de prueba', 'consulta@ejemplo.cl');
  await crearCatalogos();
  residenciaId = await crearResidencia('RF-041');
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

/** Un usuario con todos sus permisos en el mismo alcance. */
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

/** Ve los reportes de todo el país. */
function nacional(): ContextoDeUsuario {
  return contexto(consulta, ['reportes.ver']);
}

/** Ve los reportes solo del Biobío, aunque vea las tarjetas de todo el país. */
function delBiobio(): ContextoDeUsuario {
  return {
    ...contexto(consulta, ['reportes.ver'], BIOBIO),
    permisos: new Set(['reportes.ver', 'tarjetas.ver']),
    alcances: new Map<ClaveDePermiso, readonly string[]>([
      ['reportes.ver', BIOBIO],
      ['tarjetas.ver', TODO_EL_PAIS],
    ]),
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
  return {
    crearUnidad: definirAccion(accionesDeUnidades.crearUnidad),
    crearProveedor: definirAccion(accionesDeCatalogosDeAdquisicion.crearProveedor),
    crearOrigen: definirAccion(accionesDeCatalogosDeAdquisicion.crearOrigen),
    crearImputacion: definirAccion(accionesDeCatalogosDeAdquisicion.crearImputacion),
    crearCuenta: definirAccion(accionesDeCatalogosDeAdquisicion.crearCuenta),
  };
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

/** Dos proveedores y un valor de cada catálogo de la adquisición, creados por la administración. */
async function crearCatalogos(): Promise<void> {
  const acciones = accionesComo(contexto(administracion, ['admin.catalogos']));
  proveedorId = datos(
    await acciones.crearProveedor({
      rut: '76.123.456-0',
      razonSocial: 'Tarjetas del Sur SpA',
      nombreFantasia: 'SurCard',
    }),
  ).id;
  otroProveedorId = datos(
    await acciones.crearProveedor({
      rut: '77.654.321-7',
      razonSocial: 'Regalos del Norte Limitada',
      nombreFantasia: '',
    }),
  ).id;
  const { id: origenId } = datos(
    await acciones.crearOrigen({
      tipo: 'ORDEN_COMPRA',
      numero: '4512-118-SE26',
      descripcion: 'Compra de tarjetas para el segundo semestre',
      fecha: '2026-10-01',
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
  const { id: cuentaContableId } = datos(
    await acciones.crearCuenta({ codigo: '5310101', nombre: 'Gastos en bienes de consumo' }),
  );
  catalogos = { origenId, imputacionId, cuentaContableId };
}

/** Una residencia bajo la Dirección Regional del Biobío, creada por la administración. */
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
  monto: number;
  adquisicion: string;
  creadoEn?: Date;
  proveedor?: string;
};

/** Tarjetas Disponibles, con los catálogos de la prueba. */
async function crearTarjetas(tarjetas: readonly TarjetaNueva[]): Promise<void> {
  const unidades = new Map(
    (await db.unidadOrganizacional.findMany({ select: { id: true, codigo: true } })).map((fila) => [
      fila.codigo,
      fila.id,
    ]),
  );
  await db.tarjeta.createMany({
    data: tarjetas.map((tarjeta) => ({
      identificador: tarjeta.identificador,
      proveedorId: tarjeta.proveedor ?? proveedorId,
      ...catalogos,
      montoInicial: tarjeta.monto,
      fechaAdquisicion: new Date(`${tarjeta.adquisicion}T00:00:00Z`),
      fechaVencimiento: new Date('2027-12-31T00:00:00Z'),
      estado: 'DISPONIBLE' as const,
      unidadCustodiaId: unidades.get(tarjeta.unidad) ?? '',
      creadoPorId: administracion.id,
      ...(tarjeta.creadoEn ? { creadoEn: tarjeta.creadoEn } : {}),
    })),
  });
}

/** Las tarjetas de la mayoría de las pruebas: el Biobío con una residencia, la RM y la Nacional. */
const TARJETAS: TarjetaNueva[] = [
  { identificador: 'GC-R08-01', unidad: 'R08', monto: 10_000, adquisicion: '2026-11-01' },
  { identificador: 'GC-R08-02', unidad: 'R08', monto: 20_000, adquisicion: '2026-11-30' },
  { identificador: 'GC-RF-01', unidad: 'RF-041', monto: 30_000, adquisicion: '2026-12-01' },
  { identificador: 'GC-RF-02', unidad: 'RF-041', monto: 40_000, adquisicion: '2026-10-31' },
  { identificador: 'GC-R13-01', unidad: 'R13', monto: 50_000, adquisicion: '2026-11-15' },
  { identificador: 'GC-NAC-01', unidad: 'NAC', monto: 60_000, adquisicion: '2026-11-10' },
];

type FilaDeTarjeta = {
  id: string;
  identificador: string;
  unidad: string;
  montoInicial: number;
  fechaAdquisicion: Date;
};

const ORDENES: Record<
  string,
  (direccion: DireccionDeOrden) => Prisma.TarjetaOrderByWithRelationInput[]
> = {
  identificador: (direccion) => [{ identificador: direccion }],
  monto: (direccion) => [{ montoInicial: direccion }, { identificador: 'asc' }],
  adquisicion: (direccion) => [{ fechaAdquisicion: direccion }, { identificador: 'asc' }],
};

/** Un reporte de detalle de prueba, con un filtro propio por proveedor y su período. */
function reporteDeDetalle(
  periodo: DefinicionDeDetalle<FilaDeTarjeta>['periodo'] = {
    referencia: 'la fecha de adquisición',
    tipo: 'dia',
  },
  consultar?: DefinicionDeDetalle<FilaDeTarjeta, 'proveedor'>['consultar'],
): Reporte {
  const fecha = periodo.tipo === 'dia' ? 'fechaAdquisicion' : 'creadoEn';
  return definirReporte<FilaDeTarjeta, 'proveedor'>({
    tipo: 'detalle',
    clave: 'tarjetas-de-prueba',
    titulo: 'Reporte de tarjetas de prueba',
    descripcion: 'Las tarjetas de prueba, con su unidad y su monto.',
    requisitos: ['H.8', 'H.9', 'H.10'],
    periodo,
    filtros: {
      proveedor: {
        etiqueta: 'Proveedor',
        tipo: 'registro',
        opciones: async () =>
          (await db.proveedor.findMany({ orderBy: { razonSocial: 'asc' } })).map((proveedor) => ({
            valor: proveedor.id,
            etiqueta: proveedor.razonSocial,
          })),
      },
    },
    columnas: [
      {
        clave: 'identificador',
        titulo: 'Identificador',
        tipo: 'texto',
        valor: (fila) => fila.identificador,
        enlace: (fila) => `/tarjetas/${fila.id}`,
        ordenable: true,
      },
      { clave: 'unidad', titulo: 'Unidad', tipo: 'texto', valor: (fila) => fila.unidad },
      {
        clave: 'monto',
        titulo: 'Monto asignado',
        tipo: 'monto',
        valor: (fila) => fila.montoInicial,
        ordenable: true,
        totalizar: true,
      },
      {
        clave: 'adquisicion',
        titulo: 'Fecha de adquisición',
        tipo: 'dia',
        valor: (fila) => fila.fechaAdquisicion,
        ordenable: true,
      },
    ],
    ordenPorDefecto: { clave: 'identificador', direccion: 'asc' },
    claveDeFila: (fila) => fila.id,
    consultar:
      consultar ??
      (async (entrada, orden, pagina) => {
        const where: Prisma.TarjetaWhereInput = {
          unidadCustodia: entrada.unidades,
          ...(entrada.periodo ? { [fecha]: entrada.periodo } : {}),
          ...(entrada.filtros.proveedor ? { proveedorId: entrada.filtros.proveedor } : {}),
        };
        const ordenar = ORDENES[orden.clave];
        if (!ordenar) throw new Error(`Orden desconocido: ${orden.clave}`);
        const [total, suma, tarjetas] = await Promise.all([
          db.tarjeta.count({ where }),
          db.tarjeta.aggregate({ where, _sum: { montoInicial: true } }),
          db.tarjeta.findMany({
            where,
            orderBy: ordenar(orden.direccion),
            ...(pagina ? { skip: pagina.saltar, take: pagina.tomar } : {}),
            select: {
              id: true,
              identificador: true,
              montoInicial: true,
              fechaAdquisicion: true,
              unidadCustodia: { select: { codigo: true } },
            },
          }),
        ]);
        return {
          filas: tarjetas.map((tarjeta) => ({ ...tarjeta, unidad: tarjeta.unidadCustodia.codigo })),
          total,
          totales: { monto: suma._sum.montoInicial ?? 0 },
        };
      }),
  });
}

type FilaDeRegion = { region: string; nombre: string; cantidad: number; monto: number };

/** Un reporte de resumen de prueba: una fila por región, y la Dirección Nacional aparte. */
const POR_REGION = definirReporte<FilaDeRegion>({
  tipo: 'resumen',
  clave: 'tarjetas-por-region-de-prueba',
  titulo: 'Reporte de tarjetas por región de prueba',
  descripcion: 'Cantidad y monto de las tarjetas de prueba de cada región.',
  requisitos: ['H.9'],
  periodo: { referencia: 'la fecha de adquisición', tipo: 'dia' },
  columnas: [
    {
      clave: 'region',
      titulo: 'Región',
      tipo: 'texto',
      valor: (fila) => fila.nombre,
      ordenable: true,
    },
    {
      clave: 'cantidad',
      titulo: 'Cantidad de tarjetas',
      tipo: 'entero',
      valor: (fila) => fila.cantidad,
      ordenable: true,
      totalizar: true,
    },
    {
      clave: 'monto',
      titulo: 'Monto asignado',
      tipo: 'monto',
      valor: (fila) => fila.monto,
      ordenable: true,
      totalizar: true,
    },
  ],
  ordenPorDefecto: { clave: 'region', direccion: 'asc' },
  claveDeFila: (fila) => fila.region,
  async resumir(entrada) {
    const tarjetas = await db.tarjeta.findMany({
      where: {
        unidadCustodia: entrada.unidades,
        ...(entrada.periodo ? { fechaAdquisicion: entrada.periodo } : {}),
      },
      select: { montoInicial: true, unidadCustodia: { select: { regionCodigo: true } } },
    });
    const grupos = new Map<string, FilaDeRegion>();
    for (const tarjeta of tarjetas) {
      const region = tarjeta.unidadCustodia.regionCodigo ?? 'NAC';
      const grupo = grupos.get(region) ?? {
        region,
        nombre: nombreDeRegion(region) ?? 'Dirección Nacional',
        cantidad: 0,
        monto: 0,
      };
      grupo.cantidad += 1;
      grupo.monto += tarjeta.montoInicial;
      grupos.set(region, grupo);
    }
    return [...grupos.values()];
  },
});

/** El reporte calculado con los parámetros de la URL, como lo pide la pantalla. */
async function calcular(
  usuario: ContextoDeUsuario,
  busqueda: ParametrosDeBusqueda = {},
  reporte: Reporte = reporteDeDetalle(),
) {
  return consultarReporte(usuario, reporte, leerParametrosDeReporte(busqueda, reporte));
}

/** Las claves de las filas de un resultado, con la primera celda de cada una. */
function primeras(resultado: Awaited<ReturnType<typeof calcular>>): unknown[] {
  return resultado.resultado.filas.map((fila) => Object.values(fila.celdas)[0]);
}

describe('H.8 H.9 H.10 filtros comunes de los reportes', () => {
  test('H.8 un reporte nuevo funciona solo con su definición: período sobre su fecha de referencia, con los dos días incluidos', async () => {
    await crearTarjetas(TARJETAS);

    const noviembre = await calcular(nacional(), { desde: '2026-11-01', hasta: '2026-11-30' });
    expect(noviembre.periodoInvertido).toBe(false);
    expect(primeras(noviembre)).toEqual(['GC-NAC-01', 'GC-R08-01', 'GC-R08-02', 'GC-R13-01']);
    expect(noviembre.resultado.total).toBe(4);
    expect(noviembre.resultado.totales).toEqual({ monto: 140_000 });
    const [primera] = noviembre.resultado.filas;
    expect(primera?.enlaces.identificador).toMatch(/^\/tarjetas\/[0-9a-f-]{36}$/);

    // Solo «Desde» o solo «Hasta».
    expect(primeras(await calcular(nacional(), { desde: '2026-11-30' }))).toEqual([
      'GC-R08-02',
      'GC-RF-01',
    ]);
    expect(primeras(await calcular(nacional(), { hasta: '2026-10-31' }))).toEqual(['GC-RF-02']);
  });

  test('H.8 un período sobre un instante usa el día de Chile', async () => {
    await crearTarjetas([
      // 23:59:59 del 30-11 en Chile.
      {
        identificador: 'GC-ANTES',
        unidad: 'R08',
        monto: 10_000,
        adquisicion: '2026-11-30',
        creadoEn: new Date('2026-12-01T02:59:59.000Z'),
      },
      // 00:00 del 01-12 en Chile.
      {
        identificador: 'GC-INICIO',
        unidad: 'R08',
        monto: 20_000,
        adquisicion: '2026-11-30',
        creadoEn: new Date('2026-12-01T03:00:00.000Z'),
      },
      // 23:59:59 del 01-12 en Chile.
      {
        identificador: 'GC-FIN',
        unidad: 'R08',
        monto: 30_000,
        adquisicion: '2026-11-30',
        creadoEn: new Date('2026-12-02T02:59:59.000Z'),
      },
    ]);
    const reporte = reporteDeDetalle({ referencia: 'la fecha de registro', tipo: 'instante' });

    const resultado = await calcular(
      nacional(),
      { desde: '2026-12-01', hasta: '2026-12-01' },
      reporte,
    );
    expect(primeras(resultado)).toEqual(['GC-FIN', 'GC-INICIO']);
    expect(resultado.resultado.totales).toEqual({ monto: 50_000 });
  });

  test('H.9 la región deja solo las unidades de esa región, también las que dependen de su dirección', async () => {
    await crearTarjetas(TARJETAS);

    const biobio = await calcular(nacional(), { region: '08' });
    expect(primeras(biobio)).toEqual(['GC-R08-01', 'GC-R08-02', 'GC-RF-01', 'GC-RF-02']);
    expect(biobio.resultado.totales).toEqual({ monto: 100_000 });

    expect(primeras(await calcular(nacional(), { region: '13' }))).toEqual(['GC-R13-01']);
    // Una región válida sin tarjetas no devuelve nada.
    const sinTarjetas = await calcular(nacional(), { region: '01' });
    expect(sinTarjetas.resultado).toEqual({ filas: [], total: 0, totales: { monto: 0 } });
  });

  test('H.10 la unidad incluye las que dependen de ella', async () => {
    await crearTarjetas(TARJETAS);
    const r08 = await unidad('R08');

    expect(primeras(await calcular(nacional(), { unidad: r08.id }))).toEqual([
      'GC-R08-01',
      'GC-R08-02',
      'GC-RF-01',
      'GC-RF-02',
    ]);
    const residencia = await calcular(nacional(), { unidad: residenciaId });
    expect(primeras(residencia)).toEqual(['GC-RF-01', 'GC-RF-02']);
    expect(residencia.resultado.totales).toEqual({ monto: 70_000 });
    // La unidad y la región se combinan.
    expect(primeras(await calcular(nacional(), { unidad: r08.id, region: '13' }))).toEqual([]);
  });

  test('H.10 RN-125 una unidad fuera del alcance de reportes.ver no devuelve nada', async () => {
    await crearTarjetas(TARJETAS);
    const r13 = await unidad('R13');
    const nac = await unidad('NAC');

    for (const id of [r13.id, nac.id, '0192f7a1-7c3e-7b2a-9c11-3f5d2e8a4b60']) {
      const resultado = await calcular(delBiobio(), { unidad: id });
      expect(resultado.resultado).toEqual({ filas: [], total: 0, totales: { monto: 0 } });
    }
    expect(primeras(await calcular(delBiobio(), { unidad: residenciaId }))).toEqual([
      'GC-RF-01',
      'GC-RF-02',
    ]);
  });

  test('RN-125 cada usuario ve solo las unidades del alcance de reportes.ver, no el de otros permisos', async () => {
    await crearTarjetas(TARJETAS);

    const delPais = await calcular(nacional());
    expect(delPais.resultado.total).toBe(6);
    expect(delPais.resultado.totales).toEqual({ monto: 210_000 });

    // Ve las tarjetas de todo el país, pero los reportes solo del Biobío.
    const regional = await calcular(delBiobio());
    expect(primeras(regional)).toEqual(['GC-R08-01', 'GC-R08-02', 'GC-RF-01', 'GC-RF-02']);
    expect(regional.resultado.totales).toEqual({ monto: 100_000 });
    expect(primeras(await calcular(delBiobio(), { region: '13' }))).toEqual([]);
  });

  test('RN-125 sin reportes.ver, el reporte y sus opciones responden sin permiso', async () => {
    const sinPermiso = contexto(consulta, ['tarjetas.ver', 'reportes.exportar']);
    const reporte = reporteDeDetalle();

    await expect(calcular(sinPermiso)).rejects.toBeInstanceOf(ErrorSinPermiso);
    await expect(opcionesDeReporte(sinPermiso, reporte)).rejects.toBeInstanceOf(ErrorSinPermiso);
  });

  test('H.8 un reporte nuevo funciona solo con su definición: sus filtros propios llegan validados a su consulta', async () => {
    await crearTarjetas([
      ...TARJETAS,
      {
        identificador: 'GC-NORTE-01',
        unidad: 'R13',
        monto: 5_000,
        adquisicion: '2026-11-20',
        proveedor: otroProveedorId,
      },
    ]);

    const delOtro = await calcular(nacional(), { proveedor: otroProveedorId });
    expect(primeras(delOtro)).toEqual(['GC-NORTE-01']);
    expect(delOtro.resultado.totales).toEqual({ monto: 5_000 });
    // Un valor que no es un identificador se descarta, y el reporte no filtra.
    expect((await calcular(nacional(), { proveedor: "x' OR '1'='1" })).resultado.total).toBe(7);
  });

  test('H.9 H.10 las opciones del panel ofrecen solo las regiones y las unidades del alcance', async () => {
    const reporte = reporteDeDetalle();

    const regional = await opcionesDeReporte(delBiobio(), reporte);
    expect(regional.regiones).toEqual([{ valor: '08', etiqueta: 'Biobío' }]);
    expect(regional.unidades.map((opcion) => opcion.etiqueta)).toEqual([
      'R08 · Dirección Regional del Biobío',
      'RF-041 · Residencia Familiar RF-041',
    ]);
    expect(regional.propias).toEqual({
      proveedor: [
        { valor: otroProveedorId, etiqueta: 'Regalos del Norte Limitada' },
        { valor: proveedorId, etiqueta: 'Tarjetas del Sur SpA' },
      ],
    });

    const delPais = await opcionesDeReporte(nacional(), reporte);
    expect(delPais.regiones).toHaveLength(16);
    expect(delPais.unidades).toHaveLength(18);
  });
});

describe('RN-126 totales y páginas de los reportes', () => {
  test('RN-126 los totales suman todas las páginas, no solo la que se muestra', async () => {
    await crearTarjetas([
      ...TARJETAS,
      ...Array.from({ length: 24 }, (_, indice) => ({
        identificador: `GC-R05-${String(indice + 1).padStart(2, '0')}`,
        unidad: 'R05',
        monto: 1_000 * (indice + 1),
        adquisicion: '2026-11-20',
      })),
    ]);
    const esperado = (await db.tarjeta.aggregate({ _sum: { montoInicial: true } }))._sum
      .montoInicial;
    expect(esperado).toBe(210_000 + 300_000);

    const primera = await calcular(nacional(), { tamano: '10', orden: 'monto', dir: 'desc' });
    expect(primera.resultado.filas).toHaveLength(10);
    expect(primeras(primera).slice(0, 3)).toEqual(['GC-NAC-01', 'GC-R13-01', 'GC-RF-02']);
    expect(primera.resultado.total).toBe(30);
    expect(primera.resultado.totales).toEqual({ monto: esperado });

    const ultima = await calcular(nacional(), {
      tamano: '10',
      pagina: '3',
      orden: 'monto',
      dir: 'desc',
    });
    // Los montos iguales se desempatan por identificador: GC-R05-10 y GC-R08-01 tienen $10.000.
    expect(primeras(ultima)).toEqual([
      'GC-R08-01',
      'GC-R05-09',
      'GC-R05-08',
      'GC-R05-07',
      'GC-R05-06',
      'GC-R05-05',
      'GC-R05-04',
      'GC-R05-03',
      'GC-R05-02',
      'GC-R05-01',
    ]);
    expect(ultima.resultado.total).toBe(30);
    expect(ultima.resultado.totales).toEqual({ monto: esperado });
  });

  test('RN-126 un reporte de resumen agrupa en su consulta, y el motor ordena, pagina y suma', async () => {
    await crearTarjetas(TARJETAS);

    const porMonto = await calcular(nacional(), { orden: 'monto', dir: 'desc' }, POR_REGION);
    expect(porMonto.resultado.filas.map((fila) => fila.celdas)).toEqual([
      { region: 'Biobío', cantidad: 4, monto: 100_000 },
      { region: 'Dirección Nacional', cantidad: 1, monto: 60_000 },
      { region: 'Metropolitana de Santiago', cantidad: 1, monto: 50_000 },
    ]);
    expect(porMonto.resultado.total).toBe(3);
    expect(porMonto.resultado.totales).toEqual({ cantidad: 6, monto: 210_000 });

    // Con el período y el alcance del Biobío, el mismo resumen.
    const regional = await calcular(
      delBiobio(),
      { desde: '2026-11-01', hasta: '2026-11-30' },
      POR_REGION,
    );
    expect(regional.resultado.filas.map((fila) => fila.celdas)).toEqual([
      { region: 'Biobío', cantidad: 2, monto: 30_000 },
    ]);
    expect(regional.resultado.totales).toEqual({ cantidad: 2, monto: 30_000 });
  });

  test('H.8 con el período invertido el reporte no se calcula, y los totales quedan en cero', async () => {
    const consultar = vi.fn<DefinicionDeDetalle<FilaDeTarjeta, 'proveedor'>['consultar']>();
    const reporte = reporteDeDetalle(undefined, consultar);

    const resultado = await calcular(
      nacional(),
      { desde: '2026-12-02', hasta: '2026-12-01' },
      reporte,
    );
    expect(resultado).toEqual({
      periodoInvertido: true,
      resultado: { filas: [], total: 0, totales: { monto: 0 } },
    });
    expect(consultar).not.toHaveBeenCalled();
  });
});
