import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
  type DependenciasDelCliente,
} from '@/server/acciones/cliente';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import {
  datosParaAsignar,
  LISTADO_DE_ASIGNACIONES,
  LISTADO_DE_TARJETAS_PARA_ASIGNAR,
  listarAsignaciones,
  obtenerDetalleDeAsignacion,
  opcionesDelListadoDeAsignaciones,
  origenesParaAsignar,
  tarjetasParaAsignar,
} from '@/server/consultas/asignaciones';
import { historialDeAsignacion, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { LISTADO_DE_TARJETAS, listarTarjetas } from '@/server/consultas/listado-de-tarjetas';
import {
  LISTADO_DE_MOVIMIENTOS,
  lineaDeTrazabilidad,
  obtenerFichaDeTarjeta,
  obtenerResumenDeTarjeta,
} from '@/server/consultas/tarjetas';
import { db } from '@/server/db';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { vencerTarjetas } from '@/server/servicios/estados-de-tarjeta';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Asignación (T3.2: D.1, D.2, D.4; RN-02, RN-08, RN-27 a RN-29, RN-33 y supuestos de T3.2 en
 * docs/05-reglas-de-negocio.md): registrar y anular asignaciones con el cliente de acciones y la
 * bitácora reales, el listado, el detalle, las opciones del asistente y lo que muestra después la
 * tarjeta. El reloj queda fijo el 08-12-2026 a mediodía en Chile, y avanza un minuto entre un cambio
 * y el siguiente.
 */

const T0 = new Date('2026-12-08T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const NUBLE = ['/nac/r16/'];
const METROPOLITANA = ['/nac/r13/'];
const DE_LA_RESIDENCIA = ['/nac/r08/rf-041/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
const DEL_BIOBIO = 'R08 · Dirección Regional del Biobío';
const DE_NUBLE = 'R16 · Dirección Regional de Ñuble';
const RESIDENCIA = 'RF-041 · Residencia Familiar RF-041';
const CENTRO_DEL_BIOBIO = 'CR-R08 · Programa regional del Biobío';
const CENTRO_DE_LA_RESIDENCIA = 'CR-041 · Residencia Familiar RF-041';
const EMITIDA = { etiqueta: 'Emitida', tono: 'advertencia' };
const ANULADA = { etiqueta: 'Anulada', tono: 'neutro' };
const DETALLE_DE_LA_FINALIDAD = 'Útiles escolares para el inicio del año.';
const FORMATO_DEL_BENEFICIARIO =
  'Escriba solo el código interno del beneficiario, como NNA-000123: letras, un guion y números. No escriba su nombre ni su RUN.';

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Centro = { id: string; codigo: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };
type EntradaDeAsignacion = {
  tarjetas: { tarjetaId: string; beneficiario: string }[];
  centroId: string;
  responsableId: string;
  finalidadId: string;
  finalidadDetalle: string;
};

let r08: Unidad;
let r16: Unidad;
let residencia: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let directora: Persona;
let encargadaDeNuble: Persona;
let centroDelBiobio: Centro;
let centroDeLaResidencia: Centro;
let centroDeNuble: Centro;
let alimentacion: string;
let catalogos: Catalogos | undefined;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  r08 = await unidad('R08');
  r16 = await unidad('R16');
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  residencia = await crearResidencia('RF-041');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08, 'Encargado');
  directora = await persona('Directora de la residencia', 'directora@ejemplo.cl', residencia);
  encargadaDeNuble = await persona('Encargada de Ñuble', 'nuble@ejemplo.cl', r16);
  centroDelBiobio = await crearCentro('CR-R08', 'Programa regional del Biobío', r08);
  centroDeLaResidencia = await crearCentro('CR-041', 'Residencia Familiar RF-041', residencia);
  centroDeNuble = await crearCentro('CR-R16', 'Programa regional de Ñuble', r16);
  alimentacion = await valor('FINALIDAD_ASIGNACION', 'ALIMENTACION');
  catalogos = undefined;
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

async function unidad(codigo: string): Promise<Unidad> {
  return db.unidadOrganizacional.findUniqueOrThrow({
    where: { codigo },
    select: { id: true, codigo: true },
  });
}

async function persona(
  nombre: string,
  correo: string,
  unidadPrincipal?: Unidad,
  cargo?: string,
): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({
    nombre,
    correo,
    cargo,
    clave: 'clave-de-prueba-larga',
    unidadPrincipalId: unidadPrincipal?.id,
  });
  return { id, nombre };
}

/** El instante `minutos` después de T0. */
function minuto(minutos: number): Date {
  return new Date(T0.getTime() + minutos * 60_000);
}

/** Adelanta el reloj: los movimientos y las asignaciones quedan en orden. */
function avanzar(minutos: number): void {
  vi.setSystemTime(minuto(minutos));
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

/** Gestiona las tarjetas y las asignaciones en todo el país. */
function gestor(): ContextoDeUsuario {
  return contexto(gestion, [
    'tarjetas.ver',
    'tarjetas.crear',
    'tarjetas.cambiar_estado',
    'asignaciones.ver',
    'asignaciones.crear',
    'asignaciones.anular',
    'reportes.exportar',
  ]);
}

/** Asigna y anula asignaciones en el Biobío. */
function encargadoDelBiobio(
  permisos: readonly ClaveDePermiso[] = [
    'tarjetas.ver',
    'asignaciones.ver',
    'asignaciones.crear',
    'asignaciones.anular',
  ],
): ContextoDeUsuario {
  return contexto(encargado, permisos, BIOBIO);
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
    asignar: definirAccion(accionesDeAsignaciones.crearAsignacion),
    anularAsignacion: definirAccion(accionesDeAsignaciones.anularAsignacion),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    bloquear: definirAccion(accionesDeTarjetas.bloquearTarjeta),
    desbloquear: definirAccion(accionesDeTarjetas.desbloquearTarjeta),
    cambiarSubestado: definirAccion(accionesDeTarjetas.cambiarSubestado),
    exportar: definirAccion(accionesDeTarjetas.exportarTarjetas),
    crearProveedor: definirAccion(adquisicion.crearProveedor),
    crearOrigen: definirAccion(adquisicion.crearOrigen),
    crearImputacion: definirAccion(adquisicion.crearImputacion),
    crearCuenta: definirAccion(adquisicion.crearCuenta),
    crearUnidad: definirAccion(accionesDeUnidades.crearUnidad),
    crearCentro: definirAccion(accionesDeUnidades.crearCentro),
    cambiarEstadoDeCentro: definirAccion(accionesDeUnidades.cambiarEstadoDeCentro),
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

/** Un valor de catálogo por su código, por ejemplo la finalidad «Alimentación». */
async function valor(clave: string, codigo: string): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave }, codigo },
    select: { id: true },
  });
  return fila.id;
}

/** Una residencia bajo la Dirección Regional del Biobío, creada por la administración. */
async function crearResidencia(codigo: string): Promise<Unidad> {
  const { id } = datos(
    await accionesComo(contexto(administracion, ['admin.unidades'])).crearUnidad({
      tipo: 'RESIDENCIA_FAMILIAR',
      codigo,
      nombre: `Residencia Familiar ${codigo}`,
      padreId: r08.id,
    }),
  );
  return { id, codigo };
}

/** Un centro de responsabilidad de la unidad, creado por la administración (D.1). */
async function crearCentro(codigo: string, nombre: string, de: Unidad): Promise<Centro> {
  const { id } = datos(
    await accionesComo(contexto(administracion, ['admin.unidades'])).crearCentro({
      codigo,
      nombre,
      unidadId: de.id,
    }),
  );
  return { id, codigo };
}

async function desactivarCentro(centro: Centro): Promise<void> {
  const { version } = await db.centroResponsabilidad.findUniqueOrThrow({
    where: { id: centro.id },
  });
  datos(
    await accionesComo(contexto(administracion, ['admin.unidades'])).cambiarEstadoDeCentro({
      id: centro.id,
      version,
      activa: false,
    }),
  );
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

/** Registra una tarjeta Disponible de $50.000 en `custodia`, como lo hace el formulario. */
async function registrar(
  identificador: string,
  custodia: Unidad = r08,
  cambios: Record<string, unknown> = {},
): Promise<Tarjeta> {
  catalogos ??= await crearCatalogos();
  return datos(
    await accionesComo(gestor()).registrarTarjeta({
      identificador,
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      montoInicial: '50.000',
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
      fechaAdquisicion: '2026-11-25',
      fechaVencimiento: '2027-12-31',
      unidadCustodiaId: custodia.id,
      ...cambios,
    }),
  );
}

async function bloquear(tarjeta: Tarjeta, version = 0): Promise<void> {
  datos(
    await accionesComo(gestor()).bloquear({
      tarjetaId: tarjeta.id,
      version,
      motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
      detalle: '',
      subestadoId: '',
    }),
  );
}

/**
 * Asignación de las tarjetas al centro del Biobío, con el encargado como responsable, la finalidad
 * «Alimentación» y sin beneficiarios.
 */
function alCentroDelBiobio(
  tarjetas: readonly Tarjeta[],
  cambios: Partial<EntradaDeAsignacion> = {},
): EntradaDeAsignacion {
  return {
    tarjetas: tarjetas.map(({ id }) => ({ tarjetaId: id, beneficiario: '' })),
    centroId: centroDelBiobio.id,
    responsableId: encargado.id,
    finalidadId: alimentacion,
    finalidadDetalle: '',
    ...cambios,
  };
}

/** Asignación al centro de la residencia RF-041, con la directora como responsable. */
function aLaResidencia(
  tarjetas: readonly Tarjeta[],
  cambios: Partial<EntradaDeAsignacion> = {},
): EntradaDeAsignacion {
  return alCentroDelBiobio(tarjetas, {
    centroId: centroDeLaResidencia.id,
    responsableId: directora.id,
    ...cambios,
  });
}

function leer(tarjeta: Tarjeta) {
  return db.tarjeta.findUniqueOrThrow({
    where: { id: tarjeta.id },
    select: { estado: true, subestadoId: true, unidadCustodiaId: true, version: true },
  });
}

/** Movimientos de la tarjeta, del más antiguo al más reciente. */
function movimientosDe(tarjeta: Tarjeta) {
  return db.movimientoTarjeta.findMany({
    where: { tarjetaId: tarjeta.id },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
  });
}

/** Eventos de la bitácora con esa acción del módulo de asignaciones, en su orden. */
function eventosDe(accion: string) {
  return db.eventoAuditoria.findMany({
    where: { modulo: 'asignaciones', accion, resultado: 'OK' },
    orderBy: { id: 'asc' },
  });
}

/** Ninguna asignación registrada ni tarjeta asignada. */
async function sinAsignaciones(): Promise<void> {
  expect(await db.asignacion.count()).toBe(0);
  expect(await db.asignacionTarjeta.count()).toBe(0);
  expect(await db.movimientoTarjeta.count({ where: { tipo: 'ASIGNACION' } })).toBe(0);
  expect(await db.tarjeta.count({ where: { estado: 'ASIGNADA' } })).toBe(0);
}

const movimientos = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_MOVIMIENTOS);
const historial = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
const listado = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_TARJETAS);
const asignaciones = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_ASIGNACIONES);
const paraAsignar = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_TARJETAS_PARA_ASIGNAR);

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

describe('D.1 D.2 D.4 registrar una asignación', () => {
  test('D.1 D.2 D.4 RN-02 RN-27 RN-29 asignar las tarjetas del caso C-03 las deja Asignadas, con su folio, su movimiento y sus eventos', async () => {
    // Caso C-03 (docs/09-datos-demo.md): GC-DEMO-0001 a 0010, Disponibles en el Biobío.
    const primera = await registrar('GC-DEMO-0001');
    const otras: Tarjeta[] = [];
    for (let numero = 2; numero <= 10; numero += 1) {
      otras.push(await registrar(`GC-DEMO-${String(numero).padStart(4, '0')}`));
    }
    const tarjetas = [primera, ...otras];
    avanzar(1);

    const resultado = datos(
      await accionesComo(encargadoDelBiobio()).asignar(
        alCentroDelBiobio(tarjetas, {
          // El beneficiario es opcional, por tarjeta, y se guarda sin espacios y en mayúsculas.
          tarjetas: tarjetas.map(({ id }, indice) => ({
            tarjetaId: id,
            beneficiario: indice === 0 ? ' nna-000123 ' : '',
          })),
        }),
      ),
    );
    expect(resultado).toEqual({ id: expect.any(String), folio: 'ASG-2026-000001', tarjetas: 10 });

    // Cada tarjeta queda Asignada, sin subestado y en custodia de la unidad del centro.
    for (const tarjeta of tarjetas) {
      expect(await leer(tarjeta)).toEqual({
        estado: 'ASIGNADA',
        subestadoId: null,
        unidadCustodiaId: r08.id,
        version: 1,
      });
    }
    // La asignación nace «Emitida», con su folio, la fecha de su registro y quién la registró.
    expect(await db.asignacion.findUniqueOrThrow({ where: { id: resultado.id } })).toMatchObject({
      folio: 'ASG-2026-000001',
      estado: 'EMITIDA',
      fechaAsignacion: minuto(1),
      centroResponsabilidadId: centroDelBiobio.id,
      unidadOrigenId: r08.id,
      unidadDestinoId: r08.id,
      responsableId: encargado.id,
      finalidadId: alimentacion,
      finalidadDetalle: null,
      creadoPorId: encargado.id,
      version: 0,
    });
    // Por tarjeta, el monto asignado de ese momento y el beneficiario, registrado en la unidad del
    // centro solo con su código.
    const beneficiario = await db.beneficiario.findUniqueOrThrow({
      where: { unidadId_codigo: { unidadId: r08.id, codigo: 'NNA-000123' } },
    });
    expect(beneficiario).toMatchObject({
      unidadId: r08.id,
      activo: true,
      creadoPorId: encargado.id,
    });
    const filas = await db.asignacionTarjeta.findMany({
      where: { asignacionId: resultado.id },
      orderBy: { tarjeta: { identificador: 'asc' } },
    });
    expect(filas.map(({ tarjetaId }) => tarjetaId)).toEqual(tarjetas.map(({ id }) => id));
    expect(filas.every((fila) => fila.activa && fila.monto === 50_000)).toBe(true);
    expect(filas.map(({ beneficiarioId }) => beneficiarioId)).toEqual([
      beneficiario.id,
      ...otras.map(() => null),
    ]);

    // Cada tarjeta deja su movimiento «Asignación», con la finalidad como motivo (RN-02).
    expect((await movimientosDe(primera)).map(({ tipo }) => tipo)).toEqual([
      'REGISTRO',
      'ASIGNACION',
    ]);
    expect((await movimientosDe(primera)).at(-1)).toMatchObject({
      estadoAnterior: 'DISPONIBLE',
      estadoNuevo: 'ASIGNADA',
      subestadoId: null,
      monto: 50_000,
      unidadOrigenId: r08.id,
      unidadDestinoId: r08.id,
      responsableDestinoId: encargado.id,
      motivoId: alimentacion,
      detalle: null,
      referenciaTipo: 'Asignacion',
      referenciaId: resultado.id,
      usuarioId: encargado.id,
      fecha: minuto(1),
    });
    expect(await db.movimientoTarjeta.count({ where: { tipo: 'ASIGNACION' } })).toBe(10);

    // El beneficiario nuevo, la asignación y cada tarjeta dejan su evento en la bitácora.
    const [eventoDelBeneficiario, ...eventos] = await eventosDe('ASIGNAR');
    expect(eventoDelBeneficiario).toMatchObject({
      usuarioId: encargado.id,
      entidadTipo: 'Beneficiario',
      entidadId: beneficiario.id,
      entidadFolio: 'NNA-000123',
      descripcion: `Registró el beneficiario NNA-000123 en ${DEL_BIOBIO}`,
      datosDespues: { codigo: 'NNA-000123', unidad: DEL_BIOBIO },
    });
    expect(eventos).toHaveLength(11);
    expect(eventos[0]).toMatchObject({
      usuarioId: encargado.id,
      entidadTipo: 'Asignacion',
      entidadId: resultado.id,
      entidadFolio: 'ASG-2026-000001',
      descripcion: `Registró la asignación ASG-2026-000001: 10 tarjetas al centro de responsabilidad CR-R08, con ${encargado.nombre} como responsable`,
      datosDespues: {
        folio: 'ASG-2026-000001',
        centroDeResponsabilidad: CENTRO_DEL_BIOBIO,
        unidadDeOrigen: DEL_BIOBIO,
        unidadDeDestino: DEL_BIOBIO,
        responsable: encargado.nombre,
        finalidad: 'Alimentación',
        tarjetas: tarjetas.map(({ identificador }) => identificador),
        beneficiarios: { 'GC-DEMO-0001': 'NNA-000123' },
      },
    });
    expect(eventos[1]).toMatchObject({
      entidadTipo: 'Tarjeta',
      entidadId: primera.id,
      entidadFolio: 'GC-DEMO-0001',
      descripcion: 'Asignó la tarjeta GC-DEMO-0001 con la asignación ASG-2026-000001',
      datosAntes: { estado: 'Disponible', unidadCustodia: DEL_BIOBIO },
      datosDespues: {
        estado: 'Asignada',
        unidadCustodia: DEL_BIOBIO,
        asignacion: 'ASG-2026-000001',
        responsable: encargado.nombre,
        finalidad: 'Alimentación',
      },
    });
  });

  test('D.1 RN-02 no se puede asignar una tarjeta vencida, bloqueada o fuera del alcance', async () => {
    const vencida = await registrar('GC-0001', r08, { fechaVencimiento: '2026-12-31' });
    const venceHoy = await registrar('GC-0002', r08, { fechaVencimiento: '2026-12-31' });
    const bloqueada = await registrar('GC-0003');
    const deNuble = await registrar('GC-0004', r16);
    await bloquear(bloqueada);
    const acciones = accionesComo(encargadoDelBiobio());

    // Bloqueada: solo se asignan tarjetas Disponibles.
    expect(rechazo(await acciones.asignar(alCentroDelBiobio([bloqueada])))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta GC-0003 está «Bloqueada»: solo se asignan tarjetas «Disponible».',
    });
    // Fuera del alcance de quien asigna, o inexistente, la tarjeta no existe, también junto con
    // otra del alcance.
    expect(rechazo(await acciones.asignar(alCentroDelBiobio([deNuble])))).toMatchObject(
      NO_ENCONTRADO,
    );
    expect(rechazo(await acciones.asignar(alCentroDelBiobio([venceHoy, deNuble])))).toMatchObject(
      NO_ENCONTRADO,
    );
    expect(
      rechazo(
        await acciones.asignar(alCentroDelBiobio([{ id: randomUUID(), identificador: 'GC-9999' }])),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    await sinAsignaciones();

    // Una tarjeta que vence hoy todavía se asigna: la tarea diaria la vence mañana.
    vi.setSystemTime(new Date('2026-12-31T15:00:00.000Z'));
    expect(datos(await acciones.asignar(alCentroDelBiobio([venceHoy])))).toMatchObject({
      folio: 'ASG-2026-000001',
      tarjetas: 1,
    });
    // Al día siguiente ya venció, aunque la tarea diaria todavía no la cambia a Vencida.
    vi.setSystemTime(new Date('2027-01-01T15:00:00.000Z'));
    expect(rechazo(await acciones.asignar(alCentroDelBiobio([vencida])))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta GC-0001 venció el 31-12-2026: no se puede asignar.',
    });
    // Ya Vencida por la tarea diaria (RN-07), tampoco.
    await db.$transaction((tx) => vencerTarjetas(tx, new Date()));
    expect(rechazo(await acciones.asignar(alCentroDelBiobio([vencida])))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta GC-0001 está «Vencida»: solo se asignan tarjetas «Disponible».',
    });

    // Solo la que vencía hoy quedó asignada.
    expect(await db.asignacionTarjeta.findMany({ select: { tarjetaId: true } })).toEqual([
      { tarjetaId: venceHoy.id },
    ]);
    expect(await leer(bloqueada)).toMatchObject({ estado: 'BLOQUEADA', version: 1 });
    expect(await leer(deNuble)).toMatchObject({ estado: 'DISPONIBLE', version: 0 });
    expect(await leer(vencida)).toMatchObject({ estado: 'VENCIDA', unidadCustodiaId: r08.id });
  });

  test('D.1 RN-27 asigna tarjetas de una misma unidad a un centro activo de esa unidad o de una que dependa de ella, que pasa a custodiarlas', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const deLaResidencia = await registrar('GC-0003', residencia);
    const comoGestor = accionesComo(gestor());
    const comoEncargado = accionesComo(encargadoDelBiobio());

    // Tarjetas de dos unidades.
    expect(
      rechazo(await comoGestor.asignar(alCentroDelBiobio([primera, deLaResidencia]))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        tarjetas: [
          `Las tarjetas de una asignación deben estar en la misma unidad: GC-0003 está en ${RESIDENCIA}.`,
        ],
      },
    });
    // Un centro de otra rama del árbol de unidades: primero se traspasan las tarjetas (RN-26).
    expect(
      rechazo(
        await comoGestor.asignar(
          alCentroDelBiobio([primera], {
            centroId: centroDeNuble.id,
            responsableId: encargadaDeNuble.id,
          }),
        ),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        centroId: [
          `El centro de responsabilidad debe ser de la unidad que custodia las tarjetas (${DEL_BIOBIO}) o de una unidad que dependa de ella.`,
        ],
      },
    });
    // Ni el de una unidad superior: las tarjetas de la residencia no van al centro del Biobío.
    expect(rechazo(await comoGestor.asignar(alCentroDelBiobio([deLaResidencia])))).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        centroId: [
          `El centro de responsabilidad debe ser de la unidad que custodia las tarjetas (${RESIDENCIA}) o de una unidad que dependa de ella.`,
        ],
      },
    });
    // Fuera del alcance de quien asigna, o inexistente, el centro no está en la lista.
    for (const centroId of [centroDeNuble.id, randomUUID()]) {
      expect(
        rechazo(await comoEncargado.asignar(alCentroDelBiobio([primera], { centroId }))),
      ).toMatchObject({
        tipo: 'VALIDACION',
        campos: { centroId: ['Elija el centro de responsabilidad de la lista.'] },
      });
    }
    // Un centro desactivado no recibe tarjetas.
    await desactivarCentro(centroDeLaResidencia);
    expect(rechazo(await comoEncargado.asignar(aLaResidencia([primera])))).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        centroId: ['El centro de responsabilidad CR-041 está desactivado. Elija uno activo.'],
      },
    });
    await sinAsignaciones();

    // Al centro activo de una unidad que depende de la de origen: esa unidad pasa a custodiarlas.
    const programaDeVerano = await crearCentro(
      'CR-041-B',
      'Programa de verano de la residencia',
      residencia,
    );
    const { id } = datos(
      await comoEncargado.asignar(
        aLaResidencia([segunda, primera], { centroId: programaDeVerano.id }),
      ),
    );
    for (const tarjeta of [primera, segunda]) {
      expect(await leer(tarjeta)).toMatchObject({
        estado: 'ASIGNADA',
        unidadCustodiaId: residencia.id,
        version: 1,
      });
    }
    expect(await db.asignacion.findUniqueOrThrow({ where: { id } })).toMatchObject({
      centroResponsabilidadId: programaDeVerano.id,
      unidadOrigenId: r08.id,
      unidadDestinoId: residencia.id,
      responsableId: directora.id,
    });
    expect((await movimientosDe(primera)).at(-1)).toMatchObject({
      tipo: 'ASIGNACION',
      unidadOrigenId: r08.id,
      unidadDestinoId: residencia.id,
      responsableDestinoId: directora.id,
    });
  });

  test('D.2 el responsable es una persona activa del alcance, de la unidad del centro o de una superior', async () => {
    const tarjeta = await registrar('GC-0001');
    const acciones = accionesComo(encargadoDelBiobio());
    const campos = async (entrada: EntradaDeAsignacion) => rechazo(await acciones.asignar(entrada));

    // La directora es de una unidad que depende de la del centro, no de una superior.
    expect(
      await campos(alCentroDelBiobio([tarjeta], { responsableId: directora.id })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        responsableId: [
          `El responsable debe pertenecer a la unidad del centro de responsabilidad (${DEL_BIOBIO}) o a una unidad superior.`,
        ],
      },
    });
    // Fuera del alcance de quien asigna, o inexistente, no está en la lista: la gestión nacional es
    // de la Dirección Nacional, fuera del alcance del encargado.
    for (const responsableId of [gestion.id, encargadaDeNuble.id, randomUUID()]) {
      expect(await campos(alCentroDelBiobio([tarjeta], { responsableId }))).toMatchObject({
        tipo: 'VALIDACION',
        campos: { responsableId: ['Elija al responsable de la lista.'] },
      });
    }
    // Una cuenta bloqueada no es responsable.
    await db.user.update({ where: { id: directora.id }, data: { estado: 'BLOQUEADO' } });
    expect(await campos(aLaResidencia([tarjeta]))).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        responsableId: [
          'Directora de la residencia no tiene la cuenta activa. Elija a otra persona.',
        ],
      },
    });
    await sinAsignaciones();

    // En el centro de la residencia responde el encargado, de la unidad superior.
    const { id } = datos(
      await acciones.asignar(aLaResidencia([tarjeta], { responsableId: encargado.id })),
    );
    expect(await db.asignacion.findUniqueOrThrow({ where: { id } })).toMatchObject({
      unidadDestinoId: residencia.id,
      responsableId: encargado.id,
    });
  });

  test('D.4 RN-28 la finalidad es un valor activo de su catálogo, con un detalle libre que es obligatorio con «Otro»', async () => {
    const tarjeta = await registrar('GC-0001');
    const acciones = accionesComo(encargadoDelBiobio());
    const otro = await valor('FINALIDAD_ASIGNACION', 'OTRO');
    const campos = async (cambios: Partial<EntradaDeAsignacion>) =>
      rechazo(await acciones.asignar(alCentroDelBiobio([tarjeta], cambios)));

    expect(await campos({ finalidadId: otro })).toMatchObject({
      tipo: 'VALIDACION',
      campos: { finalidadDetalle: ['Con la finalidad «Otro», escriba el detalle.'] },
    });
    expect(await campos({ finalidadId: otro, finalidadDetalle: 'Útiles' })).toMatchObject({
      tipo: 'VALIDACION',
      campos: { finalidadDetalle: ['El detalle debe tener al menos 10 caracteres.'] },
    });
    expect(await campos({ finalidadDetalle: 'x'.repeat(501) })).toMatchObject({
      tipo: 'VALIDACION',
      campos: { finalidadDetalle: ['El detalle puede tener hasta 500 caracteres.'] },
    });
    // Un valor de otro catálogo, o inexistente, no está en la lista.
    for (const finalidadId of [await valor('MOTIVO_BLOQUEO', 'ROBO'), randomUUID()]) {
      expect(await campos({ finalidadId })).toMatchObject({
        tipo: 'VALIDACION',
        campos: { finalidadId: ['Elija un valor de la lista.'] },
      });
    }
    // Un valor que la administración desactivó ya no se elige.
    const vestuario = await valor('FINALIDAD_ASIGNACION', 'VESTUARIO');
    await db.itemCatalogo.update({ where: { id: vestuario }, data: { activo: false } });
    expect(await campos({ finalidadId: vestuario })).toMatchObject({
      tipo: 'VALIDACION',
      campos: { finalidadId: ['«Vestuario» está desactivado. Elija otro.'] },
    });
    await sinAsignaciones();

    // Con «Otro» y su detalle, el detalle queda en la asignación y en el movimiento.
    const { id } = datos(
      await acciones.asignar(
        alCentroDelBiobio([tarjeta], {
          finalidadId: otro,
          finalidadDetalle: DETALLE_DE_LA_FINALIDAD,
        }),
      ),
    );
    expect(await db.asignacion.findUniqueOrThrow({ where: { id } })).toMatchObject({
      finalidadId: otro,
      finalidadDetalle: DETALLE_DE_LA_FINALIDAD,
    });
    expect((await movimientosDe(tarjeta)).at(-1)).toMatchObject({
      tipo: 'ASIGNACION',
      motivoId: otro,
      detalle: DETALLE_DE_LA_FINALIDAD,
    });
  });

  test('D.2 S-02 el beneficiario es opcional, por tarjeta, y se indica solo con su código interno', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const acciones = accionesComo(encargadoDelBiobio());
    const conBeneficiarios = (codigos: readonly string[]) =>
      alCentroDelBiobio([primera, segunda], {
        tarjetas: [primera, segunda].map(({ id }, indice) => ({
          tarjetaId: id,
          beneficiario: codigos[indice] ?? '',
        })),
      });

    // Un nombre o un RUN no caben en el campo.
    expect(rechazo(await acciones.asignar(conBeneficiarios(['', 'Juan Pérez'])))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { 'tarjetas.1.beneficiario': [FORMATO_DEL_BENEFICIARIO] },
    });
    expect(rechazo(await acciones.asignar(conBeneficiarios(['12.345.678-5'])))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { 'tarjetas.0.beneficiario': [FORMATO_DEL_BENEFICIARIO] },
    });
    // Un código desactivado se rechaza.
    await db.beneficiario.create({
      data: { codigo: 'NNA-000999', unidadId: r08.id, activo: false },
    });
    expect(rechazo(await acciones.asignar(conBeneficiarios(['', 'nna-000999'])))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { 'tarjetas.1.beneficiario': ['El beneficiario NNA-000999 está desactivado.'] },
    });
    await sinAsignaciones();
    // La base tampoco guarda un código con otro formato.
    await expect(
      db.beneficiario.create({ data: { codigo: 'JUAN PÉREZ', unidadId: r08.id } }),
    ).rejects.toThrow(/beneficiario_codigo_formato/);

    // Dos tarjetas del mismo beneficiario: el código se registra una vez, en la unidad del centro.
    const { id } = datos(await acciones.asignar(conBeneficiarios([' nna-000123', 'NNA-000123'])));
    const beneficiarios = await db.beneficiario.findMany({
      where: { activo: true },
      select: { id: true, codigo: true, unidadId: true },
    });
    expect(beneficiarios).toEqual([
      { id: expect.any(String), codigo: 'NNA-000123', unidadId: r08.id },
    ]);
    const filas = await db.asignacionTarjeta.findMany({
      where: { asignacionId: id },
      select: { beneficiarioId: true },
    });
    expect(filas).toEqual([
      { beneficiarioId: beneficiarios[0]?.id },
      { beneficiarioId: beneficiarios[0]?.id },
    ]);
  });

  test('D.2 S-02 el código del beneficiario es único dentro de su unidad: en otra unidad es otro beneficiario, y cada uno se registra una vez, con su evento', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const tercera = await registrar('GC-0003');
    const acciones = accionesComo(encargadoDelBiobio());
    const delMismoCodigo = (tarjeta: Tarjeta) => ({
      tarjetas: [{ tarjetaId: tarjeta.id, beneficiario: 'NNA-000123' }],
    });

    // Al centro del Biobío, al de la residencia RF-041 y otra vez al de la residencia.
    datos(await acciones.asignar(alCentroDelBiobio([primera], delMismoCodigo(primera))));
    datos(await acciones.asignar(aLaResidencia([segunda], delMismoCodigo(segunda))));
    datos(await acciones.asignar(aLaResidencia([tercera], delMismoCodigo(tercera))));

    const enLaUnidad = (de: Unidad) =>
      db.beneficiario.findUniqueOrThrow({
        where: { unidadId_codigo: { unidadId: de.id, codigo: 'NNA-000123' } },
      });
    const delBiobio = await enLaUnidad(r08);
    const deLaResidencia = await enLaUnidad(residencia);
    expect(await db.beneficiario.count()).toBe(2);
    expect(
      await db.asignacionTarjeta.findMany({
        select: { tarjetaId: true, beneficiarioId: true },
        orderBy: { tarjeta: { identificador: 'asc' } },
      }),
    ).toEqual([
      { tarjetaId: primera.id, beneficiarioId: delBiobio.id },
      { tarjetaId: segunda.id, beneficiarioId: deLaResidencia.id },
      { tarjetaId: tercera.id, beneficiarioId: deLaResidencia.id },
    ]);
    // La tercera asignación usa el beneficiario que ya existe en la residencia, sin otro evento.
    const eventos = await db.eventoAuditoria.findMany({
      where: { entidadTipo: 'Beneficiario' },
      orderBy: { id: 'asc' },
    });
    expect(eventos.map(({ entidadId, descripcion }) => ({ entidadId, descripcion }))).toEqual([
      {
        entidadId: delBiobio.id,
        descripcion: `Registró el beneficiario NNA-000123 en ${DEL_BIOBIO}`,
      },
      {
        entidadId: deLaResidencia.id,
        descripcion: `Registró el beneficiario NNA-000123 en ${RESIDENCIA}`,
      },
    ]);
  });

  test('D.1 L.4 el evento de cada tarjeta registra el subestado que pierde al asignarse y al anularse su asignación', async () => {
    const tarjeta = await registrar('GC-0001');
    const enTransito = await valor('SUBESTADO_TARJETA', 'EN_TRANSITO');
    // La administración agregó un subestado para las tarjetas Asignadas.
    const { id: enUso } = await db.itemCatalogo.create({
      data: {
        catalogo: { connect: { clave: 'SUBESTADO_TARJETA' } },
        codigo: 'EN_USO',
        nombre: 'En uso',
        orden: 10,
        datos: { estado: 'ASIGNADA' },
      },
    });
    const elGestor = accionesComo(gestor());
    datos(
      await elGestor.cambiarSubestado({
        tarjetaId: tarjeta.id,
        version: 0,
        subestadoId: enTransito,
        detalle: 'Va camino a la residencia de Los Ángeles.',
      }),
    );
    avanzar(1);
    const { id } = datos(
      await accionesComo(encargadoDelBiobio()).asignar(alCentroDelBiobio([tarjeta])),
    );
    avanzar(2);
    datos(
      await elGestor.cambiarSubestado({
        tarjetaId: tarjeta.id,
        version: 2,
        subestadoId: enUso,
        detalle: 'El responsable ya la usa en sus compras.',
      }),
    );
    avanzar(3);
    datos(
      await accionesComo(encargadoDelBiobio()).anularAsignacion({
        asignacionId: id,
        version: 0,
        motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
        detalle: '',
      }),
    );

    const eventoDeLaTarjeta = (accion: string) =>
      db.eventoAuditoria.findFirstOrThrow({
        where: { modulo: 'asignaciones', accion, entidadTipo: 'Tarjeta', entidadId: tarjeta.id },
      });
    expect(await eventoDeLaTarjeta('ASIGNAR')).toMatchObject({
      datosAntes: { estado: 'Disponible', subestado: 'En tránsito' },
      datosDespues: { estado: 'Asignada', subestado: null },
    });
    expect(await eventoDeLaTarjeta('ANULAR')).toMatchObject({
      datosAntes: { estado: 'Asignada', subestado: 'En uso' },
      datosDespues: { estado: 'Disponible', subestado: null },
    });
    expect(await leer(tarjeta)).toMatchObject({
      estado: 'DISPONIBLE',
      subestadoId: null,
      version: 4,
    });
  });

  test('D.1 rechaza una asignación sin tarjetas, con más de 500 o con una tarjeta repetida', async () => {
    const tarjeta = await registrar('GC-0001');
    const acciones = accionesComo(encargadoDelBiobio());

    expect(rechazo(await acciones.asignar(alCentroDelBiobio([])))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { tarjetas: ['Elija al menos una tarjeta.'] },
    });
    const muchas = Array.from({ length: 501 }, () => ({ id: randomUUID(), identificador: '' }));
    expect(rechazo(await acciones.asignar(alCentroDelBiobio(muchas)))).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        tarjetas: ['Una asignación lleva hasta 500 tarjetas. Divídalas en varias asignaciones.'],
      },
    });
    expect(rechazo(await acciones.asignar(alCentroDelBiobio([tarjeta, tarjeta])))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { tarjetas: ['Hay una tarjeta repetida.'] },
    });
    await sinAsignaciones();
  });

  test('D.1 RN-02 si la administración deshabilita «Crear asignación», no se asigna ni se ofrece', async () => {
    const tarjeta = await registrar('GC-0001');
    await db.transicionConfig.updateMany({
      where: { entidad: 'TARJETA', regla: 'RN-02' },
      data: { activa: false },
    });

    expect(
      rechazo(await accionesComo(encargadoDelBiobio()).asignar(alCentroDelBiobio([tarjeta]))),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La administración deshabilitó «Crear asignación» para las tarjetas «Disponible».',
    });
    await sinAsignaciones();
    expect((await obtenerFichaDeTarjeta(encargadoDelBiobio(), tarjeta.id))?.acciones.asignar).toBe(
      null,
    );
  });

  test('D.1 sin el permiso para asignar, registrar una asignación responde «sin permiso», el asistente no responde y nada cambia', async () => {
    const tarjeta = await registrar('GC-0001');
    const soloVe = encargadoDelBiobio(['tarjetas.ver', 'asignaciones.ver']);

    expect(rechazo(await accionesComo(soloVe).asignar(alCentroDelBiobio([tarjeta])))).toMatchObject(
      SIN_PERMISO,
    );
    await sinAsignaciones();
    expect(await leer(tarjeta)).toMatchObject({ estado: 'DISPONIBLE', version: 0 });

    await expect(origenesParaAsignar(soloVe)).rejects.toThrow(ErrorSinPermiso);
    await expect(tarjetasParaAsignar(soloVe, paraAsignar({ origen: r08.id }))).rejects.toThrow(
      ErrorSinPermiso,
    );
    await expect(datosParaAsignar(soloVe, r08.id)).rejects.toThrow(ErrorSinPermiso);
    expect((await obtenerFichaDeTarjeta(soloVe, tarjeta.id))?.acciones.asignar).toBe(null);
  });

  test('D.1 si otra persona cambia una de las tarjetas mientras se registra la asignación, se rechaza completa y pide recargar', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const enTransito = await valor('SUBESTADO_TARJETA', 'EN_TRANSITO');

    // El cambio de subestado hace su cambio y espera antes de confirmar, con la fila tomada.
    let confirmar: () => void = () => undefined;
    const puedeConfirmar = new Promise<void>((resolver) => {
      confirmar = resolver;
    });
    const esperaAntesDeConfirmar: DependenciasDelCliente['enTransaccion'] = (trabajo) =>
      db.$transaction(async (tx) => {
        const resultado = await trabajo(tx);
        await puedeConfirmar;
        return resultado;
      });
    const cambio = accionesComo(gestor(), esperaAntesDeConfirmar).cambiarSubestado({
      tarjetaId: segunda.id,
      version: 0,
      subestadoId: enTransito,
      detalle: 'Va camino a la residencia de Los Ángeles.',
    });
    await esperarA(async () => (await leerBloqueos('tarjeta')) > 0);

    // La asignación leyó la versión anterior: espera la fila hasta que el cambio confirma.
    const asignacion = accionesComo(encargadoDelBiobio()).asignar(
      alCentroDelBiobio([primera, segunda]),
    );
    await esperarA(async () => (await esperandoUnaFila()) > 0);
    confirmar();

    expect(datos(await cambio)).toMatchObject({ estado: 'DISPONIBLE', version: 1 });
    expect(rechazo(await asignacion)).toMatchObject(CONFLICTO);
    expect(await leer(primera)).toMatchObject({ estado: 'DISPONIBLE', version: 0 });
    expect(await leer(segunda)).toMatchObject({
      estado: 'DISPONIBLE',
      subestadoId: enTransito,
      version: 1,
    });
    await sinAsignaciones();
  });

  test('D.1 RN-29 el folio lleva el año de la fecha de la asignación en Chile, también en la noche de Año Nuevo, y no se corta al pasar de 999.999', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const tercera = await registrar('GC-0003');
    const acciones = accionesComo(encargadoDelBiobio());

    // El 31-12-2026 a las 23:30 en Chile ya es 01-01-2027 en UTC.
    vi.setSystemTime(new Date('2027-01-01T02:30:00.000Z'));
    expect(datos(await acciones.asignar(alCentroDelBiobio([primera])))).toMatchObject({
      folio: 'ASG-2026-000001',
    });
    // A las 00:30 del 01-01-2027 en Chile, el año nuevo. El correlativo no se reinicia.
    vi.setSystemTime(new Date('2027-01-01T03:30:00.000Z'));
    expect(datos(await acciones.asignar(alCentroDelBiobio([segunda])))).toMatchObject({
      folio: 'ASG-2027-000002',
    });
    await clienteDueno().$executeRaw`SELECT setval('folio_asignacion_seq', 999999)`;
    expect(datos(await acciones.asignar(alCentroDelBiobio([tercera])))).toMatchObject({
      folio: 'ASG-2027-1000000',
    });
  });
});

describe('D.1 RN-08 RN-33 anular una asignación', () => {
  test('D.1 RN-08 RN-33 anular una asignación devuelve sus tarjetas a Disponible en la unidad de origen, y se pueden volver a asignar', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const errorEnLaAsignacion = await valor(
      'MOTIVO_ANULACION_ASIGNACION',
      'ERROR_EN_LA_ASIGNACION',
    );
    avanzar(1);
    const { id } = datos(
      await accionesComo(encargadoDelBiobio()).asignar(aLaResidencia([primera, segunda])),
    );

    avanzar(2);
    expect(
      datos(
        await accionesComo(encargadoDelBiobio()).anularAsignacion({
          asignacionId: id,
          version: 0,
          motivoId: errorEnLaAsignacion,
          detalle: '',
        }),
      ),
    ).toEqual({ id, folio: 'ASG-2026-000001', tarjetas: 2, vencidas: 0 });

    // Las tarjetas vuelven a Disponible, sin subestado, en custodia de la unidad de origen.
    for (const tarjeta of [primera, segunda]) {
      expect(await leer(tarjeta)).toEqual({
        estado: 'DISPONIBLE',
        subestadoId: null,
        unidadCustodiaId: r08.id,
        version: 2,
      });
    }
    // La asignación queda «Anulada», con el motivo, quién y cuándo, y deja de ser la vigente.
    expect(await db.asignacion.findUniqueOrThrow({ where: { id } })).toMatchObject({
      estado: 'ANULADA',
      motivoAnulacionId: errorEnLaAsignacion,
      detalleAnulacion: null,
      anuladaEn: minuto(2),
      anuladaPorId: encargado.id,
      version: 1,
    });
    expect(
      await db.asignacionTarjeta.findMany({
        where: { asignacionId: id },
        select: { activa: true },
      }),
    ).toEqual([{ activa: false }, { activa: false }]);
    // Cada tarjeta deja su movimiento «Anulación de la asignación».
    expect((await movimientosDe(primera)).map(({ tipo }) => tipo)).toEqual([
      'REGISTRO',
      'ASIGNACION',
      'ANULACION_ASIGNACION',
    ]);
    expect((await movimientosDe(primera)).at(-1)).toMatchObject({
      estadoAnterior: 'ASIGNADA',
      estadoNuevo: 'DISPONIBLE',
      subestadoId: null,
      unidadOrigenId: residencia.id,
      unidadDestinoId: r08.id,
      responsableOrigenId: directora.id,
      motivoId: errorEnLaAsignacion,
      referenciaTipo: 'Asignacion',
      referenciaId: id,
      usuarioId: encargado.id,
      fecha: minuto(2),
    });
    // La bitácora guarda el evento de la asignación y el de cada tarjeta.
    const eventos = await eventosDe('ANULAR');
    expect(eventos.map(({ descripcion }) => descripcion)).toEqual([
      'Anuló la asignación ASG-2026-000001: 2 tarjetas volvieron a R08',
      'Anuló la asignación ASG-2026-000001 de la tarjeta GC-0001',
      'Anuló la asignación ASG-2026-000001 de la tarjeta GC-0002',
    ]);
    expect(eventos[0]).toMatchObject({
      entidadTipo: 'Asignacion',
      entidadId: id,
      entidadFolio: 'ASG-2026-000001',
      datosAntes: { estado: 'Emitida' },
      datosDespues: { estado: 'Anulada', motivo: 'Error en la asignación' },
    });

    // Se vuelven a asignar, y la nueva asignación es la vigente.
    avanzar(3);
    const nueva = datos(
      await accionesComo(encargadoDelBiobio()).asignar(alCentroDelBiobio([primera])),
    );
    expect(nueva).toMatchObject({ folio: 'ASG-2026-000002', tarjetas: 1 });
    expect(
      await db.asignacionTarjeta.findMany({
        where: { tarjetaId: primera.id, activa: true },
        select: { asignacionId: true },
      }),
    ).toEqual([{ asignacionId: nueva.id }]);
    expect(await leer(primera)).toMatchObject({ estado: 'ASIGNADA', unidadCustodiaId: r08.id });
  });

  test('D.1 RN-08 RN-33 anular exige un motivo, la versión que se leyó y que sus tarjetas sigan Asignadas', async () => {
    const tarjeta = await registrar('GC-0001');
    const { id } = datos(
      await accionesComo(encargadoDelBiobio()).asignar(alCentroDelBiobio([tarjeta])),
    );
    const acciones = accionesComo(encargadoDelBiobio());
    const cambioDeResponsable = await valor('MOTIVO_ANULACION_ASIGNACION', 'CAMBIO_DE_RESPONSABLE');
    const anular = async (cambios: Record<string, unknown> = {}) =>
      acciones.anularAsignacion({
        asignacionId: id,
        version: 0,
        motivoId: cambioDeResponsable,
        detalle: '',
        ...cambios,
      });

    // Con «Otro», el detalle es obligatorio. Un motivo de otro catálogo no está en la lista.
    expect(
      rechazo(await anular({ motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'OTRO') })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { detalle: ['Con el motivo «Otro», escriba el detalle.'] },
    });
    expect(
      rechazo(await anular({ motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO') })),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { motivoId: ['Elija un valor de la lista.'] } });
    // Con una versión que no es la vigente, pide recargar.
    expect(rechazo(await anular({ version: 1 }))).toMatchObject(CONFLICTO);
    // Una tarjeta Bloqueada se desbloquea antes.
    await bloquear(tarjeta, 1);
    expect(rechazo(await anular())).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta GC-0001 está «Bloqueada»: desbloquéela antes de anular la asignación.',
    });
    datos(
      await accionesComo(gestor()).desbloquear({
        tarjetaId: tarjeta.id,
        version: 2,
        detalle: 'Se recuperó la tarjeta en la oficina regional.',
        subestadoId: '',
      }),
    );
    // Si la administración deshabilita «Anular asignación», no se anula ni se ofrece.
    await db.transicionConfig.updateMany({
      where: { entidad: 'TARJETA', regla: 'RN-08' },
      data: { activa: false },
    });
    expect(rechazo(await anular())).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La administración deshabilitó «Anular asignación» para las tarjetas «Asignada».',
    });
    expect((await obtenerDetalleDeAsignacion(encargadoDelBiobio(), id))?.anular).toBe(null);
    await db.transicionConfig.updateMany({
      where: { entidad: 'TARJETA', regla: 'RN-08' },
      data: { activa: true },
    });
    expect(await db.asignacion.findUniqueOrThrow({ where: { id } })).toMatchObject({
      estado: 'EMITIDA',
      version: 0,
    });

    // Anulada, no se anula otra vez.
    expect(datos(await anular())).toMatchObject({ folio: 'ASG-2026-000001', tarjetas: 1 });
    expect(await leer(tarjeta)).toMatchObject({ estado: 'DISPONIBLE', version: 4 });
    expect(rechazo(await anular({ version: 1 }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La asignación ya está anulada.',
    });
    expect((await eventosDe('ANULAR'))[0]?.descripcion).toBe(
      'Anuló la asignación ASG-2026-000001: 1 tarjeta volvió a R08',
    );
  });

  test('D.1 RN-08 sin el permiso para anular responde «sin permiso», y fuera del alcance de su unidad de origen la asignación no existe', async () => {
    const tarjeta = await registrar('GC-0001');
    const { id } = datos(
      await accionesComo(encargadoDelBiobio()).asignar(aLaResidencia([tarjeta])),
    );
    const entrada = {
      asignacionId: id,
      version: 0,
      motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
      detalle: '',
    };
    const anulan = (quien: Persona, alcance: readonly string[]) =>
      contexto(quien, ['asignaciones.ver', 'asignaciones.anular'], alcance);

    expect(
      rechazo(
        await accionesComo(
          encargadoDelBiobio(['tarjetas.ver', 'asignaciones.ver', 'asignaciones.crear']),
        ).anularAsignacion(entrada),
      ),
    ).toMatchObject(SIN_PERMISO);
    // Desde otra región, o solo desde la unidad de destino, no existe: se anula desde la de origen.
    expect(
      rechazo(await accionesComo(anulan(encargadaDeNuble, NUBLE)).anularAsignacion(entrada)),
    ).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(await accionesComo(anulan(directora, DE_LA_RESIDENCIA)).anularAsignacion(entrada)),
    ).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(
        await accionesComo(encargadoDelBiobio()).anularAsignacion({
          ...entrada,
          asignacionId: randomUUID(),
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);

    expect(await db.asignacion.findUniqueOrThrow({ where: { id } })).toMatchObject({
      estado: 'EMITIDA',
      version: 0,
    });
    expect(await leer(tarjeta)).toMatchObject({
      estado: 'ASIGNADA',
      unidadCustodiaId: residencia.id,
      version: 1,
    });
    // El detalle tampoco ofrece «Anular» a quien no puede.
    expect(
      (await obtenerDetalleDeAsignacion(anulan(directora, DE_LA_RESIDENCIA), id))?.anular,
    ).toBe(null);
    expect(
      (
        await obtenerDetalleDeAsignacion(
          encargadoDelBiobio(['tarjetas.ver', 'asignaciones.ver']),
          id,
        )
      )?.anular,
    ).toBe(null);
  });

  test('D.1 la base admite una sola asignación vigente por tarjeta, con un monto mayor que cero, y de sus tarjetas solo cambia «activa»', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const tercera = await registrar('GC-0003');
    const acciones = accionesComo(encargadoDelBiobio());
    const { id: deLaPrimera } = datos(await acciones.asignar(alCentroDelBiobio([primera])));
    const { id: deLaSegunda } = datos(await acciones.asignar(alCentroDelBiobio([segunda])));

    await expect(
      db.asignacionTarjeta.create({
        data: { asignacionId: deLaSegunda, tarjetaId: primera.id, monto: 50_000 },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      db.asignacionTarjeta.create({
        data: { asignacionId: deLaSegunda, tarjetaId: tercera.id, monto: 0 },
      }),
    ).rejects.toThrow(/asignacion_tarjeta_monto_positivo/);
    await expect(
      db.asignacionTarjeta.update({
        where: { asignacionId_tarjetaId: { asignacionId: deLaPrimera, tarjetaId: primera.id } },
        data: { monto: 1 },
      }),
    ).rejects.toThrow(/permission denied for table asignacion_tarjeta/);
    expect(await db.asignacionTarjeta.count()).toBe(2);
  });
});

describe('D.1 D.2 D.4 listado, detalle y asistente', () => {
  test('D.1 el listado de asignaciones muestra las que salen de las unidades del alcance o llegan a ellas, con búsqueda por folio, filtros y orden', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002', r08, { montoInicial: '30.000' });
    const tercera = await registrar('GC-0003');
    const deNuble = await registrar('GC-0004', r16);
    avanzar(1);
    const { id: delBiobio } = datos(
      await accionesComo(encargadoDelBiobio()).asignar(alCentroDelBiobio([primera, segunda])),
    );
    avanzar(2);
    const { id: haciaLaResidencia } = datos(
      await accionesComo(encargadoDelBiobio()).asignar(aLaResidencia([tercera])),
    );
    avanzar(3);
    datos(
      await accionesComo(gestor()).asignar(
        alCentroDelBiobio([deNuble], {
          centroId: centroDeNuble.id,
          responsableId: encargadaDeNuble.id,
        }),
      ),
    );
    avanzar(4);
    datos(
      await accionesComo(encargadoDelBiobio()).anularAsignacion({
        asignacionId: haciaLaResidencia,
        version: 0,
        motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
        detalle: '',
      }),
    );

    const ve = (alcance: readonly string[]) => contexto(gestion, ['asignaciones.ver'], alcance);
    const folios = async (usuario: ContextoDeUsuario, busqueda: ParametrosDeBusqueda = {}) =>
      (await listarAsignaciones(usuario, asignaciones(busqueda))).filas.map(({ folio }) => folio);

    // De la más reciente a la más antigua, con su centro, su responsable, sus tarjetas y su monto.
    expect(await listarAsignaciones(ve(BIOBIO), asignaciones())).toEqual({
      total: 2,
      filas: [
        {
          id: haciaLaResidencia,
          folio: 'ASG-2026-000002',
          fecha: minuto(2),
          fechaEntrega: null,
          centro: CENTRO_DE_LA_RESIDENCIA,
          responsable: directora.nombre,
          tarjetas: 1,
          montoTotal: 50_000,
          estado: ANULADA,
        },
        {
          id: delBiobio,
          folio: 'ASG-2026-000001',
          fecha: minuto(1),
          fechaEntrega: null,
          centro: CENTRO_DEL_BIOBIO,
          responsable: encargado.nombre,
          tarjetas: 2,
          montoTotal: 80_000,
          estado: EMITIDA,
        },
      ],
    });
    // Todo el país las ve todas; la residencia, la que llega a ella; Ñuble, la suya; otra región,
    // ninguna.
    expect(await folios(ve(TODO_EL_PAIS))).toEqual([
      'ASG-2026-000003',
      'ASG-2026-000002',
      'ASG-2026-000001',
    ]);
    expect(await folios(ve(DE_LA_RESIDENCIA))).toEqual(['ASG-2026-000002']);
    expect(await folios(ve(NUBLE))).toEqual(['ASG-2026-000003']);
    expect(await folios(ve(METROPOLITANA))).toEqual([]);
    // Búsqueda por folio, sin distinguir mayúsculas ni espacios.
    expect(await folios(ve(TODO_EL_PAIS), { q: ' asg-2026-00000 1' })).toEqual(['ASG-2026-000001']);
    // Filtros por estado, por unidad de origen o de destino y por fecha. Una unidad fuera del
    // alcance no trae nada.
    expect(await folios(ve(TODO_EL_PAIS), { estado: 'ANULADA' })).toEqual(['ASG-2026-000002']);
    expect(await folios(ve(TODO_EL_PAIS), { unidad: residencia.id })).toEqual(['ASG-2026-000002']);
    expect(await folios(ve(TODO_EL_PAIS), { unidad: r08.id })).toEqual([
      'ASG-2026-000002',
      'ASG-2026-000001',
    ]);
    expect(await folios(ve(BIOBIO), { unidad: r16.id })).toEqual([]);
    expect(await folios(ve(TODO_EL_PAIS), { desde: '2026-12-08', hasta: '2026-12-08' })).toEqual([
      'ASG-2026-000003',
      'ASG-2026-000002',
      'ASG-2026-000001',
    ]);
    expect(await folios(ve(TODO_EL_PAIS), { desde: '2026-12-09' })).toEqual([]);
    // Orden por la cantidad de tarjetas.
    expect(await folios(ve(TODO_EL_PAIS), { orden: 'tarjetas', dir: 'desc' })).toEqual([
      'ASG-2026-000001',
      'ASG-2026-000003',
      'ASG-2026-000002',
    ]);

    // Opciones de los filtros: los estados y las unidades del alcance.
    const opciones = await opcionesDelListadoDeAsignaciones(ve(NUBLE));
    expect(opciones.estados.map(({ etiqueta }) => etiqueta)).toEqual([
      'Emitida',
      'Entregada',
      'Recibida',
      'Anulada',
    ]);
    expect(opciones.unidades).toEqual([{ valor: r16.id, etiqueta: DE_NUBLE }]);
    // Sin permiso para ver asignaciones, no responden.
    const sinPermiso = contexto(gestion, ['tarjetas.ver']);
    await expect(listarAsignaciones(sinPermiso, asignaciones())).rejects.toThrow(ErrorSinPermiso);
    await expect(opcionesDelListadoDeAsignaciones(sinPermiso)).rejects.toThrow(ErrorSinPermiso);
  });

  test('D.1 D.2 D.4 el detalle muestra el centro, el responsable, la finalidad y cada tarjeta con su beneficiario y su monto, y su historial; fuera del alcance no existe', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002', r08, { montoInicial: '30.000' });
    const otro = await valor('FINALIDAD_ASIGNACION', 'OTRO');
    avanzar(1);
    const { id } = datos(
      await accionesComo(encargadoDelBiobio()).asignar(
        aLaResidencia([segunda, primera], {
          tarjetas: [
            { tarjetaId: segunda.id, beneficiario: 'NNA-000123' },
            { tarjetaId: primera.id, beneficiario: '' },
          ],
          finalidadId: otro,
          finalidadDetalle: DETALLE_DE_LA_FINALIDAD,
        }),
      ),
    );

    expect(await obtenerDetalleDeAsignacion(encargadoDelBiobio(), id)).toEqual({
      id,
      folio: 'ASG-2026-000001',
      version: 0,
      fecha: minuto(1),
      estado: { codigo: 'EMITIDA', ...EMITIDA },
      centro: CENTRO_DE_LA_RESIDENCIA,
      unidadOrigen: DEL_BIOBIO,
      unidadDestino: RESIDENCIA,
      responsable: { nombre: directora.nombre, cargo: null },
      finalidad: 'Otro',
      finalidadDetalle: DETALLE_DE_LA_FINALIDAD,
      registradoPor: encargado.nombre,
      anulacion: null,
      entrega: null,
      tarjetas: [
        {
          id: primera.id,
          identificador: 'GC-0001',
          beneficiario: null,
          monto: 50_000,
          vigente: true,
        },
        {
          id: segunda.id,
          identificador: 'GC-0002',
          beneficiario: 'NNA-000123',
          monto: 30_000,
          vigente: true,
        },
      ],
      montoTotal: 80_000,
      enlazarTarjetas: true,
      anular: {
        motivos: [
          { valor: expect.any(String), etiqueta: 'Error en la asignación', exigeDetalle: false },
          { valor: expect.any(String), etiqueta: 'Cambio de responsable', exigeDetalle: false },
          { valor: expect.any(String), etiqueta: 'Cambio de finalidad', exigeDetalle: false },
          { valor: expect.any(String), etiqueta: 'Otro', exigeDetalle: true },
        ],
      },
      vencidas: 0,
      registrarEntrega: null,
      impedimentoDeEntrega: null,
      confirmarRecepcion: false,
      // Sin `documentos.descargar`, la sección «Documentos» no se muestra (O.4).
      documentos: null,
    });
    // Desde la unidad de destino también; sin permiso para ver tarjetas, no se enlazan.
    expect(
      await obtenerDetalleDeAsignacion(
        contexto(directora, ['asignaciones.ver'], DE_LA_RESIDENCIA),
        id,
      ),
    ).toMatchObject({ folio: 'ASG-2026-000001', enlazarTarjetas: false, anular: null });
    // Fuera del alcance, sin permiso o con un identificador que no es válido, no existe.
    expect(
      await obtenerDetalleDeAsignacion(contexto(gestion, ['asignaciones.ver'], NUBLE), id),
    ).toBe(null);
    expect(await obtenerDetalleDeAsignacion(contexto(gestion, ['tarjetas.ver']), id)).toBe(null);
    expect(
      await obtenerDetalleDeAsignacion(contexto(gestion, ['asignaciones.ver']), 'ASG-2026-000001'),
    ).toBe(null);

    // Anulada: muestra el motivo, quién y cuándo, y ya no ofrece «Anular».
    avanzar(2);
    datos(
      await accionesComo(encargadoDelBiobio()).anularAsignacion({
        asignacionId: id,
        version: 0,
        motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'OTRO'),
        detalle: 'La residencia cerró por mantención.',
      }),
    );
    expect(await obtenerDetalleDeAsignacion(encargadoDelBiobio(), id)).toMatchObject({
      version: 1,
      estado: { codigo: 'ANULADA', ...ANULADA },
      anulacion: {
        motivo: 'Otro',
        detalle: 'La residencia cerró por mantención.',
        fecha: minuto(2),
        por: encargado.nombre,
      },
      anular: null,
    });

    // Su historial: el registro y la anulación en la bitácora de auditoría.
    expect(
      await historialDeAsignacion(
        contexto(directora, ['asignaciones.ver'], DE_LA_RESIDENCIA),
        id,
        historial(),
      ),
    ).toMatchObject({
      registro: { id, folio: 'ASG-2026-000001' },
      total: 2,
      filas: [
        {
          modulo: 'asignaciones',
          accion: 'ANULAR',
          registro: { tipo: 'Asignacion', id, folio: 'ASG-2026-000001' },
          descripcion: 'Anuló la asignación ASG-2026-000001: 2 tarjetas volvieron a R08',
          usuario: { nombre: encargado.nombre },
          resultado: 'OK',
        },
        {
          modulo: 'asignaciones',
          accion: 'ASIGNAR',
          descripcion: `Registró la asignación ASG-2026-000001: 2 tarjetas al centro de responsabilidad CR-041, con ${directora.nombre} como responsable`,
        },
      ],
    });
    expect(
      await historialDeAsignacion(contexto(gestion, ['asignaciones.ver'], NUBLE), id, historial()),
    ).toBe(null);
  });

  test('D.1 D.2 D.4 el asistente ofrece las unidades con tarjetas para asignar, sus tarjetas Disponibles y sin vencer, y los centros, las personas y las finalidades del alcance', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002', r08, { fechaVencimiento: '2026-12-31' });
    const bloqueada = await registrar('GC-0003');
    await bloquear(bloqueada);
    await registrar('GC-0004', r16);
    const deLaResidencia = await registrar('GC-0005', residencia);
    await desactivarCentro(await crearCentro('CR-R08-B', 'Programa cerrado', r08));
    const bloqueadaDelBiobio = await persona('Persona bloqueada', 'bloqueada@ejemplo.cl', r08);
    await db.user.update({ where: { id: bloqueadaDelBiobio.id }, data: { estado: 'BLOQUEADO' } });
    const quienAsigna = encargadoDelBiobio();

    // Unidades de origen: las del alcance que custodian tarjetas para asignar.
    expect(await origenesParaAsignar(quienAsigna)).toEqual([
      { valor: r08.id, etiqueta: DEL_BIOBIO },
      { valor: residencia.id, etiqueta: RESIDENCIA },
    ]);
    expect((await origenesParaAsignar(gestor())).map(({ etiqueta }) => etiqueta)).toEqual([
      DEL_BIOBIO,
      DE_NUBLE,
      RESIDENCIA,
    ]);

    // Tarjetas del origen: Disponibles y sin vencer, con la que llega preseleccionada desde su ficha.
    expect(
      await tarjetasParaAsignar(quienAsigna, paraAsignar({ origen: r08.id }), primera.id),
    ).toEqual({
      origen: { valor: r08.id, etiqueta: DEL_BIOBIO, ruta: '/nac/r08/' },
      total: 2,
      filas: [
        {
          id: primera.id,
          identificador: 'GC-0001',
          montoInicial: 50_000,
          fechaVencimiento: new Date('2027-12-31T00:00:00.000Z'),
          lote: null,
        },
        {
          id: segunda.id,
          identificador: 'GC-0002',
          montoInicial: 50_000,
          fechaVencimiento: new Date('2026-12-31T00:00:00.000Z'),
          lote: null,
        },
      ],
      lotes: [],
      preseleccion: { id: primera.id, identificador: 'GC-0001', montoInicial: 50_000 },
    });
    const identificadores = async (busqueda: ParametrosDeBusqueda) =>
      (await tarjetasParaAsignar(quienAsigna, paraAsignar(busqueda)))?.filas.map(
        ({ identificador }) => identificador,
      );
    expect(await identificadores({ origen: r08.id, q: ' gc-0002' })).toEqual(['GC-0002']);
    // Una tarjeta que no se asigna desde ese origen no se preselecciona.
    for (const tarjeta of [bloqueada, deLaResidencia]) {
      expect(
        (await tarjetasParaAsignar(quienAsigna, paraAsignar({ origen: r08.id }), tarjeta.id))
          ?.preseleccion,
      ).toBe(null);
    }
    // Pasada su fecha de vencimiento, ya no se ofrece.
    vi.setSystemTime(new Date('2027-01-01T15:00:00.000Z'));
    expect(await identificadores({ origen: r08.id })).toEqual(['GC-0001']);
    vi.setSystemTime(T0);
    // Un origen fuera del alcance, o sin elegir, no muestra tarjetas.
    expect(await tarjetasParaAsignar(quienAsigna, paraAsignar({ origen: r16.id }))).toBe(null);
    expect(await tarjetasParaAsignar(quienAsigna, paraAsignar())).toBe(null);

    // Los centros activos del origen o de las unidades que dependen de él.
    const desdeElBiobio = await datosParaAsignar(quienAsigna, r08.id);
    expect(desdeElBiobio?.centros).toEqual([
      {
        valor: centroDeLaResidencia.id,
        etiqueta: CENTRO_DE_LA_RESIDENCIA,
        unidad: { valor: residencia.id, etiqueta: RESIDENCIA, ruta: '/nac/r08/rf-041/' },
      },
      {
        valor: centroDelBiobio.id,
        etiqueta: CENTRO_DEL_BIOBIO,
        unidad: { valor: r08.id, etiqueta: DEL_BIOBIO, ruta: '/nac/r08/' },
      },
    ]);
    // Las personas activas del alcance, de la unidad de origen, de sus superiores o de las que
    // dependen de ella: el encargado no ve a la gestión nacional, fuera de su alcance.
    expect(desdeElBiobio?.personas).toEqual([
      { valor: directora.id, etiqueta: `${directora.nombre} · RF-041`, ruta: '/nac/r08/rf-041/' },
      { valor: encargado.id, etiqueta: `${encargado.nombre} · R08`, ruta: '/nac/r08/' },
    ]);
    expect(
      (await datosParaAsignar(gestor(), r08.id))?.personas.map(({ etiqueta }) => etiqueta),
    ).toEqual([
      `${administracion.nombre} · NAC`,
      `${directora.nombre} · RF-041`,
      `${encargado.nombre} · R08`,
      `${gestion.nombre} · NAC`,
    ]);
    // Las finalidades activas de su catálogo.
    expect(desdeElBiobio?.finalidades.map(({ etiqueta }) => etiqueta)).toEqual([
      'Alimentación',
      'Vestuario',
      'Calzado',
      'Aseo personal',
      'Otro',
    ]);
    // Desde la residencia: su centro, y las personas de la residencia o de sus superiores.
    const desdeLaResidencia = await datosParaAsignar(quienAsigna, residencia.id);
    expect(desdeLaResidencia?.centros.map(({ etiqueta }) => etiqueta)).toEqual([
      CENTRO_DE_LA_RESIDENCIA,
    ]);
    expect(desdeLaResidencia?.personas.map(({ etiqueta }) => etiqueta)).toEqual([
      `${directora.nombre} · RF-041`,
      `${encargado.nombre} · R08`,
    ]);
    // Fuera del alcance, o sin unidad elegida, nada.
    expect(await datosParaAsignar(quienAsigna, r16.id)).toBe(null);
    expect(await datosParaAsignar(quienAsigna, undefined)).toBe(null);
  });
});

describe('D.1 A.2 la tarjeta asignada', () => {
  test('D.1 la ficha ofrece «Asignar» en una tarjeta Disponible y sin vencer, a quien asigna en la unidad que la custodia', async () => {
    const tarjeta = await registrar('GC-0001');
    const venceHoy = await registrar('GC-0002', r08, { fechaVencimiento: '2026-12-08' });
    const bloqueada = await registrar('GC-0003');
    await bloquear(bloqueada);
    const quienAsigna = encargadoDelBiobio();
    const enlace = async (usuario: ContextoDeUsuario, de: Tarjeta) =>
      (await obtenerFichaDeTarjeta(usuario, de.id))?.acciones.asignar;

    expect(await enlace(quienAsigna, tarjeta)).toBe(
      `/asignaciones/nueva?origen=${r08.id}&tarjeta=${tarjeta.id}`,
    );
    expect(await enlace(quienAsigna, venceHoy)).toBe(
      `/asignaciones/nueva?origen=${r08.id}&tarjeta=${venceHoy.id}`,
    );
    expect(await enlace(quienAsigna, bloqueada)).toBe(null);
    // Al día siguiente venció: ya no se ofrece.
    vi.setSystemTime(new Date('2026-12-09T15:00:00.000Z'));
    expect(await enlace(quienAsigna, venceHoy)).toBe(null);
    vi.setSystemTime(T0);
    // Sin permiso para asignar, o si solo asigna en otra región, tampoco.
    expect(await enlace(encargadoDelBiobio(['tarjetas.ver']), tarjeta)).toBe(null);
    const asignaEnNuble: ContextoDeUsuario = {
      ...contexto(gestion, ['tarjetas.ver', 'asignaciones.crear']),
      alcances: new Map<ClaveDePermiso, readonly string[]>([
        ['tarjetas.ver', TODO_EL_PAIS],
        ['asignaciones.crear', NUBLE],
      ]),
    };
    expect(await enlace(asignaEnNuble, tarjeta)).toBe(null);

    // Asignada, ya no se ofrece.
    datos(await accionesComo(quienAsigna).asignar(alCentroDelBiobio([tarjeta])));
    expect(await enlace(quienAsigna, tarjeta)).toBe(null);
  });

  test('D.1 D.2 A.2 la tarjeta asignada muestra su asignación vigente en el resumen, su responsable en el listado y en la exportación, y la asignación en su trazabilidad', async () => {
    const tarjeta = await registrar('GC-0001');
    avanzar(1);
    const { id } = datos(
      await accionesComo(encargadoDelBiobio()).asignar(
        aLaResidencia([tarjeta], {
          tarjetas: [{ tarjetaId: tarjeta.id, beneficiario: 'NNA-000123' }],
        }),
      ),
    );

    expect(
      (await obtenerResumenDeTarjeta(encargadoDelBiobio(), tarjeta.id))?.asignacionVigente,
    ).toEqual({
      id,
      folio: 'ASG-2026-000001',
      fecha: minuto(1),
      centro: CENTRO_DE_LA_RESIDENCIA,
      responsable: directora.nombre,
      finalidad: 'Alimentación',
      finalidadDetalle: null,
      beneficiario: 'NNA-000123',
      enlazar: true,
      entrega: null,
    });
    // Sin permiso para ver asignaciones, se muestra sin enlace.
    expect(
      (await obtenerResumenDeTarjeta(encargadoDelBiobio(['tarjetas.ver']), tarjeta.id))
        ?.asignacionVigente,
    ).toMatchObject({ folio: 'ASG-2026-000001', enlazar: false });
    // El listado de tarjetas y su exportación nombran al responsable.
    expect((await listarTarjetas(encargadoDelBiobio(), listado())).filas).toMatchObject([
      { identificador: 'GC-0001', unidad: RESIDENCIA, responsable: directora.nombre },
    ]);
    expect(datos(await accionesComo(gestor()).exportar({})).filas).toMatchObject([
      { identificador: 'GC-0001', unidad: RESIDENCIA, responsable: directora.nombre },
    ]);
    // La trazabilidad, en la etapa «Asignación», con la custodia, el responsable y el folio.
    expect(
      (await lineaDeTrazabilidad(encargadoDelBiobio(), tarjeta.id, movimientos()))?.pasos.at(-1),
    ).toEqual({
      id: expect.any(String),
      fecha: minuto(1),
      etapa: 'Asignación',
      titulo: 'Asignación',
      descripcion: [
        'Pasó de «Disponible» a «Asignada».',
        `La custodia pasó de ${DEL_BIOBIO} a ${RESIDENCIA}.`,
        `Responsable: ${directora.nombre}.`,
        'Asignación ASG-2026-000001.',
        'Monto: $50.000.',
      ],
      motivo: 'Alimentación',
      estado: { etiqueta: 'Asignada', tono: expect.any(String) },
      usuario: encargado.nombre,
    });

    // Anulada, la tarjeta ya no tiene asignación vigente ni responsable, y la trazabilidad lo cuenta.
    avanzar(2);
    datos(
      await accionesComo(encargadoDelBiobio()).anularAsignacion({
        asignacionId: id,
        version: 0,
        motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'CAMBIO_DE_RESPONSABLE'),
        detalle: '',
      }),
    );
    expect(
      (await obtenerResumenDeTarjeta(encargadoDelBiobio(), tarjeta.id))?.asignacionVigente,
    ).toBe(null);
    expect((await listarTarjetas(encargadoDelBiobio(), listado())).filas).toMatchObject([
      { identificador: 'GC-0001', unidad: DEL_BIOBIO, responsable: null },
    ]);
    expect(
      (await lineaDeTrazabilidad(encargadoDelBiobio(), tarjeta.id, movimientos()))?.pasos.at(-1),
    ).toEqual({
      id: expect.any(String),
      fecha: minuto(2),
      etapa: 'Asignación',
      titulo: 'Anulación de la asignación',
      descripcion: [
        'Pasó de «Asignada» a «Disponible».',
        `La custodia pasó de ${RESIDENCIA} a ${DEL_BIOBIO}.`,
        'Se anuló la asignación ASG-2026-000001.',
        `Deja de ser responsable ${directora.nombre}.`,
      ],
      motivo: 'Cambio de responsable',
      estado: { etiqueta: 'Disponible', tono: expect.any(String) },
      usuario: encargado.nombre,
    });
  });
});
