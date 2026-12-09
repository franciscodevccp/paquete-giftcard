import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import type { IndicadorDePlazo } from '@/lib/niveles-de-servicio';
import type { NivelDeTicket, TicketEscrito } from '@/lib/tickets';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeNivelesDeServicio } from '@/server/acciones/definiciones/niveles-de-servicio';
import { accionesDeSoporte } from '@/server/acciones/definiciones/soporte';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { FERIADOS_INICIALES } from '@/server/configuracion/niveles-de-servicio';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import {
  historialDeFeriado,
  historialDeNivelDeServicio,
  LISTADO_DEL_HISTORIAL,
} from '@/server/consultas/auditoria';
import {
  aniosDeLosFeriados,
  LISTADO_DE_FERIADOS,
  listarFeriados,
  listarNivelesDeServicio,
  obtenerFeriado,
  obtenerNivelDeServicio,
} from '@/server/consultas/niveles-de-servicio';
import {
  LISTADO_DE_GESTION_DE_TICKETS,
  LISTADO_DE_MIS_TICKETS,
  listarMisTickets,
  listarTicketsDeSoporte,
  obtenerTicket,
} from '@/server/consultas/tickets';
import { reemplazarCorreo } from '@/server/correo';
import { crearCorreoEnMemoria } from '@/server/correo/memoria';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { cargarContexto } from '@/server/permisos/contexto';
import { crearRegistro } from '@/server/registro';
import { asignarRolDeSistema, crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Niveles de servicio y feriados (T10.2: K.8, K.10 a K.13; RN-116 a RN-119 y supuestos de T10.2 en
 * docs/05-reglas-de-negocio.md, sección 9): los vencimientos de respuesta y de solución de cada
 * ticket, en horario hábil y sin feriados; su cumplimiento; la reclasificación; el plazo de los
 * listados y el filtro «Plazo», y la administración de la tabla de niveles y de los feriados, con el
 * cliente de acciones, la bitácora y los roles reales. El reloj parte el miércoles 09-12-2026 a las
 * 10:00 en Chile, con el horario inicial de soporte: de lunes a viernes, de 09:00 a 18:00.
 */

/** Un momento en hora de Chile de diciembre, cuando Chile está tres horas detrás de UTC. */
function enChile(texto: string): Date {
  return new Date(`${texto.replace(' ', 'T')}:00.000-03:00`);
}

const T0 = enChile('2026-12-09 10:00');
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
const TITULO = 'No puedo descargar el comprobante';
const DESCRIPCION = 'Al pulsar «Descargar» en la asignación aparece un error y no baja el PDF.';
const RESPUESTA = 'Estamos revisando el permiso de descarga.';
const SOLUCION = 'Se corrigió el permiso de descarga. Pruebe de nuevo.';
const MOTIVO = 'Afecta la entrega de tarjetas de toda la región.';
const NAVIDAD = new Date('2026-12-25T00:00:00.000Z');

/** Los plazos iniciales de Alto, como los escribe el formulario. */
const ALTO_INICIAL = {
  nivel: 'ALTO',
  version: 0,
  respuestaCantidad: '8',
  respuestaUnidad: 'HORAS_HABILES',
  solucionCantidad: '3',
  solucionUnidad: 'DIAS_HABILES',
} as const;

type Persona = { id: string; nombre: string; correo: string };
type Unidad = { id: string };

/** Registra tickets en el Biobío. */
let ana: Persona;
/** Soporte del proveedor con alcance nacional. */
let mesa: Persona;
/** Administración de la plataforma, con `admin.parametros` nacional. */
let administracion: Persona;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  await db.$transaction((tx) => crearRolesDeSistema(tx));
  const nac = await unidad('NAC');
  ana = await persona(
    'Ana Rivas',
    'ana@ejemplo.cl',
    await unidad('R08'),
    'Responsable de rendición',
  );
  mesa = await persona('Mesa de ayuda nacional', 'mesa@ejemplo.cl', nac, 'Soporte del proveedor');
  administracion = await persona(
    'Administración de prueba',
    'administracion@ejemplo.cl',
    nac,
    'Administrador de plataforma',
  );
  reemplazarCorreo(crearCorreoEnMemoria());
});

afterEach(() => {
  reemplazarCorreo(undefined);
  vi.useRealTimers();
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

async function unidad(codigo: string): Promise<Unidad> {
  return db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo }, select: { id: true } });
}

/** Una persona activa con su unidad principal y un rol de sistema en esa unidad. */
async function persona(
  nombre: string,
  correo: string,
  unidadPrincipal: Unidad,
  rol: string,
): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({
    nombre,
    correo,
    clave: 'clave-de-prueba-larga',
    unidadPrincipalId: unidadPrincipal.id,
  });
  await db.$transaction((tx) =>
    asignarRolDeSistema(tx, { usuarioId: id, nombreDeRol: rol, unidadId: unidadPrincipal.id }),
  );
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
  alcance: readonly string[],
): ContextoDeUsuario {
  return {
    id: quien.id,
    nombre: quien.nombre,
    rol: 'Rol de prueba',
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, alcance])),
  };
}

/** Pone el reloj en ese momento de Chile. */
function ahora(texto: string): Date {
  const fecha = enChile(texto);
  vi.setSystemTime(fecha);
  return fecha;
}

/** Las acciones de soporte y de la tabla de niveles ejecutadas como `quien`, con la bitácora. */
function accionesComo(quien: Persona | ContextoDeUsuario) {
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => ('permisos' in quien ? Promise.resolve(quien) : contextoDe(quien)),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
  return {
    registrar: definirAccion(accionesDeSoporte.registrarTicket),
    responder: definirAccion(accionesDeSoporte.responderTicket),
    reclasificar: definirAccion(accionesDeSoporte.reclasificarTicket),
    resolver: definirAccion(accionesDeSoporte.resolverTicket),
    reabrir: definirAccion(accionesDeSoporte.reabrirTicket),
    editarNivelDeServicio: definirAccion(accionesDeNivelesDeServicio.editarNivelDeServicio),
    agregarFeriado: definirAccion(accionesDeNivelesDeServicio.agregarFeriado),
    editarFeriado: definirAccion(accionesDeNivelesDeServicio.editarFeriado),
    cambiarEstadoDeFeriado: definirAccion(accionesDeNivelesDeServicio.cambiarEstadoDeFeriado),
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

async function categoriaDeError(): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'CATEGORIA_TICKET' }, codigo: 'ERROR' },
    select: { id: true },
  });
  return fila.id;
}

/** Registra una incidencia de `nivel` como lo hace el formulario, a la hora del reloj. */
async function registrar(nivel: NivelDeTicket, cambios: Partial<TicketEscrito> = {}) {
  return datos(
    await accionesComo(ana).registrar({
      titulo: TITULO,
      descripcion: DESCRIPCION,
      nivel,
      categoriaId: await categoriaDeError(),
      ...cambios,
    }),
  );
}

async function version(ticketId: string): Promise<number> {
  const ticket = await db.ticket.findUniqueOrThrow({
    where: { id: ticketId },
    select: { version: true },
  });
  return ticket.version;
}

/** Los plazos del detalle del ticket, como los ve quien lo registró a la hora del reloj. */
async function plazos(ticketId: string) {
  const ticket = await obtenerTicket(await contextoDe(ana), ticketId, new Date());
  if (!ticket) throw new Error('Se esperaba ver el ticket.');
  return ticket.plazos;
}

function plazo(texto: string, vence: string, indicador: IndicadorDePlazo = 'EN_PLAZO') {
  return { plazo: texto, vence: enChile(vence), indicador };
}

/** Deja el ticket como uno registrado antes de la tabla de niveles: sin vencimientos. */
async function sinVencimientos(ticketId: string): Promise<void> {
  await clienteDueno().ticket.update({
    where: { id: ticketId },
    data: {
      respuestaVenceEn: null,
      respuestaPlazoCantidad: null,
      respuestaPlazoUnidad: null,
      solucionVenceEn: null,
      solucionPlazoCantidad: null,
      solucionPlazoUnidad: null,
    },
  });
}

function historial(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
}

async function ultimoEventoDeSoporte() {
  const evento = await db.eventoAuditoria.findFirst({
    where: { modulo: 'soporte' },
    orderBy: { id: 'desc' },
  });
  if (!evento) throw new Error('Se esperaba un evento de soporte.');
  return evento;
}

describe('K.10 K.11 K.12 K.13 vencimientos de cada nivel', () => {
  test('K.10 K.11 K.12 K.13 al registrar un ticket se calculan sus vencimientos con la tabla de niveles, en horario hábil', async () => {
    const esperados: [NivelDeTicket, ReturnType<typeof plazo>, ReturnType<typeof plazo>][] = [
      [
        'CRITICO',
        plazo('4 horas hábiles', '2026-12-09 14:00'),
        // Miércoles de 10:00 a 18:00, jueves completo y viernes hasta las 16:00.
        plazo('24 horas hábiles', '2026-12-11 16:00'),
      ],
      [
        'ALTO',
        plazo('8 horas hábiles', '2026-12-09 18:00'),
        plazo('3 días hábiles', '2026-12-14 10:00'),
      ],
      [
        'MEDIO',
        plazo('1 día hábil', '2026-12-10 10:00'),
        plazo('5 días hábiles', '2026-12-16 10:00'),
      ],
      [
        'BAJO',
        plazo('2 días hábiles', '2026-12-11 10:00'),
        plazo('10 días hábiles', '2026-12-23 10:00'),
      ],
    ];
    for (const [nivel, respuesta, solucion] of esperados) {
      const ticket = await registrar(nivel);
      expect(await plazos(ticket.id), nivel).toEqual({ respuesta, solucion });
    }
    // El ticket guarda los plazos con que se calcularon.
    expect(
      await db.ticket.findMany({
        orderBy: { folio: 'asc' },
        select: {
          nivel: true,
          respuestaPlazoCantidad: true,
          respuestaPlazoUnidad: true,
          solucionPlazoCantidad: true,
          solucionPlazoUnidad: true,
        },
      }),
    ).toEqual(
      [
        ['CRITICO', 4, 'HORAS_HABILES', 24, 'HORAS_HABILES'],
        ['ALTO', 8, 'HORAS_HABILES', 3, 'DIAS_HABILES'],
        ['MEDIO', 1, 'DIAS_HABILES', 5, 'DIAS_HABILES'],
        ['BAJO', 2, 'DIAS_HABILES', 10, 'DIAS_HABILES'],
      ].map(([nivel, rc, ru, sc, su]) => ({
        nivel,
        respuestaPlazoCantidad: rc,
        respuestaPlazoUnidad: ru,
        solucionPlazoCantidad: sc,
        solucionPlazoUnidad: su,
      })),
    );
  });

  test('K.10 un ticket Crítico registrado el viernes a las 17:00 vence el lunes a las 12:00 para la respuesta y el miércoles a las 14:00 para la solución', async () => {
    ahora('2026-12-11 17:00');
    const ticket = await registrar('CRITICO');
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('4 horas hábiles', '2026-12-14 12:00'),
      solucion: plazo('24 horas hábiles', '2026-12-16 14:00'),
    });
  });

  test('K.8 un ticket registrado fuera del horario empieza a correr al abrir el siguiente día hábil', async () => {
    // Un sábado: corre desde el lunes a las 09:00.
    ahora('2026-12-12 11:00');
    const delSabado = await registrar('ALTO');
    // Un miércoles después del cierre: corre desde el jueves a las 09:00.
    ahora('2026-12-09 20:00');
    const deLaNoche = await registrar('MEDIO');
    // El jueves antes de abrir: corre desde las 09:00 de ese día.
    ahora('2026-12-10 07:30');
    const deLaManana = await registrar('CRITICO');

    expect(await plazos(delSabado.id)).toEqual({
      respuesta: plazo('8 horas hábiles', '2026-12-14 17:00'),
      solucion: plazo('3 días hábiles', '2026-12-17 09:00'),
    });
    expect(await plazos(deLaNoche.id)).toEqual({
      respuesta: plazo('1 día hábil', '2026-12-11 09:00'),
      solucion: plazo('5 días hábiles', '2026-12-17 09:00'),
    });
    expect(await plazos(deLaManana.id)).toEqual({
      respuesta: plazo('4 horas hábiles', '2026-12-10 13:00'),
      solucion: plazo('24 horas hábiles', '2026-12-14 15:00'),
    });
  });

  test('K.8 los feriados no cuentan: un ticket Crítico registrado el día antes de Navidad vence después del fin de semana', async () => {
    ahora('2026-12-24 16:00');
    const ticket = await registrar('CRITICO');
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('4 horas hábiles', '2026-12-28 11:00'),
      solucion: plazo('24 horas hábiles', '2026-12-30 13:00'),
    });
  });

  test('K.8 un feriado agregado rige para los tickets que se registran después, y desactivado vuelve a contar', async () => {
    const antes = await registrar('MEDIO');
    const { id } = datos(
      await accionesComo(administracion).agregarFeriado({
        fecha: '2026-12-10',
        nombre: 'Feriado regional de prueba',
      }),
    );
    const conElFeriado = await registrar('MEDIO');
    datos(
      await accionesComo(administracion).cambiarEstadoDeFeriado({ id, version: 0, activo: false }),
    );
    const sinElFeriado = await registrar('MEDIO');

    const sinFeriado = {
      respuesta: plazo('1 día hábil', '2026-12-10 10:00'),
      solucion: plazo('5 días hábiles', '2026-12-16 10:00'),
    };
    // Los vencimientos ya calculados no cambian.
    expect(await plazos(antes.id)).toEqual(sinFeriado);
    expect(await plazos(conElFeriado.id)).toEqual({
      respuesta: plazo('1 día hábil', '2026-12-11 10:00'),
      solucion: plazo('5 días hábiles', '2026-12-17 10:00'),
    });
    expect(await plazos(sinElFeriado.id)).toEqual(sinFeriado);
  });
});

describe('K.10 K.11 cumplimiento de los plazos', () => {
  test('K.10 la primera respuesta y la resolución fijan el cumplimiento de cada plazo, y reabrir vuelve a medir la solución', async () => {
    const ticket = await registrar('CRITICO');

    // La respuesta llega justo a su vencimiento: se cumplió.
    ahora('2026-12-09 14:00');
    datos(
      await accionesComo(mesa).responder({
        ticketId: ticket.id,
        contenido: RESPUESTA,
        estado: 'EN_ATENCION',
      }),
    );
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('4 horas hábiles', '2026-12-09 14:00', 'CUMPLIDO'),
      solucion: plazo('24 horas hábiles', '2026-12-11 16:00'),
    });

    // El viernes a las 17:00 la solución ya venció, y resolver entonces no la cumple.
    ahora('2026-12-11 17:00');
    expect((await plazos(ticket.id))?.solucion.indicador).toBe('VENCIDO');
    datos(
      await accionesComo(mesa).resolver({
        ticketId: ticket.id,
        version: await version(ticket.id),
        solucion: SOLUCION,
      }),
    );
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('4 horas hábiles', '2026-12-09 14:00', 'CUMPLIDO'),
      solucion: plazo('24 horas hábiles', '2026-12-11 16:00', 'NO_CUMPLIDO'),
    });

    // Reabrir borra el cumplimiento de la solución: se mide otra vez al resolver.
    ahora('2026-12-11 17:30');
    datos(
      await accionesComo(ana).reabrir({
        ticketId: ticket.id,
        version: await version(ticket.id),
        motivo: MOTIVO,
      }),
    );
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('4 horas hábiles', '2026-12-09 14:00', 'CUMPLIDO'),
      solucion: plazo('24 horas hábiles', '2026-12-11 16:00', 'VENCIDO'),
    });
    expect(
      await db.ticket.findUniqueOrThrow({
        where: { id: ticket.id },
        select: { cumplioRespuesta: true, cumplioSolucion: true, resueltoEn: true },
      }),
    ).toEqual({ cumplioRespuesta: true, cumplioSolucion: null, resueltoEn: null });
  });

  test('K.11 resolver sin una respuesta previa fija también el cumplimiento de la respuesta', async () => {
    const ticket = await registrar('ALTO');

    ahora('2026-12-09 19:00');
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('8 horas hábiles', '2026-12-09 18:00', 'VENCIDO'),
      solucion: plazo('3 días hábiles', '2026-12-14 10:00'),
    });

    ahora('2026-12-10 10:00');
    datos(
      await accionesComo(mesa).resolver({ ticketId: ticket.id, version: 0, solucion: SOLUCION }),
    );
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('8 horas hábiles', '2026-12-09 18:00', 'NO_CUMPLIDO'),
      solucion: plazo('3 días hábiles', '2026-12-14 10:00', 'CUMPLIDO'),
    });
  });
});

describe('K.9 K.10 reclasificación y plazos', () => {
  test('K.9 K.10 al reclasificar sin respuesta, los dos plazos se recalculan con el nivel nuevo desde el registro', async () => {
    const ticket = await registrar('BAJO');
    ahora('2026-12-09 11:00');
    datos(
      await accionesComo(mesa).reclasificar({
        ticketId: ticket.id,
        version: 0,
        nivel: 'CRITICO',
        motivo: MOTIVO,
      }),
    );
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('4 horas hábiles', '2026-12-09 14:00'),
      solucion: plazo('24 horas hábiles', '2026-12-11 16:00'),
    });
    const evento = await ultimoEventoDeSoporte();
    expect(evento.accion).toBe('RECLASIFICAR');
    expect(evento.datosAntes).toEqual({
      nivel: 'Bajo',
      venceRespuesta: '11-12-2026 10:00',
      venceSolucion: '23-12-2026 10:00',
    });
    expect(evento.datosDespues).toEqual({
      nivel: 'Crítico',
      motivo: MOTIVO,
      venceRespuesta: '09-12-2026 14:00',
      venceSolucion: '11-12-2026 16:00',
    });
  });

  test('K.9 K.12 al reclasificar después de responder, la respuesta conserva su plazo y su cumplimiento, y la solución se recalcula', async () => {
    const ticket = await registrar('MEDIO');
    ahora('2026-12-09 10:30');
    datos(
      await accionesComo(mesa).responder({
        ticketId: ticket.id,
        contenido: RESPUESTA,
        estado: 'EN_ATENCION',
      }),
    );
    ahora('2026-12-09 10:40');
    datos(
      await accionesComo(mesa).reclasificar({
        ticketId: ticket.id,
        version: await version(ticket.id),
        nivel: 'CRITICO',
        motivo: MOTIVO,
      }),
    );
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('1 día hábil', '2026-12-10 10:00', 'CUMPLIDO'),
      solucion: plazo('24 horas hábiles', '2026-12-11 16:00'),
    });
    const evento = await ultimoEventoDeSoporte();
    expect(evento.datosAntes).toEqual({ nivel: 'Medio', venceSolucion: '16-12-2026 10:00' });
    expect(evento.datosDespues).toEqual({
      nivel: 'Crítico',
      motivo: MOTIVO,
      venceSolucion: '11-12-2026 16:00',
    });
  });

  test('K.9 K.10 un ticket registrado antes de la tabla de niveles no muestra plazos, y al reclasificarse recibe los dos', async () => {
    const ticket = await registrar('MEDIO');
    await sinVencimientos(ticket.id);
    ahora('2026-12-09 15:00');
    datos(
      await accionesComo(mesa).responder({
        ticketId: ticket.id,
        contenido: RESPUESTA,
        estado: 'EN_ATENCION',
      }),
    );
    expect(await plazos(ticket.id)).toBeNull();

    ahora('2026-12-09 16:00');
    datos(
      await accionesComo(mesa).reclasificar({
        ticketId: ticket.id,
        version: await version(ticket.id),
        nivel: 'CRITICO',
        motivo: MOTIVO,
      }),
    );
    // Desde el registro, a las 10:00: la respuesta de las 15:00 llegó después de las 14:00.
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('4 horas hábiles', '2026-12-09 14:00', 'NO_CUMPLIDO'),
      solucion: plazo('24 horas hábiles', '2026-12-11 16:00'),
    });
  });
});

describe('K.10 K.11 K.12 K.13 plazos en los listados', () => {
  test('K.10 K.11 los listados muestran el plazo que corre, y la gestión filtra los tickets vencidos y los que están en plazo', async () => {
    const critico = await registrar('CRITICO', { titulo: 'Crítico sin respuesta' });
    const bajo = await registrar('BAJO', { titulo: 'Bajo sin respuesta' });
    const alto = await registrar('ALTO', { titulo: 'Alto con respuesta' });
    const medio = await registrar('MEDIO', { titulo: 'Medio resuelto' });
    const anterior = await registrar('MEDIO', { titulo: 'Anterior a los niveles' });
    await sinVencimientos(anterior.id);
    ahora('2026-12-09 10:30');
    datos(
      await accionesComo(mesa).responder({
        ticketId: alto.id,
        contenido: RESPUESTA,
        estado: 'EN_ATENCION',
      }),
    );
    datos(
      await accionesComo(mesa).resolver({ ticketId: medio.id, version: 0, solucion: SOLUCION }),
    );

    const a_las_15 = enChile('2026-12-09 15:00');
    const { filas } = await listarTicketsDeSoporte(
      await contextoDe(mesa),
      leerParametrosDeListado({}, LISTADO_DE_GESTION_DE_TICKETS),
      a_las_15,
    );
    const plazoDe = (id: string) => filas.find((fila) => fila.id === id)?.plazo;
    // Mientras soporte no responde, corre la respuesta; después, la solución.
    expect(plazoDe(critico.id)).toEqual({
      cual: 'Respuesta',
      vence: enChile('2026-12-09 14:00'),
      indicador: 'VENCIDO',
    });
    expect(plazoDe(bajo.id)).toEqual({
      cual: 'Respuesta',
      vence: enChile('2026-12-11 10:00'),
      indicador: 'EN_PLAZO',
    });
    expect(plazoDe(alto.id)).toEqual({
      cual: 'Solución',
      vence: enChile('2026-12-14 10:00'),
      indicador: 'EN_PLAZO',
    });
    expect(plazoDe(medio.id)).toEqual({
      cual: 'Solución',
      vence: enChile('2026-12-16 10:00'),
      indicador: 'CUMPLIDO',
    });
    expect(plazoDe(anterior.id)).toBeNull();
    // «Mis tickets» muestra lo mismo a quien los registró.
    const deAna = await listarMisTickets(
      await contextoDe(ana),
      leerParametrosDeListado({}, LISTADO_DE_MIS_TICKETS),
      a_las_15,
    );
    expect(deAna.filas.find(({ id }) => id === critico.id)?.plazo?.indicador).toBe('VENCIDO');

    // El filtro «Plazo» deja fuera los resueltos y los que no tienen vencimientos.
    const conPlazo = async (valor: string, cuando: Date) => {
      const resultado = await listarTicketsDeSoporte(
        await contextoDe(mesa),
        leerParametrosDeListado({ plazo: valor }, LISTADO_DE_GESTION_DE_TICKETS),
        cuando,
      );
      return resultado.filas.map(({ id }) => id).sort();
    };
    expect(await conPlazo('vencidos', a_las_15)).toEqual([critico.id]);
    expect(await conPlazo('en_plazo', a_las_15)).toEqual([bajo.id, alto.id].sort());
    // El lunes a las 11:00 vencieron también la respuesta de Bajo y la solución de Alto.
    const el_lunes = enChile('2026-12-14 11:00');
    expect(await conPlazo('vencidos', el_lunes)).toEqual([critico.id, bajo.id, alto.id].sort());
    expect(await conPlazo('en_plazo', el_lunes)).toEqual([]);
  });
});

describe('K.10 K.11 K.12 K.13 tabla de niveles de servicio', () => {
  test('K.10 K.11 K.12 K.13 la tabla muestra los cuatro niveles con los plazos de las bases', async () => {
    const usuario = await contextoDe(administracion);
    expect(
      (await listarNivelesDeServicio(usuario)).map(
        ({ nivel, nombre, respuesta, solucion, actualizadoEn }) => [
          nivel,
          nombre,
          respuesta,
          solucion,
          actualizadoEn,
        ],
      ),
    ).toEqual([
      ['CRITICO', 'Crítico', '4 horas hábiles', '24 horas hábiles', null],
      ['ALTO', 'Alto', '8 horas hábiles', '3 días hábiles', null],
      ['MEDIO', 'Medio', '1 día hábil', '5 días hábiles', null],
      ['BAJO', 'Bajo', '2 días hábiles', '10 días hábiles', null],
    ]);
    expect(await obtenerNivelDeServicio(usuario, 'URGENTE')).toBeNull();
  });

  test('K.11 el administrador cambia los plazos de un nivel: rigen para los tickets nuevos, los ya registrados conservan los suyos, y el cambio queda en la bitácora', async () => {
    const antes = await registrar('ALTO');
    ahora('2026-12-09 10:01');
    expect(
      datos(
        await accionesComo(administracion).editarNivelDeServicio({
          ...ALTO_INICIAL,
          respuestaCantidad: '2',
          solucionCantidad: '1',
        }),
      ),
    ).toEqual({ nivel: 'ALTO' });
    const despues = await registrar('ALTO');

    expect(await plazos(antes.id)).toEqual({
      respuesta: plazo('8 horas hábiles', '2026-12-09 18:00'),
      solucion: plazo('3 días hábiles', '2026-12-14 10:00'),
    });
    expect(await plazos(despues.id)).toEqual({
      respuesta: plazo('2 horas hábiles', '2026-12-09 12:01'),
      solucion: plazo('1 día hábil', '2026-12-10 10:01'),
    });

    const usuario = await contextoDe(administracion);
    expect(await obtenerNivelDeServicio(usuario, 'ALTO')).toMatchObject({
      nivel: 'ALTO',
      version: 1,
      respuesta: '2 horas hábiles',
      solucion: '1 día hábil',
      actualizadoEn: enChile('2026-12-09 10:01'),
      actualizadoPor: 'Administración de prueba',
      formulario: {
        respuestaCantidad: 2,
        respuestaUnidad: 'HORAS_HABILES',
        solucionCantidad: 1,
        solucionUnidad: 'DIAS_HABILES',
      },
    });
    const eventos = await db.eventoAuditoria.findMany({
      where: { entidadTipo: 'NivelDeServicio' },
      orderBy: { id: 'asc' },
    });
    expect(eventos).toEqual([
      expect.objectContaining({
        modulo: 'parametros',
        accion: 'EDITAR',
        resultado: 'OK',
        usuarioId: administracion.id,
        entidadId: 'ALTO',
        entidadFolio: 'Alto',
        descripcion:
          'Cambió los plazos del nivel Alto: respuesta en 2 horas hábiles y solución en 1 día hábil',
        datosAntes: { respuesta: '8 horas hábiles', solucion: '3 días hábiles' },
        datosDespues: { respuesta: '2 horas hábiles', solucion: '1 día hábil' },
      }),
    ]);
    expect(await historialDeNivelDeServicio(usuario, 'ALTO', historial())).toMatchObject({
      registro: { nivel: 'ALTO' },
      total: 1,
    });
  });

  test('K.10 los plazos son enteros de 1 a 999, la solución no vence antes que la respuesta, y un cambio simultáneo se rechaza', async () => {
    const acciones = accionesComo(administracion);
    expect(
      rechazo(
        await acciones.editarNivelDeServicio({
          ...ALTO_INICIAL,
          respuestaCantidad: '0',
          solucionCantidad: '1000',
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        respuestaCantidad: ['El plazo de respuesta va de 1 a 999.'],
        solucionCantidad: ['El plazo de solución va de 1 a 999.'],
      },
    });
    expect(
      rechazo(
        await acciones.editarNivelDeServicio({
          ...ALTO_INICIAL,
          respuestaCantidad: '1.5',
          solucionCantidad: 'tres',
          solucionUnidad: 'SEMANAS',
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        respuestaCantidad: ['Ingrese el plazo de respuesta sin decimales.'],
        solucionCantidad: ['Ingrese el plazo de solución, un número de 1 a 999.'],
        solucionUnidad: ['Elija horas hábiles o días hábiles.'],
      },
    });
    // Dos días hábiles son 18 horas del horario de atención: 17 horas de solución no alcanzan.
    expect(
      rechazo(
        await acciones.editarNivelDeServicio({
          ...ALTO_INICIAL,
          respuestaCantidad: '2',
          respuestaUnidad: 'DIAS_HABILES',
          solucionCantidad: '17',
          solucionUnidad: 'HORAS_HABILES',
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { solucionCantidad: ['La solución no puede vencer antes que la respuesta.'] },
    });

    datos(await acciones.editarNivelDeServicio({ ...ALTO_INICIAL, respuestaCantidad: '6' }));
    expect(
      rechazo(await acciones.editarNivelDeServicio({ ...ALTO_INICIAL, respuestaCantidad: '5' })),
    ).toMatchObject(CONFLICTO);
    // Guardar sin cambios no deja evento ni cambia la versión.
    datos(
      await acciones.editarNivelDeServicio({ ...ALTO_INICIAL, version: 1, respuestaCantidad: '6' }),
    );
    expect(await db.slaNivel.findUniqueOrThrow({ where: { nivel: 'ALTO' } })).toMatchObject({
      respuestaCantidad: 6,
      version: 1,
    });
    expect(
      await db.eventoAuditoria.count({
        where: { entidadTipo: 'NivelDeServicio', resultado: 'OK' },
      }),
    ).toBe(1);
  });

  test('K.12 la solución no vence antes que la respuesta, aunque una se mida en días y la otra en horas', async () => {
    datos(
      await accionesComo(administracion).editarNivelDeServicio({
        nivel: 'MEDIO',
        version: 0,
        respuestaCantidad: '1',
        respuestaUnidad: 'DIAS_HABILES',
        solucionCantidad: '9',
        solucionUnidad: 'HORAS_HABILES',
      }),
    );
    // Registrado después del cierre, corre desde el jueves a las 09:00: la respuesta vence el
    // viernes a las 09:00, y las 9 horas de la solución terminarían el jueves a las 18:00.
    ahora('2026-12-09 20:00');
    const ticket = await registrar('MEDIO');
    expect(await plazos(ticket.id)).toEqual({
      respuesta: plazo('1 día hábil', '2026-12-11 09:00'),
      solucion: plazo('9 horas hábiles', '2026-12-11 09:00'),
    });
  });
});

describe('K.8 feriados', () => {
  function listar(usuario: ContextoDeUsuario, busqueda: ParametrosDeBusqueda = {}) {
    return listarFeriados(usuario, leerParametrosDeListado(busqueda, LISTADO_DE_FERIADOS));
  }

  const dia = (fecha: Date) => fecha.toISOString().slice(0, 10);

  test('K.8 la plataforma trae los feriados nacionales, y el administrador los busca y los filtra por año y estado', async () => {
    const usuario = await contextoDe(administracion);
    expect((await listar(usuario)).total).toBe(FERIADOS_INICIALES.length);
    expect(await aniosDeLosFeriados(usuario)).toEqual([2027, 2026]);

    const de2026 = FERIADOS_INICIALES.filter(({ fecha }) => fecha.startsWith('2026-'));
    const { filas, total } = await listar(usuario, { anio: '2026', tamano: '50' });
    expect(total).toBe(de2026.length);
    expect(filas.map(({ fecha, nombre }) => [dia(fecha), nombre])).toEqual(
      de2026.map(({ fecha, nombre }) => [fecha, nombre]),
    );
    expect((await listar(usuario, { q: 'navidad' })).filas.map(({ fecha }) => dia(fecha))).toEqual([
      '2026-12-25',
      '2027-12-25',
    ]);
    expect((await listar(usuario, { estado: 'desactivados' })).total).toBe(0);
    // Un año que no es de cuatro cifras no filtra.
    expect((await listar(usuario, { anio: '20x6' })).total).toBe(FERIADOS_INICIALES.length);
    // Por nombre, de la Z a la A.
    const porNombre = await listar(usuario, { orden: 'nombre', dir: 'desc', tamano: '10' });
    expect(porNombre.filas).toHaveLength(10);
    const nombres = porNombre.filas.map(({ nombre }) => nombre);
    expect(nombres).toEqual([...nombres].sort((a, b) => b.localeCompare(a, 'es')));
  });

  test('K.8 el administrador agrega un feriado, le cambia el nombre, lo desactiva y lo reactiva, y cada cambio queda en la bitácora', async () => {
    const acciones = accionesComo(administracion);
    const { id } = datos(
      await acciones.agregarFeriado({
        fecha: '2026-12-10',
        nombre: '  Feriado regional de prueba  ',
      }),
    );
    const usuario = await contextoDe(administracion);
    expect(await obtenerFeriado(usuario, id)).toEqual({
      id,
      fecha: new Date('2026-12-10T00:00:00.000Z'),
      nombre: 'Feriado regional de prueba',
      activo: true,
      version: 0,
      creadoEn: T0,
      actualizadoEn: null,
    });

    ahora('2026-12-09 10:01');
    datos(await acciones.editarFeriado({ id, version: 0, nombre: 'Aniversario regional' }));
    ahora('2026-12-09 10:02');
    datos(await acciones.cambiarEstadoDeFeriado({ id, version: 1, activo: false }));
    // Con el día desactivado, agregarlo de nuevo pide reactivarlo.
    expect(
      rechazo(await acciones.agregarFeriado({ fecha: '2026-12-10', nombre: 'Otro nombre' })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        fecha: ['Ese día ya está en la lista, desactivado: «Aniversario regional». Reactívelo.'],
      },
    });
    ahora('2026-12-09 10:03');
    datos(await acciones.cambiarEstadoDeFeriado({ id, version: 2, activo: true }));
    expect(await obtenerFeriado(usuario, id)).toMatchObject({
      nombre: 'Aniversario regional',
      activo: true,
      version: 3,
      actualizadoEn: enChile('2026-12-09 10:03'),
    });

    const eventos = await db.eventoAuditoria.findMany({
      where: { entidadTipo: 'Feriado', resultado: 'OK' },
      orderBy: { id: 'asc' },
    });
    expect(
      eventos.map(({ modulo, accion, usuarioId, entidadId, entidadFolio, descripcion }) => ({
        modulo,
        accion,
        usuarioId,
        entidadId,
        entidadFolio,
        descripcion,
      })),
    ).toEqual(
      [
        ['CREAR', 'Agregó el feriado del 10-12-2026: Feriado regional de prueba'],
        ['EDITAR', 'Cambió el nombre del feriado del 10-12-2026: Aniversario regional'],
        ['CAMBIO_ESTADO', 'Desactivó el feriado del 10-12-2026: Aniversario regional'],
        ['CAMBIO_ESTADO', 'Reactivó el feriado del 10-12-2026: Aniversario regional'],
      ].map(([accion, descripcion]) => ({
        modulo: 'parametros',
        accion,
        usuarioId: administracion.id,
        entidadId: id,
        entidadFolio: '10-12-2026',
        descripcion,
      })),
    );
    expect(eventos.map(({ datosAntes, datosDespues }) => [datosAntes, datosDespues])).toEqual([
      [null, { fecha: '10-12-2026', nombre: 'Feriado regional de prueba', activo: true }],
      [{ nombre: 'Feriado regional de prueba' }, { nombre: 'Aniversario regional' }],
      [{ activo: true }, { activo: false }],
      [{ activo: false }, { activo: true }],
    ]);
    expect(await historialDeFeriado(usuario, id, historial())).toMatchObject({ total: 4 });
  });

  test('K.8 un feriado exige una fecha válida que no esté en la lista y un nombre de 3 a 100 caracteres, y un cambio simultáneo se rechaza', async () => {
    const acciones = accionesComo(administracion);
    expect(
      rechazo(await acciones.agregarFeriado({ fecha: '2026-02-30', nombre: 'Ay' })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        fecha: ['Elija la fecha del feriado.'],
        nombre: ['Escriba el nombre del feriado, de al menos 3 caracteres.'],
      },
    });
    expect(
      rechazo(await acciones.agregarFeriado({ fecha: '2026-12-31', nombre: 'x'.repeat(101) })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { nombre: ['El nombre puede tener hasta 100 caracteres.'] },
    });
    expect(
      rechazo(await acciones.agregarFeriado({ fecha: '2026-12-25', nombre: 'Otra Navidad' })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { fecha: ['Ese día ya es feriado: «Navidad».'] },
    });

    const navidad = await db.feriado.findUniqueOrThrow({ where: { fecha: NAVIDAD } });
    datos(await acciones.editarFeriado({ id: navidad.id, version: 0, nombre: 'Natividad' }));
    expect(
      rechazo(await acciones.editarFeriado({ id: navidad.id, version: 0, nombre: 'Navidad 2026' })),
    ).toMatchObject(CONFLICTO);
    expect(
      rechazo(await acciones.cambiarEstadoDeFeriado({ id: navidad.id, version: 0, activo: false })),
    ).toMatchObject(CONFLICTO);
    expect(
      rechazo(
        await acciones.editarFeriado({
          id: '0190f0aa-0000-7000-8000-000000000000',
          version: 0,
          nombre: 'Feriado inexistente',
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(await db.feriado.findUniqueOrThrow({ where: { id: navidad.id } })).toMatchObject({
      nombre: 'Natividad',
      activo: true,
      version: 1,
    });
  });
});

describe('K.8 K.10 permisos de la tabla de niveles y de los feriados', () => {
  async function entradas() {
    const navidad = await db.feriado.findUniqueOrThrow({ where: { fecha: NAVIDAD } });
    return {
      editarNivelDeServicio: { ...ALTO_INICIAL, respuestaCantidad: '2', solucionCantidad: '1' },
      agregarFeriado: { fecha: '2026-12-10', nombre: 'Feriado regional de prueba' },
      editarFeriado: { id: navidad.id, version: 0, nombre: 'Natividad' },
      cambiarEstadoDeFeriado: { id: navidad.id, version: 0, activo: false },
    };
  }

  async function sinCambios(): Promise<void> {
    expect(await db.slaNivel.count({ where: { version: { gt: 0 } } })).toBe(0);
    expect(await db.feriado.count()).toBe(FERIADOS_INICIALES.length);
    expect(await db.feriado.count({ where: { version: { gt: 0 } } })).toBe(0);
    expect(
      await db.eventoAuditoria.count({ where: { resultado: 'OK', modulo: 'parametros' } }),
    ).toBe(0);
  }

  async function nadaVisible(usuario: ContextoDeUsuario): Promise<void> {
    const navidad = await db.feriado.findUniqueOrThrow({ where: { fecha: NAVIDAD } });
    expect(await listarNivelesDeServicio(usuario)).toEqual([]);
    expect(await obtenerNivelDeServicio(usuario, 'ALTO')).toBeNull();
    expect(await listarFeriados(usuario, leerParametrosDeListado({}, LISTADO_DE_FERIADOS))).toEqual(
      { filas: [], total: 0 },
    );
    expect(await aniosDeLosFeriados(usuario)).toEqual([]);
    expect(await obtenerFeriado(usuario, navidad.id)).toBeNull();
    expect(await historialDeNivelDeServicio(usuario, 'ALTO', historial())).toBeNull();
    expect(await historialDeFeriado(usuario, navidad.id, historial())).toBeNull();
  }

  test('K.8 K.10 sin admin.parametros, soporte no cambia los niveles ni los feriados, ni los ve', async () => {
    const acciones = accionesComo(mesa);
    for (const [nombre, entrada] of Object.entries(await entradas())) {
      const accion = acciones[nombre as keyof Awaited<ReturnType<typeof entradas>>];
      expect(rechazo(await accion(entrada)), nombre).toMatchObject(SIN_PERMISO);
    }
    await sinCambios();
    await nadaVisible(await contextoDe(mesa));
  });

  test('K.8 K.10 con admin.parametros solo en una región, las acciones se rechazan y las consultas no muestran nada', async () => {
    const regional = contexto(administracion, ['admin.parametros'], ['/nac/r08/']);
    const acciones = accionesComo(regional);
    for (const [nombre, entrada] of Object.entries(await entradas())) {
      const accion = acciones[nombre as keyof Awaited<ReturnType<typeof entradas>>];
      expect(rechazo(await accion(entrada)), nombre).toMatchObject(SIN_PERMISO);
    }
    await sinCambios();
    await nadaVisible(regional);
  });
});

describe('K.8 K.10 copia de los niveles y los feriados iniciales', () => {
  test('K.8 K.10 la copia agrega los niveles y los feriados que faltan y no pisa lo que cambió el administrador', async () => {
    expect(await db.slaNivel.count()).toBe(4);
    expect(await db.feriado.count()).toBe(FERIADOS_INICIALES.length);
    const acciones = accionesComo(administracion);
    datos(
      await acciones.editarNivelDeServicio({
        ...ALTO_INICIAL,
        respuestaCantidad: '2',
        solucionCantidad: '1',
      }),
    );
    const navidad = await db.feriado.findUniqueOrThrow({ where: { fecha: NAVIDAD } });
    datos(await acciones.cambiarEstadoDeFeriado({ id: navidad.id, version: 0, activo: false }));
    // Faltan un nivel y un feriado, como si nunca se hubieran copiado: el dueño de la base los quita.
    const ANIO_NUEVO_2027 = new Date('2027-01-01T00:00:00.000Z');
    await clienteDueno().slaNivel.delete({ where: { nivel: 'BAJO' } });
    await clienteDueno().feriado.delete({ where: { fecha: ANIO_NUEVO_2027 } });

    for (let vez = 0; vez < 2; vez += 1) {
      await db.$transaction((tx) => sincronizarConfiguracion(tx));
      expect(await db.slaNivel.count()).toBe(4);
      expect(await db.feriado.count()).toBe(FERIADOS_INICIALES.length);
    }
    expect(await db.slaNivel.findUniqueOrThrow({ where: { nivel: 'BAJO' } })).toMatchObject({
      respuestaCantidad: 2,
      respuestaUnidad: 'DIAS_HABILES',
      solucionCantidad: 10,
      solucionUnidad: 'DIAS_HABILES',
      version: 0,
    });
    expect(await db.slaNivel.findUniqueOrThrow({ where: { nivel: 'ALTO' } })).toMatchObject({
      respuestaCantidad: 2,
      solucionCantidad: 1,
      version: 1,
    });
    expect(await db.feriado.findUniqueOrThrow({ where: { fecha: ANIO_NUEVO_2027 } })).toMatchObject(
      { nombre: 'Año Nuevo', activo: true },
    );
    expect(await db.feriado.findUniqueOrThrow({ where: { id: navidad.id } })).toMatchObject({
      activo: false,
      version: 1,
    });
  });
});

describe('K.8 K.10 restricciones de la base', () => {
  test('K.8 K.10 la base exige plazos de 1 a 999, el nombre de un feriado sin espacios sobrantes, vencimientos completos y un cumplimiento coherente', async () => {
    await expect(
      db.slaNivel.update({ where: { nivel: 'ALTO' }, data: { respuestaCantidad: 0 } }),
    ).rejects.toThrow(/sla_nivel_cantidades/);
    await expect(
      db.slaNivel.update({ where: { nivel: 'ALTO' }, data: { solucionCantidad: 1000 } }),
    ).rejects.toThrow(/sla_nivel_cantidades/);
    const finDeAnio = new Date('2026-12-31T00:00:00.000Z');
    await expect(
      db.feriado.create({ data: { fecha: finDeAnio, nombre: ' Fin de año' } }),
    ).rejects.toThrow(/feriado_nombre/);
    await expect(db.feriado.create({ data: { fecha: finDeAnio, nombre: 'Fi' } })).rejects.toThrow(
      /feriado_nombre/,
    );
    // La fecha de un feriado no cambia, y ni los feriados ni los niveles se borran.
    const navidad = await db.feriado.findUniqueOrThrow({ where: { fecha: NAVIDAD } });
    await expect(
      db.feriado.update({ where: { id: navidad.id }, data: { fecha: finDeAnio } }),
    ).rejects.toThrow(/permission denied for table feriado/);
    await expect(db.feriado.delete({ where: { id: navidad.id } })).rejects.toThrow(
      /permission denied for table feriado/,
    );
    await expect(db.slaNivel.delete({ where: { nivel: 'BAJO' } })).rejects.toThrow(
      /permission denied for table sla_nivel/,
    );

    const ticket = await registrar('ALTO');
    await expect(
      db.ticket.update({ where: { id: ticket.id }, data: { respuestaPlazoCantidad: null } }),
    ).rejects.toThrow(/ticket_vencimientos/);
    await expect(
      db.ticket.update({ where: { id: ticket.id }, data: { solucionVenceEn: T0 } }),
    ).rejects.toThrow(/ticket_vencimientos/);
    await expect(
      db.ticket.update({ where: { id: ticket.id }, data: { cumplioRespuesta: true } }),
    ).rejects.toThrow(/ticket_cumplimiento/);
    expect(await db.feriado.count()).toBe(FERIADOS_INICIALES.length);
  });
});
