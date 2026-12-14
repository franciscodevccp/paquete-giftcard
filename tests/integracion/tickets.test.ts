import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import type { TicketEscrito } from '@/lib/tickets';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeSoporte } from '@/server/acciones/definiciones/soporte';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { historialDeTicket, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import {
  categoriasParaRegistrar,
  datosDeLaMesaDeAyuda,
  LISTADO_DE_GESTION_DE_TICKETS,
  LISTADO_DE_MIS_TICKETS,
  listarMisTickets,
  listarTicketsDeSoporte,
  obtenerTicket,
  opcionesDeLosListadosDeTickets,
} from '@/server/consultas/tickets';
import { reemplazarCorreo } from '@/server/correo';
import { enviarCorreosPendientes } from '@/server/correo/bandeja';
import { reemplazarLimitesDeCorreo } from '@/server/correo/limites';
import { crearCorreoEnMemoria } from '@/server/correo/memoria';
import { db } from '@/server/db';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { cargarContexto } from '@/server/permisos/contexto';
import { crearRegistro } from '@/server/registro';
import { encolarCorreosDelCambio } from '@/server/servicios/correos-de-tickets';
import { asignarRolDeSistema, crearRolesDeSistema } from '@/server/servicios/roles';
import { registrarTicket } from '@/server/servicios/tickets';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Plataforma de tickets (T10.1: K.2 a K.7 y K.9; RN-115 a RN-121 y supuestos de T10.1 en
 * docs/05-reglas-de-negocio.md, sección 9): registrar, seguir, asignar, responder, comentar,
 * reclasificar, resolver, reabrir y cerrar, con el cliente de acciones, la bitácora y los roles reales,
 * y el correo en memoria. El reloj queda fijo el miércoles 09-12-2026 a las 10:00 en Chile, y avanza
 * un minuto entre un cambio y el siguiente.
 */

const T0 = new Date('2026-12-09T13:00:00.000Z');
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
const DEL_BIOBIO = 'R08 · Dirección Regional del Biobío';
const METROPOLITANA = 'R13 · Dirección Regional Metropolitana';
const TITULO = 'No puedo descargar el comprobante';
const DESCRIPCION = 'Al pulsar «Descargar» en la asignación aparece un error y no baja el PDF.';
const MOTIVO = 'Afecta la entrega de tarjetas de toda la región.';
const SOLUCION = 'Se corrigió el permiso de descarga. Pruebe de nuevo.';

const ABIERTO = { codigo: 'ABIERTO', etiqueta: 'Abierto', tono: 'advertencia' };
const EN_ATENCION = { codigo: 'EN_ATENCION', etiqueta: 'En atención', tono: 'informacion' };
const EN_ESPERA = {
  codigo: 'EN_ESPERA_USUARIO',
  etiqueta: 'En espera del usuario',
  tono: 'neutro',
};
const RESUELTO = { codigo: 'RESUELTO', etiqueta: 'Resuelto', tono: 'exito' };
const CERRADO = { codigo: 'CERRADO', etiqueta: 'Cerrado', tono: 'neutro' };

type Persona = { id: string; nombre: string; correo: string };
type Unidad = { id: string; codigo: string };

let nac: Unidad;
let r08: Unidad;
let r13: Unidad;
/** Registra tickets en el Biobío. */
let ana: Persona;
/** Registra tickets en la Región Metropolitana. */
let bruno: Persona;
/** Soporte del proveedor con alcance nacional. */
let mesa: Persona;
/** Soporte del proveedor con alcance en el Biobío. */
let tecnica: Persona;
/** Administración de la plataforma: ve todos los tickets, pero no los gestiona. */
let administracion: Persona;
let buzon: ReturnType<typeof crearCorreoEnMemoria>;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  await db.$transaction((tx) => crearRolesDeSistema(tx));
  nac = await unidad('NAC');
  r08 = await unidad('R08');
  r13 = await unidad('R13');
  ana = await persona(
    'Ana Rivas',
    'ana@ejemplo.cl',
    r08,
    'Responsable de rendición',
    'Encargada de finanzas',
  );
  bruno = await persona('Bruno Díaz', 'bruno@ejemplo.cl', r13, 'Responsable de rendición');
  mesa = await persona('Mesa de ayuda nacional', 'mesa@ejemplo.cl', nac, 'Soporte del proveedor');
  tecnica = await persona('Técnica del Biobío', 'tecnica@ejemplo.cl', r08, 'Soporte del proveedor');
  administracion = await persona(
    'Administración de prueba',
    'administracion@ejemplo.cl',
    nac,
    'Administrador de plataforma',
  );
  buzon = crearCorreoEnMemoria();
  reemplazarCorreo(buzon);
});

afterEach(() => {
  reemplazarCorreo(undefined);
  reemplazarLimitesDeCorreo(undefined);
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

/** Una persona activa con su unidad principal y, si se indica, un rol de sistema en esa unidad. */
async function persona(
  nombre: string,
  correo: string,
  unidadPrincipal: Unidad,
  rol?: string,
  cargo?: string,
): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({
    nombre,
    correo,
    cargo,
    clave: 'clave-de-prueba-larga',
    unidadPrincipalId: unidadPrincipal.id,
  });
  if (rol) {
    await db.$transaction((tx) =>
      asignarRolDeSistema(tx, { usuarioId: id, nombreDeRol: rol, unidadId: unidadPrincipal.id }),
    );
  }
  return { id, nombre, correo };
}

/** Contexto de la persona como lo arma la sesión: con sus roles vigentes en la base. */
function contextoDe(quien: Persona): Promise<ContextoDeUsuario> {
  return cargarContexto(db, quien, new Date());
}

/** Un contexto armado a mano, para un perfil que ningún rol inicial tiene. */
function contexto(
  quien: Persona,
  permisos: readonly ClaveDePermiso[],
  alcance: readonly string[] = ['/nac/'],
): ContextoDeUsuario {
  return {
    id: quien.id,
    nombre: quien.nombre,
    rol: 'Rol de prueba',
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, alcance])),
  };
}

/** Adelanta el reloj `minutos` desde T0: los eventos del historial quedan en orden. */
function avanzar(minutos: number): Date {
  const fecha = new Date(T0.getTime() + minutos * 60_000);
  vi.setSystemTime(fecha);
  return fecha;
}

function clienteComo(quien: Persona | ContextoDeUsuario) {
  return crearClienteDeAcciones({
    obtenerSesion: () => ('permisos' in quien ? Promise.resolve(quien) : contextoDe(quien)),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
}

/** Las acciones de soporte ejecutadas como `quien`, con la bitácora de la aplicación. */
function accionesComo(quien: Persona | ContextoDeUsuario) {
  const definirAccion = clienteComo(quien);
  return {
    registrar: definirAccion(accionesDeSoporte.registrarTicket),
    comentar: definirAccion(accionesDeSoporte.comentarTicket),
    reabrir: definirAccion(accionesDeSoporte.reabrirTicket),
    asignar: definirAccion(accionesDeSoporte.asignarTicket),
    responder: definirAccion(accionesDeSoporte.responderTicket),
    reclasificar: definirAccion(accionesDeSoporte.reclasificarTicket),
    resolver: definirAccion(accionesDeSoporte.resolverTicket),
    cerrar: definirAccion(accionesDeSoporte.cerrarTicket),
  };
}

/** Los correos que una acción dejó en cola para enviarlos al confirmar (K.2), uno por destinatario. */
function correosEnCola(cantidad: number): unknown[] {
  return Array.from({ length: cantidad }, () => expect.any(String));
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

/** Una categoría de ticket por su código, por ejemplo «ERROR». */
async function categoria(codigo: string): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'CATEGORIA_TICKET' }, codigo },
    select: { id: true },
  });
  return fila.id;
}

/** Registra una incidencia como lo hace el formulario: de nivel Alto, «Error de la plataforma». */
async function registrar(quien: Persona, cambios: Partial<TicketEscrito> = {}) {
  return datos(
    await accionesComo(quien).registrar({
      titulo: TITULO,
      descripcion: DESCRIPCION,
      nivel: 'ALTO',
      categoriaId: await categoria('ERROR'),
      ...cambios,
    }),
  );
}

/** La versión actual del ticket, como la tendría la pantalla recién leída. */
async function version(ticketId: string): Promise<number> {
  const ticket = await db.ticket.findUniqueOrThrow({
    where: { id: ticketId },
    select: { version: true },
  });
  return ticket.version;
}

async function detalle(quien: Persona, ticketId: string) {
  const ticket = await obtenerTicket(await contextoDe(quien), ticketId);
  if (!ticket) throw new Error('Se esperaba ver el ticket.');
  return ticket;
}

function misTickets(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DE_MIS_TICKETS);
}

function gestion(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DE_GESTION_DE_TICKETS);
}

async function eventosDeSoporte() {
  return db.eventoAuditoria.findMany({ where: { modulo: 'soporte' }, orderBy: { id: 'asc' } });
}

describe('K.4 registro de incidencias', () => {
  test('K.4 K.9 registra una incidencia con título, descripción, nivel y categoría: queda «Abierto», sin responsable y en la unidad de quien la registra', async () => {
    const registrado = await registrar(ana);
    expect(registrado).toEqual({
      id: expect.any(String),
      folio: 'TKT-2026-000001',
      cambio: 'Se registró el ticket.',
      correos: correosEnCola(1),
    });

    expect(await db.ticket.findUniqueOrThrow({ where: { id: registrado.id } })).toMatchObject({
      folio: 'TKT-2026-000001',
      titulo: TITULO,
      descripcion: DESCRIPCION,
      nivel: 'ALTO',
      estado: 'ABIERTO',
      categoriaId: await categoria('ERROR'),
      creadoPorId: ana.id,
      unidadId: r08.id,
      responsableId: null,
      creadoEn: T0,
      // Alto (K.11): respuesta en 8 horas hábiles, el mismo miércoles a las 18:00, y solución en 3
      // días hábiles, el lunes 14-12 a las 10:00 (T10.2).
      respuestaVenceEn: new Date('2026-12-09T21:00:00.000Z'),
      respuestaPlazoCantidad: 8,
      respuestaPlazoUnidad: 'HORAS_HABILES',
      solucionVenceEn: new Date('2026-12-14T13:00:00.000Z'),
      solucionPlazoCantidad: 3,
      solucionPlazoUnidad: 'DIAS_HABILES',
      primeraRespuestaEn: null,
      resueltoEn: null,
      cerradoEn: null,
      cumplioRespuesta: null,
      cumplioSolucion: null,
      version: 0,
    });
    expect(await eventosDeSoporte()).toEqual([
      expect.objectContaining({
        accion: 'REGISTRAR',
        resultado: 'OK',
        usuarioId: ana.id,
        entidadTipo: 'Ticket',
        entidadId: registrado.id,
        entidadFolio: 'TKT-2026-000001',
        descripcion: `Registró el ticket TKT-2026-000001: ${TITULO}`,
        datosDespues: {
          titulo: TITULO,
          nivel: 'Alto',
          categoria: 'Error de la plataforma',
          estado: 'Abierto',
          venceRespuesta: '09-12-2026 18:00',
          venceSolucion: '14-12-2026 10:00',
        },
      }),
    ]);

    expect(await detalle(ana, registrado.id)).toEqual({
      id: registrado.id,
      folio: 'TKT-2026-000001',
      titulo: TITULO,
      propio: true,
      descripcion: DESCRIPCION,
      nivel: { codigo: 'ALTO', nombre: 'Alto', tono: 'advertencia' },
      estado: ABIERTO,
      categoria: 'Error de la plataforma',
      registradoPor: {
        nombre: 'Ana Rivas',
        cargo: 'Encargada de finanzas',
        correo: 'ana@ejemplo.cl',
      },
      unidad: DEL_BIOBIO,
      responsable: null,
      creadoEn: T0,
      primeraRespuestaEn: null,
      resueltoEn: null,
      cerradoEn: null,
      plazos: {
        respuesta: {
          plazo: '8 horas hábiles',
          vence: new Date('2026-12-09T21:00:00.000Z'),
          indicador: 'EN_PLAZO',
        },
        solucion: {
          plazo: '3 días hábiles',
          vence: new Date('2026-12-14T13:00:00.000Z'),
          indicador: 'EN_PLAZO',
        },
      },
      version: 0,
      acciones: ['COMENTAR'],
      responsables: [],
      estadosAlResponder: [
        { valor: 'EN_ATENCION', etiqueta: 'En atención' },
        { valor: 'EN_ESPERA_USUARIO', etiqueta: 'En espera del usuario' },
      ],
      historial: [
        {
          id: expect.any(String),
          tipo: 'CREACION',
          titulo: 'Registro del ticket',
          autor: 'Ana Rivas',
          fecha: T0,
          contenido: null,
          etiquetaDelContenido: null,
          cambios: [],
        },
      ],
      adjuntos: [],
      puedeAdjuntar: true,
      puedeAbrirAdjuntos: true,
      tamanoMaximoMb: 10,
    });
  });

  test('K.4 rechaza una incidencia con el título o la descripción cortos, sin nivel o sin categoría, o con una categoría desactivada', async () => {
    const acciones = accionesComo(ana);
    expect(
      rechazo(
        await acciones.registrar({ titulo: '  Ay  ', descripcion: 'Falla', categoriaId: '' }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        titulo: ['El título debe tener al menos 5 caracteres.'],
        descripcion: ['Describa el problema en al menos 10 caracteres.'],
        nivel: ['Elija el nivel del incidente.'],
        categoriaId: ['Elija la categoría.'],
      },
    });
    expect(
      rechazo(
        await acciones.registrar({
          titulo: 'x'.repeat(151),
          descripcion: 'y'.repeat(4001),
          nivel: 'URGENTE',
          categoriaId: await categoria('ERROR'),
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        titulo: ['El título puede tener hasta 150 caracteres.'],
        descripcion: ['La descripción puede tener hasta 4.000 caracteres.'],
        nivel: ['Elija el nivel del incidente.'],
      },
    });

    await db.itemCatalogo.update({
      where: { id: await categoria('CONSULTA') },
      data: { activo: false },
    });
    expect(
      rechazo(
        await acciones.registrar({
          titulo: TITULO,
          descripcion: DESCRIPCION,
          nivel: 'BAJO',
          categoriaId: await categoria('CONSULTA'),
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { categoriaId: ['«Consulta de uso» está desactivado. Elija otro.'] },
    });
    // La categoría desactivada deja de ofrecerse.
    expect(await categoriasParaRegistrar(await contextoDe(ana))).toEqual([
      { valor: await categoria('ACCESO'), etiqueta: 'Problema de acceso' },
      { valor: await categoria('ERROR'), etiqueta: 'Error de la plataforma' },
      { valor: await categoria('SOLICITUD_DE_CAMBIO'), etiqueta: 'Solicitud de cambio' },
      { valor: await categoria('OTRO'), etiqueta: 'Otro' },
    ]);
    expect(await db.ticket.count()).toBe(0);
  });

  test('K.4 sin «soporte.crear_ticket» no se registran incidencias ni se ven «Mis tickets»', async () => {
    const sinPermiso = contexto(ana, ['tarjetas.ver']);
    expect(
      rechazo(
        await accionesComo(sinPermiso).registrar({
          titulo: TITULO,
          descripcion: DESCRIPCION,
          nivel: 'ALTO',
          categoriaId: await categoria('ERROR'),
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    await expect(listarMisTickets(sinPermiso, misTickets())).rejects.toThrow(ErrorSinPermiso);
    await expect(categoriasParaRegistrar(sinPermiso)).rejects.toThrow(ErrorSinPermiso);
    await expect(listarTicketsDeSoporte(sinPermiso, gestion())).rejects.toThrow(ErrorSinPermiso);
    expect(await db.ticket.count()).toBe(0);
  });

  test('K.4 el folio lleva el año de su registro en Chile, también en la noche de Año Nuevo, y no se corta al pasar de 999.999', async () => {
    // El 31-12-2026 a las 23:30 en Chile ya es 01-01-2027 en UTC.
    vi.setSystemTime(new Date('2027-01-01T02:30:00.000Z'));
    expect(await registrar(ana)).toMatchObject({ folio: 'TKT-2026-000001' });
    // A las 00:30 del 01-01-2027 en Chile, el año nuevo. El correlativo no se reinicia.
    vi.setSystemTime(new Date('2027-01-01T03:30:00.000Z'));
    expect(await registrar(ana)).toMatchObject({ folio: 'TKT-2027-000002' });
    await clienteDueno().$executeRaw`SELECT setval('folio_ticket_seq', 999999)`;
    expect(await registrar(ana)).toMatchObject({ folio: 'TKT-2027-1000000' });
  });

  test('K.4 un caso preparado de la DEMO conserva su folio fijo, y la numeración sigue igual', async () => {
    const conFolioFijo = clienteComo(ana)({
      ...accionesDeSoporte.registrarTicket,
      servicio: async (entrada, ctx) =>
        encolarCorreosDelCambio(
          await registrarTicket(entrada, ctx, new Date(), { folio: 'TKT-DEMO-0001' }),
          ctx,
        ),
    });
    const preparado = datos(
      await conFolioFijo({
        titulo: TITULO,
        descripcion: DESCRIPCION,
        nivel: 'ALTO',
        categoriaId: await categoria('ERROR'),
      }),
    );
    expect(preparado).toMatchObject({ folio: 'TKT-DEMO-0001' });
    expect(await registrar(ana)).toMatchObject({ folio: 'TKT-2026-000001' });
  });
});

describe('K.3 seguimiento de los tickets', () => {
  test('K.3 cada persona ve en «Mis tickets» solo los que registró, y soporte ve en «Gestión de tickets» los de su alcance', async () => {
    const primero = await registrar(ana);
    avanzar(1);
    const segundo = await registrar(ana, { titulo: 'No veo la unidad en el listado' });
    avanzar(2);
    const deBruno = await registrar(bruno, { titulo: 'Olvidé mi contraseña', nivel: 'MEDIO' });

    const folios = (filas: { folio: string }[]) => filas.map(({ folio }) => folio);
    const deAna = await listarMisTickets(await contextoDe(ana), misTickets());
    expect(deAna.total).toBe(2);
    expect(folios(deAna.filas)).toEqual([segundo.folio, primero.folio]);
    expect(deAna.filas[0]).toEqual({
      id: segundo.id,
      folio: segundo.folio,
      titulo: 'No veo la unidad en el listado',
      nivel: { codigo: 'ALTO', nombre: 'Alto', tono: 'advertencia' },
      estado: ABIERTO,
      categoria: 'Error de la plataforma',
      responsable: null,
      registradoPor: 'Ana Rivas',
      unidad: DEL_BIOBIO,
      creadoEn: new Date(T0.getTime() + 60_000),
      // Registrado a las 10:01: las 8 horas hábiles de respuesta terminan el jueves a las 09:01.
      plazo: {
        cual: 'Respuesta',
        vence: new Date('2026-12-10T12:01:00.000Z'),
        indicador: 'EN_PLAZO',
      },
    });
    expect(folios((await listarMisTickets(await contextoDe(bruno), misTickets())).filas)).toEqual([
      deBruno.folio,
    ]);
    // Soporte no registró tickets: su lista propia está vacía.
    expect((await listarMisTickets(await contextoDe(mesa), misTickets())).total).toBe(0);

    // La gestión muestra los de todas las personas, según el alcance de soporte.
    const deTodos = async (quien: Persona) =>
      folios((await listarTicketsDeSoporte(await contextoDe(quien), gestion())).filas);
    expect(await deTodos(mesa)).toEqual([deBruno.folio, segundo.folio, primero.folio]);
    expect(await deTodos(tecnica)).toEqual([segundo.folio, primero.folio]);
    expect(await deTodos(administracion)).toEqual([deBruno.folio, segundo.folio, primero.folio]);
    await expect(listarTicketsDeSoporte(await contextoDe(ana), gestion())).rejects.toThrow(
      ErrorSinPermiso,
    );

    // El detalle: quien lo registró y soporte con alcance lo ven; para los demás no existe.
    const ve = async (quien: Persona, id: string) =>
      (await obtenerTicket(await contextoDe(quien), id)) !== null;
    expect(await ve(ana, primero.id)).toBe(true);
    expect(await ve(bruno, primero.id)).toBe(false);
    expect(await ve(ana, deBruno.id)).toBe(false);
    expect(await ve(tecnica, primero.id)).toBe(true);
    expect(await ve(tecnica, deBruno.id)).toBe(false);
    expect(await ve(mesa, deBruno.id)).toBe(true);
    expect(await ve(administracion, deBruno.id)).toBe(true);
    expect(await obtenerTicket(await contextoDe(ana), 'no-es-un-id')).toBeNull();

    // Quien solo ve todos los tickets no los gestiona: el detalle no le ofrece acciones.
    expect(await detalle(administracion, deBruno.id)).toMatchObject({
      propio: false,
      unidad: METROPOLITANA,
      acciones: [],
    });
    expect(await detalle(mesa, deBruno.id)).toMatchObject({
      propio: false,
      acciones: ['ASIGNAR', 'RESPONDER', 'RECLASIFICAR', 'RESOLVER'],
    });
  });

  test('K.3 la gestión de tickets busca por folio o título, filtra por estado, nivel, categoría y responsable, y ordena por nivel', async () => {
    const critico = await registrar(ana, {
      titulo: 'La plataforma no carga',
      nivel: 'CRITICO',
    });
    avanzar(1);
    const consulta = await registrar(bruno, {
      titulo: 'Cómo exporto el listado',
      nivel: 'BAJO',
      categoriaId: await categoria('CONSULTA'),
    });
    avanzar(2);
    const medio = await registrar(bruno, {
      titulo: 'El filtro de fechas no responde',
      nivel: 'MEDIO',
    });
    avanzar(3);
    datos(
      await accionesComo(mesa).asignar({
        ticketId: medio.id,
        version: 0,
        responsableId: mesa.id,
      }),
    );

    const soporte = await contextoDe(mesa);
    const folios = async (busqueda: ParametrosDeBusqueda) =>
      (await listarTicketsDeSoporte(soporte, gestion(busqueda))).filas.map(({ folio }) => folio);
    expect(await folios({ q: ' tkt-2026-000002 ' })).toEqual([consulta.folio]);
    expect(await folios({ q: 'exporto' })).toEqual([consulta.folio]);
    expect(await folios({ estado: 'EN_ATENCION' })).toEqual([medio.folio]);
    expect(await folios({ estado: 'ABIERTO' })).toEqual([consulta.folio, critico.folio]);
    expect(await folios({ nivel: 'CRITICO' })).toEqual([critico.folio]);
    expect(await folios({ categoria: await categoria('CONSULTA') })).toEqual([consulta.folio]);
    expect(await folios({ responsable: 'mios' })).toEqual([medio.folio]);
    expect(await folios({ responsable: 'sin' })).toEqual([consulta.folio, critico.folio]);
    expect(await folios({ orden: 'nivel', dir: 'asc' })).toEqual([
      critico.folio,
      medio.folio,
      consulta.folio,
    ]);
    // Un filtro que no está en la lista cerrada no cambia el resultado.
    expect(await folios({ estado: 'BORRADO' })).toEqual([
      medio.folio,
      consulta.folio,
      critico.folio,
    ]);

    const opciones = await opcionesDeLosListadosDeTickets(soporte);
    expect(opciones.estados).toEqual([
      { valor: 'ABIERTO', etiqueta: 'Abierto' },
      { valor: 'EN_ATENCION', etiqueta: 'En atención' },
      { valor: 'EN_ESPERA_USUARIO', etiqueta: 'En espera del usuario' },
      { valor: 'RESUELTO', etiqueta: 'Resuelto' },
      { valor: 'CERRADO', etiqueta: 'Cerrado' },
    ]);
    expect(opciones.niveles).toEqual([
      { valor: 'CRITICO', etiqueta: 'Crítico' },
      { valor: 'ALTO', etiqueta: 'Alto' },
      { valor: 'MEDIO', etiqueta: 'Medio' },
      { valor: 'BAJO', etiqueta: 'Bajo' },
    ]);
    expect(opciones.categorias).toHaveLength(5);
  });
});

describe('K.6 asignación del responsable', () => {
  test('K.6 soporte asigna el responsable: el ticket pasa a «En atención», y la asignación queda en su historial y en la bitácora', async () => {
    const ticket = await registrar(ana);
    // Pueden quedar a cargo las personas de soporte con alcance sobre el Biobío.
    expect((await detalle(mesa, ticket.id)).responsables).toEqual([
      { valor: mesa.id, etiqueta: 'Mesa de ayuda nacional' },
      { valor: tecnica.id, etiqueta: 'Técnica del Biobío' },
    ]);

    const asignado = avanzar(1);
    expect(
      datos(
        await accionesComo(mesa).asignar({
          ticketId: ticket.id,
          version: 0,
          responsableId: tecnica.id,
        }),
      ),
    ).toEqual({
      id: ticket.id,
      folio: 'TKT-2026-000001',
      cambio: 'Técnica del Biobío quedó como responsable del ticket.',
      correos: correosEnCola(2),
    });
    // La responsable actual ya no se ofrece.
    const conResponsable = await detalle(mesa, ticket.id);
    expect(conResponsable).toMatchObject({
      estado: EN_ATENCION,
      responsable: 'Técnica del Biobío',
      version: 1,
      responsables: [{ valor: mesa.id, etiqueta: 'Mesa de ayuda nacional' }],
    });
    expect(conResponsable.historial.at(-1)).toEqual({
      id: expect.any(String),
      tipo: 'ASIGNACION',
      titulo: 'Asignación del responsable',
      autor: 'Mesa de ayuda nacional',
      fecha: asignado,
      contenido: null,
      etiquetaDelContenido: null,
      cambios: ['Estado: Abierto → En atención', 'Responsable: Técnica del Biobío'],
    });

    // Reasignar no cambia el estado.
    const reasignado = avanzar(2);
    datos(
      await accionesComo(mesa).asignar({
        ticketId: ticket.id,
        version: 1,
        responsableId: mesa.id,
      }),
    );
    const final = await detalle(ana, ticket.id);
    expect(final).toMatchObject({ estado: EN_ATENCION, responsable: 'Mesa de ayuda nacional' });
    expect(final.historial.at(-1)).toMatchObject({
      tipo: 'ASIGNACION',
      fecha: reasignado,
      cambios: ['Responsable: Técnica del Biobío → Mesa de ayuda nacional'],
    });

    const [, primera, segunda] = await eventosDeSoporte();
    expect(primera).toMatchObject({
      accion: 'ASIGNAR_RESPONSABLE',
      usuarioId: mesa.id,
      entidadTipo: 'Ticket',
      entidadId: ticket.id,
      descripcion: 'Asignó el ticket TKT-2026-000001 a Técnica del Biobío',
      datosAntes: { estado: 'Abierto', responsable: null },
      datosDespues: { estado: 'En atención', responsable: 'Técnica del Biobío' },
    });
    expect(segunda).toMatchObject({
      datosAntes: { responsable: 'Técnica del Biobío' },
      datosDespues: { responsable: 'Mesa de ayuda nacional' },
    });
  });

  test('K.6 solo queda a cargo una persona de soporte activa con alcance sobre la unidad del ticket', async () => {
    const delBiobio = await registrar(ana);
    const deLaMetropolitana = await registrar(bruno);
    const acciones = accionesComo(mesa);

    const NO_ES_DE_LA_LISTA = {
      tipo: 'VALIDACION',
      campos: { responsableId: ['Elija al responsable de la lista.'] },
    };
    // Ana no es de soporte.
    expect(
      rechazo(
        await acciones.asignar({ ticketId: delBiobio.id, version: 0, responsableId: ana.id }),
      ),
    ).toMatchObject(NO_ES_DE_LA_LISTA);
    // La técnica del Biobío no atiende la Región Metropolitana.
    expect((await detalle(mesa, deLaMetropolitana.id)).responsables).toEqual([
      { valor: mesa.id, etiqueta: 'Mesa de ayuda nacional' },
    ]);
    expect(
      rechazo(
        await acciones.asignar({
          ticketId: deLaMetropolitana.id,
          version: 0,
          responsableId: tecnica.id,
        }),
      ),
    ).toMatchObject(NO_ES_DE_LA_LISTA);
    // Una cuenta desactivada no queda a cargo.
    await db.user.update({ where: { id: tecnica.id }, data: { estado: 'INACTIVO' } });
    expect(
      rechazo(
        await acciones.asignar({ ticketId: delBiobio.id, version: 0, responsableId: tecnica.id }),
      ),
    ).toMatchObject(NO_ES_DE_LA_LISTA);

    datos(await acciones.asignar({ ticketId: delBiobio.id, version: 0, responsableId: mesa.id }));
    expect(
      rechazo(
        await acciones.asignar({ ticketId: delBiobio.id, version: 1, responsableId: mesa.id }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { responsableId: ['Esa persona ya es la responsable del ticket. Elija a otra.'] },
    });
    // Sin otra persona que pueda quedar a cargo, el detalle ya no ofrece «Asignar responsable».
    expect((await detalle(mesa, delBiobio.id)).acciones).toEqual([
      'RESPONDER',
      'RECLASIFICAR',
      'RESOLVER',
    ]);
    expect(
      await db.ticket.findUniqueOrThrow({ where: { id: deLaMetropolitana.id } }),
    ).toMatchObject({ responsableId: null, estado: 'ABIERTO', version: 0 });
  });

  test('K.6 sin «soporte.gestionar» no se asigna un ticket, y fuera del alcance el ticket no existe', async () => {
    const delBiobio = await registrar(ana);
    const deLaMetropolitana = await registrar(bruno);

    expect(
      rechazo(
        await accionesComo(ana).asignar({
          ticketId: delBiobio.id,
          version: 0,
          responsableId: tecnica.id,
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(
        await accionesComo(administracion).asignar({
          ticketId: delBiobio.id,
          version: 0,
          responsableId: tecnica.id,
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(
        await accionesComo(tecnica).asignar({
          ticketId: deLaMetropolitana.id,
          version: 0,
          responsableId: tecnica.id,
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    // Con `soporte.ver_todos` en todo el país, pero `soporte.gestionar` solo en el Biobío.
    const mixto: ContextoDeUsuario = {
      ...contexto(tecnica, []),
      permisos: new Set(['soporte.crear_ticket', 'soporte.ver_todos', 'soporte.gestionar']),
      alcances: new Map<ClaveDePermiso, readonly string[]>([
        ['soporte.crear_ticket', ['/nac/']],
        ['soporte.ver_todos', ['/nac/']],
        ['soporte.gestionar', ['/nac/r08/']],
      ]),
    };
    expect(
      rechazo(
        await accionesComo(mixto).asignar({
          ticketId: deLaMetropolitana.id,
          version: 0,
          responsableId: mesa.id,
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(await db.ticket.count({ where: { responsableId: { not: null } } })).toBe(0);
  });
});

describe('K.5 respuestas y comentarios', () => {
  test('K.5 soporte responde y quien registró el ticket comenta: el ticket espera al usuario y vuelve a «En atención»', async () => {
    const ticket = await registrar(ana);

    const respondido = avanzar(1);
    expect(
      datos(
        await accionesComo(mesa).responder({
          ticketId: ticket.id,
          contenido: '¿En qué asignación ocurre? Indique su folio.',
          estado: 'EN_ESPERA_USUARIO',
        }),
      ),
    ).toEqual({
      id: ticket.id,
      folio: ticket.folio,
      cambio: 'Soporte respondió el ticket.',
      correos: correosEnCola(2),
    });
    // Quien responde un ticket sin responsable queda a cargo.
    expect(await detalle(ana, ticket.id)).toMatchObject({
      estado: EN_ESPERA,
      responsable: 'Mesa de ayuda nacional',
      primeraRespuestaEn: respondido,
      acciones: ['COMENTAR'],
    });

    const comentado = avanzar(2);
    expect(
      datos(
        await accionesComo(ana).comentar({
          ticketId: ticket.id,
          contenido: 'Ocurre en la asignación ASG-2026-000004.',
        }),
      ),
    ).toEqual({
      id: ticket.id,
      folio: ticket.folio,
      cambio: 'Quien registró el ticket agregó un comentario.',
      correos: correosEnCola(2),
    });

    avanzar(3);
    datos(
      await accionesComo(mesa).responder({
        ticketId: ticket.id,
        contenido: 'Gracias. Lo estamos revisando.',
        estado: 'EN_ATENCION',
      }),
    );
    const final = await detalle(ana, ticket.id);
    // La primera respuesta no cambia con las siguientes.
    expect(final).toMatchObject({ estado: EN_ATENCION, primeraRespuestaEn: respondido });
    expect(
      final.historial.map(({ titulo, autor, contenido, cambios }) => ({
        titulo,
        autor,
        contenido,
        cambios,
      })),
    ).toEqual([
      { titulo: 'Registro del ticket', autor: 'Ana Rivas', contenido: null, cambios: [] },
      {
        titulo: 'Respuesta de soporte',
        autor: 'Mesa de ayuda nacional',
        contenido: '¿En qué asignación ocurre? Indique su folio.',
        cambios: ['Estado: Abierto → En espera del usuario', 'Responsable: Mesa de ayuda nacional'],
      },
      {
        titulo: 'Comentario',
        autor: 'Ana Rivas',
        contenido: 'Ocurre en la asignación ASG-2026-000004.',
        cambios: ['Estado: En espera del usuario → En atención'],
      },
      {
        titulo: 'Respuesta de soporte',
        autor: 'Mesa de ayuda nacional',
        contenido: 'Gracias. Lo estamos revisando.',
        cambios: [],
      },
    ]);
    expect(final.historial[2]?.fecha).toEqual(comentado);

    expect(
      (await eventosDeSoporte()).map(({ accion, descripcion }) => [accion, descripcion]),
    ).toEqual([
      ['REGISTRAR', `Registró el ticket TKT-2026-000001: ${TITULO}`],
      ['RESPONDER', 'Respondió el ticket TKT-2026-000001'],
      ['COMENTAR', 'Agregó un comentario al ticket TKT-2026-000001'],
      ['RESPONDER', 'Respondió el ticket TKT-2026-000001'],
    ]);
  });

  test('K.5 solo quien registró el ticket lo comenta, y solo soporte con alcance lo responde', async () => {
    const delBiobio = await registrar(ana);
    const deLaMetropolitana = await registrar(bruno);

    // Soporte también registra tickets, pero en el de otra persona responde.
    expect(
      rechazo(await accionesComo(mesa).comentar({ ticketId: delBiobio.id, contenido: 'Hola.' })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'Solo quien registró el ticket agrega comentarios. Soporte usa «Responder».',
    });
    expect(
      rechazo(await accionesComo(bruno).comentar({ ticketId: delBiobio.id, contenido: 'Hola.' })),
    ).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(
        await accionesComo(ana).responder({
          ticketId: delBiobio.id,
          contenido: 'Hola.',
          estado: 'EN_ATENCION',
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(
        await accionesComo(tecnica).responder({
          ticketId: deLaMetropolitana.id,
          contenido: 'Hola.',
          estado: 'EN_ATENCION',
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(await accionesComo(ana).comentar({ ticketId: delBiobio.id, contenido: '   ' })),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { contenido: ['Escriba el comentario.'] } });
    expect(
      rechazo(
        await accionesComo(mesa).responder({
          ticketId: delBiobio.id,
          contenido: 'z'.repeat(4001),
          estado: 'RESUELTO',
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        contenido: ['El texto puede tener hasta 4.000 caracteres.'],
        estado: ['Elija el estado en que queda el ticket.'],
      },
    });
    expect(await db.ticketEvento.count({ where: { tipo: { not: 'CREACION' } } })).toBe(0);
  });
});

describe('K.9 reclasificación del nivel', () => {
  test('K.9 soporte reclasifica el nivel con motivo, sin cambiar el estado, y el cambio queda en el historial y en la bitácora', async () => {
    const ticket = await registrar(ana);
    const reclasificado = avanzar(1);
    expect(
      datos(
        await accionesComo(tecnica).reclasificar({
          ticketId: ticket.id,
          version: 0,
          nivel: 'CRITICO',
          motivo: MOTIVO,
        }),
      ),
    ).toEqual({
      id: ticket.id,
      folio: ticket.folio,
      cambio: 'Soporte reclasificó el ticket de nivel Alto a Crítico.',
      correos: correosEnCola(1),
    });

    const final = await detalle(ana, ticket.id);
    expect(final).toMatchObject({
      nivel: { codigo: 'CRITICO', nombre: 'Crítico', tono: 'peligro' },
      estado: ABIERTO,
      responsable: null,
    });
    expect(final.historial.at(-1)).toEqual({
      id: expect.any(String),
      tipo: 'CAMBIO_NIVEL',
      titulo: 'Reclasificación',
      autor: 'Técnica del Biobío',
      fecha: reclasificado,
      contenido: MOTIVO,
      etiquetaDelContenido: 'Motivo',
      cambios: ['Nivel: Alto → Crítico'],
    });
    expect((await eventosDeSoporte()).at(-1)).toMatchObject({
      accion: 'RECLASIFICAR',
      usuarioId: tecnica.id,
      descripcion: 'Reclasificó el ticket TKT-2026-000001 de nivel Alto a Crítico',
      datosAntes: { nivel: 'Alto' },
      datosDespues: { nivel: 'Crítico', motivo: MOTIVO },
    });
  });

  test('K.9 la reclasificación exige otro nivel y un motivo, y la hace solo soporte con alcance', async () => {
    const delBiobio = await registrar(ana);
    const deLaMetropolitana = await registrar(bruno);

    expect(
      rechazo(
        await accionesComo(mesa).reclasificar({
          ticketId: delBiobio.id,
          version: 0,
          nivel: 'ALTO',
          motivo: MOTIVO,
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { nivel: ['El ticket ya es de nivel Alto. Elija otro nivel.'] },
    });
    expect(
      rechazo(
        await accionesComo(mesa).reclasificar({
          ticketId: delBiobio.id,
          version: 0,
          nivel: 'BAJO',
          motivo: 'Corto',
        }),
      ),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { motivo: [expect.any(String)] } });
    expect(
      rechazo(
        await accionesComo(ana).reclasificar({
          ticketId: delBiobio.id,
          version: 0,
          nivel: 'CRITICO',
          motivo: MOTIVO,
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(
        await accionesComo(tecnica).reclasificar({
          ticketId: deLaMetropolitana.id,
          version: 0,
          nivel: 'CRITICO',
          motivo: MOTIVO,
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(await db.ticket.count({ where: { nivel: 'ALTO' } })).toBe(2);
  });
});

describe('K.7 resolución, reapertura y cierre', () => {
  test('K.7 soporte resuelve con la solución, quien registró el ticket lo reabre con motivo, y soporte lo cierra', async () => {
    const ticket = await registrar(ana);

    // Resolver sin respuesta previa: la solución es también la primera respuesta.
    const resuelto = avanzar(1);
    expect(
      datos(
        await accionesComo(tecnica).resolver({
          ticketId: ticket.id,
          version: 0,
          solucion: SOLUCION,
        }),
      ),
    ).toEqual({
      id: ticket.id,
      folio: ticket.folio,
      cambio: 'Soporte resolvió el ticket.',
      correos: correosEnCola(2),
    });
    expect(await detalle(ana, ticket.id)).toMatchObject({
      estado: RESUELTO,
      responsable: 'Técnica del Biobío',
      primeraRespuestaEn: resuelto,
      resueltoEn: resuelto,
      acciones: ['REABRIR'],
    });
    expect((await detalle(tecnica, ticket.id)).acciones).toEqual(['CERRAR']);

    const reabierto = avanzar(2);
    expect(
      datos(
        await accionesComo(ana).reabrir({
          ticketId: ticket.id,
          version: 1,
          motivo: 'El PDF sigue sin descargarse en el teléfono.',
        }),
      ),
    ).toEqual({
      id: ticket.id,
      folio: ticket.folio,
      cambio: 'Quien registró el ticket lo reabrió.',
      correos: correosEnCola(2),
    });
    expect(await detalle(ana, ticket.id)).toMatchObject({
      estado: EN_ATENCION,
      responsable: 'Técnica del Biobío',
      primeraRespuestaEn: resuelto,
      resueltoEn: null,
      acciones: ['COMENTAR'],
    });

    const resueltoOtraVez = avanzar(3);
    datos(
      await accionesComo(tecnica).resolver({
        ticketId: ticket.id,
        version: 2,
        solucion: 'Se corrigió también la descarga en el teléfono.',
      }),
    );
    const cerrado = avanzar(4);
    expect(datos(await accionesComo(tecnica).cerrar({ ticketId: ticket.id, version: 3 }))).toEqual({
      id: ticket.id,
      folio: ticket.folio,
      cambio: 'Soporte cerró el ticket.',
      correos: correosEnCola(2),
    });

    const final = await detalle(ana, ticket.id);
    expect(final.historial[2]?.fecha).toEqual(reabierto);
    expect(final).toMatchObject({
      estado: CERRADO,
      resueltoEn: resueltoOtraVez,
      cerradoEn: cerrado,
      acciones: [],
    });
    expect(
      final.historial.map(({ titulo, contenido, etiquetaDelContenido, cambios }) => ({
        titulo,
        contenido,
        etiquetaDelContenido,
        cambios,
      })),
    ).toEqual([
      { titulo: 'Registro del ticket', contenido: null, etiquetaDelContenido: null, cambios: [] },
      {
        titulo: 'Solución',
        contenido: SOLUCION,
        etiquetaDelContenido: 'Solución',
        cambios: ['Estado: Abierto → Resuelto', 'Responsable: Técnica del Biobío'],
      },
      {
        titulo: 'Reapertura',
        contenido: 'El PDF sigue sin descargarse en el teléfono.',
        etiquetaDelContenido: 'Motivo',
        cambios: ['Estado: Resuelto → En atención'],
      },
      {
        titulo: 'Solución',
        contenido: 'Se corrigió también la descarga en el teléfono.',
        etiquetaDelContenido: 'Solución',
        cambios: ['Estado: En atención → Resuelto'],
      },
      {
        titulo: 'Cierre',
        contenido: null,
        etiquetaDelContenido: null,
        cambios: ['Estado: Resuelto → Cerrado'],
      },
    ]);
    expect(
      (await eventosDeSoporte())
        .slice(1)
        .map(({ accion, datosAntes, datosDespues }) => ({ accion, datosAntes, datosDespues })),
    ).toEqual([
      {
        accion: 'RESOLVER',
        datosAntes: { estado: 'Abierto', responsable: null },
        datosDespues: { estado: 'Resuelto', responsable: 'Técnica del Biobío' },
      },
      {
        accion: 'REABRIR',
        datosAntes: { estado: 'Resuelto' },
        datosDespues: {
          estado: 'En atención',
          motivo: 'El PDF sigue sin descargarse en el teléfono.',
        },
      },
      {
        accion: 'RESOLVER',
        datosAntes: { estado: 'En atención' },
        datosDespues: { estado: 'Resuelto' },
      },
      { accion: 'CERRAR', datosAntes: { estado: 'Resuelto' }, datosDespues: { estado: 'Cerrado' } },
    ]);
  });

  test('K.7 un ticket resuelto solo se reabre o se cierra, uno cerrado ya no cambia, y solo quien lo registró lo reabre', async () => {
    const ticket = await registrar(ana);
    // Un ticket en atención no se cierra ni se reabre.
    expect(
      rechazo(await accionesComo(mesa).cerrar({ ticketId: ticket.id, version: 0 })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El ticket está «Abierto»: «Cerrar» corresponde solo a un ticket «Resuelto».',
    });
    expect(
      rechazo(await accionesComo(ana).reabrir({ ticketId: ticket.id, version: 0, motivo: MOTIVO })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El ticket está «Abierto»: «Reabrir» corresponde solo a un ticket «Resuelto».',
    });

    avanzar(1);
    datos(
      await accionesComo(mesa).resolver({ ticketId: ticket.id, version: 0, solucion: SOLUCION }),
    );
    const RESUELTO_SOLO = {
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'El ticket está «Resuelto»: «Agregar comentario» corresponde solo a un ticket «Abierto», «En atención» o «En espera del usuario».',
    };
    expect(
      rechazo(await accionesComo(ana).comentar({ ticketId: ticket.id, contenido: 'Gracias.' })),
    ).toMatchObject(RESUELTO_SOLO);
    expect(
      rechazo(
        await accionesComo(mesa).reabrir({ ticketId: ticket.id, version: 1, motivo: MOTIVO }),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'Solo quien registró el ticket puede usar «Reabrir».',
    });
    expect(
      rechazo(await accionesComo(ana).cerrar({ ticketId: ticket.id, version: 1 })),
    ).toMatchObject(SIN_PERMISO);

    avanzar(2);
    datos(await accionesComo(mesa).cerrar({ ticketId: ticket.id, version: 1 }));
    const CERRADO_YA = (accion: string, admitidos: string) => ({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: `El ticket está «Cerrado»: «${accion}» corresponde solo a un ticket ${admitidos}.`,
    });
    const EN_CURSO = '«Abierto», «En atención» o «En espera del usuario»';
    expect(
      rechazo(
        await accionesComo(mesa).responder({
          ticketId: ticket.id,
          contenido: 'Hola.',
          estado: 'EN_ATENCION',
        }),
      ),
    ).toMatchObject(CERRADO_YA('Responder', EN_CURSO));
    expect(
      rechazo(
        await accionesComo(mesa).reclasificar({
          ticketId: ticket.id,
          version: 2,
          nivel: 'BAJO',
          motivo: MOTIVO,
        }),
      ),
    ).toMatchObject(CERRADO_YA('Reclasificar', EN_CURSO));
    expect(
      rechazo(await accionesComo(ana).reabrir({ ticketId: ticket.id, version: 2, motivo: MOTIVO })),
    ).toMatchObject(CERRADO_YA('Reabrir', '«Resuelto»'));
    expect(
      rechazo(await accionesComo(mesa).cerrar({ ticketId: ticket.id, version: 2 })),
    ).toMatchObject(CERRADO_YA('Cerrar', '«Resuelto»'));
    expect(await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).toMatchObject({
      estado: 'CERRADO',
      version: 2,
    });
  });

  test('K.6 K.7 si otra persona cambió el ticket mientras tanto, la acción pide recargar; un comentario o una respuesta se agregan igual', async () => {
    const ticket = await registrar(ana);
    avanzar(1);
    datos(
      await accionesComo(mesa).asignar({
        ticketId: ticket.id,
        version: 0,
        responsableId: tecnica.id,
      }),
    );
    // La pantalla de la técnica se leyó antes de la asignación.
    expect(
      rechazo(
        await accionesComo(tecnica).reclasificar({
          ticketId: ticket.id,
          version: 0,
          nivel: 'BAJO',
          motivo: MOTIVO,
        }),
      ),
    ).toMatchObject(CONFLICTO);
    expect(
      rechazo(
        await accionesComo(tecnica).resolver({
          ticketId: ticket.id,
          version: 0,
          solucion: SOLUCION,
        }),
      ),
    ).toMatchObject(CONFLICTO);
    avanzar(2);
    datos(await accionesComo(ana).comentar({ ticketId: ticket.id, contenido: 'Sigue fallando.' }));
    avanzar(3);
    datos(
      await accionesComo(tecnica).responder({
        ticketId: ticket.id,
        contenido: 'Lo revisamos ahora.',
        estado: 'EN_ATENCION',
      }),
    );
    expect(await version(ticket.id)).toBe(3);
  });

  test('K.7 el historial de la bitácora del ticket lo ve quien ve el ticket', async () => {
    const ticket = await registrar(ana);
    avanzar(1);
    datos(
      await accionesComo(mesa).asignar({ ticketId: ticket.id, version: 0, responsableId: mesa.id }),
    );
    const parametros = leerParametrosDeListado({}, LISTADO_DEL_HISTORIAL);

    const deAna = await historialDeTicket(await contextoDe(ana), ticket.id, parametros);
    expect(deAna).toMatchObject({
      registro: { id: ticket.id, folio: ticket.folio, titulo: TITULO, propio: true },
      total: 2,
    });
    expect(await historialDeTicket(await contextoDe(mesa), ticket.id, parametros)).toMatchObject({
      registro: { propio: false },
      total: 2,
    });
    expect(await historialDeTicket(await contextoDe(bruno), ticket.id, parametros)).toBeNull();
  });
});

describe('K.2 avisos por correo', () => {
  test('K.2 cada cambio del ticket avisa por correo a quien lo registró y a su responsable, sin repetir y sin el texto de la conversación', async () => {
    const ticket = await registrar(ana);
    expect(buzon.enviados).toHaveLength(1);
    const [alRegistrar] = buzon.enviados;
    expect(alRegistrar).toMatchObject({
      para: 'ana@ejemplo.cl',
      asunto: `Ticket TKT-2026-000001: ${TITULO}`,
    });
    expect(alRegistrar?.texto).toContain('Hola, Ana Rivas:');
    expect(alRegistrar?.texto).toContain('Se registró el ticket.');
    expect(alRegistrar?.texto).toContain('Estado: Abierto');
    expect(alRegistrar?.texto).toContain('Nivel: Alto');
    expect(alRegistrar?.texto).toContain('Responsable: Sin asignar');
    expect(alRegistrar?.texto).toContain(`/soporte/${ticket.id}`);
    expect(alRegistrar?.texto).toContain('soporte@ejemplo.cl');
    // Pasa por la bandeja de salida (O.14): queda «Enviado», con su plantilla y la cuenta destinataria,
    // y viaja con su identificador como clave de idempotencia.
    const [enLaBandeja] = await db.correoEnviado.findMany({
      select: {
        id: true,
        destinatario: true,
        usuarioId: true,
        plantilla: true,
        estado: true,
        alertaId: true,
        intentos: true,
      },
    });
    expect(enLaBandeja).toEqual({
      id: alRegistrar?.claveDeIdempotencia,
      destinatario: 'ana@ejemplo.cl',
      usuarioId: ana.id,
      plantilla: 'CAMBIO_DE_TICKET',
      estado: 'ENVIADO',
      alertaId: null,
      intentos: 1,
    });

    buzon.enviados.length = 0;
    avanzar(1);
    datos(
      await accionesComo(mesa).asignar({
        ticketId: ticket.id,
        version: 0,
        responsableId: tecnica.id,
      }),
    );
    expect(buzon.enviados.map(({ para }) => para)).toEqual([
      'ana@ejemplo.cl',
      'tecnica@ejemplo.cl',
    ]);
    expect(buzon.enviados[1]?.texto).toContain('Hola, Técnica del Biobío:');
    expect(buzon.enviados[1]?.texto).toContain(
      'Técnica del Biobío quedó como responsable del ticket.',
    );
    expect(buzon.enviados[1]?.texto).toContain('Estado: En atención');

    // La respuesta avisa a las dos personas, pero el correo no copia su texto.
    buzon.enviados.length = 0;
    avanzar(2);
    datos(
      await accionesComo(tecnica).responder({
        ticketId: ticket.id,
        contenido: 'Texto interno de la conversación.',
        estado: 'EN_ESPERA_USUARIO',
      }),
    );
    expect(buzon.enviados.map(({ para }) => para)).toEqual([
      'ana@ejemplo.cl',
      'tecnica@ejemplo.cl',
    ]);
    for (const mensaje of buzon.enviados) {
      expect(mensaje.texto).toContain('Soporte respondió el ticket.');
      expect(mensaje.texto).not.toContain('Texto interno de la conversación.');
    }

    // Quien registró y responde a su propio ticket recibe un solo correo.
    const propio = await registrar(mesa);
    buzon.enviados.length = 0;
    avanzar(3);
    datos(
      await accionesComo(mesa).responder({
        ticketId: propio.id,
        contenido: 'Me lo asigno.',
        estado: 'EN_ATENCION',
      }),
    );
    expect(buzon.enviados.map(({ para }) => para)).toEqual(['mesa@ejemplo.cl']);

    // Una cuenta desactivada ya no recibe correos.
    await db.user.update({ where: { id: ana.id }, data: { estado: 'INACTIVO' } });
    buzon.enviados.length = 0;
    avanzar(4);
    datos(
      await accionesComo(tecnica).resolver({ ticketId: ticket.id, version: 2, solucion: SOLUCION }),
    );
    expect(buzon.enviados.map(({ para }) => para)).toEqual(['tecnica@ejemplo.cl']);

    // Los ocho correos quedaron en la bandeja, enviados: tres a Ana, antes de desactivar su cuenta.
    expect(
      await db.correoEnviado.groupBy({
        by: ['plantilla', 'estado'],
        _count: { _all: true },
      }),
    ).toEqual([{ plantilla: 'CAMBIO_DE_TICKET', estado: 'ENVIADO', _count: { _all: 8 } }]);
    expect(await db.correoEnviado.count({ where: { usuarioId: ana.id } })).toBe(3);
  });

  test('K.2 si el correo falla, el cambio del ticket igual queda registrado', async () => {
    reemplazarCorreo({
      enviar: () => Promise.reject(new Error('El proveedor de correo no responde')),
    });
    const ticket = await registrar(ana);
    avanzar(1);
    datos(
      await accionesComo(mesa).asignar({ ticketId: ticket.id, version: 0, responsableId: mesa.id }),
    );
    expect(await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).toMatchObject({
      estado: 'EN_ATENCION',
      responsableId: mesa.id,
    });

    // Los correos quedan en la bandeja, en cola con su error, y la tarea `correo.enviar` los envía
    // cuando el proveedor vuelve a responder (O.14).
    const enCola = await db.correoEnviado.findMany({
      select: { destinatario: true, estado: true, error: true, intentos: true },
    });
    expect(enCola.map(({ destinatario }) => destinatario).sort()).toEqual([
      'ana@ejemplo.cl',
      'ana@ejemplo.cl',
      'mesa@ejemplo.cl',
    ]);
    for (const correo of enCola) {
      expect(correo).toMatchObject({
        estado: 'EN_COLA',
        error: 'Error inesperado al enviar el correo.',
        intentos: 1,
      });
    }
    reemplazarCorreo(buzon);
    expect(await enviarCorreosPendientes(avanzar(2))).toEqual({
      enviados: 3,
      errores: 0,
      enCola: 0,
    });
    expect(buzon.enviados).toHaveLength(3);
    expect(await db.correoEnviado.count({ where: { estado: 'ENVIADO', intentos: 2 } })).toBe(3);
  });

  test('K.2 O.14 en la DEMO, los correos de los tickets respetan los dominios permitidos y el tope diario, y el ticket cambia igual', async () => {
    reemplazarLimitesDeCorreo({ dominiosPermitidos: ['ejemplo.cl'], topeDiario: 2 });
    const carla = await persona(
      'Carla Soto',
      'carla@otra-institucion.cl',
      r08,
      'Responsable de rendición',
    );
    const ticket = await registrar(carla);
    avanzar(1);
    datos(
      await accionesComo(mesa).asignar({
        ticketId: ticket.id,
        version: 0,
        responsableId: tecnica.id,
      }),
    );
    avanzar(2);
    datos(
      await accionesComo(tecnica).responder({
        ticketId: ticket.id,
        contenido: '¿Desde qué navegador intenta descargar?',
        estado: 'EN_ESPERA_USUARIO',
      }),
    );
    avanzar(3);
    datos(await accionesComo(carla).comentar({ ticketId: ticket.id, contenido: 'Desde Firefox.' }));

    // El ticket cambió en cada paso, aunque varios correos no salieron.
    expect(await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).toMatchObject({
      estado: 'EN_ATENCION',
      responsableId: tecnica.id,
    });
    // Solo los dos primeros correos a la técnica salieron: Carla no es de un dominio permitido, y el
    // tercero de la técnica pasaba el tope del día.
    expect(buzon.enviados.map(({ para }) => para)).toEqual([
      'tecnica@ejemplo.cl',
      'tecnica@ejemplo.cl',
    ]);
    const bandeja = await db.correoEnviado.findMany({
      orderBy: [{ creadoEn: 'asc' }, { destinatario: 'asc' }],
      select: { destinatario: true, plantilla: true, estado: true, error: true, intentos: true },
    });
    const dominio = 'En la DEMO solo se envían correos a los dominios permitidos: ejemplo.cl.';
    const bloqueado = (destinatario: string, error: string) => ({
      destinatario,
      plantilla: 'CAMBIO_DE_TICKET',
      estado: 'BLOQUEADO_DEMO',
      error,
      intentos: 0,
    });
    const enviado = (destinatario: string) => ({
      destinatario,
      plantilla: 'CAMBIO_DE_TICKET',
      estado: 'ENVIADO',
      error: null,
      intentos: 1,
    });
    expect(bandeja).toEqual([
      bloqueado('carla@otra-institucion.cl', dominio),
      bloqueado('carla@otra-institucion.cl', dominio),
      enviado('tecnica@ejemplo.cl'),
      bloqueado('carla@otra-institucion.cl', dominio),
      enviado('tecnica@ejemplo.cl'),
      bloqueado('carla@otra-institucion.cl', dominio),
      bloqueado(
        'tecnica@ejemplo.cl',
        'En la DEMO se envían hasta 2 correos por día, y hoy ya se alcanzó el tope.',
      ),
    ]);
  });

  test('K.2 K.8 «Mis tickets» muestra el horario de atención de la mesa de ayuda, que sale de los parámetros', async () => {
    expect(await datosDeLaMesaDeAyuda()).toEqual({ inicio: '09:00', fin: '18:00' });
    await db.parametro.update({
      where: { clave: 'soporte.horario_fin' },
      data: { valor: '17:30' },
    });
    expect(await datosDeLaMesaDeAyuda()).toEqual({ inicio: '09:00', fin: '17:30' });
  });
});

describe('K.7 restricciones de la base', () => {
  test('K.7 la base exige un responsable fuera de «Abierto», la fecha de la solución y un historial que no cambia', async () => {
    const ticket = await registrar(ana);
    const base = {
      titulo: TITULO,
      descripcion: DESCRIPCION,
      nivel: 'ALTO' as const,
      categoriaId: await categoria('ERROR'),
      creadoPorId: ana.id,
      unidadId: r08.id,
    };
    await expect(db.ticket.create({ data: { ...base, estado: 'EN_ATENCION' } })).rejects.toThrow(
      /ticket_responsable_segun_estado/,
    );
    await expect(
      db.ticket.create({ data: { ...base, estado: 'ABIERTO', responsableId: mesa.id } }),
    ).rejects.toThrow(/ticket_responsable_segun_estado/);
    await expect(db.ticket.create({ data: { ...base, folio: 'TKT-12' } })).rejects.toThrow(
      /ticket_folio_formato/,
    );
    await expect(db.ticket.create({ data: { ...base, titulo: 'Ay' } })).rejects.toThrow(
      /ticket_titulo_largo/,
    );
    await expect(
      db.ticket.update({
        where: { id: ticket.id },
        data: { estado: 'RESUELTO', responsableId: mesa.id },
      }),
    ).rejects.toThrow(/ticket_resolucion_segun_estado/);
    // La aplicación no cambia el título, la descripción ni quién registró el ticket.
    await expect(
      db.ticket.update({ where: { id: ticket.id }, data: { titulo: 'Otro título' } }),
    ).rejects.toThrow(/permission denied for table ticket/);
    // El historial de atención no se cambia ni se borra.
    const [creacion] = await db.ticketEvento.findMany({ where: { ticketId: ticket.id } });
    await expect(
      db.ticketEvento.update({ where: { id: creacion?.id }, data: { contenido: 'Cambiado' } }),
    ).rejects.toThrow(/permission denied for table ticket_evento/);
    await expect(db.ticketEvento.delete({ where: { id: creacion?.id } })).rejects.toThrow(
      /permission denied for table ticket_evento/,
    );
    await expect(
      db.ticketEvento.create({
        data: { ticketId: ticket.id, tipo: 'COMENTARIO', autorId: ana.id, fecha: T0 },
      }),
    ).rejects.toThrow(/ticket_evento_contenido/);
    await expect(
      db.ticketEvento.create({
        data: {
          ticketId: ticket.id,
          tipo: 'CAMBIO_NIVEL',
          autorId: mesa.id,
          contenido: MOTIVO,
          valorAnterior: 'ALTO',
          valorNuevo: 'ALTO',
          fecha: T0,
        },
      }),
    ).rejects.toThrow(/ticket_evento_valores/);
    expect(await db.ticket.count()).toBe(1);
    expect(await db.ticketEvento.count()).toBe(1);
  });

  test('K.7 la base rechaza una solución, un cierre o una reapertura sin el estado que cambian, y una reclasificación sin sus niveles', async () => {
    const ticket = await registrar(ana);
    // Un CHECK cuyo resultado es nulo se acepta: sin IS NOT NULL en cada rama, estos eventos pasaban.
    const evento = { ticketId: ticket.id, autorId: mesa.id, contenido: MOTIVO, fecha: T0 };
    for (const tipo of ['RESOLUCION', 'CIERRE', 'REAPERTURA'] as const) {
      await expect(db.ticketEvento.create({ data: { ...evento, tipo } })).rejects.toThrow(
        /ticket_evento_cambio_de_estado/,
      );
    }
    for (const niveles of [{}, { valorAnterior: 'ALTO' }, { valorNuevo: 'MEDIO' }]) {
      await expect(
        db.ticketEvento.create({ data: { ...evento, tipo: 'CAMBIO_NIVEL', ...niveles } }),
      ).rejects.toThrow(/ticket_evento_valores/);
    }
    // Con sus columnas, los mismos eventos se guardan.
    await db.ticketEvento.create({
      data: { ...evento, tipo: 'CAMBIO_NIVEL', valorAnterior: 'ALTO', valorNuevo: 'MEDIO' },
    });
    await db.ticketEvento.create({
      data: {
        ...evento,
        tipo: 'RESOLUCION',
        estadoAnterior: 'EN_ATENCION',
        estadoNuevo: 'RESUELTO',
      },
    });
    expect(await db.ticketEvento.count({ where: { ticketId: ticket.id } })).toBe(3);
  });
});
