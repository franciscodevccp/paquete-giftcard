import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { GET as revisarSalud } from '@/app/api/salud/route';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeMantenciones } from '@/server/acciones/definiciones/mantenciones';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { historialDeAviso, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import {
  aniosDeLosInformes,
  avisosParaLaFranja,
  disponibilidadDelMesEnCurso,
  LISTADO_DE_AVISOS,
  LISTADO_DE_INFORMES,
  listarAvisos,
  listarInformes,
  mantencionEnCurso,
  mantencionesProgramadas,
  obtenerAviso,
} from '@/server/consultas/mantenciones';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import { huellaDelContenido } from '@/server/pdf/autenticidad';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { cargarContexto } from '@/server/permisos/contexto';
import { crearRegistro } from '@/server/registro';
import { asignarRolDeSistema, crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';
import { informeDeDisponibilidad } from '@/server/trabajos/disponibilidad';
import { ejecutarTarea } from '@/server/trabajos/ejecutar';
import { TAREAS } from '@/server/trabajos/tareas';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Avisos de mantención y disponibilidad (T10.3: K.14 a K.17; RN-122 y RN-123; supuestos de T10.3
 * en docs/05-reglas-de-negocio.md, sección 9): publicar, autorizar, cancelar y finalizar avisos con
 * las 48 horas de anticipación y el horario laboral; la franja; los minutos que guarda el monitor;
 * la disponibilidad del mes en curso, y el informe mensual con su tarea y su descarga en PDF, con el
 * cliente de acciones, la bitácora y los roles reales. El reloj parte el miércoles 09-12-2026 a las
 * 10:00 en Chile, con el horario inicial de soporte: de lunes a viernes, de 09:00 a 18:00.
 */

/** Un momento en hora de Chile de diciembre o noviembre, cuando Chile está 3 horas detrás de UTC. */
function enChile(texto: string): Date {
  return new Date(`${texto.replace(' ', 'T')}:00.000-03:00`);
}

const T0 = enChile('2026-12-09 10:00');
const UN_MINUTO = 60_000;
const UNA_HORA = 60 * UN_MINUTO;
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
const MENSAJE = 'La plataforma no estará disponible mientras se actualiza su versión.';
const JUSTIFICACION = 'Corrige una falla de seguridad que no puede esperar al fin de semana.';
const AUTORIZACION = 'Jefatura de TI del Servicio, correo del 09-12-2026';

type Persona = { id: string; nombre: string; correo: string };

/** Responsable de rendición en el Biobío: todo usuario ve la franja y la disponibilidad. */
let ana: Persona;
/** Soporte del proveedor con alcance nacional: publica los avisos. */
let mesa: Persona;
/** Ruta del Biobío, para un soporte regional. */
let rutaDelBiobio: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  await db.$transaction((tx) => crearRolesDeSistema(tx));
  const nac = await db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo: 'NAC' } });
  const biobio = await db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo: 'R08' } });
  rutaDelBiobio = biobio.ruta;
  ana = await persona('Ana Rivas', 'ana@ejemplo.cl', biobio.id, 'Responsable de rendición');
  mesa = await persona('Mesa de ayuda', 'mesa@ejemplo.cl', nac.id, 'Soporte del proveedor');
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

async function persona(
  nombre: string,
  correo: string,
  unidadId: string,
  rol: string,
): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({
    nombre,
    correo,
    clave: 'clave-de-prueba-larga',
    unidadPrincipalId: unidadId,
  });
  await db.$transaction((tx) =>
    asignarRolDeSistema(tx, { usuarioId: id, nombreDeRol: rol, unidadId }),
  );
  return { id, nombre, correo };
}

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
    publicar: definirAccion(accionesDeMantenciones.publicarAviso),
    autorizar: definirAccion(accionesDeMantenciones.registrarAutorizacion),
    cancelar: definirAccion(accionesDeMantenciones.cancelarAviso),
    finalizar: definirAccion(accionesDeMantenciones.finalizarMantencion),
    generarInforme: definirAccion(accionesDeMantenciones.generarInformeDeDisponibilidad),
    descargarInforme: definirAccion(accionesDeMantenciones.descargarInformeDeDisponibilidad),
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

/** Publica como la mesa de ayuda una ventana escrita como la escribe el formulario. */
async function publicar(
  inicio: string,
  fin: string,
  cambios: { titulo?: string; justificacion?: string; autorizadaPor?: string } = {},
) {
  return datos(
    await accionesComo(mesa).publicar({
      titulo: 'Actualización de la plataforma',
      mensaje: MENSAJE,
      inicio,
      fin,
      ...cambios,
    }),
  );
}

async function aviso(id: string) {
  return db.avisoMantencion.findUniqueOrThrow({ where: { id } });
}

async function eventos(entidadId: string) {
  return db.eventoAuditoria.findMany({
    where: { entidadId },
    orderBy: { id: 'asc' },
    select: {
      modulo: true,
      accion: true,
      usuarioId: true,
      entidadTipo: true,
      entidadFolio: true,
      descripcion: true,
      datosDespues: true,
    },
  });
}

function listado(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DE_AVISOS);
}

describe('K.16 K.17 RN-122 publicar un aviso de mantención', () => {
  test('K.16 RN-122 un aviso con 48 horas o más, fuera del horario laboral, se publica sin justificación y queda en la bitácora', async () => {
    // Sábado 12-12 a las 22:00: 84 horas después de publicar.
    const { id } = await publicar('2026-12-12T22:00', '2026-12-13T02:00');

    expect(await aviso(id)).toMatchObject({
      titulo: 'Actualización de la plataforma',
      mensaje: MENSAJE,
      inicio: enChile('2026-12-12 22:00'),
      fin: enChile('2026-12-13 02:00'),
      publicadoEn: T0,
      publicadoPorId: mesa.id,
      fueraDePlazo: false,
      enHorarioLaboral: false,
      justificacion: null,
      autorizadaPor: null,
      version: 0,
    });
    expect(await eventos(id)).toEqual([
      {
        modulo: 'soporte',
        accion: 'PUBLICAR_AVISO',
        usuarioId: mesa.id,
        entidadTipo: 'AvisoMantencion',
        entidadFolio: 'Actualización de la plataforma',
        descripcion:
          'Publicó el aviso de mantención «Actualización de la plataforma», del 12-12-2026 22:00 al 13-12-2026 02:00',
        datosDespues: {
          titulo: 'Actualización de la plataforma',
          inicio: enChile('2026-12-12 22:00').toISOString(),
          fin: enChile('2026-12-13 02:00').toISOString(),
          fueraDePlazo: false,
          enHorarioLaboral: false,
        },
      },
    ]);
  });

  test('K.16 RN-122 con menos de 48 horas el aviso exige justificación y queda «Fuera de plazo»', async () => {
    // Jueves 10-12 a las 22:00: 36 horas después de publicar, fuera del horario laboral.
    const sinJustificar = rechazo(
      await accionesComo(mesa).publicar({
        titulo: 'Cambio urgente',
        mensaje: MENSAJE,
        inicio: '2026-12-10T22:00',
        fin: '2026-12-10T23:30',
      }),
    );
    expect(sinJustificar).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        justificacion: [
          'Explique por qué la mantención se avisa con menos de 48 horas de anticipación.',
        ],
      },
    });
    expect(await db.avisoMantencion.count()).toBe(0);

    const { id } = await publicar('2026-12-10T22:00', '2026-12-10T23:30', {
      justificacion: JUSTIFICACION,
    });
    expect(await aviso(id)).toMatchObject({
      fueraDePlazo: true,
      enHorarioLaboral: false,
      justificacion: JUSTIFICACION,
    });
    const [publicado] = await eventos(id);
    expect(publicado?.descripcion).toMatch(/, fuera de plazo$/);
    expect(publicado?.datosDespues).toMatchObject({
      fueraDePlazo: true,
      justificacion: JUSTIFICACION,
    });

    // Justo 48 horas antes todavía está en plazo.
    const enPlazo = await publicar('2026-12-11T10:00', '2026-12-11T10:30', {
      justificacion: JUSTIFICACION,
    });
    expect(await aviso(enPlazo.id)).toMatchObject({ fueraDePlazo: false, enHorarioLaboral: true });
  });

  test('K.17 una ventana que toca el horario laboral de soporte exige justificación; un feriado o antes de abrir no lo tocan', async () => {
    // Lunes 14-12, de 17:30 a 19:00: la media hora final del horario.
    expect(
      rechazo(
        await accionesComo(mesa).publicar({
          titulo: 'Cambio de servidor',
          mensaje: MENSAJE,
          inicio: '2026-12-14T17:30',
          fin: '2026-12-14T19:00',
        }),
      ),
    ).toMatchObject({
      campos: { justificacion: ['Explique por qué la mantención se hace en horario laboral.'] },
    });
    const laboral = await publicar('2026-12-14T17:30', '2026-12-14T19:00', {
      justificacion: JUSTIFICACION,
    });
    expect(await aviso(laboral.id)).toMatchObject({ fueraDePlazo: false, enHorarioLaboral: true });

    // Jueves 10-12 a las 10:00: menos de 48 horas y en horario laboral.
    expect(
      rechazo(
        await accionesComo(mesa).publicar({
          titulo: 'Cambio de servidor',
          mensaje: MENSAJE,
          inicio: '2026-12-10T10:00',
          fin: '2026-12-10T11:00',
        }),
      ),
    ).toMatchObject({
      campos: {
        justificacion: [
          'Explique por qué la mantención se avisa con menos de 48 horas de anticipación y se hace en horario laboral.',
        ],
      },
    });

    // Navidad es feriado, y de 07:00 a 09:00 termina justo cuando abre soporte.
    const navidad = await publicar('2026-12-25T10:00', '2026-12-25T12:00');
    const temprano = await publicar('2026-12-14T07:00', '2026-12-14T09:00');
    expect(await aviso(navidad.id)).toMatchObject({ enHorarioLaboral: false });
    expect(await aviso(temprano.id)).toMatchObject({ enHorarioLaboral: false });
  });

  test('K.16 la ventana empieza después de publicar, hasta un año adelante, dura hasta 72 horas y existe en Chile', async () => {
    const campos = async (inicio: string, fin: string) =>
      rechazo(
        await accionesComo(mesa).publicar({
          titulo: 'Actualización',
          mensaje: MENSAJE,
          inicio,
          fin,
          justificacion: JUSTIFICACION,
        }),
      );

    expect(await campos('2026-12-09T09:59', '2026-12-09T11:00')).toMatchObject({
      tipo: 'VALIDACION',
      campos: { inicio: ['El inicio debe ser posterior a este momento.'] },
    });
    expect(await campos('2027-12-10T22:00', '2027-12-10T23:00')).toMatchObject({
      campos: { inicio: ['El inicio puede estar hasta un año adelante.'] },
    });
    expect(await campos('2026-12-12T22:00', '2026-12-15T22:01')).toMatchObject({
      campos: {
        fin: ['La mantención puede durar hasta 72 horas. Avise una más larga por partes.'],
      },
    });
    expect(await campos('2026-09-06T00:30', '2026-09-06T02:00')).toMatchObject({
      campos: {
        inicio: [
          'Indique una fecha y hora que exista en Chile: el cambio de hora de septiembre se salta una hora.',
        ],
      },
    });
    expect(await campos('2026-12-12T22:00', '2026-12-12T22:00')).toMatchObject({
      campos: { fin: ['El fin debe ser posterior al inicio.'] },
    });
    expect(await db.avisoMantencion.count()).toBe(0);

    // Justo 72 horas, y con la autorización indicada al publicar.
    const { id } = await publicar('2026-12-12T22:00', '2026-12-15T22:00', {
      autorizadaPor: AUTORIZACION,
      justificacion: JUSTIFICACION,
    });
    expect(await aviso(id)).toMatchObject({
      autorizadaPor: AUTORIZACION,
      autorizacionRegistradaEn: T0,
      enHorarioLaboral: true,
      justificacion: JUSTIFICACION,
    });
  });

  test('K.16 K.17 las acciones de los avisos y del informe exigen soporte.publicar_avisos con alcance nacional', async () => {
    const { id } = await publicar('2026-12-12T22:00', '2026-12-13T02:00');
    const entradas = {
      publicar: {
        titulo: 'Actualización',
        mensaje: MENSAJE,
        inicio: '2026-12-19T22:00',
        fin: '2026-12-19T23:00',
      },
      autorizar: { id, version: 0, autorizadaPor: AUTORIZACION },
      cancelar: { id, version: 0, motivo: 'Se suspende la actualización.' },
      finalizar: { id, version: 0 },
      generarInforme: { mes: '2026-11' },
    } as const;
    const sinPermiso = accionesComo(ana);
    const regional = accionesComo(
      contexto(mesa, ['soporte.publicar_avisos', 'soporte.crear_ticket'], [rutaDelBiobio]),
    );
    for (const [accion, entrada] of Object.entries(entradas)) {
      const nombre = accion as keyof typeof entradas;
      expect(rechazo(await sinPermiso[nombre](entrada)), `${nombre} sin permiso`).toMatchObject(
        SIN_PERMISO,
      );
      expect(rechazo(await regional[nombre](entrada)), `${nombre} regional`).toMatchObject(
        SIN_PERMISO,
      );
    }
    expect(await db.avisoMantencion.count()).toBe(1);
    expect(await aviso(id)).toMatchObject({ version: 0, autorizadaPor: null, canceladoEn: null });
    expect(await db.informeDisponibilidad.count()).toBe(0);
  });
});

describe('K.16 autorizar, cancelar y finalizar', () => {
  test('K.16 la autorización se registra una vez y antes del inicio, y compara la versión', async () => {
    const { id } = await publicar('2026-12-12T22:00', '2026-12-13T02:00');
    const acciones = accionesComo(mesa);

    expect(
      rechazo(await acciones.autorizar({ id, version: 1, autorizadaPor: AUTORIZACION })),
    ).toMatchObject(CONFLICTO);
    expect(
      rechazo(
        await acciones.autorizar({ id: randomUUID(), version: 0, autorizadaPor: AUTORIZACION }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    datos(await acciones.autorizar({ id, version: 0, autorizadaPor: AUTORIZACION }));
    expect(await aviso(id)).toMatchObject({
      autorizadaPor: AUTORIZACION,
      autorizacionRegistradaEn: T0,
      version: 1,
      actualizadoEn: T0,
    });
    expect(
      rechazo(await acciones.autorizar({ id, version: 1, autorizadaPor: AUTORIZACION })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La mantención ya tiene su autorización registrada.',
    });

    const otro = await publicar('2026-12-12T22:00', '2026-12-13T02:00', { titulo: 'Otro cambio' });
    ahora('2026-12-12 22:00');
    expect(
      rechazo(await acciones.autorizar({ id: otro.id, version: 0, autorizadaPor: AUTORIZACION })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La mantención ya empezó. La autorización se registra antes del inicio.',
    });
    expect((await eventos(id)).map(({ accion }) => accion)).toEqual([
      'PUBLICAR_AVISO',
      'REGISTRAR_AUTORIZACION',
    ]);
  });

  test('K.16 una mantención programada se cancela con motivo, y una en curso se finaliza antes del fin', async () => {
    const acciones = accionesComo(mesa);
    const cancelada = await publicar('2026-12-12T22:00', '2026-12-13T02:00');
    const finalizada = await publicar('2026-12-12T22:00', '2026-12-13T02:00', {
      titulo: 'Migración de la base',
    });

    expect(rechazo(await acciones.finalizar({ id: finalizada.id, version: 0 }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La mantención todavía no empieza. Solo se finaliza una mantención en curso.',
    });
    expect(
      rechazo(await acciones.cancelar({ id: cancelada.id, version: 0, motivo: 'Corto' })),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { motivo: [expect.any(String)] } });
    datos(
      await acciones.cancelar({
        id: cancelada.id,
        version: 0,
        motivo: 'Se posterga para la próxima semana.',
      }),
    );
    expect(await aviso(cancelada.id)).toMatchObject({
      canceladoEn: T0,
      motivoCancelacion: 'Se posterga para la próxima semana.',
      version: 1,
    });
    expect(
      rechazo(
        await acciones.cancelar({ id: cancelada.id, version: 1, motivo: 'Se posterga otra vez.' }),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El aviso está cancelado. Solo se cancela una mantención antes de su inicio.',
    });

    const inicio = ahora('2026-12-12 23:15');
    expect(
      rechazo(await acciones.cancelar({ id: finalizada.id, version: 0, motivo: 'Ya no se hará.' })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La mantención ya empezó. Solo se cancela una mantención antes de su inicio.',
    });
    expect(rechazo(await acciones.finalizar({ id: finalizada.id, version: 3 }))).toMatchObject(
      CONFLICTO,
    );
    datos(await acciones.finalizar({ id: finalizada.id, version: 0 }));
    expect(await aviso(finalizada.id)).toMatchObject({ finalizadaEn: inicio, version: 1 });
    expect(rechazo(await acciones.finalizar({ id: finalizada.id, version: 1 }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La mantención ya terminó. Solo se finaliza una mantención en curso.',
    });

    const historial = await historialDeAviso(
      await contextoDe(mesa),
      finalizada.id,
      leerParametrosDeListado({}, LISTADO_DEL_HISTORIAL),
    );
    expect(historial?.filas.map((fila) => fila.accion)).toEqual([
      'FINALIZAR_MANTENCION',
      'PUBLICAR_AVISO',
    ]);
    expect(
      await historialDeAviso(
        await contextoDe(ana),
        finalizada.id,
        leerParametrosDeListado({}, LISTADO_DEL_HISTORIAL),
      ),
    ).toBeNull();
    expect((await eventos(cancelada.id)).at(-1)).toMatchObject({
      accion: 'CANCELAR_AVISO',
      datosDespues: { estado: 'Cancelada', motivo: 'Se posterga para la próxima semana.' },
    });
  });
});

describe('RN-123 K.16 franja, listado y ficha', () => {
  test('RN-123 la franja muestra a todos hasta tres avisos programados o en curso, por su inicio, y la página de mantención su término', async () => {
    const acciones = accionesComo(mesa);
    const primero = await publicar('2026-12-12T22:00', '2026-12-13T02:00', { titulo: 'Primero' });
    await publicar('2026-12-19T22:00', '2026-12-20T02:00', { titulo: 'Tercero' });
    await publicar('2026-12-13T22:00', '2026-12-14T01:00', { titulo: 'Segundo' });
    await publicar('2026-12-26T22:00', '2026-12-27T02:00', { titulo: 'Cuarto' });
    const cancelado = await publicar('2026-12-12T20:00', '2026-12-12T21:00', {
      titulo: 'Cancelado',
    });
    datos(
      await acciones.cancelar({
        id: cancelado.id,
        version: 0,
        motivo: 'Ya no hace falta hacerla.',
      }),
    );

    const franja = await avisosParaLaFranja();
    expect(franja.total).toBe(4);
    expect(franja.avisos.map(({ titulo, enCurso }) => ({ titulo, enCurso }))).toEqual([
      { titulo: 'Primero', enCurso: false },
      { titulo: 'Segundo', enCurso: false },
      { titulo: 'Tercero', enCurso: false },
    ]);
    expect(franja.avisos[0]).toMatchObject({ mensaje: MENSAJE, fin: enChile('2026-12-13 02:00') });
    expect(await mantencionEnCurso()).toBeNull();

    ahora('2026-12-12 23:00');
    expect((await avisosParaLaFranja()).avisos[0]).toMatchObject({
      titulo: 'Primero',
      enCurso: true,
    });
    expect(await mantencionEnCurso()).toEqual({
      titulo: 'Primero',
      fin: enChile('2026-12-13 02:00'),
    });

    // Finalizada antes del fin, sale de la franja y deja de estar en curso.
    datos(await acciones.finalizar({ id: primero.id, version: 0 }));
    expect((await avisosParaLaFranja()).avisos.map(({ titulo }) => titulo)).toEqual([
      'Segundo',
      'Tercero',
      'Cuarto',
    ]);
    expect(await mantencionEnCurso()).toBeNull();
  });

  test('K.16 el listado de avisos busca por título, filtra por estado y ordena; la ficha y el listado son solo de soporte nacional', async () => {
    const acciones = accionesComo(mesa);
    const enCurso = await publicar('2026-12-09T22:00', '2026-12-10T02:00', {
      titulo: 'Migración de la base',
      justificacion: JUSTIFICACION,
    });
    const programado = await publicar('2026-12-19T22:00', '2026-12-20T02:00', {
      titulo: 'Actualización de la plataforma',
    });
    const cancelado = await publicar('2026-12-26T22:00', '2026-12-27T02:00', {
      titulo: 'Cambio de servidor',
    });
    datos(await acciones.cancelar({ id: cancelado.id, version: 0, motivo: 'Se hará en enero.' }));
    ahora('2026-12-09 23:00');

    const usuario = await contextoDe(mesa);
    const todos = await listarAvisos(usuario, listado());
    expect(todos.total).toBe(3);
    expect(todos.filas.map(({ titulo, estado }) => ({ titulo, estado }))).toEqual([
      { titulo: 'Cambio de servidor', estado: 'CANCELADO' },
      { titulo: 'Actualización de la plataforma', estado: 'PROGRAMADO' },
      { titulo: 'Migración de la base', estado: 'EN_CURSO' },
    ]);
    expect(todos.filas.at(-1)).toMatchObject({ fueraDePlazo: true, autorizada: false });
    expect((await listarAvisos(usuario, listado({ q: 'migración' }))).filas).toHaveLength(1);
    for (const [estado, id] of [
      ['EN_CURSO', enCurso.id],
      ['PROGRAMADO', programado.id],
      ['CANCELADO', cancelado.id],
    ] as const) {
      const filtrado = await listarAvisos(usuario, listado({ estado }));
      expect(filtrado.filas.map((fila) => fila.id)).toEqual([id]);
    }
    expect((await listarAvisos(usuario, listado({ estado: 'FINALIZADO' }))).total).toBe(0);
    ahora('2026-12-10 03:00');
    expect(
      (await listarAvisos(usuario, listado({ estado: 'FINALIZADO' }))).filas.map((f) => f.id),
    ).toEqual([enCurso.id]);
    expect(
      (await listarAvisos(usuario, listado({ orden: 'inicio', dir: 'asc' }))).filas[0]?.id,
    ).toBe(enCurso.id);

    expect(await obtenerAviso(usuario, programado.id)).toMatchObject({
      titulo: 'Actualización de la plataforma',
      estado: 'PROGRAMADO',
      publicadoPor: 'Mesa de ayuda',
      version: 0,
    });
    const deAna = await contextoDe(ana);
    expect(await listarAvisos(deAna, listado())).toEqual({ filas: [], total: 0 });
    expect(await obtenerAviso(deAna, programado.id)).toBeNull();
    const regional = contexto(mesa, ['soporte.publicar_avisos'], [rutaDelBiobio]);
    expect(await obtenerAviso(regional, programado.id)).toBeNull();
    expect(await obtenerAviso(usuario, 'no-es-un-uuid')).toBeNull();
  });

  test('K.16 K.17 la base exige textos, ventana, plazo, autorización y cierre coherentes, y solo deja cambiar lo previsto', async () => {
    const { id } = await publicar('2026-12-12T22:00', '2026-12-13T02:00');
    const base = {
      titulo: 'Aviso directo',
      mensaje: MENSAJE,
      publicadoEn: T0,
      publicadoPorId: mesa.id,
      inicio: enChile('2026-12-12 22:00'),
      fin: enChile('2026-12-13 02:00'),
      fueraDePlazo: false,
      enHorarioLaboral: false,
    };
    await expect(
      db.avisoMantencion.create({ data: { ...base, titulo: ' Aviso directo' } }),
    ).rejects.toThrow(/aviso_mantencion_textos/);
    await expect(
      db.avisoMantencion.create({ data: { ...base, fin: base.inicio } }),
    ).rejects.toThrow(/aviso_mantencion_ventana/);
    await expect(
      db.avisoMantencion.create({
        data: { ...base, fin: new Date(base.inicio.getTime() + 73 * UNA_HORA) },
      }),
    ).rejects.toThrow(/aviso_mantencion_ventana/);
    await expect(
      db.avisoMantencion.create({
        data: { ...base, fueraDePlazo: true, justificacion: JUSTIFICACION },
      }),
    ).rejects.toThrow(/aviso_mantencion_plazo/);
    await expect(
      db.avisoMantencion.create({ data: { ...base, enHorarioLaboral: true } }),
    ).rejects.toThrow(/aviso_mantencion_plazo/);
    // Una columna nula no basta para pasar: cada dato de la autorización y de la cancelación exige
    // el otro.
    for (const autorizacion of [
      { autorizadaPor: AUTORIZACION, autorizacionRegistradaEn: base.inicio },
      { autorizadaPor: AUTORIZACION },
      { autorizacionRegistradaEn: T0 },
    ]) {
      await expect(
        db.avisoMantencion.create({ data: { ...base, ...autorizacion } }),
      ).rejects.toThrow(/aviso_mantencion_autorizacion/);
    }
    for (const cierre of [
      { finalizadaEn: T0 },
      { canceladoEn: T0 },
      { motivoCancelacion: 'Se posterga para la próxima semana.' },
      { canceladoEn: T0, motivoCancelacion: 'Corto' },
    ]) {
      await expect(db.avisoMantencion.update({ where: { id }, data: cierre })).rejects.toThrow(
        /aviso_mantencion_cierre/,
      );
    }

    // La ventana y los textos avisados no cambian, y un aviso no se borra.
    await expect(
      db.avisoMantencion.update({ where: { id }, data: { titulo: 'Otro título' } }),
    ).rejects.toThrow(/permission denied for table aviso_mantencion/);
    await expect(
      db.avisoMantencion.update({ where: { id }, data: { fin: enChile('2026-12-13 03:00') } }),
    ).rejects.toThrow(/permission denied for table aviso_mantencion/);
    await expect(db.avisoMantencion.delete({ where: { id } })).rejects.toThrow(
      /permission denied for table aviso_mantencion/,
    );

    // Los minutos del monitor y los informes son solo de inserción.
    await expect(
      db.chequeoMonitor.create({ data: { minuto: new Date('2026-12-09T13:00:30Z') } }),
    ).rejects.toThrow(/chequeo_monitor_minuto/);
    const minuto = await db.chequeoMonitor.create({
      data: { minuto: new Date('2026-12-09T13:00:00Z') },
    });
    await expect(
      db.chequeoMonitor.update({
        where: { minuto: minuto.minuto },
        data: { minuto: new Date('2026-12-09T13:01:00Z') },
      }),
    ).rejects.toThrow(/permission denied for table chequeo_monitor/);
    await expect(db.chequeoMonitor.delete({ where: { minuto: minuto.minuto } })).rejects.toThrow(
      /permission denied for table chequeo_monitor/,
    );
    const informe = {
      anio: 2026,
      mes: 11,
      minutosDelMes: 43_200,
      medidoDesde: enChile('2026-11-01 00:00'),
      minutosMedidos: 43_200,
      minutosMantencion: 0,
      minutosCaida: 432,
      porcentajeCentesimas: 9900,
      cumpleMeta: true,
      contenido: {},
      huellaContenido: 'a'.repeat(64),
    };
    await expect(
      db.informeDisponibilidad.create({ data: { ...informe, porcentajeCentesimas: 9950 } }),
    ).rejects.toThrow(/informe_disponibilidad_cifras/);
    await expect(
      db.informeDisponibilidad.create({ data: { ...informe, cumpleMeta: false } }),
    ).rejects.toThrow(/informe_disponibilidad_cifras/);
    await expect(
      db.informeDisponibilidad.create({ data: { ...informe, minutosCaida: 43_201 } }),
    ).rejects.toThrow(/informe_disponibilidad_cifras/);
    const creado = await db.informeDisponibilidad.create({ data: informe });
    await expect(
      db.informeDisponibilidad.update({ where: { id: creado.id }, data: { cumpleMeta: false } }),
    ).rejects.toThrow(/permission denied for table informe_disponibilidad/);
  });
});

/**
 * Marca como respondidos los minutos de `desde` a `hasta` (sin incluirlo), salvo los de los huecos,
 * como lo hace el monitor cuando consulta `/api/salud` con su token.
 */
async function responder(
  desde: Date,
  hasta: Date,
  huecos: readonly { desde: Date; hasta: Date }[] = [],
) {
  await db.$executeRaw`
    INSERT INTO chequeo_monitor (minuto)
    SELECT minuto FROM generate_series(${desde}::timestamptz, ${hasta}::timestamptz - interval '1 minute', interval '1 minute') AS minuto
    ON CONFLICT DO NOTHING`;
  for (const hueco of huecos) {
    await clienteDueno().chequeoMonitor.deleteMany({
      where: { minuto: { gte: hueco.desde, lt: hueco.hasta } },
    });
  }
}

/** Un aviso del pasado, insertado como quedó: autorizado o no, y sin cancelar. */
async function avisoPasado(inicio: Date, fin: Date, autorizado: boolean, titulo: string) {
  const publicadoEn = new Date(inicio.getTime() - 72 * UNA_HORA);
  return db.avisoMantencion.create({
    data: {
      titulo,
      mensaje: MENSAJE,
      inicio,
      fin,
      publicadoEn,
      publicadoPorId: mesa.id,
      fueraDePlazo: false,
      enHorarioLaboral: false,
      ...(autorizado ? { autorizadaPor: AUTORIZACION, autorizacionRegistradaEn: publicadoEn } : {}),
    },
  });
}

/**
 * Noviembre de 2026 (43.200 minutos, todo en horario de verano): el monitor responde desde el 31-10
 * hasta el 01-12, salvo una caída de 30 minutos, dos horas de una mantención autorizada y una hora de
 * una mantención sin autorización. Una mantención autorizada pero cancelada no cuenta.
 */
async function prepararNoviembre() {
  const caida = { desde: enChile('2026-11-10 15:00'), hasta: enChile('2026-11-10 15:30') };
  const autorizada = { desde: enChile('2026-11-14 23:00'), hasta: enChile('2026-11-15 01:00') };
  const sinAutorizar = { desde: enChile('2026-11-21 23:00'), hasta: enChile('2026-11-22 00:00') };
  await responder(enChile('2026-10-31 23:58'), enChile('2026-12-01 00:01'), [
    caida,
    autorizada,
    sinAutorizar,
  ]);
  await avisoPasado(autorizada.desde, autorizada.hasta, true, 'Actualización de noviembre');
  await avisoPasado(sinAutorizar.desde, sinAutorizar.hasta, false, 'Cambio sin autorizar');
  const cancelada = await avisoPasado(
    enChile('2026-11-28 23:00'),
    enChile('2026-11-29 01:00'),
    true,
    'Mantención cancelada',
  );
  await clienteDueno().avisoMantencion.update({
    where: { id: cancelada.id },
    data: { canceladoEn: cancelada.publicadoEn, motivoCancelacion: 'Se canceló a tiempo.' },
  });
}

describe('K.14 K.15 disponibilidad e informe mensual', () => {
  test('K.14 /api/salud guarda el minuto medido solo con el token del monitor, una vez por minuto', async () => {
    const publica = await revisarSalud(new Request('http://localhost/api/salud'));
    expect(publica.status).toBe(200);
    expect(await db.chequeoMonitor.count()).toBe(0);

    const conToken = () =>
      revisarSalud(
        new Request('http://localhost/api/salud', {
          headers: { authorization: `Bearer ${process.env.MONITOR_TOKEN ?? ''}` },
        }),
      );
    vi.setSystemTime(new Date(T0.getTime() + 15_000));
    expect(await (await conToken()).json()).toMatchObject({ estado: 'ok', baseDeDatos: 'ok' });
    vi.setSystemTime(new Date(T0.getTime() + 45_000));
    expect((await conToken()).status).toBe(200);
    vi.setSystemTime(new Date(T0.getTime() + UN_MINUTO + 5_000));
    expect((await conToken()).status).toBe(200);

    const otroToken = await revisarSalud(
      new Request('http://localhost/api/salud', { headers: { authorization: 'Bearer otro' } }),
    );
    expect(await otroToken.json()).toEqual({ estado: 'ok' });
    expect(
      (await db.chequeoMonitor.findMany({ orderBy: { minuto: 'asc' } })).map(
        ({ minuto }) => minuto,
      ),
    ).toEqual([T0, new Date(T0.getTime() + UN_MINUTO)]);
  });

  test(
    'K.14 K.15 genera el informe de un mes con la disponibilidad, las caídas y solo las mantenciones autorizadas, una sola vez',
    { timeout: 60_000 },
    async () => {
      await prepararNoviembre();
      const { id } = datos(await accionesComo(mesa).generarInforme({ mes: '2026-11' }));

      const informe = await db.informeDisponibilidad.findUniqueOrThrow({ where: { id } });
      // 43.200 minutos medidos, 120 de mantención autorizada, y 30 + 60 sin respuesta.
      expect(informe).toMatchObject({
        anio: 2026,
        mes: 11,
        minutosDelMes: 43_200,
        medidoDesde: enChile('2026-11-01 00:00'),
        minutosMedidos: 43_200,
        minutosMantencion: 120,
        minutosCaida: 90,
        porcentajeCentesimas: 9979,
        cumpleMeta: true,
        generadoEn: T0,
        generadoPorId: mesa.id,
      });
      expect(informe.huellaContenido).toBe(huellaDelContenido(informe.contenido));
      expect(informe.contenido).toMatchObject({
        titulo: 'Informe de disponibilidad del servicio',
        mes: 'Noviembre de 2026',
        periodo: 'Del 01-11-2026 00:00 al 01-12-2026 00:00, hora de Chile',
        generado: 'Generado el 09-12-2026 10:00 por Mesa de ayuda',
        resultado: '99,79 %: cumple la meta de 99 %.',
        caidas: [
          { desde: '10-11-2026 15:00', hasta: '10-11-2026 15:30', duracion: '30 min' },
          { desde: '21-11-2026 23:00', hasta: '22-11-2026 00:00', duracion: '1 h' },
        ],
        caidasOmitidas: 0,
        mantenciones: [
          {
            titulo: 'Actualización de noviembre',
            ventana: 'Del 14-11-2026 23:00 al 15-11-2026 01:00',
            autorizadaPor: AUTORIZACION,
          },
        ],
        demo: false,
      });
      expect(await eventos(id)).toEqual([
        expect.objectContaining({
          modulo: 'soporte',
          accion: 'GENERAR_INFORME',
          usuarioId: mesa.id,
          entidadTipo: 'InformeDisponibilidad',
          entidadFolio: 'Noviembre de 2026',
          descripcion: 'Generó el informe de disponibilidad de Noviembre de 2026: 99,79 %',
        }),
      ]);

      const acciones = accionesComo(mesa);
      expect(rechazo(await acciones.generarInforme({ mes: '2026-11' }))).toMatchObject({
        tipo: 'VALIDACION',
        campos: { mes: ['El informe de Noviembre de 2026 ya existe: descárguelo de la lista.'] },
      });
      expect(rechazo(await acciones.generarInforme({ mes: '2026-12' }))).toMatchObject({
        campos: {
          mes: [
            'El mes todavía no termina: su informe se genera desde el día 1 del mes siguiente.',
          ],
        },
      });
      expect(rechazo(await acciones.generarInforme({ mes: '1999-12' }))).toMatchObject({
        campos: { mes: ['El informe existe desde enero de 2000.'] },
      });
      expect(await db.informeDisponibilidad.count()).toBe(1);
    },
  );

  test('K.15 un mes sin respuestas del monitor queda «Sin medición»', async () => {
    const { id } = datos(await accionesComo(mesa).generarInforme({ mes: '2000-01' }));
    expect(await db.informeDisponibilidad.findUniqueOrThrow({ where: { id } })).toMatchObject({
      minutosDelMes: 44_640,
      medidoDesde: null,
      minutosMedidos: 0,
      minutosMantencion: 0,
      minutosCaida: 0,
      porcentajeCentesimas: null,
      cumpleMeta: null,
      contenido: expect.objectContaining({
        resultado: 'Sin medición: el monitor no recibió respuesta de la plataforma en este mes.',
      }),
    });
  });

  test(
    'K.15 la tarea del día 1 genera el informe del mes anterior a nombre de la plataforma, una sola vez, y no rehace uno existente',
    { timeout: 60_000 },
    async () => {
      expect(TAREAS).toContain(informeDeDisponibilidad);
      expect(informeDeDisponibilidad).toMatchObject({
        nombre: 'disponibilidad.informe',
        horario: '30 0 1 * *',
      });
      await prepararNoviembre();
      const instante = enChile('2026-12-01 00:30');

      expect(await ejecutarTarea(informeDeDisponibilidad, instante, db)).toBe('ejecutada');
      expect(await ejecutarTarea(informeDeDisponibilidad, instante, db)).toBe('ya-ejecutada');
      const informe = await db.informeDisponibilidad.findFirstOrThrow();
      expect(informe).toMatchObject({
        anio: 2026,
        mes: 11,
        porcentajeCentesimas: 9979,
        generadoPorId: null,
      });
      expect(informe.contenido).toMatchObject({
        generado: 'Generado el 09-12-2026 10:00 por la plataforma',
      });
      expect(await eventos(informe.id)).toEqual([
        expect.objectContaining({
          modulo: 'soporte',
          accion: 'GENERAR_INFORME',
          usuarioId: null,
          entidadFolio: 'Noviembre de 2026',
        }),
      ]);
      expect(
        await db.ejecucionTarea.findFirstOrThrow({ where: { tarea: 'disponibilidad.informe' } }),
      ).toMatchObject({
        franja: enChile('2026-12-01 00:00'),
        detalle: { mes: '2026-11', creado: true, disponibilidad: '99,79 %' },
      });

      // Si soporte ya generó el de octubre, la tarea de noviembre no lo rehace.
      datos(await accionesComo(mesa).generarInforme({ mes: '2026-10' }));
      expect(await ejecutarTarea(informeDeDisponibilidad, enChile('2026-11-01 00:30'), db)).toBe(
        'ejecutada',
      );
      expect(await db.informeDisponibilidad.count()).toBe(2);
      expect(
        await db.ejecucionTarea.findFirstOrThrow({
          where: { tarea: 'disponibilidad.informe', franja: enChile('2026-11-01 00:00') },
        }),
      ).toMatchObject({ detalle: { mes: '2026-10', creado: false } });
    },
  );

  test(
    'K.15 todo usuario con soporte.crear_ticket descarga el informe en PDF, con su evento; un contenido alterado no se entrega',
    { timeout: 60_000 },
    async () => {
      const { id } = datos(await accionesComo(mesa).generarInforme({ mes: '2000-01' }));

      // Ana es de una región: el informe vale para toda la institución.
      const descarga = datos(await accionesComo(ana).descargarInforme({ id }));
      expect(descarga.nombre).toBe('informe-de-disponibilidad-2000-01.pdf');
      expect(descarga.mime).toBe('application/pdf');
      expect(new TextDecoder().decode(descarga.contenido.slice(0, 5))).toBe('%PDF-');
      expect((await eventos(id)).at(-1)).toMatchObject({
        accion: 'DESCARGAR_INFORME',
        usuarioId: ana.id,
        entidadFolio: 'Enero de 2000',
        datosDespues: { formato: 'PDF' },
      });

      const sinPermiso = contexto(ana, ['panel.ver'], [rutaDelBiobio]);
      expect(rechazo(await accionesComo(sinPermiso).descargarInforme({ id }))).toMatchObject(
        SIN_PERMISO,
      );
      expect(rechazo(await accionesComo(ana).descargarInforme({ id: randomUUID() }))).toMatchObject(
        NO_ENCONTRADO,
      );

      await clienteDueno().informeDisponibilidad.update({
        where: { id },
        data: { contenido: { titulo: 'Informe alterado' } },
      });
      expect(rechazo(await accionesComo(ana).descargarInforme({ id }))).toMatchObject(
        NO_ENCONTRADO,
      );
    },
  );

  test('K.14 K.15 la pantalla de disponibilidad muestra el mes en curso, las mantenciones programadas y los informes, con filtros por año y resultado, a todo usuario con soporte.crear_ticket', async () => {
    // Del 01-12 a las 00:00 hasta ahora, con una caída de 10 minutos.
    await responder(enChile('2026-11-30 23:00'), T0, [
      { desde: enChile('2026-12-05 03:00'), hasta: enChile('2026-12-05 03:10') },
    ]);
    const programada = await publicar('2026-12-12T22:00', '2026-12-13T02:00');
    datos(await accionesComo(mesa).generarInforme({ mes: '2000-01' }));
    datos(await accionesComo(mesa).generarInforme({ mes: '2000-02' }));

    const usuario = await contextoDe(ana);
    const mes = await disponibilidadDelMesEnCurso(usuario);
    const minutosHastaAhora = (T0.getTime() - enChile('2026-12-01 00:00').getTime()) / UN_MINUTO;
    expect(mes).toMatchObject({
      mes: { anio: 2026, mes: 12 },
      ultimaRespuesta: new Date(T0.getTime() - UN_MINUTO),
      disponibilidad: {
        medidoDesde: enChile('2026-12-01 00:00'),
        minutosMedidos: minutosHastaAhora,
        minutosEnMantencion: 0,
        minutosSinRespuesta: 10,
        centesimas: Math.floor(((minutosHastaAhora - 10) * 10_000) / minutosHastaAhora),
        cumpleMeta: true,
      },
    });
    expect((await mantencionesProgramadas(usuario)).map((fila) => fila.id)).toEqual([
      programada.id,
    ]);
    // Dos meses de 2025 con medición: octubre cumple la meta y septiembre no (1.000 minutos sin
    // respuesta de 43.200).
    for (const [mes, caida] of [
      [9, 1_000],
      [10, 0],
    ] as const) {
      await db.informeDisponibilidad.create({
        data: {
          anio: 2025,
          mes,
          minutosDelMes: 43_200,
          medidoDesde: enChile(`2025-${String(mes).padStart(2, '0')}-01 00:00`),
          minutosMedidos: 43_200,
          minutosMantencion: 0,
          minutosCaida: caida,
          porcentajeCentesimas: Math.floor(((43_200 - caida) * 10_000) / 43_200),
          cumpleMeta: caida === 0,
          contenido: {},
          huellaContenido: 'b'.repeat(64),
        },
      });
    }
    const informes = (busqueda: ParametrosDeBusqueda = {}) =>
      listarInformes(usuario, leerParametrosDeListado(busqueda, LISTADO_DE_INFORMES));
    const todos = await informes();
    expect(todos.total).toBe(4);
    expect(todos.filas.map(({ anio, mes, generadoPor }) => ({ anio, mes, generadoPor }))).toEqual([
      { anio: 2025, mes: 10, generadoPor: null },
      { anio: 2025, mes: 9, generadoPor: null },
      { anio: 2000, mes: 2, generadoPor: 'Mesa de ayuda' },
      { anio: 2000, mes: 1, generadoPor: 'Mesa de ayuda' },
    ]);
    const meses = async (busqueda: ParametrosDeBusqueda) =>
      (await informes(busqueda)).filas.map(({ anio, mes }) => `${anio}-${mes}`);
    expect(await meses({ anio: '2000' })).toEqual(['2000-2', '2000-1']);
    expect(await meses({ anio: '2025', dir: 'asc' })).toEqual(['2025-9', '2025-10']);
    expect(await meses({ resultado: 'CUMPLE' })).toEqual(['2025-10']);
    expect(await meses({ resultado: 'NO_CUMPLE' })).toEqual(['2025-9']);
    expect(await meses({ resultado: 'SIN_MEDICION' })).toEqual(['2000-2', '2000-1']);
    expect(await meses({ anio: '2000', resultado: 'CUMPLE' })).toEqual([]);
    expect(await aniosDeLosInformes(usuario)).toEqual([2025, 2000]);

    const sinPermiso = contexto(ana, ['panel.ver'], [rutaDelBiobio]);
    expect(await disponibilidadDelMesEnCurso(sinPermiso)).toBeNull();
    expect(await mantencionesProgramadas(sinPermiso)).toEqual([]);
    expect(
      await listarInformes(sinPermiso, leerParametrosDeListado({}, LISTADO_DE_INFORMES)),
    ).toEqual({ filas: [], total: 0 });
    expect(await aniosDeLosInformes(sinPermiso)).toEqual([]);
  });
});
