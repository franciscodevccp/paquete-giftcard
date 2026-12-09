import { rm } from 'node:fs/promises';

import { readSheet } from 'read-excel-file/node';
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
  type DependenciasDelCliente,
} from '@/server/acciones/cliente';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import {
  LISTADO_DE_TARJETAS,
  listarTarjetas,
  loteDelFiltro,
  opcionesDelListadoDeTarjetas,
} from '@/server/consultas/listado-de-tarjetas';
import {
  datosParaEditarTarjeta,
  LISTADO_DE_MOVIMIENTOS,
  lineaDeTrazabilidad,
  listarMovimientosDeTarjeta,
  obtenerFichaDeTarjeta,
  obtenerResumenDeTarjeta,
} from '@/server/consultas/tarjetas';
import { db } from '@/server/db';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import { COLUMNAS_DE_TARJETAS } from '@/server/exportaciones/columnas';
import { armarExcel } from '@/server/exportaciones/excel';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { vencerTarjetas } from '@/server/servicios/estados-de-tarjeta';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { anularAsignacionDePrueba, asignarDePrueba } from './utilidades/asignaciones';
import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Listado y ficha de la tarjeta (T2.4: A.2, C.5, C.8, C.9, J.10): el listado con su alcance,
 * búsqueda, filtros, orden y exportación; «Editar» antes de la primera asignación y «Ajustar monto»
 * después (RN-16); y la ficha con su resumen, su trazabilidad y su historial de movimientos. El
 * reloj queda fijo el 07-12-2026 a mediodía en Chile, y avanza un minuto entre un cambio y el
 * siguiente.
 */

const T0 = new Date('2026-12-07T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const METROPOLITANA = ['/nac/r13/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
const MOTIVO_DEL_AJUSTE = 'La resolución exenta 123 rebajó el monto de la tarjeta.';
const RECUPERADA = 'Se recuperó la tarjeta en la oficina regional.';
const CORRECCION = 'Corrección de los datos del registro, antes de la primera asignación.';
const YA_ASIGNADA =
  'La tarjeta ya fue asignada: sus datos no se editan. Su monto cambia con «Ajustar monto».';
const MARCA_UTF8 = '﻿';
const CARPETA_DEL_ALMACEN = process.env.ALMACEN_RUTA_LOCAL ?? '';

/** Todo lo que hace la gestión de tarjetas en el país. */
const GESTION_DE_TARJETAS: ClaveDePermiso[] = [
  'tarjetas.ver',
  'tarjetas.crear',
  'tarjetas.editar',
  'tarjetas.ajustar_monto',
  'tarjetas.cambiar_estado',
  'tarjetas.cargar_masivo',
  'reportes.exportar',
];

type Persona = { id: string; nombre: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };
type Tarjeta = { id: string; identificador: string };

let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let catalogos: Catalogos | undefined;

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
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl');
  catalogos = undefined;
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

/** El instante `minutos` después de T0. */
function minuto(minutos: number): Date {
  return new Date(T0.getTime() + minutos * 60_000);
}

/** Adelanta el reloj: los movimientos de una tarjeta quedan en orden. */
function avanzar(minutos: number): void {
  vi.setSystemTime(minuto(minutos));
}

/** Un usuario con cada permiso en su alcance. */
function conAlcances(
  quien: Persona,
  alcances: [ClaveDePermiso, readonly string[]][],
): ContextoDeUsuario {
  return {
    id: quien.id,
    nombre: quien.nombre,
    rol: 'Rol de prueba',
    permisos: new Set(alcances.map(([permiso]) => permiso)),
    alcances: new Map(alcances),
  };
}

/** Un usuario con todos sus permisos en el mismo alcance. */
function contexto(
  quien: Persona,
  permisos: readonly ClaveDePermiso[],
  alcance: readonly string[] = TODO_EL_PAIS,
): ContextoDeUsuario {
  return conAlcances(
    quien,
    permisos.map((permiso) => [permiso, alcance]),
  );
}

/** Gestiona las tarjetas en todo el país. */
function gestor(permisos: readonly ClaveDePermiso[] = GESTION_DE_TARJETAS): ContextoDeUsuario {
  return contexto(gestion, permisos);
}

/** Gestiona las tarjetas solo en el Biobío. */
function gestorDelBiobio(): ContextoDeUsuario {
  return contexto(encargado, GESTION_DE_TARJETAS, BIOBIO);
}

/** Ve las tarjetas solo en la Región Metropolitana. */
function visorMetropolitano(): ContextoDeUsuario {
  return contexto(encargado, ['tarjetas.ver'], METROPOLITANA);
}

/** Las acciones ejecutadas como `usuario`, con la bitácora de la aplicación. */
function accionesComo(
  usuario: ContextoDeUsuario,
  enTransaccion: DependenciasDelCliente['enTransaccion'] = transaccionDeLaAplicacion,
) {
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => Promise.resolve(usuario),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
  const adquisicion = accionesDeCatalogosDeAdquisicion;
  return {
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    editar: definirAccion(accionesDeTarjetas.editarTarjeta),
    ajustarMonto: definirAccion(accionesDeTarjetas.ajustarMontoDeTarjeta),
    bloquear: definirAccion(accionesDeTarjetas.bloquearTarjeta),
    desbloquear: definirAccion(accionesDeTarjetas.desbloquearTarjeta),
    anular: definirAccion(accionesDeTarjetas.anularTarjeta),
    cargar: definirAccion(accionesDeTarjetas.cargarTarjetas),
    exportar: definirAccion(accionesDeTarjetas.exportarTarjetas),
    crearProveedor: definirAccion(adquisicion.crearProveedor),
    cambiarEstadoDeProveedor: definirAccion(adquisicion.cambiarEstadoDeProveedor),
    crearOrigen: definirAccion(adquisicion.crearOrigen),
    crearImputacion: definirAccion(adquisicion.crearImputacion),
    crearCuenta: definirAccion(adquisicion.crearCuenta),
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

/** Un valor de catálogo por su código, por ejemplo el motivo «Robo». */
async function valor(clave: string, codigo: string): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave }, codigo },
    select: { id: true },
  });
  return fila.id;
}

function unidad(codigo: string) {
  return db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo } });
}

/** Un valor activo de cada catálogo de la adquisición, creado por la administración. */
async function crearCatalogos(): Promise<Catalogos> {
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
      numero: '4512-118-SE26',
      descripcion: 'Compra de tarjetas para el segundo semestre',
      fecha: '2026-11-20',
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

/** Los datos del registro que escribe el formulario, sin la unidad, con los catálogos de la prueba. */
async function datosDelRegistro(identificador: string) {
  catalogos ??= await crearCatalogos();
  return {
    identificador,
    proveedorId: catalogos.proveedorId,
    origenId: catalogos.origenId,
    montoInicial: '50.000',
    imputacionId: catalogos.imputacionId,
    cuentaContableId: catalogos.cuentaId,
    fechaAdquisicion: '2026-11-25',
    fechaVencimiento: '2027-12-31',
  };
}

/** Registra una tarjeta Disponible en la unidad `codigoDeUnidad`, como lo hace el formulario. */
async function registrar(
  identificador: string,
  codigoDeUnidad = 'R08',
  cambios: Record<string, unknown> = {},
): Promise<Tarjeta> {
  return datos(
    await accionesComo(gestor()).registrarTarjeta({
      ...(await datosDelRegistro(identificador)),
      unidadCustodiaId: (await unidad(codigoDeUnidad)).id,
      ...cambios,
    }),
  );
}

async function version(tarjeta: Tarjeta): Promise<number> {
  return (await db.tarjeta.findUniqueOrThrow({ where: { id: tarjeta.id } })).version;
}

/** Lo que envía el formulario de «Editar»: los datos del registro y la versión, con los `cambios`. */
async function edicion(tarjeta: Tarjeta, cambios: Record<string, unknown> = {}) {
  return {
    ...(await datosDelRegistro(tarjeta.identificador)),
    tarjetaId: tarjeta.id,
    version: await version(tarjeta),
    ...cambios,
  };
}

/**
 * Asigna la tarjeta con el servicio real (T3.2), a un centro de prueba de la unidad que la custodia y
 * con la gestión como responsable: pasa a Asignada y queda su movimiento «Asignación».
 */
function asignar(tarjeta: Tarjeta): Promise<{ id: string; folio: string; version: number }> {
  return asignarDePrueba(gestion, [tarjeta.id]);
}

/** Bloquea la tarjeta por robo, sin subestado. */
async function bloquear(tarjeta: Tarjeta): Promise<void> {
  datos(
    await accionesComo(gestor()).bloquear({
      tarjetaId: tarjeta.id,
      version: await version(tarjeta),
      motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
      detalle: '',
      subestadoId: '',
    }),
  );
}

/** Movimientos de la tarjeta, del más antiguo al más reciente. */
function movimientosDe(tarjeta: Tarjeta) {
  return db.movimientoTarjeta.findMany({
    where: { tarjetaId: tarjeta.id },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
  });
}

/** Eventos de la bitácora de la tarjeta, del más antiguo al más reciente. */
function eventosDe(tarjeta: Tarjeta) {
  return db.eventoAuditoria.findMany({
    where: { entidadTipo: 'Tarjeta', entidadId: tarjeta.id },
    orderBy: { id: 'asc' },
  });
}

function listado(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DE_TARJETAS);
}

function movimientos(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DE_MOVIMIENTOS);
}

/** Identificadores del listado, en su orden. */
async function identificadores(
  usuario: ContextoDeUsuario,
  busqueda: ParametrosDeBusqueda = {},
): Promise<string[]> {
  const { filas } = await listarTarjetas(usuario, listado(busqueda));
  return filas.map((fila) => fila.identificador);
}

/** Tres tarjetas: dos en el Biobío y una en la Región Metropolitana. GC-0002 queda Bloqueada. */
async function tresTarjetas() {
  const primera = await registrar('GC-0001');
  const segunda = await registrar('GC-0002', 'R08', {
    montoInicial: '80.000',
    fechaAdquisicion: '2026-11-20',
    fechaVencimiento: '',
  });
  const tercera = await registrar('GC-0003', 'R13', {
    montoInicial: '30.000',
    fechaAdquisicion: '2026-11-28',
    fechaVencimiento: '2027-06-30',
  });
  await bloquear(segunda);
  return { primera, segunda, tercera };
}

/** Un archivo CSV de la carga masiva con las `filas`, separado por punto y coma. */
function archivoCsv(filas: Record<ColumnaDeCargaDeTarjetas, string>[], nombre: string): File {
  const lineas = [
    COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => columna.titulo).join(';'),
    ...filas.map((fila) =>
      COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => fila[columna.columna]).join(';'),
    ),
  ];
  return new File([`${MARCA_UTF8}${lineas.join('\r\n')}\r\n`], nombre, { type: 'text/csv' });
}

/** Una fila de la carga con los catálogos de la prueba, en el Biobío. */
function filaDeLaCarga(identificador: string): Record<ColumnaDeCargaDeTarjetas, string> {
  return {
    identificador,
    rut_proveedor: '76.123.456-0',
    tipo_origen: 'Orden de compra',
    numero_origen: '4512-118-SE26',
    monto: '20.000',
    codigo_imputacion: '24.01.004',
    codigo_cuenta: '5310101',
    fecha_adquisicion: '01-12-2026',
    fecha_vencimiento: '31-12-2027',
    codigo_unidad: 'R08',
  };
}

describe('C.8 J.10 listado de tarjetas', () => {
  test('C.8 lista las tarjetas del alcance con su monto, saldo, estado y custodia, con búsqueda por identificador, filtros, orden y paginación', async () => {
    await tresTarjetas();
    const biobio = await unidad('R08');

    const { filas, total } = await listarTarjetas(gestor(), listado());
    expect(total).toBe(3);
    expect(filas[1]).toEqual({
      id: expect.any(String),
      identificador: 'GC-0002',
      proveedor: 'SurCard',
      montoInicial: 80_000,
      saldoDisponible: 80_000,
      estado: { codigo: 'BLOQUEADA', etiqueta: 'Bloqueada', tono: expect.any(String) },
      subestado: null,
      unidad: 'R08 · Dirección Regional del Biobío',
      responsable: null,
      fechaAdquisicion: new Date('2026-11-20T00:00:00.000Z'),
      fechaVencimiento: null,
    });

    // Alcance: el Biobío ve solo sus tarjetas; una región sin tarjetas, ninguna.
    expect(await identificadores(gestorDelBiobio())).toEqual(['GC-0001', 'GC-0002']);
    expect(
      await listarTarjetas(contexto(encargado, ['tarjetas.ver'], ['/nac/r05/']), listado()),
    ).toEqual({ filas: [], total: 0 });

    // Búsqueda por identificador, sin distinguir mayúsculas ni espacios.
    expect(await identificadores(gestor(), { q: ' gc-00 03' })).toEqual(['GC-0003']);
    // Filtros.
    expect(await identificadores(gestor(), { estado: 'BLOQUEADA' })).toEqual(['GC-0002']);
    expect(await identificadores(gestor(), { region: '13' })).toEqual(['GC-0003']);
    expect(await identificadores(gestor(), { unidad: biobio.id })).toEqual(['GC-0001', 'GC-0002']);
    expect(await identificadores(gestor(), { proveedor: catalogos?.proveedorId ?? '' })).toEqual([
      'GC-0001',
      'GC-0002',
      'GC-0003',
    ]);
    expect(await identificadores(gestor(), { origen: '4512-118' })).toHaveLength(3);
    expect(await identificadores(gestor(), { origen: 'OC-OTRA' })).toEqual([]);
    expect(await identificadores(gestor(), { desde: '2026-11-21', hasta: '2026-11-27' })).toEqual([
      'GC-0001',
    ]);
    // Un filtro que no es de su lista cerrada, o que no es un identificador válido, se descarta.
    expect(await identificadores(gestor(), { estado: 'INVENTADO', unidad: 'R08' })).toHaveLength(3);
    // Orden.
    expect(await identificadores(gestor(), { orden: 'monto', dir: 'desc' })).toEqual([
      'GC-0002',
      'GC-0001',
      'GC-0003',
    ]);
    expect(await identificadores(gestor(), { orden: 'adquisicion' })).toEqual([
      'GC-0002',
      'GC-0001',
      'GC-0003',
    ]);
    // Las tarjetas sin vencimiento van al final, en los dos sentidos.
    expect(await identificadores(gestor(), { orden: 'vencimiento' })).toEqual([
      'GC-0003',
      'GC-0001',
      'GC-0002',
    ]);
    expect(await identificadores(gestor(), { orden: 'vencimiento', dir: 'desc' })).toEqual([
      'GC-0001',
      'GC-0003',
      'GC-0002',
    ]);
    // Paginación en el servidor: la segunda página de 10 está vacía, con el total.
    expect(await listarTarjetas(gestor(), listado({ tamano: '10', pagina: '2' }))).toEqual({
      filas: [],
      total: 3,
    });

    // Sin el permiso para ver tarjetas, el listado no responde.
    await expect(listarTarjetas(gestor(['tarjetas.crear']), listado())).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
  });

  test('C.8 los filtros ofrecen los estados, los proveedores y las regiones y unidades del alcance, y exigen ver las tarjetas', async () => {
    await tresTarjetas();
    const opciones = await opcionesDelListadoDeTarjetas(gestorDelBiobio());
    expect(opciones.estados).toContainEqual({ valor: 'BLOQUEADA', etiqueta: 'Bloqueada' });
    expect(opciones.proveedores).toEqual([
      { valor: catalogos?.proveedorId, etiqueta: 'SurCard · 76.123.456-0' },
    ]);
    expect(opciones.regiones).toEqual([{ valor: '08', etiqueta: 'Biobío' }]);
    expect(opciones.unidades.map((opcion) => opcion.etiqueta)).toEqual([
      'R08 · Dirección Regional del Biobío',
    ]);
    expect((await opcionesDelListadoDeTarjetas(gestor())).regiones).toHaveLength(16);
    await expect(opcionesDelListadoDeTarjetas(gestor(['tarjetas.crear']))).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
  });

  test('C.2 C.8 «Ver tarjetas» de un lote muestra solo las tarjetas que cargó, y el lote se nombra solo dentro del alcance', async () => {
    await registrar('GC-0001');
    const archivo = archivoCsv(
      [filaDeLaCarga('GC-LOTE-0001'), filaDeLaCarga('GC-LOTE-0002')],
      'lote-de-prueba.csv',
    );
    const { loteId } = datos(await accionesComo(gestor()).cargar({ archivo }));

    expect(await identificadores(gestor(), { lote: loteId })).toEqual([
      'GC-LOTE-0001',
      'GC-LOTE-0002',
    ]);
    expect(await loteDelFiltro(gestor(), loteId)).toEqual({
      archivo: 'lote-de-prueba.csv',
      fecha: T0,
    });
    expect(await loteDelFiltro(visorMetropolitano(), loteId)).toBe(null);
    expect(await identificadores(visorMetropolitano(), { lote: loteId })).toEqual([]);
  });

  test(
    'J.10 el listado responde en menos de 1,5 s con 32.500 tarjetas, y la exportación rechaza más de 30.000 filas',
    { timeout: 120_000 },
    async () => {
      const valores = await crearCatalogos();
      catalogos = valores;
      const unidades = await db.unidadOrganizacional.findMany({
        where: { tipo: 'DIRECCION_REGIONAL' },
        select: { id: true, codigo: true },
        orderBy: { codigo: 'asc' },
      });
      const estados = ['DISPONIBLE', 'ASIGNADA', 'RENDIDA', 'VENCIDA'] as const;
      const total = 32_500;
      for (let inicio = 0; inicio < total; inicio += 2_500) {
        await db.tarjeta.createMany({
          data: Array.from({ length: 2_500 }, (_, indice) => {
            const numero = inicio + indice;
            return {
              identificador: `GC-${String(numero).padStart(6, '0')}`,
              proveedorId: valores.proveedorId,
              origenId: valores.origenId,
              imputacionId: valores.imputacionId,
              cuentaContableId: valores.cuentaId,
              montoInicial: 10_000 + (numero % 50) * 1_000,
              fechaAdquisicion: new Date(Date.UTC(2026, numero % 11, 1 + (numero % 28))),
              fechaVencimiento:
                numero % 5 === 0 ? null : new Date(Date.UTC(2027, numero % 12, 1 + (numero % 28))),
              estado: estados[numero % estados.length] ?? 'DISPONIBLE',
              unidadCustodiaId: unidades[numero % unidades.length]?.id ?? '',
              creadoPorId: gestion.id,
            };
          }),
        });
      }

      // Lo que pide la pantalla en cada carga: la página del listado y las opciones de los filtros.
      const consultas: [ContextoDeUsuario, ParametrosDeBusqueda][] = [
        [gestor(), {}],
        [gestor(), { pagina: '1300' }],
        [gestor(), { tamano: '50', orden: 'monto', dir: 'desc' }],
        [gestor(), { q: '0325', estado: 'DISPONIBLE' }],
        [gestor(), { desde: '2026-03-01', hasta: '2026-06-30', orden: 'vencimiento' }],
        [gestor(), { region: '08', orden: 'adquisicion', dir: 'desc' }],
        [gestorDelBiobio(), { orden: 'monto' }],
      ];
      for (const [usuario, busqueda] of consultas) {
        const inicio = performance.now();
        const [{ filas, total: contadas }] = await Promise.all([
          listarTarjetas(usuario, listado(busqueda)),
          opcionesDelListadoDeTarjetas(usuario),
        ]);
        const demora = performance.now() - inicio;
        expect(demora, JSON.stringify(busqueda)).toBeLessThan(1_500);
        expect(filas.length, JSON.stringify(busqueda)).toBeGreaterThan(0);
        expect(contadas, JSON.stringify(busqueda)).toBeGreaterThan(0);
      }
      expect((await listarTarjetas(gestor(), listado())).total).toBe(total);
      // Las 16 direcciones regionales se reparten las tarjetas: el Biobío ve solo las suyas.
      const delBiobio = unidades.findIndex((valor) => valor.codigo === 'R08');
      const esperadas = Array.from({ length: total }, (_, numero) => numero).filter(
        (numero) => numero % unidades.length === delBiobio,
      ).length;
      expect((await listarTarjetas(gestorDelBiobio(), listado())).total).toBe(esperadas);

      expect(rechazo(await accionesComo(gestor()).exportar({}))).toMatchObject({
        tipo: 'REGLA_DE_NEGOCIO',
        mensaje:
          'La exportación admite hasta 30.000 filas y los filtros dan 32.500. Acote las fechas u otro filtro.',
      });
    },
  );
});

describe('C.8 exportación del listado', () => {
  test('C.8 RN-127 exporta a Excel las tarjetas de los filtros y del alcance, con montos y fechas como tales, y deja el evento EXPORTAR', async () => {
    await tresTarjetas();
    const exportacion = datos(
      await accionesComo(gestorDelBiobio()).exportar({ estado: 'DISPONIBLE', pagina: '3' }),
    );
    expect(exportacion.encabezado).toEqual({
      filtros: ['Estado: Disponible'],
      emitidoEn: T0,
      emitidoPor: encargado.nombre,
    });
    // Solo las del Biobío, todas las de los filtros, sin paginar.
    expect(exportacion.filas).toEqual([
      {
        identificador: 'GC-0001',
        proveedor: 'SurCard · 76.123.456-0',
        origen: 'Orden de compra 4512-118-SE26',
        montoInicial: 50_000,
        saldoDisponible: 50_000,
        estado: 'Disponible',
        subestado: null,
        unidad: 'R08 · Dirección Regional del Biobío',
        responsable: null,
        region: 'Biobío',
        imputacion: '24.01.004',
        cuentaContable: '5310101',
        fechaAdquisicion: new Date('2026-11-25T00:00:00.000Z'),
        fechaVencimiento: new Date('2027-12-31T00:00:00.000Z'),
      },
    ]);
    expect(
      await db.eventoAuditoria.findFirstOrThrow({
        where: { modulo: 'tarjetas', accion: 'EXPORTAR' },
      }),
    ).toMatchObject({
      usuarioId: encargado.id,
      descripcion: 'Exportó el listado de tarjetas a Excel: 1 tarjeta',
      datosDespues: { formato: 'Excel', filas: 1, filtros: 'Estado: Disponible' },
      resultado: 'OK',
    });

    // El archivo: título, filtros, emisión y cantidad arriba; luego la tabla.
    const hoja = await readSheet(
      Buffer.from(
        await armarExcel(
          'Listado de tarjetas',
          exportacion.encabezado,
          COLUMNAS_DE_TARJETAS,
          exportacion.filas,
        ),
      ),
    );
    expect(hoja.slice(0, 4).map((fila) => fila[0])).toEqual([
      'Listado de tarjetas',
      'Filtros: Estado: Disponible',
      'Emitido el 07-12-2026 12:00 por Encargado del Biobío',
      '1 fila',
    ]);
    const titulos = hoja.findIndex((fila) => fila[0] === 'Identificador');
    expect(hoja[titulos]).toEqual(COLUMNAS_DE_TARJETAS.map((columna) => columna.titulo));
    // El monto es un número y la fecha es una fecha, para sumar y ordenar en la planilla.
    expect(hoja[titulos + 1]).toEqual([
      'GC-0001',
      'SurCard · 76.123.456-0',
      'Orden de compra 4512-118-SE26',
      50_000,
      50_000,
      'Disponible',
      null,
      'R08 · Dirección Regional del Biobío',
      // Responsable: la tarjeta no tiene una asignación vigente.
      null,
      'Biobío',
      '24.01.004',
      '5310101',
      new Date('2026-11-25T00:00:00.000Z'),
      new Date('2027-12-31T00:00:00.000Z'),
    ]);
  });

  test('C.8 exportar exige «reportes.exportar» y ver las tarjetas, y no trae ni nombra lo que está fuera del alcance', async () => {
    await tresTarjetas();
    expect(rechazo(await accionesComo(gestor(['tarjetas.ver'])).exportar({}))).toMatchObject(
      SIN_PERMISO,
    );
    expect(rechazo(await accionesComo(gestor(['reportes.exportar'])).exportar({}))).toMatchObject(
      SIN_PERMISO,
    );
    const metropolitana = await unidad('R13');
    expect(
      datos(await accionesComo(gestorDelBiobio()).exportar({ unidad: metropolitana.id })),
    ).toMatchObject({ filas: [], encabezado: { filtros: ['Unidad que custodia: no encontrada'] } });
  });
});

describe('C.5 editar', () => {
  test('C.5 edita los datos del registro de una tarjeta que nunca fue asignada; el cambio de monto deja su movimiento «Ajuste de monto» y el evento muestra lo que cambió', async () => {
    const tarjeta = await registrar('GC-0001');
    avanzar(1);
    expect(
      datos(
        await accionesComo(gestor()).editar(
          await edicion(tarjeta, {
            identificador: 'gc-0001-b',
            montoInicial: '60.000',
            fechaVencimiento: '',
          }),
        ),
      ),
    ).toEqual({ id: tarjeta.id, version: 1 });

    expect(await db.tarjeta.findUniqueOrThrow({ where: { id: tarjeta.id } })).toMatchObject({
      identificador: 'GC-0001-B',
      montoInicial: 60_000,
      fechaVencimiento: null,
      estado: 'DISPONIBLE',
      version: 1,
    });
    const [registro, ajuste, ...otros] = await movimientosDe(tarjeta);
    expect(otros).toEqual([]);
    expect(registro).toMatchObject({ tipo: 'REGISTRO', monto: 50_000, montoAnterior: null });
    expect(ajuste).toMatchObject({
      tipo: 'AJUSTE_MONTO',
      estadoAnterior: 'DISPONIBLE',
      estadoNuevo: 'DISPONIBLE',
      monto: 60_000,
      montoAnterior: 50_000,
      detalle: CORRECCION,
      usuarioId: gestion.id,
      fecha: minuto(1),
    });
    const [, editada, ...demas] = await eventosDe(tarjeta);
    expect(demas).toEqual([]);
    expect(editada).toMatchObject({
      modulo: 'tarjetas',
      accion: 'EDITAR',
      usuarioId: gestion.id,
      descripcion: 'Editó la tarjeta GC-0001, ahora GC-0001-B',
      entidadFolio: 'GC-0001-B',
      datosAntes: {
        identificador: 'GC-0001',
        montoInicial: 50_000,
        fechaVencimiento: '2027-12-31',
      },
      datosDespues: { identificador: 'GC-0001-B', montoInicial: 60_000, fechaVencimiento: '' },
      resultado: 'OK',
    });
    // Solo lo que cambió (la base guarda las claves en su propio orden).
    expect(Object.keys(editada?.datosAntes ?? {}).sort()).toEqual([
      'fechaVencimiento',
      'identificador',
      'montoInicial',
    ]);

    // El historial de movimientos muestra el monto anterior y el nuevo.
    const historial = await listarMovimientosDeTarjeta(gestor(), tarjeta.id, movimientos());
    expect(historial?.filas[1]).toMatchObject({
      tipo: 'Ajuste de monto',
      monto: 60_000,
      montoAnterior: 50_000,
    });
  });

  test('C.5 rechaza guardar sin cambios, y una tarjeta Bloqueada que nunca fue asignada también se edita', async () => {
    const tarjeta = await registrar('GC-0001');
    expect(rechazo(await accionesComo(gestor()).editar(await edicion(tarjeta)))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'No hay cambios que guardar: los datos son los mismos de la tarjeta.',
    });
    await bloquear(tarjeta);
    expect(
      datos(
        await accionesComo(gestor()).editar(
          await edicion(tarjeta, { fechaAdquisicion: '2026-11-24' }),
        ),
      ),
    ).toEqual({ id: tarjeta.id, version: 2 });
    // Sin cambio de monto, no queda un movimiento nuevo.
    expect((await movimientosDe(tarjeta)).map((movimiento) => movimiento.tipo)).toEqual([
      'REGISTRO',
      'CAMBIO_ESTADO',
    ]);
  });

  test('C.5 RN-16 una tarjeta que ya fue asignada, o que no está Disponible ni Bloqueada, no se edita', async () => {
    const asignada = await registrar('GC-0001');
    await asignar(asignada);
    expect(
      rechazo(
        await accionesComo(gestor()).editar(await edicion(asignada, { montoInicial: '70.000' })),
      ),
    ).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO', mensaje: YA_ASIGNADA });

    const anulada = await registrar('GC-0002');
    datos(
      await accionesComo(gestor()).anular({
        tarjetaId: anulada.id,
        version: 0,
        motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
        detalle: '',
        subestadoId: '',
      }),
    );
    expect(
      rechazo(
        await accionesComo(gestor()).editar(await edicion(anulada, { montoInicial: '70.000' })),
      ),
    ).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO', mensaje: 'Una tarjeta «Anulada» no se edita.' });
    expect((await db.tarjeta.findUniqueOrThrow({ where: { id: asignada.id } })).montoInicial).toBe(
      50_000,
    );
  });

  test('C.5 RN-14 rechaza un identificador repetido y un valor desactivado, salvo el que la tarjeta ya tenía', async () => {
    const tarjeta = await registrar('GC-0001');
    await registrar('GC-0002');
    expect(
      rechazo(
        await accionesComo(gestor()).editar(await edicion(tarjeta, { identificador: 'gc-0002 ' })),
      ).campos,
    ).toEqual({
      identificador: [
        'Ya existe una tarjeta con el identificador GC-0002. Revise el número: no se aceptan repetidos, aunque cambien las mayúsculas o los espacios.',
      ],
    });

    // El proveedor de la tarjeta se desactiva: la tarjeta lo conserva al editar otro dato.
    const administrar = accionesComo(contexto(administracion, ['admin.catalogos']));
    datos(
      await administrar.cambiarEstadoDeProveedor({
        id: catalogos?.proveedorId,
        version: 0,
        activo: false,
      }),
    );
    datos(await accionesComo(gestor()).editar(await edicion(tarjeta, { montoInicial: '55.000' })));
    // Otro proveedor desactivado no se acepta.
    const { id: otro } = datos(
      await administrar.crearProveedor({
        rut: '77.777.777-7',
        razonSocial: 'Otro Emisor SpA',
        nombreFantasia: '',
      }),
    );
    datos(await administrar.cambiarEstadoDeProveedor({ id: otro, version: 0, activo: false }));
    expect(
      rechazo(await accionesComo(gestor()).editar(await edicion(tarjeta, { proveedorId: otro })))
        .campos,
    ).toEqual({ proveedorId: ['El proveedor está desactivado. Elija otro.'] });
    expect(await version(tarjeta)).toBe(1);
  });

  test('C.5 revisa las fechas que cambian con las reglas del registro', async () => {
    const tarjeta = await registrar('GC-0001');
    const editar = async (cambios: Record<string, unknown>) =>
      rechazo(await accionesComo(gestor()).editar(await edicion(tarjeta, cambios))).campos;
    expect(await editar({ fechaAdquisicion: '2026-12-08' })).toEqual({
      fechaAdquisicion: ['La fecha de adquisición no puede ser posterior a hoy.'],
    });
    expect(await editar({ fechaVencimiento: '2026-12-06' })).toEqual({
      fechaVencimiento: [
        'La tarjeta ya venció: revise la fecha de vencimiento. Una tarjeta vencida no se registra.',
      ],
    });
    expect(await editar({ fechaVencimiento: '2026-11-01' })).toEqual({
      fechaVencimiento: ['La fecha de vencimiento no puede ser anterior a la de adquisición.'],
    });
    expect(await version(tarjeta)).toBe(0);
  });

  test('C.5 rechaza una versión vieja, exige «tarjetas.editar», y fuera del alcance la tarjeta no existe', async () => {
    const tarjeta = await registrar('GC-0001');
    const metropolitana = await registrar('GC-0002', 'R13');
    expect(
      rechazo(
        await accionesComo(gestor()).editar(
          await edicion(tarjeta, { montoInicial: '60.000', version: 3 }),
        ),
      ),
    ).toMatchObject(CONFLICTO);
    expect(
      rechazo(
        await accionesComo(gestor(['tarjetas.ver', 'tarjetas.ajustar_monto'])).editar(
          await edicion(tarjeta, { montoInicial: '60.000' }),
        ),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(
        await accionesComo(gestorDelBiobio()).editar(
          await edicion(metropolitana, { montoInicial: '60.000' }),
        ),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(await version(tarjeta)).toBe(0);
    expect(await version(metropolitana)).toBe(0);
  });
});

describe('C.5 RN-16 ajustar monto', () => {
  test('C.5 RN-16 después de la primera asignación el monto cambia solo con «Ajustar monto», que exige motivo y deja su movimiento y su evento en la bitácora', async () => {
    const tarjeta = await registrar('GC-0001');
    await asignar(tarjeta);
    const acciones = accionesComo(gestor());

    expect(
      rechazo(
        await acciones.ajustarMonto({
          tarjetaId: tarjeta.id,
          version: 1,
          montoNuevo: '45.000',
          detalle: '',
        }),
      ).campos,
    ).toEqual({ detalle: ['Indique el motivo.'] });

    avanzar(2);
    expect(
      datos(
        await acciones.ajustarMonto({
          tarjetaId: tarjeta.id,
          version: 1,
          montoNuevo: '45.000',
          detalle: MOTIVO_DEL_AJUSTE,
        }),
      ),
    ).toEqual({ id: tarjeta.id, version: 2 });
    expect(await db.tarjeta.findUniqueOrThrow({ where: { id: tarjeta.id } })).toMatchObject({
      montoInicial: 45_000,
      estado: 'ASIGNADA',
      version: 2,
    });
    expect((await movimientosDe(tarjeta)).at(-1)).toMatchObject({
      tipo: 'AJUSTE_MONTO',
      estadoAnterior: 'ASIGNADA',
      estadoNuevo: 'ASIGNADA',
      monto: 45_000,
      montoAnterior: 50_000,
      detalle: MOTIVO_DEL_AJUSTE,
      usuarioId: gestion.id,
      fecha: minuto(2),
    });
    expect((await eventosDe(tarjeta)).at(-1)).toMatchObject({
      modulo: 'tarjetas',
      accion: 'AJUSTAR_MONTO',
      usuarioId: gestion.id,
      entidadFolio: 'GC-0001',
      descripcion: 'Ajustó el monto de la tarjeta GC-0001 de $50.000 a $45.000',
      datosAntes: { montoInicial: 50_000 },
      datosDespues: { montoInicial: 45_000, motivo: MOTIVO_DEL_AJUSTE },
      resultado: 'OK',
    });

    // Con una versión vieja, se pide recargar.
    expect(
      rechazo(
        await acciones.ajustarMonto({
          tarjetaId: tarjeta.id,
          version: 1,
          montoNuevo: '40.000',
          detalle: MOTIVO_DEL_AJUSTE,
        }),
      ),
    ).toMatchObject(CONFLICTO);
  });

  test('C.5 RN-16 no ajusta el monto de una tarjeta sin asignar, ni de una Anulada, ni al mismo monto', async () => {
    const sinAsignar = await registrar('GC-0001');
    const acciones = accionesComo(gestor());
    const ajuste = { montoNuevo: '45.000', detalle: MOTIVO_DEL_AJUSTE };
    expect(
      rechazo(await acciones.ajustarMonto({ tarjetaId: sinAsignar.id, version: 0, ...ajuste })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta todavía no se asigna: su monto se corrige con «Editar».',
    });

    const asignada = await registrar('GC-0002');
    const asignacion = await asignar(asignada);
    expect(
      rechazo(
        await acciones.ajustarMonto({
          tarjetaId: asignada.id,
          version: 1,
          montoNuevo: '50.000',
          detalle: MOTIVO_DEL_AJUSTE,
        }),
      ).campos,
    ).toEqual({ montoNuevo: ['El monto asignado ya es $50.000. Escriba el monto nuevo.'] });

    // Se anula la asignación (vuelve a Disponible) y después la tarjeta.
    await anularAsignacionDePrueba(gestion, asignacion);
    datos(
      await acciones.anular({
        tarjetaId: asignada.id,
        version: 2,
        motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
        detalle: '',
        subestadoId: '',
      }),
    );
    expect(
      rechazo(await acciones.ajustarMonto({ tarjetaId: asignada.id, version: 3, ...ajuste })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El monto de una tarjeta «Anulada» ya no se ajusta.',
    });
    expect((await movimientosDe(asignada)).map((movimiento) => movimiento.tipo)).toEqual([
      'REGISTRO',
      'ASIGNACION',
      'ANULACION_ASIGNACION',
      'CAMBIO_ESTADO',
    ]);
  });

  test('C.5 ajustar el monto exige «tarjetas.ajustar_monto», y fuera del alcance la tarjeta no existe', async () => {
    const biobio = await registrar('GC-0001');
    const metropolitana = await registrar('GC-0002', 'R13');
    await asignar(biobio);
    await asignar(metropolitana);
    const ajuste = { version: 1, montoNuevo: '45.000', detalle: MOTIVO_DEL_AJUSTE };
    expect(
      rechazo(
        await accionesComo(gestor(['tarjetas.ver', 'tarjetas.editar'])).ajustarMonto({
          tarjetaId: biobio.id,
          ...ajuste,
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(
        await accionesComo(gestorDelBiobio()).ajustarMonto({
          tarjetaId: metropolitana.id,
          ...ajuste,
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(await version(biobio)).toBe(1);
    expect(await version(metropolitana)).toBe(1);
  });
});

describe('A.2 C.5 C.8 C.9 ficha de la tarjeta', () => {
  test('C.5 C.8 la ficha ofrece «Editar» antes de la primera asignación y «Ajustar monto» después, cada una con su permiso y su alcance, y muestra el saldo disponible', async () => {
    const tarjeta = await registrar('GC-0001');
    const antes = await obtenerFichaDeTarjeta(gestor(), tarjeta.id);
    expect(antes).toMatchObject({ montoInicial: 50_000, saldoDisponible: 50_000 });
    expect(antes?.acciones).toMatchObject({ editar: true, ajustarMonto: null });
    expect(
      (await obtenerFichaDeTarjeta(gestor(['tarjetas.ver']), tarjeta.id))?.acciones,
    ).toMatchObject({ editar: false, ajustarMonto: null });

    await asignar(tarjeta);
    expect((await obtenerFichaDeTarjeta(gestor(), tarjeta.id))?.acciones).toMatchObject({
      editar: false,
      ajustarMonto: { montoActual: 50_000 },
    });
    expect(
      (await obtenerFichaDeTarjeta(gestor(['tarjetas.ver', 'tarjetas.editar']), tarjeta.id))
        ?.acciones,
    ).toMatchObject({ editar: false, ajustarMonto: null });
    // Ve la tarjeta en todo el país, pero ajusta montos solo en la Región Metropolitana.
    const ajustaEnOtraRegion = conAlcances(gestion, [
      ['tarjetas.ver', TODO_EL_PAIS],
      ['tarjetas.ajustar_monto', METROPOLITANA],
    ]);
    expect((await obtenerFichaDeTarjeta(ajustaEnOtraRegion, tarjeta.id))?.acciones).toMatchObject({
      editar: false,
      ajustarMonto: null,
    });
  });

  test('C.1 C.5 el resumen muestra la adquisición, la custodia y el registro, y los datos para editar conservan el valor desactivado', async () => {
    const tarjeta = await registrar('GC-0001');
    const metropolitana = await registrar('GC-0002', 'R13');
    expect(await obtenerResumenDeTarjeta(gestor(), tarjeta.id)).toEqual({
      proveedor: 'SurCard · 76.123.456-0',
      origen: 'Orden de compra 4512-118-SE26',
      imputacion: '24.01.004 · Programa de apoyo a residencias (24-01-004)',
      cuentaContable: '5310101 · Gastos en bienes de consumo',
      montoInicial: 50_000,
      // Sin gastos, el saldo disponible es el monto asignado (RN-69; desde T4.4).
      totalGastado: 0,
      saldoDisponible: 50_000,
      fechaAdquisicion: new Date('2026-11-25T00:00:00.000Z'),
      fechaVencimiento: new Date('2027-12-31T00:00:00.000Z'),
      unidad: 'R08 · Dirección Regional del Biobío',
      region: 'Biobío',
      lote: null,
      registradaEn: expect.any(Date),
      registradaPor: gestion.nombre,
      asignacionVigente: null,
    });
    expect(await obtenerResumenDeTarjeta(visorMetropolitano(), tarjeta.id)).toBe(null);

    datos(
      await accionesComo(contexto(administracion, ['admin.catalogos'])).cambiarEstadoDeProveedor({
        id: catalogos?.proveedorId,
        version: 0,
        activo: false,
      }),
    );
    const enPantalla = await datosParaEditarTarjeta(gestor(), tarjeta.id);
    expect(enPantalla?.impedimento).toBe(null);
    expect(enPantalla?.tarjeta.valores).toEqual({
      identificador: 'GC-0001',
      proveedorId: catalogos?.proveedorId,
      origenId: catalogos?.origenId,
      montoInicial: '50000',
      imputacionId: catalogos?.imputacionId,
      cuentaContableId: catalogos?.cuentaId,
      fechaAdquisicion: '2026-11-25',
      fechaVencimiento: '2027-12-31',
    });
    expect(enPantalla?.opciones.proveedores).toEqual([
      expect.objectContaining({
        valor: catalogos?.proveedorId,
        etiqueta: 'SurCard · 76.123.456-0 (desactivado)',
      }),
    ]);

    await asignar(tarjeta);
    expect((await datosParaEditarTarjeta(gestor(), tarjeta.id))?.impedimento).toBe(YA_ASIGNADA);
    expect(await datosParaEditarTarjeta(gestorDelBiobio(), metropolitana.id)).toBe(null);
    await expect(
      datosParaEditarTarjeta(gestor(['tarjetas.ver']), tarjeta.id),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);
  });

  test('A.2 la trazabilidad muestra en una línea de tiempo cada paso con su etapa, usuario, fecha y hora, y el vencimiento a nombre del Sistema', async () => {
    const tarjeta = await registrar('GC-0001');
    const acciones = accionesComo(gestor());
    avanzar(1);
    await bloquear(tarjeta);
    avanzar(2);
    datos(
      await acciones.desbloquear({
        tarjetaId: tarjeta.id,
        version: 1,
        detalle: RECUPERADA,
        subestadoId: '',
      }),
    );
    avanzar(3);
    await asignar(tarjeta);
    avanzar(4);
    datos(
      await acciones.ajustarMonto({
        tarjetaId: tarjeta.id,
        version: 3,
        montoNuevo: '45.000',
        detalle: MOTIVO_DEL_AJUSTE,
      }),
    );

    const linea = await lineaDeTrazabilidad(gestor(), tarjeta.id, movimientos());
    expect(linea?.total).toBe(5);
    const estado = (etiqueta: string) => ({ etiqueta, tono: expect.any(String) });
    expect(linea?.pasos).toEqual([
      {
        id: expect.any(String),
        fecha: T0,
        etapa: 'Adquisición',
        titulo: 'Registro',
        descripcion: [
          'Adquirida el 25-11-2026 a SurCard · 76.123.456-0, con Orden de compra 4512-118-SE26.',
          'Registrada en el registro individual.',
          'Monto asignado: $50.000.',
          'Queda en custodia de R08 · Dirección Regional del Biobío.',
        ],
        motivo: null,
        estado: estado('Disponible'),
        usuario: gestion.nombre,
      },
      {
        id: expect.any(String),
        fecha: minuto(1),
        etapa: 'Estado',
        titulo: 'Cambio de estado',
        descripcion: ['Pasó de «Disponible» a «Bloqueada».'],
        motivo: 'Robo',
        estado: estado('Bloqueada'),
        usuario: gestion.nombre,
      },
      {
        id: expect.any(String),
        fecha: minuto(2),
        etapa: 'Estado',
        titulo: 'Cambio de estado',
        descripcion: ['Pasó de «Bloqueada» a «Disponible».'],
        motivo: RECUPERADA,
        estado: estado('Disponible'),
        usuario: gestion.nombre,
      },
      {
        id: expect.any(String),
        fecha: minuto(3),
        etapa: 'Asignación',
        titulo: 'Asignación',
        descripcion: [
          'Pasó de «Disponible» a «Asignada».',
          'Custodia: R08 · Dirección Regional del Biobío.',
          `Responsable: ${gestion.nombre}.`,
          'Asignación ASG-2026-000001.',
          'Monto: $50.000.',
        ],
        motivo: 'Alimentación',
        estado: estado('Asignada'),
        usuario: gestion.nombre,
      },
      {
        id: expect.any(String),
        fecha: minuto(4),
        etapa: 'Movimientos de saldo',
        titulo: 'Ajuste de monto',
        descripcion: ['El monto asignado pasó de $50.000 a $45.000.'],
        motivo: MOTIVO_DEL_AJUSTE,
        estado: estado('Asignada'),
        usuario: gestion.nombre,
      },
    ]);
    // Se pagina en el servidor.
    expect(
      await lineaDeTrazabilidad(gestor(), tarjeta.id, movimientos({ tamano: '10', pagina: '2' })),
    ).toEqual({ pasos: [], total: 5 });

    // El vencimiento diario lo hace la plataforma: el paso queda a nombre del Sistema.
    const porVencer = await registrar('GC-0002', 'R08', { fechaVencimiento: '2026-12-10' });
    await db.$transaction((tx) => vencerTarjetas(tx, new Date('2026-12-11T03:10:00.000Z')));
    const pasos = (await lineaDeTrazabilidad(gestor(), porVencer.id, movimientos()))?.pasos;
    expect(pasos?.at(-1)).toMatchObject({
      etapa: 'Estado',
      titulo: 'Vencimiento',
      descripcion: ['Pasó de «Disponible» a «Vencida».'],
      estado: estado('Vencida'),
      usuario: null,
    });

    // Fuera del alcance, la tarjeta no existe.
    expect(await lineaDeTrazabilidad(visorMetropolitano(), tarjeta.id, movimientos())).toBe(null);
  });
});

/**
 * Una transacción que hace su trabajo y espera `puedeConfirmar` antes de confirmar: deja tomada la
 * fila que cambió, para que otro cambio la espere.
 */
function transaccionQueEspera(): {
  enTransaccion: DependenciasDelCliente['enTransaccion'];
  confirmar: () => void;
} {
  let confirmar: () => void = () => undefined;
  const puedeConfirmar = new Promise<void>((resolver) => {
    confirmar = resolver;
  });
  return {
    enTransaccion: (trabajo) =>
      db.$transaction(async (tx) => {
        const resultado = await trabajo(tx);
        await puedeConfirmar;
        return resultado;
      }),
    confirmar: () => confirmar(),
  };
}

async function esperarA(condicion: () => Promise<boolean>): Promise<void> {
  const limite = performance.now() + 5_000;
  while (!(await condicion())) {
    if (performance.now() > limite) throw new Error('La condición no se cumplió a tiempo.');
    await new Promise((resolver) => setTimeout(resolver, 20));
  }
}

/** Bloqueos de fila tomados sobre `tabla` por una transacción abierta. */
async function leerBloqueos(tabla: string): Promise<number> {
  const [fila] = await clienteDueno().$queryRaw<{ cantidad: bigint }[]>`
    SELECT count(*) AS cantidad
      FROM pg_locks l
      JOIN pg_class c ON c.oid = l.relation
     WHERE c.relname = ${tabla} AND l.mode = 'RowExclusiveLock' AND l.granted`;
  return Number(fila?.cantidad ?? 0);
}

/** Sesiones que esperan una fila tomada por otra transacción. */
async function esperandoUnaFila(): Promise<number> {
  const [fila] = await clienteDueno().$queryRaw<{ cantidad: bigint }[]>`
    SELECT count(*) AS cantidad FROM pg_locks WHERE NOT granted`;
  return Number(fila?.cantidad ?? 0);
}

describe('C.5 cambios simultáneos', () => {
  test('C.5 dos ediciones simultáneas de la misma tarjeta no se pisan: la primera se guarda y la segunda pide recargar', async () => {
    const tarjeta = await registrar('GC-0001');
    const primeraEdicion = await edicion(tarjeta, { montoInicial: '60.000' });
    const segundaEdicion = await edicion(tarjeta, { montoInicial: '70.000' });

    // La primera edición hace su cambio y espera antes de confirmar, con la fila tomada.
    const { enTransaccion, confirmar } = transaccionQueEspera();
    const primera = accionesComo(gestor(), enTransaccion).editar(primeraEdicion);
    await esperarA(async () => (await leerBloqueos('tarjeta')) > 0);
    // La segunda leyó la misma versión: espera la fila hasta que la primera confirma.
    const segunda = accionesComo(gestorDelBiobio()).editar(segundaEdicion);
    await esperarA(async () => (await esperandoUnaFila()) > 0);
    confirmar();

    expect(datos(await primera)).toEqual({ id: tarjeta.id, version: 1 });
    expect(rechazo(await segunda)).toMatchObject(CONFLICTO);
    expect(await db.tarjeta.findUniqueOrThrow({ where: { id: tarjeta.id } })).toMatchObject({
      montoInicial: 60_000,
      version: 1,
    });
    expect((await movimientosDe(tarjeta)).map(({ tipo }) => tipo)).toEqual([
      'REGISTRO',
      'AJUSTE_MONTO',
    ]);
  });

  test('C.5 RN-16 dos ajustes de monto simultáneos de la misma tarjeta no se pisan: el primero se guarda y el segundo pide recargar', async () => {
    const tarjeta = await registrar('GC-0001');
    await asignar(tarjeta);
    const ajuste = (montoNuevo: string) => ({
      tarjetaId: tarjeta.id,
      version: 1,
      montoNuevo,
      detalle: MOTIVO_DEL_AJUSTE,
    });

    const { enTransaccion, confirmar } = transaccionQueEspera();
    const primero = accionesComo(gestor(), enTransaccion).ajustarMonto(ajuste('45.000'));
    await esperarA(async () => (await leerBloqueos('tarjeta')) > 0);
    const segundo = accionesComo(gestorDelBiobio()).ajustarMonto(ajuste('40.000'));
    await esperarA(async () => (await esperandoUnaFila()) > 0);
    confirmar();

    expect(datos(await primero)).toEqual({ id: tarjeta.id, version: 2 });
    expect(rechazo(await segundo)).toMatchObject(CONFLICTO);
    expect(await db.tarjeta.findUniqueOrThrow({ where: { id: tarjeta.id } })).toMatchObject({
      montoInicial: 45_000,
      version: 2,
    });
    expect((await movimientosDe(tarjeta)).map(({ tipo }) => tipo)).toEqual([
      'REGISTRO',
      'ASIGNACION',
      'AJUSTE_MONTO',
    ]);
  });
});
