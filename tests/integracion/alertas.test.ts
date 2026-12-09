import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { TipoAlerta } from '@/generated/prisma/client';
import { inicioDelDiaDe } from '@/lib/fechas';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeConfiguracion } from '@/server/acciones/definiciones/configuracion';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { DEFINICIONES_DE_ALERTA } from '@/server/alertas/definiciones';
import { evaluarAlertas } from '@/server/alertas/motor';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { asignarRolDeSistema, crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';
import { evaluacionDeAlertas } from '@/server/trabajos/alertas';
import { ejecutarTarea } from '@/server/trabajos/ejecutar';
import { TAREAS } from '@/server/trabajos/tareas';
import { TAREA_DE_VERIFICACION_DE_LA_CADENA } from '@/server/trabajos/verificar-cadena';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Motor de alertas (T7.1: F.6, F.7, I.1 a I.4; docs/05-reglas-de-negocio.md, sección 6, RN-91 a
 * RN-96). Las tarjetas se registran, se asignan y se entregan con las acciones reales: el encargado
 * del Biobío asigna a la residencia RF-041, con la directora como responsable. Las personas tienen los
 * roles de sistema de docs/03: el administrador, la auditora y Gestión nacional en la Dirección
 * Nacional, un encargado regional en el Biobío y otra en Ñuble. El reloj parte el 02-11-2026 a
 * mediodía en Chile, que en noviembre y diciembre está en UTC−3.
 */

const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];

/** Un instante en hora de Chile (UTC−3 entre septiembre y abril). */
function en(dia: string, hora = '12:00'): Date {
  return new Date(`${dia}T${hora}:00.000-03:00`);
}

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };

let nacional: Unidad;
let r08: Unidad;
let residencia: Unidad;
let administracion: Persona;
let auditora: Persona;
let gestion: Persona;
let encargado: Persona;
let encargadaDeNuble: Persona;
let directora: Persona;
let centroDeLaResidencia: string;
let catalogos: Catalogos;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(en('2026-11-02'));
  await limpiarBase();
  await db.$transaction((tx) => crearEstructuraBase(tx));
  await db.$transaction((tx) => crearRolesDeSistema(tx));
  await db.$transaction((tx) => sincronizarConfiguracion(tx));
  nacional = await unidad('NAC');
  r08 = await unidad('R08');
  const r16 = await unidad('R16');
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  residencia = await crearResidencia('RF-041');
  auditora = await persona('Auditora de prueba', 'auditora@ejemplo.cl');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08);
  encargadaDeNuble = await persona('Encargada de Ñuble', 'nuble@ejemplo.cl', r16);
  directora = await persona('Directora de la residencia', 'directora@ejemplo.cl', residencia);
  await darRol(administracion, 'Administrador de plataforma', nacional);
  await darRol(auditora, 'Auditor', nacional);
  await darRol(gestion, 'Gestión nacional', nacional);
  await darRol(encargado, 'Encargado regional', r08);
  await darRol(encargadaDeNuble, 'Encargado regional', r16);
  await darRol(directora, 'Responsable de rendición', residencia);
  centroDeLaResidencia = await crearCentro('CR-041', residencia);
  catalogos = await crearCatalogos();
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

async function persona(nombre: string, correo: string, principal?: Unidad): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({
    nombre,
    correo,
    clave: 'clave-de-prueba-larga',
    unidadPrincipalId: principal?.id,
  });
  return { id, nombre };
}

async function darRol(quien: Persona, nombreDeRol: string, en: Unidad): Promise<void> {
  await db.$transaction((tx) =>
    asignarRolDeSistema(tx, { usuarioId: quien.id, nombreDeRol, unidadId: en.id }),
  );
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

/** Asigna, entrega y anula asignaciones en el Biobío, como el rol «Encargado regional». */
function encargadoDelBiobio(): ContextoDeUsuario {
  return contexto(
    encargado,
    [
      'tarjetas.ver',
      'asignaciones.ver',
      'asignaciones.crear',
      'asignaciones.registrar_entrega',
      'asignaciones.anular',
    ],
    BIOBIO,
  );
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
    crearCentro: definirAccion(accionesDeUnidades.crearCentro),
    crearProveedor: definirAccion(accionesDeCatalogosDeAdquisicion.crearProveedor),
    crearOrigen: definirAccion(accionesDeCatalogosDeAdquisicion.crearOrigen),
    crearImputacion: definirAccion(accionesDeCatalogosDeAdquisicion.crearImputacion),
    crearCuenta: definirAccion(accionesDeCatalogosDeAdquisicion.crearCuenta),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    asignar: definirAccion(accionesDeAsignaciones.crearAsignacion),
    registrarEntrega: definirAccion(accionesDeAsignaciones.registrarEntrega),
    anularAsignacion: definirAccion(accionesDeAsignaciones.anularAsignacion),
    editarParametro: definirAccion(accionesDeConfiguracion.editarParametro),
  };
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

async function valor(clave: string, codigo: string): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave }, codigo },
    select: { id: true },
  });
  return fila.id;
}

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

async function crearCentro(codigo: string, de: Unidad): Promise<string> {
  const { id } = datos(
    await accionesComo(contexto(administracion, ['admin.unidades'])).crearCentro({
      codigo,
      nombre: `Centro de ${de.codigo}`,
      unidadId: de.id,
    }),
  );
  return id;
}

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
      fecha: '2026-10-20',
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

/** Registra una tarjeta Disponible de $50.000 en el Biobío. */
async function registrar(identificador: string, fechaVencimiento = '2027-06-30'): Promise<Tarjeta> {
  const { id } = datos(
    await accionesComo(contexto(gestion, ['tarjetas.ver', 'tarjetas.crear'])).registrarTarjeta({
      identificador,
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      montoInicial: '50.000',
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
      fechaAdquisicion: '2026-10-25',
      fechaVencimiento,
      unidadCustodiaId: r08.id,
    }),
  );
  return { id, identificador };
}

/** Hoy en Chile, como «aaaa-mm-dd». */
function hoy(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
}

/**
 * Asigna la tarjeta a la residencia, con la directora como responsable, y registra hoy su entrega:
 * queda a cargo de la directora, con la fecha límite de rendición 30 días después (S-04).
 */
async function entregar(tarjeta: Tarjeta): Promise<{ id: string }> {
  const acciones = accionesComo(encargadoDelBiobio());
  const { id } = datos(
    await acciones.asignar({
      tarjetas: [{ tarjetaId: tarjeta.id, beneficiario: '' }],
      centroId: centroDeLaResidencia,
      responsableId: directora.id,
      finalidadId: await valor('FINALIDAD_ASIGNACION', 'ALIMENTACION'),
      finalidadDetalle: '',
    }),
  );
  datos(
    await acciones.registrarEntrega({
      asignacionId: id,
      version: 0,
      fechaEntrega: hoy(),
      entregadoPorId: encargado.id,
    }),
  );
  return { id };
}

/** Anula la asignación: la tarjeta vuelve a Disponible, sin persona a cargo ni plazo (RN-33). */
async function anular(asignacion: { id: string }): Promise<void> {
  const { version } = await db.asignacion.findUniqueOrThrow({
    where: { id: asignacion.id },
    select: { version: true },
  });
  datos(
    await accionesComo(encargadoDelBiobio()).anularAsignacion({
      asignacionId: asignacion.id,
      version,
      motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
      detalle: '',
    }),
  );
}

async function editarParametro(clave: string, valorNuevo: string): Promise<void> {
  const { id, version } = await db.parametro.findUniqueOrThrow({
    where: { clave },
    select: { id: true, version: true },
  });
  datos(
    await accionesComo(contexto(administracion, ['admin.parametros'])).editarParametro({
      id,
      version,
      valor: valorNuevo,
    }),
  );
}

/** Una evaluación del motor en el instante del reloj, como la que hace la tarea cada hora. */
function evaluar() {
  return db.$transaction((tx) => evaluarAlertas(tx, new Date()));
}

function alertas(tipo: TipoAlerta) {
  return db.alerta.findMany({ where: { tipo }, orderBy: [{ generadaEn: 'asc' }, { id: 'asc' }] });
}

async function activas(tipo: TipoAlerta) {
  return (await alertas(tipo)).filter(({ estado }) => estado === 'ACTIVA');
}

/** Quiénes recibieron una notificación de la alerta, con su título. */
async function avisos(alertaId: string): Promise<{ nombre: string; titulo: string }[]> {
  const filas = await db.notificacion.findMany({
    where: { alertaId },
    select: { titulo: true, usuario: { select: { name: true } } },
    orderBy: [{ creadaEn: 'asc' }, { id: 'asc' }],
  });
  return filas
    .map(({ titulo, usuario }) => ({ nombre: usuario.name, titulo }))
    .sort((a, b) => a.titulo.localeCompare(b.titulo) || a.nombre.localeCompare(b.nombre));
}

describe('F.6 F.7 I.1 a I.4 motor de alertas', () => {
  test('I.2 «Plazo por vencer» se genera cuando faltan los días del parámetro o menos, avisa al responsable y se resuelve sola al vencer el plazo', async () => {
    const tarjeta = await registrar('GC-ALERTA-0001');
    await entregar(tarjeta);

    // Plazo: 02-12-2026. Con el aviso de 5 días, la alerta parte el 27-11.
    vi.setSystemTime(en('2026-11-26'));
    await evaluar();
    expect(await alertas('PLAZO_POR_VENCER')).toEqual([]);

    vi.setSystemTime(en('2026-11-27'));
    await evaluar();
    const [alerta] = await alertas('PLAZO_POR_VENCER');
    expect(alerta).toMatchObject({
      estado: 'ACTIVA',
      severidad: 'ADVERTENCIA',
      unidadId: residencia.id,
      tarjetaId: tarjeta.id,
      responsableId: directora.id,
      titulo: 'Plazo de rendición por vencer: GC-ALERTA-0001',
      detalle: 'La fecha límite para rendir la tarjeta GC-ALERTA-0001 es el 02-12-2026.',
      generadaEn: en('2026-11-27'),
      ultimoRecordatorioEn: null,
      resueltaEn: null,
    });
    expect(await avisos(alerta!.id)).toEqual([
      { nombre: directora.nombre, titulo: 'Plazo de rendición por vencer: GC-ALERTA-0001' },
    ]);
    const notificacion = await db.notificacion.findFirstOrThrow({
      where: { alertaId: alerta!.id },
    });
    expect(notificacion).toMatchObject({
      usuarioId: directora.id,
      cuerpo: 'La fecha límite para rendir la tarjeta GC-ALERTA-0001 es el 02-12-2026.',
      url: `/tarjetas/${tarjeta.id}`,
      leidaEn: null,
      creadaEn: en('2026-11-27'),
    });

    // El día del plazo sigue por vencer, sin repetirse.
    vi.setSystemTime(en('2026-12-02', '23:00'));
    await evaluar();
    expect(await alertas('PLAZO_POR_VENCER')).toEqual([
      expect.objectContaining({ id: alerta!.id, estado: 'ACTIVA' }),
    ]);

    // Al día siguiente venció: se resuelve sola y nace «Plazo vencido».
    vi.setSystemTime(en('2026-12-03', '00:30'));
    await evaluar();
    expect(await alertas('PLAZO_POR_VENCER')).toEqual([
      expect.objectContaining({
        id: alerta!.id,
        estado: 'RESUELTA',
        resueltaEn: en('2026-12-03', '00:30'),
      }),
    ]);
    expect(await activas('PLAZO_VENCIDO')).toHaveLength(1);
  });

  test('I.2 «Plazo vencido» se genera al pasar la fecha límite, avisa al responsable y al encargado regional de la unidad, y se resuelve sola', async () => {
    const tarjeta = await registrar('GC-ALERTA-0002');
    const asignacion = await entregar(tarjeta);

    vi.setSystemTime(en('2026-12-02'));
    await evaluar();
    expect(await alertas('PLAZO_VENCIDO')).toEqual([]);

    vi.setSystemTime(en('2026-12-03'));
    await evaluar();
    const [alerta] = await activas('PLAZO_VENCIDO');
    expect(alerta).toMatchObject({
      severidad: 'CRITICA',
      unidadId: residencia.id,
      tarjetaId: tarjeta.id,
      responsableId: directora.id,
      titulo: 'Plazo de rendición vencido: GC-ALERTA-0002',
      detalle:
        'La fecha límite para rendir la tarjeta GC-ALERTA-0002 venció el 02-12-2026 sin rendición final enviada.',
    });
    // Ni la encargada de Ñuble, ni Gestión nacional ni la auditora: no son destinatarios.
    expect((await avisos(alerta!.id)).map(({ nombre }) => nombre)).toEqual([
      directora.nombre,
      encargado.nombre,
    ]);

    // Al anular la asignación, la tarjeta ya no está a cargo de nadie: se resuelve sola.
    vi.setSystemTime(en('2026-12-03', '13:00'));
    await anular(asignacion);
    vi.setSystemTime(en('2026-12-03', '14:00'));
    await evaluar();
    expect(await alertas('PLAZO_VENCIDO')).toEqual([
      expect.objectContaining({
        id: alerta!.id,
        estado: 'RESUELTA',
        resueltaEn: en('2026-12-03', '14:00'),
      }),
    ]);
  });

  test('F.6 I.1 «Rendición pendiente» se genera cuando una tarjeta entregada lleva más días que el parámetro sin rendición enviada, avisa al responsable y al encargado regional, y se resuelve sola', async () => {
    const tarjeta = await registrar('GC-ALERTA-0003');
    const asignacion = await entregar(tarjeta);

    // Entregada el 02-11: con 15 días, la alerta parte el 18-11.
    vi.setSystemTime(en('2026-11-17', '23:00'));
    await evaluar();
    expect(await alertas('RENDICION_PENDIENTE')).toEqual([]);

    vi.setSystemTime(en('2026-11-18', '00:30'));
    await evaluar();
    const [alerta] = await activas('RENDICION_PENDIENTE');
    expect(alerta).toMatchObject({
      severidad: 'ADVERTENCIA',
      unidadId: residencia.id,
      tarjetaId: tarjeta.id,
      responsableId: directora.id,
      titulo: 'Rendición pendiente: GC-ALERTA-0003',
      detalle:
        'La tarjeta GC-ALERTA-0003 se entregó el 02-11-2026 y no tiene una rendición enviada. La fecha límite para rendir es el 02-12-2026.',
    });
    expect((await avisos(alerta!.id)).map(({ nombre }) => nombre)).toEqual([
      directora.nombre,
      encargado.nombre,
    ]);

    vi.setSystemTime(en('2026-11-18', '10:00'));
    await anular(asignacion);
    await evaluar();
    expect(await alertas('RENDICION_PENDIENTE')).toEqual([
      expect.objectContaining({ id: alerta!.id, estado: 'RESUELTA' }),
    ]);
  });

  test('F.6 I.2 los umbrales son parámetros: un cambio rige desde la evaluación siguiente', async () => {
    const tarjeta = await registrar('GC-ALERTA-0004');
    await entregar(tarjeta);

    // Ocho días después de la entrega, con el plazo el 02-12-2026: todavía no hay alertas.
    vi.setSystemTime(en('2026-11-10'));
    await evaluar();
    expect(await alertas('RENDICION_PENDIENTE')).toEqual([]);
    expect(await alertas('PLAZO_POR_VENCER')).toEqual([]);

    await editarParametro('alerta.rendicion_pendiente_dias', '7');
    await editarParametro('rendicion.aviso_anticipacion_dias', '25');
    await evaluar();
    expect(await activas('RENDICION_PENDIENTE')).toHaveLength(1);
    expect(await activas('PLAZO_POR_VENCER')).toHaveLength(1);

    // Con un umbral mayor, el caso deja de cumplirse y la alerta se resuelve sola.
    await editarParametro('alerta.rendicion_pendiente_dias', '10');
    await evaluar();
    expect(await activas('RENDICION_PENDIENTE')).toEqual([]);
    expect(await alertas('RENDICION_PENDIENTE')).toEqual([
      expect.objectContaining({ estado: 'RESUELTA' }),
    ]);
  });

  test('I.1 RN-92 «Tarjeta por vencer» (adicional) avisa al encargado regional y, desde la entrega, también al responsable, y se resuelve sola al vencer la tarjeta', async () => {
    const tarjeta = await registrar('GC-ALERTA-0005', '2026-12-31');

    // Vence el 31-12-2026: con 30 días de aviso, la alerta parte el 01-12.
    vi.setSystemTime(en('2026-11-30'));
    await evaluar();
    expect(await alertas('TARJETA_POR_VENCER')).toEqual([]);

    vi.setSystemTime(en('2026-12-01'));
    await evaluar();
    const [enStock] = await activas('TARJETA_POR_VENCER');
    expect(enStock).toMatchObject({
      severidad: 'ADVERTENCIA',
      unidadId: r08.id,
      tarjetaId: tarjeta.id,
      responsableId: null,
      titulo: 'Tarjeta por vencer: GC-ALERTA-0005',
      detalle: 'La tarjeta GC-ALERTA-0005 vence el 31-12-2026 y le queda saldo.',
    });
    expect((await avisos(enStock!.id)).map(({ nombre }) => nombre)).toEqual([encargado.nombre]);

    // Se asigna y se entrega: cambian la unidad y la persona a cargo, así que el caso es otro.
    await entregar(tarjeta);
    vi.setSystemTime(en('2026-12-01', '13:00'));
    await evaluar();
    const [entregada] = await activas('TARJETA_POR_VENCER');
    expect(entregada).toMatchObject({
      unidadId: residencia.id,
      responsableId: directora.id,
    });
    expect(entregada!.id).not.toBe(enStock!.id);
    expect(await db.alerta.findUniqueOrThrow({ where: { id: enStock!.id } })).toMatchObject({
      estado: 'RESUELTA',
    });
    expect((await avisos(entregada!.id)).map(({ nombre }) => nombre)).toEqual([
      directora.nombre,
      encargado.nombre,
    ]);

    // Al día siguiente del vencimiento ya no está por vencer.
    vi.setSystemTime(en('2027-01-01', '00:30'));
    await evaluar();
    expect(await activas('TARJETA_POR_VENCER')).toEqual([]);
  });

  test('J.13 RN-110 «Bitácora alterada» se genera cuando la verificación diaria encuentra alterada la cadena, avisa a la administración y a la auditoría, y se resuelve sola', async () => {
    const dueno = clienteDueno();
    await dueno.ejecucionTarea.create({
      data: {
        tarea: TAREA_DE_VERIFICACION_DE_LA_CADENA,
        franja: inicioDelDiaDe(new Date()),
        iniciadaEn: en('2026-11-02', '01:30'),
        detalle: {
          eventos: 6,
          integra: false,
          motivo: 'HUELLA_ALTERADA',
          primerEventoAlterado: '7',
          huellaFinal: 'a'.repeat(64),
        },
      },
    });

    await evaluar();
    const [alerta] = await activas('BITACORA_ALTERADA');
    expect(alerta).toMatchObject({
      severidad: 'CRITICA',
      clave: 'BITACORA_ALTERADA',
      unidadId: nacional.id,
      tarjetaId: null,
      responsableId: null,
      titulo: 'Bitácora alterada',
      detalle:
        'La verificación del 02-11-2026 encontró alterada la cadena de huellas de la bitácora, desde el evento N° 7. Revísela en la bitácora de auditoría.',
    });
    expect(await avisos(alerta!.id)).toEqual([
      { nombre: administracion.nombre, titulo: 'Bitácora alterada' },
      { nombre: auditora.nombre, titulo: 'Bitácora alterada' },
    ]);
    expect((await db.notificacion.findFirstOrThrow({ where: { alertaId: alerta!.id } })).url).toBe(
      '/auditoria',
    );

    // La verificación del día siguiente la encuentra íntegra (por ejemplo, después de restaurarla).
    vi.setSystemTime(en('2026-11-03', '02:00'));
    await dueno.ejecucionTarea.create({
      data: {
        tarea: TAREA_DE_VERIFICACION_DE_LA_CADENA,
        franja: inicioDelDiaDe(new Date()),
        detalle: {
          eventos: 6,
          integra: true,
          motivo: null,
          primerEventoAlterado: null,
          huellaFinal: 'b'.repeat(64),
        },
      },
    });
    await evaluar();
    expect(await alertas('BITACORA_ALTERADA')).toEqual([
      expect.objectContaining({ id: alerta!.id, estado: 'RESUELTA' }),
    ]);

    // Su regla no se desactiva: es un control de seguridad.
    await expect(
      db.reglaAlerta.update({ where: { tipo: 'BITACORA_ALTERADA' }, data: { activa: false } }),
    ).rejects.toThrow(/regla_alerta_bitacora_alterada_activa/);
  });

  test('I.1 RN-91 la tarea corre cada hora en hora de Chile, y ejecutarla dos veces no duplica alertas ni notificaciones', async () => {
    expect(TAREAS).toContain(evaluacionDeAlertas);
    expect(evaluacionDeAlertas).toMatchObject({ nombre: 'alertas.evaluar', horario: '0 * * * *' });

    const tarjeta = await registrar('GC-ALERTA-0006');
    await entregar(tarjeta);

    vi.setSystemTime(en('2026-12-03', '10:00'));
    expect(await ejecutarTarea(evaluacionDeAlertas, new Date(), db)).toBe('ejecutada');
    vi.setSystemTime(en('2026-12-03', '10:20'));
    expect(await ejecutarTarea(evaluacionDeAlertas, new Date(), db)).toBe('ya-ejecutada');
    const despuesDeLaPrimera = {
      alertas: await db.alerta.count(),
      notificaciones: await db.notificacion.count(),
    };
    // «Rendición pendiente» y «Plazo vencido», cada una a la directora y al encargado.
    expect(despuesDeLaPrimera).toEqual({ alertas: 2, notificaciones: 4 });
    expect(
      await db.ejecucionTarea.findFirstOrThrow({
        where: { tarea: 'alertas.evaluar', franja: en('2026-12-03', '10:00') },
        select: { detalle: true },
      }),
    ).toEqual({ detalle: { generadas: 2, resueltas: 0, recordadas: 0, notificaciones: 4 } });

    // La hora siguiente vuelve a evaluar, pero las mismas alertas siguen activas sin repetirse.
    vi.setSystemTime(en('2026-12-03', '11:00'));
    expect(await ejecutarTarea(evaluacionDeAlertas, new Date(), db)).toBe('ejecutada');
    expect({
      alertas: await db.alerta.count(),
      notificaciones: await db.notificacion.count(),
    }).toEqual(despuesDeLaPrimera);
    expect(
      await db.ejecucionTarea.findFirstOrThrow({
        where: { tarea: 'alertas.evaluar', franja: en('2026-12-03', '11:00') },
        select: { detalle: true },
      }),
    ).toEqual({ detalle: { generadas: 0, resueltas: 0, recordadas: 0, notificaciones: 0 } });

    // La base rechaza una segunda alerta activa con la misma clave.
    const [activa] = await activas('PLAZO_VENCIDO');
    await expect(
      db.alerta.create({
        data: {
          tipo: 'PLAZO_VENCIDO',
          severidad: 'CRITICA',
          clave: activa!.clave,
          unidadId: residencia.id,
          tarjetaId: tarjeta.id,
          titulo: 'Copia',
          detalle: 'Copia de la alerta.',
        },
      }),
    ).rejects.toThrow(/Unique constraint/);
  });

  test('I.1 RN-93 una alerta activa se recuerda cada los días del parámetro, a los mismos destinatarios', async () => {
    const tarjeta = await registrar('GC-ALERTA-0007');
    await entregar(tarjeta);

    vi.setSystemTime(en('2026-12-03'));
    await evaluar();
    const [alerta] = await activas('PLAZO_VENCIDO');
    const titulo = 'Plazo de rendición vencido: GC-ALERTA-0007';

    vi.setSystemTime(en('2026-12-06', '11:59'));
    expect(await evaluar()).toMatchObject({ generadas: 0, recordadas: 0 });

    vi.setSystemTime(en('2026-12-06', '12:00'));
    expect(await evaluar()).toMatchObject({ generadas: 0, recordadas: 2 });
    expect(await db.alerta.findUniqueOrThrow({ where: { id: alerta!.id } })).toMatchObject({
      estado: 'ACTIVA',
      ultimoRecordatorioEn: en('2026-12-06', '12:00'),
    });
    expect(await avisos(alerta!.id)).toEqual([
      { nombre: directora.nombre, titulo },
      { nombre: encargado.nombre, titulo },
      { nombre: directora.nombre, titulo: `Recordatorio: ${titulo}` },
      { nombre: encargado.nombre, titulo: `Recordatorio: ${titulo}` },
    ]);

    // El siguiente, tres días después del último aviso; con el parámetro en 1, al día siguiente.
    vi.setSystemTime(en('2026-12-07', '12:00'));
    expect(await evaluar()).toMatchObject({ recordadas: 0 });
    await editarParametro('alerta.recordatorio_cada_dias', '1');
    expect(await evaluar()).toMatchObject({ recordadas: 2 });
    expect(await db.notificacion.count({ where: { alertaId: alerta!.id } })).toBe(6);
  });

  test('I.1 RN-95 una regla desactivada no genera alertas y resuelve las suyas, y sin el canal de la plataforma la alerta no crea notificaciones', async () => {
    const tarjeta = await registrar('GC-ALERTA-0008');
    await entregar(tarjeta);

    vi.setSystemTime(en('2026-12-03'));
    await evaluar();
    const [alerta] = await activas('PLAZO_VENCIDO');

    await db.reglaAlerta.update({ where: { tipo: 'PLAZO_VENCIDO' }, data: { activa: false } });
    vi.setSystemTime(en('2026-12-03', '13:00'));
    await evaluar();
    expect(await alertas('PLAZO_VENCIDO')).toEqual([
      expect.objectContaining({ id: alerta!.id, estado: 'RESUELTA' }),
    ]);
    vi.setSystemTime(en('2026-12-03', '14:00'));
    await evaluar();
    expect(await activas('PLAZO_VENCIDO')).toEqual([]);

    await db.reglaAlerta.update({
      where: { tipo: 'PLAZO_VENCIDO' },
      data: { activa: true, canalPlataforma: false },
    });
    vi.setSystemTime(en('2026-12-03', '15:00'));
    await evaluar();
    const [otraVez] = await activas('PLAZO_VENCIDO');
    expect(otraVez!.id).not.toBe(alerta!.id);
    expect(await avisos(otraVez!.id)).toEqual([]);
  });

  test('I.1 RN-94 avisa al responsable si la regla lo pide, y solo a personas activas con un rol destinatario vigente que da «alertas.ver» y alcanza la unidad de la alerta', async () => {
    const tarjeta = await registrar('GC-ALERTA-0009');
    await entregar(tarjeta);

    // Otro encargado del Biobío, bloqueado; uno cuyo rol ya no está vigente; una encargada de la
    // residencia vecina; y una persona del Biobío con un rol sin «alertas.ver», que se suma a la
    // regla.
    const bloqueado = await persona('Encargado bloqueado', 'bloqueado@ejemplo.cl', r08);
    await darRol(bloqueado, 'Encargado regional', r08);
    await db.user.update({ where: { id: bloqueado.id }, data: { estado: 'BLOQUEADO' } });
    const saliente = await persona('Encargado saliente', 'saliente@ejemplo.cl', r08);
    const encargadoRegional = await db.rol.findUniqueOrThrow({
      where: { nombre: 'Encargado regional' },
      select: { id: true },
    });
    await db.usuarioRol.create({
      data: {
        usuarioId: saliente.id,
        rolId: encargadoRegional.id,
        unidadId: r08.id,
        vigenteDesde: en('2026-10-01'),
        vigenteHasta: en('2026-11-01'),
      },
    });
    const vecina = await crearResidencia('RF-042');
    const deLaVecina = await persona('Encargada de la vecina', 'vecina@ejemplo.cl', vecina);
    await darRol(deLaVecina, 'Encargado regional', vecina);
    const apoyo = await persona('Apoyo regional', 'apoyo@ejemplo.cl', r08);
    const sinAlertas = await db.rol.create({
      data: { nombre: 'Apoyo regional sin alertas' },
      select: { id: true },
    });
    await db.usuarioRol.create({
      data: {
        usuarioId: apoyo.id,
        rolId: sinAlertas.id,
        unidadId: r08.id,
        vigenteDesde: en('2026-11-01'),
      },
    });
    const plazoVencido = await db.reglaAlerta.findUniqueOrThrow({
      where: { tipo: 'PLAZO_VENCIDO' },
      select: { id: true },
    });
    await db.reglaAlertaRol.create({ data: { reglaId: plazoVencido.id, rolId: sinAlertas.id } });

    // «Rendición pendiente», sin avisar al responsable y sin roles destinatarios: la alerta existe,
    // pero no avisa a nadie.
    const rendicionPendiente = await db.reglaAlerta.findUniqueOrThrow({
      where: { tipo: 'RENDICION_PENDIENTE' },
      select: { id: true },
    });
    await db.reglaAlerta.update({
      where: { id: rendicionPendiente.id },
      data: { alResponsable: false },
    });
    await db.reglaAlertaRol.deleteMany({ where: { reglaId: rendicionPendiente.id } });

    vi.setSystemTime(en('2026-12-03'));
    await evaluar();
    const [vencido] = await activas('PLAZO_VENCIDO');
    const titulo = 'Plazo de rendición vencido: GC-ALERTA-0009';
    expect(await avisos(vencido!.id)).toEqual([
      { nombre: directora.nombre, titulo },
      { nombre: encargado.nombre, titulo },
    ]);
    const [pendiente] = await activas('RENDICION_PENDIENTE');
    expect(pendiente).toMatchObject({ tarjetaId: tarjeta.id, responsableId: directora.id });
    expect(await avisos(pendiente!.id)).toEqual([]);

    // Los destinatarios se calculan en cada aviso: con la directora bloqueada, el recordatorio llega
    // solo al encargado.
    await db.user.update({ where: { id: directora.id }, data: { estado: 'BLOQUEADO' } });
    vi.setSystemTime(en('2026-12-06'));
    expect(await evaluar()).toMatchObject({ recordadas: 2, notificaciones: 1 });
    expect(await avisos(vencido!.id)).toEqual([
      { nombre: directora.nombre, titulo },
      { nombre: encargado.nombre, titulo },
      { nombre: encargado.nombre, titulo: `Recordatorio: ${titulo}` },
    ]);
  });

  test('I.1 RN-95 las reglas de los tipos definidos se crean al copiar la configuración, con sus roles destinatarios, y no se pisan', async () => {
    const reglas = await db.reglaAlerta.findMany({
      select: {
        tipo: true,
        activa: true,
        canalPlataforma: true,
        canalCorreo: true,
        alResponsable: true,
        roles: { select: { rol: { select: { nombre: true } } } },
      },
      orderBy: { tipo: 'asc' },
    });
    const conRoles = reglas.map(({ roles, ...regla }) => ({
      ...regla,
      roles: roles.map(({ rol }) => rol.nombre).sort(),
    }));
    expect(conRoles).toEqual(
      [
        { tipo: 'RENDICION_PENDIENTE', alResponsable: true, roles: ['Encargado regional'] },
        { tipo: 'PLAZO_POR_VENCER', alResponsable: true, roles: [] },
        { tipo: 'PLAZO_VENCIDO', alResponsable: true, roles: ['Encargado regional'] },
        { tipo: 'TARJETA_POR_VENCER', alResponsable: true, roles: ['Encargado regional'] },
        {
          tipo: 'BITACORA_ALTERADA',
          alResponsable: false,
          roles: ['Administrador de plataforma', 'Auditor'],
        },
      ].map((regla) => ({ ...regla, activa: true, canalPlataforma: true, canalCorreo: true })),
    );
    expect(DEFINICIONES_DE_ALERTA.map(({ tipo }) => tipo)).toEqual(
      conRoles.map(({ tipo }) => tipo),
    );

    // Lo que cambia el administrador no se pisa al copiar de nuevo la configuración.
    await db.reglaAlerta.update({
      where: { tipo: 'RENDICION_PENDIENTE' },
      data: { alResponsable: false, canalCorreo: false },
    });
    await db.reglaAlertaRol.deleteMany({ where: { regla: { tipo: 'RENDICION_PENDIENTE' } } });
    expect(await db.$transaction((tx) => sincronizarConfiguracion(tx))).toEqual({
      creados: 0,
      actualizados: 0,
    });
    expect(
      await db.reglaAlerta.findUniqueOrThrow({
        where: { tipo: 'RENDICION_PENDIENTE' },
        select: { alResponsable: true, canalCorreo: true, _count: { select: { roles: true } } },
      }),
    ).toEqual({ alResponsable: false, canalCorreo: false, _count: { roles: 0 } });
  });

  test('I.1 RN-92 la base sostiene las alertas: la aplicación solo cambia su estado, su resolución y su recordatorio, y una notificación solo enlaza dentro de la plataforma', async () => {
    const tarjeta = await registrar('GC-ALERTA-0011');
    await entregar(tarjeta);
    vi.setSystemTime(en('2026-12-03'));
    await evaluar();
    const [alerta] = await activas('PLAZO_VENCIDO');
    const notificacion = await db.notificacion.findFirstOrThrow({
      where: { alertaId: alerta!.id },
    });

    await expect(
      db.alerta.update({ where: { id: alerta!.id }, data: { titulo: 'Otro título' } }),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.alerta.update({ where: { id: alerta!.id }, data: { estado: 'RESUELTA' } }),
    ).rejects.toThrow(/alerta_resolucion_segun_estado/);
    await expect(
      db.alerta.create({
        data: {
          tipo: 'PLAZO_VENCIDO',
          severidad: 'CRITICA',
          clave: 'OTRO_TIPO:1',
          unidadId: residencia.id,
          tarjetaId: tarjeta.id,
          titulo: 'Clave de otro tipo',
          detalle: 'La clave no empieza con el tipo.',
        },
      }),
    ).rejects.toThrow(/alerta_clave_de_su_tipo/);
    await expect(
      db.alerta.create({
        data: {
          tipo: 'PLAZO_VENCIDO',
          severidad: 'CRITICA',
          clave: 'PLAZO_VENCIDO:sin-tarjeta',
          unidadId: residencia.id,
          titulo: 'Sin tarjeta',
          detalle: 'Una alerta de tarjeta sin su tarjeta.',
        },
      }),
    ).rejects.toThrow(/alerta_de_tarjeta_con_su_tarjeta/);

    await expect(
      db.notificacion.update({ where: { id: notificacion.id }, data: { titulo: 'Otro' } }),
    ).rejects.toThrow(/permission denied/);
    for (const url of ['https://otro.sitio/', '//otro.sitio/', '/\\otro.sitio/', 'tarjetas']) {
      await expect(
        db.notificacion.create({
          data: { usuarioId: directora.id, titulo: 'Enlace', cuerpo: 'Enlace externo.', url },
        }),
      ).rejects.toThrow(/notificacion_url_interna/);
    }
    // Marcarla como leída sí se puede.
    await db.notificacion.update({
      where: { id: notificacion.id },
      data: { leidaEn: en('2026-12-03', '12:30') },
    });

    await expect(
      db.reglaAlerta.update({
        where: { tipo: 'PLAZO_VENCIDO' },
        data: { tipo: 'PLAZO_POR_VENCER' },
      }),
    ).rejects.toThrow(/permission denied/);
  });
});
