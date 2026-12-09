import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeAlertas } from '@/server/acciones/definiciones/alertas';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeCorreos } from '@/server/acciones/definiciones/correos';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import {
  LISTADO_DE_ALERTAS,
  listarAlertas,
  preferenciasDeNotificacion,
} from '@/server/consultas/alertas';
import { LISTADO_DE_CORREOS, limitesDeLaBandeja, listarCorreos } from '@/server/consultas/correos';
import { ErrorDeEnvio, reemplazarCorreo, type Correo } from '@/server/correo';
import {
  encolarCorreos,
  enviarCorreoDeLaBandeja,
  enviarCorreosPendientes,
  enviarSinGuardarContenido,
  ESPERA_ENTRE_INTENTOS_MS,
} from '@/server/correo/bandeja';
import { reemplazarLimitesDeCorreo } from '@/server/correo/limites';
import { crearCorreoEnMemoria } from '@/server/correo/memoria';
import { correoDeRecuperacion } from '@/server/correo/plantillas';
import { db } from '@/server/db';
import { entorno } from '@/server/entorno';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import { exigirLimite } from '@/server/limites';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { asignarRolDeSistema, crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';
import { evaluacionDeAlertas } from '@/server/trabajos/alertas';
import { envioDeCorreos, resumenDiarioDeAlertas } from '@/server/trabajos/correos';
import { ejecutarTarea } from '@/server/trabajos/ejecutar';
import { TAREAS } from '@/server/trabajos/tareas';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Alertas por correo (T7.3: O.14; docs/02-funcionalidades-opcionales.md, O.14, y
 * docs/05-reglas-de-negocio.md, sección 6). Las tarjetas se registran, se asignan y se entregan con
 * las acciones reales, y los correos se envían con el adaptador en memoria. La alerta de las pruebas
 * es «Tarjeta por vencer»: una tarjeta del Biobío que vence el 20-11-2026 avisa al encargado regional
 * y, si está entregada, a la directora de la residencia que la tiene a cargo. El reloj parte el
 * 02-11-2026 a mediodía en Chile (UTC−3).
 */

const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];

/** Un instante en hora de Chile (UTC−3 entre septiembre y abril). */
function en(dia: string, hora = '12:00'): Date {
  return new Date(`${dia}T${hora}:00.000-03:00`);
}

type Persona = { id: string; nombre: string; correo: string };
type Unidad = { id: string; codigo: string; nombre: string; ruta: string };
type Tarjeta = { id: string; identificador: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };

let correo: ReturnType<typeof crearCorreoEnMemoria>;
let nacional: Unidad;
let r08: Unidad;
let residencia: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let directora: Persona;
let centroDeLaResidencia: string;
let catalogos: Catalogos;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(en('2026-11-02'));
  correo = crearCorreoEnMemoria();
  reemplazarCorreo(correo);
  await limpiarBase();
  await db.$transaction((tx) => crearEstructuraBase(tx));
  await db.$transaction((tx) => crearRolesDeSistema(tx));
  await db.$transaction((tx) => sincronizarConfiguracion(tx));
  nacional = await unidad('NAC');
  r08 = await unidad('R08');
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  await darRol(administracion, 'Administrador de plataforma', nacional);
  residencia = await crearResidencia('RF-041');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08);
  directora = await persona('Directora de la residencia', 'directora@ejemplo.cl', residencia);
  await darRol(gestion, 'Gestión nacional', nacional);
  await darRol(encargado, 'Encargado regional', r08);
  await darRol(directora, 'Responsable de rendición', residencia);
  centroDeLaResidencia = await crearCentro('CR-041', residencia);
  catalogos = await crearCatalogos();
});

afterEach(() => {
  vi.useRealTimers();
  reemplazarCorreo(undefined);
  reemplazarLimitesDeCorreo(undefined);
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

async function unidad(codigo: string): Promise<Unidad> {
  return db.unidadOrganizacional.findUniqueOrThrow({
    where: { codigo },
    select: { id: true, codigo: true, nombre: true, ruta: true },
  });
}

async function persona(nombre: string, correo: string, principal?: Unidad): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({
    nombre,
    correo,
    clave: 'clave-de-prueba-larga',
    unidadPrincipalId: principal?.id,
  });
  return { id, nombre, correo };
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

/** Las acciones con el usuario indicado. Con `conLimite`, aplica los límites de uso reales. */
function accionesComo(usuario: ContextoDeUsuario, { conLimite = false } = {}) {
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => Promise.resolve(usuario),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: conLimite ? exigirLimite : () => Promise.resolve(),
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
    guardarPreferencias: definirAccion(accionesDeAlertas.guardarPreferenciasDeNotificacion),
    enviarAlertaDePrueba: definirAccion(accionesDeCorreos.enviarAlertaDePrueba),
  };
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

function rechazo<T>(resultado: ResultadoDeAccion<T>) {
  if (resultado.ok) throw new Error('Se esperaba que la acción se rechazara');
  return resultado.error;
}

async function valor(clave: string, codigo: string): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave }, codigo },
    select: { id: true },
  });
  return fila.id;
}

async function crearResidencia(codigo: string): Promise<Unidad> {
  datos(
    await accionesComo(contexto(administracion, ['admin.unidades'])).crearUnidad({
      tipo: 'RESIDENCIA_FAMILIAR',
      codigo,
      nombre: `Residencia Familiar ${codigo}`,
      padreId: r08.id,
    }),
  );
  return unidad(codigo);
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

/** Registra una tarjeta Disponible de $50.000 en el Biobío, que vence el 20-11-2026. */
async function registrar(identificador: string, fechaVencimiento = '2026-11-20'): Promise<Tarjeta> {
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

/** Asigna la tarjeta a la residencia, con la directora como responsable, y registra hoy su entrega. */
async function entregar(tarjeta: Tarjeta, beneficiario = ''): Promise<void> {
  const acciones = accionesComo(
    contexto(
      encargado,
      ['tarjetas.ver', 'asignaciones.ver', 'asignaciones.crear', 'asignaciones.registrar_entrega'],
      BIOBIO,
    ),
  );
  const { id } = datos(
    await acciones.asignar({
      tarjetas: [{ tarjetaId: tarjeta.id, beneficiario }],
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
}

/** La evaluación de alertas como la hace la tarea cada hora: evalúa y, al confirmar, envía. */
function evaluarPorLaTarea() {
  return ejecutarTarea(evaluacionDeAlertas, new Date(), db);
}

function guardarPreferencia(
  quien: Persona,
  preferencia: {
    correo?: boolean;
    plataforma?: boolean;
    modoCorreo?: 'INMEDIATO' | 'RESUMEN_DIARIO';
  },
) {
  return accionesComo(contexto(quien, ['alertas.ver'])).guardarPreferencias({
    preferencias: [
      {
        tipo: 'TARJETA_POR_VENCER',
        plataforma: true,
        correo: true,
        modoCorreo: 'INMEDIATO',
        ...preferencia,
      },
    ],
  });
}

/** Dirección pública de la plataforma, la de los enlaces de los correos. */
function direccion(): string {
  return entorno().APP_URL.replace(/\/+$/, '');
}

function correos() {
  return db.correoEnviado.findMany({ orderBy: [{ creadoEn: 'asc' }, { destinatario: 'asc' }] });
}

/** Un correo de prueba encolado sin enviarlo todavía. */
async function encolarUnaPrueba(para = 'encargado@ejemplo.cl') {
  const [encolado] = await db.$transaction((tx) =>
    encolarCorreos(tx, [
      {
        mensaje: {
          para,
          asunto: 'Correo de prueba',
          texto: 'Texto de prueba',
          html: '<p>HTML</p>',
        },
        plantilla: 'ALERTA_DE_PRUEBA',
      },
    ]),
  );
  if (!encolado) throw new Error('No se encoló el correo');
  return encolado;
}

const parametrosDeLaBandeja = (busqueda: Record<string, string> = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_CORREOS);

describe('O.14 correo de las alertas', () => {
  test('O.14 una alerta nueva produce su correo en menos de un minuto, con el tipo, el registro, el plazo y el enlace', async () => {
    const tarjeta = await registrar('GC-CORREO-0001');

    const inicio = performance.now();
    expect(await evaluarPorLaTarea()).toBe('ejecutada');
    expect(performance.now() - inicio).toBeLessThan(60_000);

    const [alerta] = await db.alerta.findMany();
    const [fila, ...otras] = await correos();
    expect(otras).toEqual([]);
    expect(fila).toMatchObject({
      destinatario: 'encargado@ejemplo.cl',
      usuarioId: encargado.id,
      alertaId: alerta!.id,
      plantilla: 'ALERTA',
      asunto: 'Alerta: Tarjeta por vencer: GC-CORREO-0001',
      estado: 'ENVIADO',
      intentos: 1,
      idProveedor: 'memoria-1',
      error: null,
    });
    // Sale apenas se confirma la evaluación que generó la alerta, en la misma ejecución.
    expect(fila!.enviadoEn!.getTime() - alerta!.generadaEn.getTime()).toBeLessThan(60_000);

    const [mensaje] = correo.enviados;
    expect(mensaje).toMatchObject({
      para: 'encargado@ejemplo.cl',
      asunto: 'Alerta: Tarjeta por vencer: GC-CORREO-0001',
      claveDeIdempotencia: fila!.id,
    });
    const enlace = `${direccion()}/tarjetas/${tarjeta.id}`;
    for (const linea of [
      'Hola, Encargado del Biobío:',
      'Tipo de alerta: Tarjeta por vencer',
      'Registro: Tarjeta GC-CORREO-0001',
      `Unidad: R08 · ${r08.nombre}`,
      'Plazo: 20-11-2026',
      'La tarjeta GC-CORREO-0001 vence el 20-11-2026 y le queda saldo.',
      `Ver en la plataforma: ${enlace}`,
      `${direccion()}/mi-cuenta/notificaciones`,
    ]) {
      expect(mensaje!.texto).toContain(linea);
    }
    expect(mensaje!.html).toContain(`href="${enlace}"`);
    expect(mensaje!.html).toContain('Tarjeta por vencer');
    expect(fila!.texto).toBe(mensaje!.texto);
  });

  test('O.14 RN-94 cada destinatario recibe su propio correo, sin datos de niños, niñas o adolescentes', async () => {
    const tarjeta = await registrar('GC-CORREO-0002');
    await entregar(tarjeta, 'NNA-000123');

    await evaluarPorLaTarea();

    expect(correo.enviados.map((mensaje) => mensaje.para).sort()).toEqual([
      'directora@ejemplo.cl',
      'encargado@ejemplo.cl',
    ]);
    for (const mensaje of correo.enviados) {
      expect(mensaje.texto).toContain(`Unidad: RF-041 · ${residencia.nombre}`);
      expect(mensaje.texto).not.toContain('NNA-000123');
      expect(mensaje.html).not.toContain('NNA-000123');
    }
    const filas = await correos();
    expect(filas.map((fila) => [fila.usuarioId, fila.estado]).sort()).toEqual(
      [
        [directora.id, 'ENVIADO'],
        [encargado.id, 'ENVIADO'],
      ].sort(),
    );
    // Cada correo tiene su clave de idempotencia: su propio identificador.
    expect(new Set(correo.enviados.map((mensaje) => mensaje.claveDeIdempotencia))).toEqual(
      new Set(filas.map((fila) => fila.id)),
    );
  });

  test('O.14 quien desactiva el correo deja de recibirlo y sigue viendo la alerta en la plataforma', async () => {
    const tarjeta = await registrar('GC-CORREO-0003');
    await entregar(tarjeta);
    datos(await guardarPreferencia(directora, { correo: false }));

    await evaluarPorLaTarea();

    expect(correo.enviados.map((mensaje) => mensaje.para)).toEqual(['encargado@ejemplo.cl']);
    expect(await db.notificacion.count({ where: { usuarioId: directora.id } })).toBe(1);
    const { filas } = await listarAlertas(
      contexto(directora, ['alertas.ver'], [residencia.ruta]),
      'ACTIVA',
      leerParametrosDeListado({}, LISTADO_DE_ALERTAS),
    );
    expect(filas.map((fila) => fila.titulo)).toEqual(['Tarjeta por vencer: GC-CORREO-0003']);
  });

  test('O.14 RN-95 los canales de la regla y la preferencia de cada persona deciden cada aviso', async () => {
    const tarjeta = await registrar('GC-CORREO-0004');
    await entregar(tarjeta);
    // La directora no quiere el aviso en la plataforma; el encargado, sí.
    datos(await guardarPreferencia(directora, { plataforma: false }));

    await evaluarPorLaTarea();
    expect(correo.enviados.map((mensaje) => mensaje.para).sort()).toEqual([
      'directora@ejemplo.cl',
      'encargado@ejemplo.cl',
    ]);
    expect(
      (await db.notificacion.findMany({ select: { usuarioId: true } })).map(
        ({ usuarioId }) => usuarioId,
      ),
    ).toEqual([encargado.id]);

    // Sin el canal de correo en la regla no sale ningún correo, aunque la persona lo quiera.
    await db.reglaAlerta.update({
      where: { tipo: 'TARJETA_POR_VENCER' },
      data: { canalCorreo: false },
    });
    const otra = await registrar('GC-CORREO-0005');
    vi.setSystemTime(en('2026-11-02', '13:00'));
    await evaluarPorLaTarea();
    expect(await db.correoEnviado.count({ where: { alerta: { tarjetaId: otra.id } } })).toBe(0);
    expect(await db.notificacion.count({ where: { alerta: { tarjetaId: otra.id } } })).toBe(1);
  });

  test('O.14 el resumen diario reúne a las 08:00 las alertas activas de quien lo eligió', async () => {
    expect(TAREAS).toContain(resumenDiarioDeAlertas);
    expect(resumenDiarioDeAlertas).toMatchObject({
      nombre: 'correo.resumen_diario',
      horario: '0 8 * * *',
    });
    const tarjeta = await registrar('GC-CORREO-0006');
    await entregar(tarjeta);
    datos(await guardarPreferencia(encargado, { modoCorreo: 'RESUMEN_DIARIO' }));

    await evaluarPorLaTarea();
    // Al momento, solo la directora, que no cambió su preferencia. El encargado tiene su aviso.
    expect(correo.enviados.map((mensaje) => mensaje.para)).toEqual(['directora@ejemplo.cl']);
    expect(await db.notificacion.count({ where: { usuarioId: encargado.id } })).toBe(1);

    vi.setSystemTime(en('2026-11-03', '08:00'));
    expect(await ejecutarTarea(resumenDiarioDeAlertas, new Date(), db)).toBe('ejecutada');
    vi.setSystemTime(en('2026-11-03', '08:30'));
    expect(await ejecutarTarea(resumenDiarioDeAlertas, new Date(), db)).toBe('ya-ejecutada');

    const resumenes = correo.enviados.slice(1);
    expect(resumenes.map((mensaje) => [mensaje.para, mensaje.asunto])).toEqual([
      ['encargado@ejemplo.cl', 'Resumen diario de alertas del 03-11-2026: 1 alerta activa'],
    ]);
    expect(resumenes[0]!.texto).toContain('- Tarjeta por vencer: GC-CORREO-0006');
    expect(resumenes[0]!.texto).toContain(`${direccion()}/tarjetas/${tarjeta.id}`);
    expect(resumenes[0]!.html).toContain(`href="${direccion()}/tarjetas/${tarjeta.id}"`);
    expect(
      await db.correoEnviado.findFirstOrThrow({
        where: { plantilla: 'RESUMEN_DIARIO' },
        select: { usuarioId: true, alertaId: true, estado: true },
      }),
    ).toEqual({ usuarioId: encargado.id, alertaId: null, estado: 'ENVIADO' });
    expect(
      await db.ejecucionTarea.findFirstOrThrow({
        where: { tarea: 'correo.resumen_diario' },
        select: { detalle: true },
      }),
    ).toEqual({ detalle: { resumenes: 1 } });
  });

  test('O.14 RN-93 el recordatorio de una alerta activa también llega por correo', async () => {
    await registrar('GC-CORREO-0007', '2026-11-25');
    await evaluarPorLaTarea();

    vi.setSystemTime(en('2026-11-05'));
    await evaluarPorLaTarea();

    expect(correo.enviados.map((mensaje) => mensaje.asunto)).toEqual([
      'Alerta: Tarjeta por vencer: GC-CORREO-0007',
      'Recordatorio: Tarjeta por vencer: GC-CORREO-0007',
    ]);
    expect(correo.enviados[1]!.texto).toContain('Le recordamos esta alerta, que sigue activa:');
  });
});

describe('O.14 bandeja de salida', () => {
  test('O.14 un error pasajero del proveedor se reintenta con la misma clave, y no antes de un minuto', async () => {
    await registrar('GC-CORREO-0008');
    correo.fallas.push(
      new ErrorDeEnvio('Resend respondió rate_limit_exceeded (429): Too many requests', true),
    );

    await evaluarPorLaTarea();
    const [fila] = await correos();
    expect(fila).toMatchObject({
      estado: 'EN_COLA',
      intentos: 1,
      error: 'Resend respondió rate_limit_exceeded (429): Too many requests',
    });

    // Todavía no pasa el minuto de espera: no lo vuelve a intentar.
    expect(await enviarCorreosPendientes()).toEqual({ enviados: 0, errores: 0, enCola: 0 });

    vi.setSystemTime(new Date(Date.now() + ESPERA_ENTRE_INTENTOS_MS));
    expect(await enviarCorreosPendientes()).toEqual({ enviados: 1, errores: 0, enCola: 0 });
    expect(await db.correoEnviado.findUniqueOrThrow({ where: { id: fila!.id } })).toMatchObject({
      estado: 'ENVIADO',
      intentos: 2,
      error: null,
      idProveedor: 'memoria-1',
    });
    expect(correo.enviados.map((mensaje) => mensaje.claveDeIdempotencia)).toEqual([fila!.id]);
  });

  test('O.14 un error definitivo, o el tercer intento fallido, deja el correo con Error', async () => {
    const definitivo = await encolarUnaPrueba();
    correo.fallas.push(
      new ErrorDeEnvio('Resend respondió validation_error (422): Invalid `to` field', false),
    );
    expect(await enviarCorreoDeLaBandeja(definitivo.id)).toBe('ERROR');
    expect(
      await db.correoEnviado.findUniqueOrThrow({ where: { id: definitivo.id } }),
    ).toMatchObject({
      estado: 'ERROR',
      intentos: 1,
      error: 'Resend respondió validation_error (422): Invalid `to` field',
    });

    const insistente = await encolarUnaPrueba('directora@ejemplo.cl');
    for (let intento = 1; intento <= 3; intento++) {
      correo.fallas.push(
        new ErrorDeEnvio('Resend respondió application_error: Falla de red', true),
      );
    }
    expect(await enviarCorreoDeLaBandeja(insistente.id)).toBe('EN_COLA');
    vi.setSystemTime(new Date(Date.now() + ESPERA_ENTRE_INTENTOS_MS));
    expect(await enviarCorreosPendientes()).toEqual({ enviados: 0, errores: 0, enCola: 1 });
    vi.setSystemTime(new Date(Date.now() + ESPERA_ENTRE_INTENTOS_MS));
    expect(await enviarCorreosPendientes()).toEqual({ enviados: 0, errores: 1, enCola: 0 });
    expect(
      await db.correoEnviado.findUniqueOrThrow({ where: { id: insistente.id } }),
    ).toMatchObject({
      estado: 'ERROR',
      intentos: 3,
      error: 'Resend respondió application_error: Falla de red',
    });

    // Un correo con Error no se vuelve a enviar, y un error inesperado no muestra su detalle técnico.
    vi.setSystemTime(new Date(Date.now() + ESPERA_ENTRE_INTENTOS_MS));
    expect(await enviarCorreosPendientes()).toEqual({ enviados: 0, errores: 0, enCola: 0 });
    const inesperado = await encolarUnaPrueba('gestion@ejemplo.cl');
    const conFalla: Correo = {
      enviar: () => Promise.reject(new TypeError('fetch failed: ECONNRESET')),
    };
    reemplazarCorreo(conFalla);
    expect(await enviarCorreoDeLaBandeja(inesperado.id)).toBe('EN_COLA');
    expect(
      await db.correoEnviado.findUniqueOrThrow({ where: { id: inesperado.id } }),
    ).toMatchObject({
      estado: 'EN_COLA',
      intentos: 1,
      error: 'Error inesperado al enviar el correo.',
    });
    expect(correo.enviados).toEqual([]);
  });

  test('O.14 dos procesos que envían a la vez no repiten un correo', async () => {
    const { id } = await encolarUnaPrueba();

    await Promise.all([
      enviarCorreoDeLaBandeja(id),
      enviarCorreoDeLaBandeja(id),
      enviarCorreosPendientes(),
    ]);

    expect(correo.enviados).toHaveLength(1);
    expect(await db.correoEnviado.findUniqueOrThrow({ where: { id } })).toMatchObject({
      estado: 'ENVIADO',
      intentos: 1,
    });
  });

  test('O.14 la tarea de correo envía cada cinco minutos lo que quedó en cola', async () => {
    expect(TAREAS).toContain(envioDeCorreos);
    expect(envioDeCorreos).toMatchObject({ nombre: 'correo.enviar', horario: '*/5 * * * *' });
    const { id } = await encolarUnaPrueba();

    expect(await ejecutarTarea(envioDeCorreos, new Date(), db)).toBe('ejecutada');
    expect(await db.correoEnviado.findUniqueOrThrow({ where: { id } })).toMatchObject({
      estado: 'ENVIADO',
    });
    expect(
      await db.ejecucionTarea.findFirstOrThrow({
        where: { tarea: 'correo.enviar' },
        select: { detalle: true },
      }),
    ).toEqual({ detalle: { enCola: 1 } });
    vi.setSystemTime(en('2026-11-02', '12:04'));
    expect(await ejecutarTarea(envioDeCorreos, new Date(), db)).toBe('ya-ejecutada');
    expect(correo.enviados).toHaveLength(1);
  });

  test('B.7 O.14 la recuperación de acceso pasa por la bandeja sin guardar su contenido', async () => {
    const recuperacion = {
      mensaje: correoDeRecuperacion({
        para: 'directora@ejemplo.cl',
        nombre: directora.nombre,
        enlace: `${direccion()}/restablecer-clave#token=codigo-secreto`,
        minutos: 30,
        plataforma: 'Plataforma de prueba',
      }),
      plantilla: 'RECUPERACION_DE_ACCESO' as const,
      usuarioId: directora.id,
    };

    expect(await enviarSinGuardarContenido(recuperacion)).toBe('ENVIADO');
    expect(correo.enviados[0]!.texto).toContain('#token=codigo-secreto');
    const [enviada] = await correos();
    expect(enviada).toMatchObject({
      plantilla: 'RECUPERACION_DE_ACCESO',
      usuarioId: directora.id,
      asunto: 'Recuperación de acceso · Plataforma de prueba',
      texto: null,
      html: null,
      estado: 'ENVIADO',
    });

    // Si falla, no se reintenta: el contenido no se guardó.
    correo.fallas.push(new ErrorDeEnvio('Resend respondió application_error: Falla de red', true));
    expect(await enviarSinGuardarContenido(recuperacion)).toBe('ERROR');

    // Si el proceso se detuvo antes de enviarlo, a los 10 minutos queda con Error.
    await db.$transaction((tx) => encolarCorreos(tx, [recuperacion]));
    vi.setSystemTime(en('2026-11-02', '12:11'));
    await enviarCorreosPendientes();
    expect((await correos()).map((fila) => [fila.estado, fila.error])).toEqual([
      ['ENVIADO', null],
      ['ERROR', 'Resend respondió application_error: Falla de red'],
      [
        'ERROR',
        'El envío no se completó, y el contenido de este correo no se guarda: hay que pedirlo de nuevo.',
      ],
    ]);
    expect(correo.enviados).toHaveLength(1);
  });

  test('O.14 la base sostiene la bandeja: contenido según la plantilla, estados y privilegios', async () => {
    const base = { destinatario: 'persona@ejemplo.cl', asunto: 'Asunto' };
    await expect(
      db.correoEnviado.create({
        data: {
          ...base,
          plantilla: 'RECUPERACION_DE_ACCESO',
          texto: 'secreto',
          html: '<p>secreto</p>',
        },
      }),
    ).rejects.toThrow(/correo_enviado_contenido_segun_plantilla/);
    await expect(
      db.correoEnviado.create({ data: { ...base, plantilla: 'ALERTA_DE_PRUEBA' } }),
    ).rejects.toThrow(/correo_enviado_contenido_segun_plantilla/);
    const contenido = { texto: 'Texto', html: '<p>HTML</p>' };
    await expect(
      db.correoEnviado.create({ data: { ...base, ...contenido, plantilla: 'ALERTA' } }),
    ).rejects.toThrow(/correo_enviado_alerta_segun_plantilla/);
    await expect(
      db.correoEnviado.create({
        data: { ...base, ...contenido, plantilla: 'ALERTA_DE_PRUEBA', estado: 'ENVIADO' },
      }),
    ).rejects.toThrow(/correo_enviado_estado/);
    await expect(
      db.correoEnviado.create({
        data: { ...base, ...contenido, plantilla: 'ALERTA_DE_PRUEBA', estado: 'BLOQUEADO_DEMO' },
      }),
    ).rejects.toThrow(/correo_enviado_estado/);
    await expect(
      db.correoEnviado.create({
        data: { ...base, ...contenido, plantilla: 'ALERTA_DE_PRUEBA', intentos: 1 },
      }),
    ).rejects.toThrow(/correo_enviado_intentos/);
    await expect(
      db.correoEnviado.create({
        data: { ...base, ...contenido, destinatario: 'sin-arroba', plantilla: 'ALERTA_DE_PRUEBA' },
      }),
    ).rejects.toThrow(/correo_enviado_textos/);

    // La aplicación solo cambia el estado y los intentos, y no borra correos.
    const { id } = await encolarUnaPrueba();
    await expect(
      db.correoEnviado.update({ where: { id }, data: { destinatario: 'otra@ejemplo.cl' } }),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.correoEnviado.update({ where: { id }, data: { texto: 'Otro texto' } }),
    ).rejects.toThrow(/permission denied/);
    await expect(db.correoEnviado.delete({ where: { id } })).rejects.toThrow(/permission denied/);

    // «Bitácora alterada» siempre llega en la plataforma, y una preferencia no cambia de dueño.
    await expect(
      db.preferenciaNotificacion.create({
        data: {
          usuarioId: directora.id,
          tipoAlerta: 'BITACORA_ALTERADA',
          plataforma: false,
          correo: true,
          modoCorreo: 'INMEDIATO',
        },
      }),
    ).rejects.toThrow(/preferencia_notificacion_bitacora_en_la_plataforma/);
    const preferencia = await db.preferenciaNotificacion.create({
      data: {
        usuarioId: directora.id,
        tipoAlerta: 'PLAZO_VENCIDO',
        plataforma: true,
        correo: false,
        modoCorreo: 'INMEDIATO',
      },
    });
    await expect(
      db.preferenciaNotificacion.update({
        where: { id: preferencia.id },
        data: { usuarioId: encargado.id },
      }),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.preferenciaNotificacion.delete({ where: { id: preferencia.id } }),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('O.14 límites de la DEMO', () => {
  test('O.14 en la DEMO, un destinatario fuera de los dominios permitidos no recibe nada y el intento queda registrado', async () => {
    reemplazarLimitesDeCorreo({
      dominiosPermitidos: ['servicioproteccion.gob.cl'],
      topeDiario: 100,
    });
    await registrar('GC-CORREO-0009');

    await evaluarPorLaTarea();

    expect(correo.enviados).toEqual([]);
    const [fila] = await correos();
    expect(fila).toMatchObject({
      destinatario: 'encargado@ejemplo.cl',
      estado: 'BLOQUEADO_DEMO',
      intentos: 0,
      enviadoEn: null,
      error:
        'En la DEMO solo se envían correos a los dominios permitidos: servicioproteccion.gob.cl.',
    });
    // La alerta sigue en la plataforma, y la tarea de correo no lo intenta.
    expect(await db.notificacion.count({ where: { usuarioId: encargado.id } })).toBe(1);
    expect(await enviarCorreosPendientes()).toEqual({ enviados: 0, errores: 0, enCola: 0 });
    const { filas } = await listarCorreos(
      contexto(administracion, ['admin.correos']),
      parametrosDeLaBandeja({ estado: 'BLOQUEADO_DEMO' }),
    );
    expect(filas.map((correoBloqueado) => correoBloqueado.destinatario)).toEqual([
      'encargado@ejemplo.cl',
    ]);

    // La alerta de prueba a otro dominio queda bloqueada, en la bandeja y en la bitácora.
    const prueba = datos(
      await accionesComo(contexto(administracion, ['admin.correos'])).enviarAlertaDePrueba({
        para: 'alguien@otro-dominio.cl',
      }),
    );
    expect(prueba).toMatchObject({
      estado: 'BLOQUEADO_DEMO',
      motivo:
        'En la DEMO solo se envían correos a los dominios permitidos: servicioproteccion.gob.cl.',
    });
    expect(correo.enviados).toEqual([]);
    expect(
      await db.eventoAuditoria.findFirstOrThrow({
        where: { accion: 'ENVIAR_ALERTA_DE_PRUEBA' },
        select: { resultado: true, entidadId: true, datosDespues: true },
      }),
    ).toEqual({
      resultado: 'OK',
      entidadId: prueba.id,
      datosDespues: {
        destinatario: 'alguien@otro-dominio.cl',
        estado: 'Bloqueado en la DEMO',
        motivo:
          'En la DEMO solo se envían correos a los dominios permitidos: servicioproteccion.gob.cl.',
      },
    });
  });

  test('O.14 en la DEMO, sobre el tope diario los correos quedan bloqueados hasta el día siguiente', async () => {
    reemplazarLimitesDeCorreo({ dominiosPermitidos: ['ejemplo.cl'], topeDiario: 1 });
    const tarjeta = await registrar('GC-CORREO-0010');
    await entregar(tarjeta);

    await evaluarPorLaTarea();

    const filas = await correos();
    expect(filas.map((fila) => fila.estado).sort()).toEqual(['BLOQUEADO_DEMO', 'ENVIADO']);
    expect(filas.find((fila) => fila.estado === 'BLOQUEADO_DEMO')?.error).toBe(
      'En la DEMO se envían hasta 1 correo por día, y hoy ya se alcanzó el tope.',
    );
    expect(correo.enviados).toHaveLength(1);
    expect(await limitesDeLaBandeja(contexto(administracion, ['admin.correos']))).toEqual({
      dominiosPermitidos: ['ejemplo.cl'],
      topeDiario: 1,
      enviadosHoy: 1,
    });

    // Al día siguiente, en Chile, vuelve a enviar.
    vi.setSystemTime(en('2026-11-03', '00:05'));
    const prueba = datos(
      await accionesComo(contexto(administracion, ['admin.correos'])).enviarAlertaDePrueba({
        para: 'administracion@ejemplo.cl',
      }),
    );
    expect(prueba.estado).toBe('EN_COLA');
    expect(correo.enviados).toHaveLength(2);
  });
});

describe('O.14 alerta de prueba', () => {
  test('O.14 la alerta de prueba llega al correo indicado, y queda en la bandeja y en la bitácora', async () => {
    const resultado = datos(
      await accionesComo(contexto(administracion, ['admin.correos'])).enviarAlertaDePrueba({
        para: ' Comision@ServicioProteccion.gob.cl ',
      }),
    );

    expect(resultado).toMatchObject({ estado: 'EN_COLA', motivo: null });
    // Se envía apenas se confirma la acción.
    expect(await db.correoEnviado.findUniqueOrThrow({ where: { id: resultado.id } })).toMatchObject(
      {
        destinatario: 'comision@servicioproteccion.gob.cl',
        plantilla: 'ALERTA_DE_PRUEBA',
        estado: 'ENVIADO',
        usuarioId: null,
        alertaId: null,
      },
    );
    const [mensaje] = correo.enviados;
    expect(mensaje).toMatchObject({
      para: 'comision@servicioproteccion.gob.cl',
      asunto: `Alerta de prueba · ${entorno().NEXT_PUBLIC_NOMBRE_PLATAFORMA}`,
    });
    expect(mensaje!.texto).toContain('Lo pidió Administración de prueba');
    expect(mensaje!.texto).toContain(`Ver el centro de alertas: ${direccion()}/alertas`);
    expect(
      await db.eventoAuditoria.findFirstOrThrow({
        where: { accion: 'ENVIAR_ALERTA_DE_PRUEBA' },
        select: {
          modulo: true,
          resultado: true,
          usuarioId: true,
          entidadTipo: true,
          entidadId: true,
          descripcion: true,
          datosDespues: true,
        },
      }),
    ).toEqual({
      modulo: 'correos',
      resultado: 'OK',
      usuarioId: administracion.id,
      entidadTipo: 'CorreoEnviado',
      entidadId: resultado.id,
      descripcion: 'Envió una alerta de prueba a comision@servicioproteccion.gob.cl',
      datosDespues: { destinatario: 'comision@servicioproteccion.gob.cl', estado: 'En cola' },
    });
  });

  test('O.14 la alerta de prueba exige admin.correos con alcance nacional y un correo válido', async () => {
    const sinPermiso = accionesComo(contexto(administracion, ['alertas.ver']));
    expect(rechazo(await sinPermiso.enviarAlertaDePrueba({ para: 'a@ejemplo.cl' }))).toMatchObject({
      tipo: 'SIN_PERMISO',
    });
    // Fuera del alcance nacional, la bandeja no es suya.
    const regional = accionesComo(contexto(encargado, ['admin.correos'], BIOBIO));
    expect(rechazo(await regional.enviarAlertaDePrueba({ para: 'a@ejemplo.cl' }))).toMatchObject({
      tipo: 'SIN_PERMISO',
    });
    const conPermiso = accionesComo(contexto(administracion, ['admin.correos']));
    expect(
      rechazo(await conPermiso.enviarAlertaDePrueba({ para: 'no es un correo' })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { para: [expect.stringContaining('Escriba un correo válido')] },
    });
    expect(await db.correoEnviado.count()).toBe(0);
    expect(correo.enviados).toEqual([]);
  });

  test('O.14 la alerta de prueba tiene un límite de diez por persona y hora', async () => {
    const acciones = accionesComo(contexto(administracion, ['admin.correos']), { conLimite: true });
    for (let vez = 1; vez <= 10; vez++) {
      datos(await acciones.enviarAlertaDePrueba({ para: 'administracion@ejemplo.cl' }));
    }
    expect(
      rechazo(await acciones.enviarAlertaDePrueba({ para: 'administracion@ejemplo.cl' })),
    ).toMatchObject({ tipo: 'LIMITE_EXCEDIDO' });
    expect(correo.enviados).toHaveLength(10);
  });

  test('O.14 la bandeja muestra destinatario, asunto, estado y fecha, con búsqueda y filtros, solo con admin.correos nacional', async () => {
    const administrador = contexto(administracion, ['admin.correos']);
    const acciones = accionesComo(administrador);
    datos(await acciones.enviarAlertaDePrueba({ para: 'administracion@ejemplo.cl' }));
    vi.setSystemTime(en('2026-11-02', '12:30'));
    correo.fallas.push(new ErrorDeEnvio('Resend respondió validation_error (422): Dominio', false));
    datos(await acciones.enviarAlertaDePrueba({ para: 'gestion@ejemplo.cl' }));

    const { filas, total } = await listarCorreos(administrador, parametrosDeLaBandeja());
    expect(total).toBe(2);
    expect(
      filas.map(({ destinatario, asunto, estado, creadoEn, plantilla }) => ({
        destinatario,
        asunto,
        estado,
        creadoEn,
        plantilla,
      })),
    ).toEqual([
      {
        destinatario: 'gestion@ejemplo.cl',
        asunto: `Alerta de prueba · ${entorno().NEXT_PUBLIC_NOMBRE_PLATAFORMA}`,
        estado: 'ERROR',
        creadoEn: en('2026-11-02', '12:30'),
        plantilla: 'ALERTA_DE_PRUEBA',
      },
      {
        destinatario: 'administracion@ejemplo.cl',
        asunto: `Alerta de prueba · ${entorno().NEXT_PUBLIC_NOMBRE_PLATAFORMA}`,
        estado: 'ENVIADO',
        creadoEn: en('2026-11-02'),
        plantilla: 'ALERTA_DE_PRUEBA',
      },
    ]);
    // El listado no trae el contenido de los correos.
    expect(Object.keys(filas[0]!)).not.toContain('texto');
    expect(Object.keys(filas[0]!)).not.toContain('html');

    const destinatarios = async (busqueda: Record<string, string>) =>
      (await listarCorreos(administrador, parametrosDeLaBandeja(busqueda))).filas.map(
        (fila) => fila.destinatario,
      );
    expect(await destinatarios({ q: 'GESTION' })).toEqual(['gestion@ejemplo.cl']);
    expect(await destinatarios({ estado: 'ENVIADO' })).toEqual(['administracion@ejemplo.cl']);
    expect(await destinatarios({ plantilla: 'RESUMEN_DIARIO' })).toEqual([]);
    expect(await destinatarios({ orden: 'destinatario', dir: 'asc' })).toEqual([
      'administracion@ejemplo.cl',
      'gestion@ejemplo.cl',
    ]);

    await expect(
      listarCorreos(contexto(administracion, ['alertas.ver']), parametrosDeLaBandeja()),
    ).rejects.toThrow(ErrorSinPermiso);
    await expect(
      listarCorreos(contexto(encargado, ['admin.correos'], BIOBIO), parametrosDeLaBandeja()),
    ).rejects.toThrow(ErrorSinPermiso);
    // Fuera de la DEMO no hay límites que mostrar.
    expect(await limitesDeLaBandeja(administrador)).toBeNull();
  });
});

describe('O.14 preferencias de notificación', () => {
  test('O.14 cada persona ve los tipos de alerta que le llegan, con la preferencia inicial', async () => {
    const tiposDe = async (quien: Persona) =>
      (await preferenciasDeNotificacion(contexto(quien, ['alertas.ver']))).map(({ tipo }) => tipo);
    const deTarjetas = [
      'RENDICION_PENDIENTE',
      'PLAZO_POR_VENCER',
      'PLAZO_VENCIDO',
      'TARJETA_POR_VENCER',
    ];

    expect(await tiposDe(directora)).toEqual(deTarjetas);
    expect(await tiposDe(administracion)).toEqual([...deTarjetas, 'BITACORA_ALTERADA']);
    const [primera] = await preferenciasDeNotificacion(contexto(directora, ['alertas.ver']));
    expect(primera).toEqual({
      tipo: 'RENDICION_PENDIENTE',
      nombre: 'Rendición pendiente',
      descripcion: 'Tarjeta entregada sin rendición enviada después de los días del parámetro.',
      plataforma: true,
      correo: true,
      modoCorreo: 'INMEDIATO',
      guardada: false,
      regla: { activa: true, canalPlataforma: true, canalCorreo: true },
      plataformaObligatoria: false,
    });
    const bitacora = (
      await preferenciasDeNotificacion(contexto(administracion, ['alertas.ver']))
    ).at(-1);
    expect(bitacora).toMatchObject({ tipo: 'BITACORA_ALTERADA', plataformaObligatoria: true });

    await expect(preferenciasDeNotificacion(contexto(directora, ['tarjetas.ver']))).rejects.toThrow(
      ErrorSinPermiso,
    );
  });

  test('O.14 cada persona cambia solo sus preferencias, y la bitácora guarda el cambio', async () => {
    const deLaDirectora = accionesComo(contexto(directora, ['alertas.ver']));
    expect(
      datos(
        await deLaDirectora.guardarPreferencias({
          preferencias: [
            {
              tipo: 'TARJETA_POR_VENCER',
              plataforma: true,
              correo: true,
              modoCorreo: 'RESUMEN_DIARIO',
            },
            // Igual a la inicial: no cambia nada.
            { tipo: 'PLAZO_VENCIDO', plataforma: true, correo: true, modoCorreo: 'INMEDIATO' },
          ],
        }),
      ),
    ).toEqual({ cambiadas: 1 });
    expect(
      datos(
        await deLaDirectora.guardarPreferencias({
          preferencias: [
            {
              tipo: 'TARJETA_POR_VENCER',
              plataforma: false,
              correo: false,
              modoCorreo: 'RESUMEN_DIARIO',
            },
          ],
        }),
      ),
    ).toEqual({ cambiadas: 1 });

    expect(
      await db.preferenciaNotificacion.findMany({
        select: {
          usuarioId: true,
          tipoAlerta: true,
          plataforma: true,
          correo: true,
          modoCorreo: true,
        },
      }),
    ).toEqual([
      {
        usuarioId: directora.id,
        tipoAlerta: 'TARJETA_POR_VENCER',
        plataforma: false,
        correo: false,
        modoCorreo: 'RESUMEN_DIARIO',
      },
    ]);
    expect(
      await db.eventoAuditoria.findMany({
        where: { accion: 'GUARDAR_PREFERENCIAS' },
        orderBy: { id: 'asc' },
        select: {
          modulo: true,
          usuarioId: true,
          entidadTipo: true,
          entidadId: true,
          descripcion: true,
          datosAntes: true,
          datosDespues: true,
        },
      }),
    ).toEqual([
      {
        modulo: 'alertas',
        usuarioId: directora.id,
        entidadTipo: 'Usuario',
        entidadId: directora.id,
        descripcion: 'Cambió sus preferencias de notificación',
        datosAntes: {
          preferencias: 'Tarjeta por vencer: en la plataforma y por correo (al momento)',
        },
        datosDespues: {
          preferencias:
            'Tarjeta por vencer: en la plataforma y por correo (resumen diario, a las 08:00)',
        },
      },
      {
        modulo: 'alertas',
        usuarioId: directora.id,
        entidadTipo: 'Usuario',
        entidadId: directora.id,
        descripcion: 'Cambió sus preferencias de notificación',
        datosAntes: {
          preferencias:
            'Tarjeta por vencer: en la plataforma y por correo (resumen diario, a las 08:00)',
        },
        datosDespues: { preferencias: 'Tarjeta por vencer: no la recibe' },
      },
    ]);
    // Las preferencias de otra persona no cambian: la acción no recibe a quién cambiar.
    expect(
      (await preferenciasDeNotificacion(contexto(encargado, ['alertas.ver']))).find(
        ({ tipo }) => tipo === 'TARJETA_POR_VENCER',
      ),
    ).toMatchObject({ plataforma: true, correo: true, modoCorreo: 'INMEDIATO', guardada: false });
  });

  test('O.14 guardar preferencias exige alertas.ver y rechaza tipos que no existen, repetidos o la bitácora fuera de la plataforma', async () => {
    const preferencia = {
      tipo: 'TARJETA_POR_VENCER',
      plataforma: true,
      correo: false,
      modoCorreo: 'INMEDIATO',
    };
    expect(
      rechazo(
        await accionesComo(contexto(directora, ['tarjetas.ver'])).guardarPreferencias({
          preferencias: [preferencia],
        }),
      ),
    ).toMatchObject({ tipo: 'SIN_PERMISO' });

    const acciones = accionesComo(contexto(administracion, ['alertas.ver']));
    expect(
      rechazo(await acciones.guardarPreferencias({ preferencias: [preferencia, preferencia] })),
    ).toMatchObject({ tipo: 'VALIDACION' });
    expect(
      rechazo(
        await acciones.guardarPreferencias({
          preferencias: [{ ...preferencia, tipo: 'SALDO_POR_RECUPERAR' }],
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { preferencias: ['La plataforma todavía no genera alertas de uno de esos tipos.'] },
    });
    expect(
      rechazo(
        await acciones.guardarPreferencias({
          preferencias: [{ ...preferencia, tipo: 'BITACORA_ALTERADA', plataforma: false }],
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        preferencias: [
          '«Bitácora alterada» siempre llega en la plataforma: es un control de seguridad.',
        ],
      },
    });
    expect(await db.preferenciaNotificacion.count()).toBe(0);
  });
});
