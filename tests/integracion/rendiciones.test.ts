import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeRendiciones } from '@/server/acciones/definiciones/rendiciones';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { historialDeRendicion, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import {
  LISTADO_DE_GASTOS,
  LISTADO_DE_RENDICIONES,
  LISTADO_DE_TARJETAS_PARA_RENDIR,
  listarRendiciones,
  obtenerDetalleDeRendicion,
  tarjetasParaRendir,
} from '@/server/consultas/rendiciones';
import { db } from '@/server/db';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { vencerTarjetas } from '@/server/servicios/estados-de-tarjeta';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Rendición y gastos (T4.2: E.1, E.2, E.3; RN-32, RN-35, RN-36, RN-40, RN-47, y RN-06 y RN-33 con
 * rendiciones; supuestos de T4.2 en docs/05-reglas-de-negocio.md), con el cliente de acciones y la
 * bitácora reales. El encargado del Biobío asigna tarjetas a la residencia RF-041 y las entrega a la
 * directora el 08-12-2026; ella las rinde desde el 10-12-2026, a mediodía en Chile.
 */

const T0 = new Date('2026-12-08T15:00:00.000Z');
const HOY = new Date('2026-12-10T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const NUBLE = ['/nac/r16/'];
const DE_LA_RESIDENCIA = ['/nac/r08/rf-041/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
const RESIDENCIA = 'RF-041 · Residencia Familiar RF-041';
const QUE_RINDE: ClaveDePermiso[] = ['rendiciones.ver', 'rendiciones.crear'];
const TODOS: ClaveDePermiso[] = ['rendiciones.ver', 'rendiciones.crear', 'rendiciones.anular'];
/** Un día de calendario, como lo guarda la base: medianoche UTC. */
const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Registro = { id: string; folio: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };

let r08: Unidad;
let residencia: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let directora: Persona;
let educadora: Persona;
let encargadaDeNuble: Persona;
let centroDeLaResidencia: string;
let finalidad: string;
let alimentacion: string;
let vestuario: string;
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
  const r16 = await unidad('R16');
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  residencia = await crearResidencia('RF-041');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08);
  directora = await persona('Directora de la residencia', 'directora@ejemplo.cl', residencia);
  educadora = await persona('Educadora de la residencia', 'educadora@ejemplo.cl', residencia);
  encargadaDeNuble = await persona('Encargada de Ñuble', 'nuble@ejemplo.cl', r16);
  centroDeLaResidencia = await crearCentro('CR-041', 'Residencia Familiar RF-041', residencia);
  finalidad = await valor('FINALIDAD_ASIGNACION', 'ALIMENTACION');
  alimentacion = await valor('CATEGORIA_GASTO', 'ALIMENTACION');
  vestuario = await valor('CATEGORIA_GASTO', 'VESTUARIO');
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

async function persona(nombre: string, correo: string, unidadPrincipal?: Unidad): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({
    nombre,
    correo,
    clave: 'clave-de-prueba-larga',
    unidadPrincipalId: unidadPrincipal?.id,
  });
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

/** Registra tarjetas y cambia su estado en todo el país. */
function gestor(): ContextoDeUsuario {
  return contexto(gestion, ['tarjetas.ver', 'tarjetas.crear', 'tarjetas.cambiar_estado']);
}

/** Asigna, entrega y anula asignaciones, y anula rendiciones, en el Biobío. */
function encargadoDelBiobio(
  permisos: readonly ClaveDePermiso[] = [
    'tarjetas.ver',
    'asignaciones.ver',
    'asignaciones.crear',
    'asignaciones.registrar_entrega',
    'asignaciones.anular',
    'rendiciones.ver',
    'rendiciones.anular',
  ],
): ContextoDeUsuario {
  return contexto(encargado, permisos, BIOBIO);
}

/** La directora rinde las tarjetas a su cargo, como el rol «Responsable de rendición». */
function directoraQueRinde(permisos: readonly ClaveDePermiso[] = QUE_RINDE): ContextoDeUsuario {
  return contexto(directora, permisos, DE_LA_RESIDENCIA);
}

/** Otra persona de la residencia, con los mismos permisos, que no tiene la tarjeta a su cargo. */
function educadoraDeLaResidencia(): ContextoDeUsuario {
  return contexto(educadora, QUE_RINDE, DE_LA_RESIDENCIA);
}

/** Todos los permisos de la rendición, pero en Ñuble: fuera del alcance de la residencia. */
function deNuble(): ContextoDeUsuario {
  return contexto(encargadaDeNuble, TODOS, NUBLE);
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
    crearRendicion: definirAccion(accionesDeRendiciones.crearRendicion),
    agregarGasto: definirAccion(accionesDeRendiciones.agregarGasto),
    editarGasto: definirAccion(accionesDeRendiciones.editarGasto),
    quitarGasto: definirAccion(accionesDeRendiciones.quitarGasto),
    anularRendicion: definirAccion(accionesDeRendiciones.anularRendicion),
    asignar: definirAccion(accionesDeAsignaciones.crearAsignacion),
    anularAsignacion: definirAccion(accionesDeAsignaciones.anularAsignacion),
    registrarEntrega: definirAccion(accionesDeAsignaciones.registrarEntrega),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    bloquear: definirAccion(accionesDeTarjetas.bloquearTarjeta),
    anularTarjeta: definirAccion(accionesDeTarjetas.anularTarjeta),
    crearProveedor: definirAccion(adquisicion.crearProveedor),
    crearOrigen: definirAccion(adquisicion.crearOrigen),
    crearImputacion: definirAccion(adquisicion.crearImputacion),
    crearCuenta: definirAccion(adquisicion.crearCuenta),
    crearUnidad: definirAccion(accionesDeUnidades.crearUnidad),
    crearCentro: definirAccion(accionesDeUnidades.crearCentro),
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

/** Un valor de catálogo por su código, por ejemplo la categoría «Alimentación». */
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
async function crearCentro(codigo: string, nombre: string, de: Unidad): Promise<string> {
  const { id } = datos(
    await accionesComo(contexto(administracion, ['admin.unidades'])).crearCentro({
      codigo,
      nombre,
      unidadId: de.id,
    }),
  );
  return id;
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

/** Registra una tarjeta Disponible de $50.000 en el Biobío, como lo hace el formulario. */
async function registrar(identificador: string, cambios: Record<string, unknown> = {}) {
  catalogos ??= await crearCatalogos();
  const { id } = datos(
    await accionesComo(gestor()).registrarTarjeta({
      identificador,
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      montoInicial: '50.000',
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
      fechaAdquisicion: '2026-11-25',
      fechaVencimiento: '2027-12-31',
      unidadCustodiaId: r08.id,
      ...cambios,
    }),
  );
  return { id, identificador } satisfies Tarjeta;
}

/** Asigna las tarjetas al centro de la residencia RF-041, con la directora como responsable. */
async function asignarALaResidencia(tarjetas: readonly Tarjeta[]): Promise<Registro> {
  return datos(
    await accionesComo(encargadoDelBiobio()).asignar({
      tarjetas: tarjetas.map(({ id: tarjetaId }) => ({ tarjetaId, beneficiario: '' })),
      centroId: centroDeLaResidencia,
      responsableId: directora.id,
      finalidadId: finalidad,
      finalidadDetalle: '',
    }),
  );
}

/**
 * Una tarjeta registrada, asignada a la residencia y entregada a la directora el 08-12-2026: queda
 * a su cargo, Asignada y en la residencia. El reloj sigue en T0.
 */
async function entregada(
  identificador: string,
  cambios: Record<string, unknown> = {},
): Promise<{ tarjeta: Tarjeta; asignacion: Registro }> {
  const tarjeta = await registrar(identificador, cambios);
  const asignacion = await asignarALaResidencia([tarjeta]);
  datos(
    await accionesComo(encargadoDelBiobio()).registrarEntrega({
      asignacionId: asignacion.id,
      version: 0,
      fechaEntrega: '2026-12-08',
      entregadoPorId: encargado.id,
    }),
  );
  return { tarjeta, asignacion };
}

/** Una tarjeta entregada y su rendición en borrador, creada por la directora el 10-12-2026. */
async function rendicionEnBorrador(identificador = 'GC-0001') {
  const { tarjeta, asignacion } = await entregada(identificador);
  vi.setSystemTime(HOY);
  const rendicion = datos(
    await accionesComo(directoraQueRinde()).crearRendicion({ tarjetaId: tarjeta.id }),
  );
  return { tarjeta, asignacion, rendicion };
}

/** Los datos de un gasto como los envía el formulario: una boleta de $18.990 del 09-12-2026. */
function datosDelGasto() {
  return {
    fechaUtilizacion: '2026-12-09',
    descripcion: 'Colaciones para la salida al parque',
    categoriaId: alimentacion,
    monto: '18.990',
    tipoDocumento: 'BOLETA',
    numeroDocumento: '004512',
  };
}

/** «Agregar gasto» a la rendición, con los cambios pedidos. */
function gastoDe(rendicion: { id: string }, cambios: Record<string, unknown> = {}) {
  return { rendicionId: rendicion.id, ...datosDelGasto(), ...cambios };
}

/** «Editar» el gasto en su versión, con los cambios pedidos. */
function edicionDe(gasto: { id: string }, version: number, cambios: Record<string, unknown> = {}) {
  return { gastoId: gasto.id, version, ...datosDelGasto(), ...cambios };
}

function leerRendicion(rendicion: { id: string }) {
  return db.rendicion.findUniqueOrThrow({ where: { id: rendicion.id } });
}

function leerGasto(gasto: { id: string }) {
  return db.gasto.findUniqueOrThrow({ where: { id: gasto.id } });
}

function leerTarjeta(tarjeta: Tarjeta) {
  return db.tarjeta.findUniqueOrThrow({
    where: { id: tarjeta.id },
    select: { estado: true, version: true, responsableCustodiaId: true },
  });
}

/** Eventos de la bitácora con esa acción del módulo, en su orden. */
function eventosDe(accion: string, modulo = 'rendiciones') {
  return db.eventoAuditoria.findMany({
    where: { modulo, accion, resultado: 'OK' },
    orderBy: { id: 'asc' },
  });
}

const rendiciones = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_RENDICIONES);
const gastos = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_GASTOS);
const paraRendir = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_TARJETAS_PARA_RENDIR);
const historial = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);

describe('E.1 crear la rendición', () => {
  test('E.1 RN-32 la persona a cargo de una tarjeta entregada crea su rendición en borrador, con folio REN-AAAA-NNNNNN', async () => {
    const { tarjeta, asignacion } = await entregada('GC-0001');
    const antes = await leerTarjeta(tarjeta);
    vi.setSystemTime(HOY);

    const creada = datos(
      await accionesComo(directoraQueRinde()).crearRendicion({ tarjetaId: tarjeta.id }),
    );

    expect(creada.folio).toBe('REN-2026-000001');
    expect(await leerRendicion(creada)).toMatchObject({
      folio: 'REN-2026-000001',
      tarjetaId: tarjeta.id,
      asignacionId: asignacion.id,
      unidadId: residencia.id,
      responsableId: directora.id,
      tipo: null,
      estado: 'BORRADOR',
      version: 0,
      creadoEn: HOY,
      creadoPorId: directora.id,
      motivoAnulacion: null,
      anuladaEn: null,
      anuladaPorId: null,
    });
    // La tarjeta no cambia: sigue Asignada y a cargo de la directora.
    expect(await leerTarjeta(tarjeta)).toEqual(antes);
    const eventos = await eventosDe('CREAR');
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({
      usuarioId: directora.id,
      entidadTipo: 'Rendicion',
      entidadId: creada.id,
      entidadFolio: 'REN-2026-000001',
      descripcion: 'Creó la rendición REN-2026-000001 de la tarjeta GC-0001',
      datosDespues: {
        estado: 'Borrador',
        tarjeta: 'GC-0001',
        asignacion: 'ASG-2026-000001',
        unidad: RESIDENCIA,
      },
    });
  });

  test('E.1 RN-32 no se puede rendir una tarjeta sin entrega registrada', async () => {
    const tarjeta = await registrar('GC-0001');
    await asignarALaResidencia([tarjeta]);
    // Otra se entrega y su asignación se anula: vuelve al Biobío sin entrega ni persona a cargo.
    const otra = await entregada('GC-0002');
    datos(
      await accionesComo(encargadoDelBiobio()).anularAsignacion({
        asignacionId: otra.asignacion.id,
        version: 1,
        motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
        detalle: '',
      }),
    );
    vi.setSystemTime(HOY);

    expect(
      rechazo(await accionesComo(directoraQueRinde()).crearRendicion({ tarjetaId: tarjeta.id })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta GC-0001 no tiene una entrega registrada: no se puede rendir.',
    });
    const encargadoQueRinde = encargadoDelBiobio(['rendiciones.ver', 'rendiciones.crear']);
    expect(
      rechazo(await accionesComo(encargadoQueRinde).crearRendicion({ tarjetaId: otra.tarjeta.id })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta GC-0002 no tiene una entrega registrada: no se puede rendir.',
    });
    expect(await db.rendicion.count()).toBe(0);
  });

  test('E.1 solo la persona a cargo de la tarjeta la rinde', async () => {
    const { tarjeta } = await entregada('GC-0001');
    vi.setSystemTime(HOY);

    expect(
      rechazo(
        await accionesComo(educadoraDeLaResidencia()).crearRendicion({ tarjetaId: tarjeta.id }),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La tarjeta GC-0001 está a cargo de Directora de la residencia: solo esa persona la rinde.',
    });
    expect(await db.rendicion.count()).toBe(0);
  });

  test('E.1 RN-47 una tarjeta tiene una sola rendición abierta, y anulada la primera admite otra', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());

    expect(rechazo(await acciones.crearRendicion({ tarjetaId: tarjeta.id }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La tarjeta GC-0001 ya tiene la rendición REN-2026-000001 «Borrador»: una tarjeta tiene una sola rendición abierta.',
    });

    datos(
      await accionesComo(encargadoDelBiobio()).anularRendicion({
        rendicionId: rendicion.id,
        version: 0,
        motivo: 'Se creó por error, todavía sin gastos.',
      }),
    );
    const segunda = datos(await acciones.crearRendicion({ tarjetaId: tarjeta.id }));
    expect(segunda.folio).toBe('REN-2026-000002');
    expect(await db.rendicion.count({ where: { tarjetaId: tarjeta.id } })).toBe(2);
  });

  test('E.1 una tarjeta Bloqueada o Vencida después de la entrega también se rinde', async () => {
    const { tarjeta: bloqueada } = await entregada('GC-0001');
    const { tarjeta: vencida } = await entregada('GC-0002', { fechaVencimiento: '2026-12-09' });
    datos(
      await accionesComo(gestor()).bloquear({
        tarjetaId: bloqueada.id,
        version: (await leerTarjeta(bloqueada)).version,
        motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
        detalle: '',
        subestadoId: '',
      }),
    );
    vi.setSystemTime(HOY);
    await db.$transaction((tx) => vencerTarjetas(tx, new Date()));
    expect((await leerTarjeta(bloqueada)).estado).toBe('BLOQUEADA');
    expect((await leerTarjeta(vencida)).estado).toBe('VENCIDA');

    const acciones = accionesComo(directoraQueRinde());
    expect(datos(await acciones.crearRendicion({ tarjetaId: bloqueada.id })).folio).toBe(
      'REN-2026-000001',
    );
    expect(datos(await acciones.crearRendicion({ tarjetaId: vencida.id })).folio).toBe(
      'REN-2026-000002',
    );
  });

  test('E.1 el folio lleva el año de su fecha en Chile, y el correlativo no se reinicia', async () => {
    const { tarjeta } = await entregada('GC-0001');
    // A las 23:30 del 31-12-2026 en Chile: en UTC ya es el 01-01-2027.
    vi.setSystemTime(new Date('2027-01-01T02:30:00.000Z'));
    const primera = datos(
      await accionesComo(directoraQueRinde()).crearRendicion({ tarjetaId: tarjeta.id }),
    );
    expect(primera.folio).toBe('REN-2026-000001');

    vi.setSystemTime(new Date('2027-01-02T15:00:00.000Z'));
    datos(
      await accionesComo(encargadoDelBiobio()).anularRendicion({
        rendicionId: primera.id,
        version: 0,
        motivo: 'Se creó antes de tiempo, sin gastos.',
      }),
    );
    const segunda = datos(
      await accionesComo(directoraQueRinde()).crearRendicion({ tarjetaId: tarjeta.id }),
    );
    expect(segunda.folio).toBe('REN-2027-000002');
  });
});

describe('E.1 E.2 E.3 gastos del borrador', () => {
  test('E.1 E.2 E.3 agrega un gasto con fecha de utilización, descripción, categoría, monto y documento', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());

    const guardado = datos(
      await acciones.agregarGasto(
        gastoDe(rendicion, {
          descripcion: '  Colaciones para la salida al parque  ',
          numeroDocumento: ' 004512 ',
        }),
      ),
    );

    expect(guardado).toEqual({
      id: expect.any(String) as string,
      rendicionId: rendicion.id,
      folio: 'REN-2026-000001',
    });
    expect(await leerGasto(guardado)).toMatchObject({
      rendicionId: rendicion.id,
      tarjetaId: tarjeta.id,
      fechaUtilizacion: dia('2026-12-09'),
      descripcion: 'Colaciones para la salida al parque',
      categoriaId: alimentacion,
      monto: 18_990,
      tipoDocumento: 'BOLETA',
      numeroDocumento: '004512',
      estado: 'REGISTRADO',
      version: 0,
      creadoEn: HOY,
      creadoPorId: directora.id,
    });
    // La rendición toma su versión siguiente: una anulación pedida antes pide recargar.
    expect((await leerRendicion(rendicion)).version).toBe(1);
    const eventos = await eventosDe('AGREGAR_GASTO');
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({
      usuarioId: directora.id,
      entidadTipo: 'Gasto',
      entidadId: guardado.id,
      entidadFolio: 'REN-2026-000001',
      descripcion: 'Agregó un gasto de $18.990 a la rendición REN-2026-000001',
      datosDespues: {
        estado: 'Registrado',
        fechaDeUtilizacion: '09-12-2026',
        descripcion: 'Colaciones para la salida al parque',
        categoria: 'Alimentación',
        monto: '$18.990',
        tipoDeDocumento: 'Boleta',
        numeroDeDocumento: '004512',
      },
    });

    // El número de documento es opcional.
    const sinNumero = datos(
      await acciones.agregarGasto(
        gastoDe(rendicion, { tipoDocumento: 'COMPROBANTE', numeroDocumento: '' }),
      ),
    );
    expect(await leerGasto(sinNumero)).toMatchObject({
      tipoDocumento: 'COMPROBANTE',
      numeroDocumento: null,
    });
  });

  test('E.3 RN-36 no se acepta una fecha de utilización futura ni anterior a la entrega', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());

    expect(
      rechazo(await acciones.agregarGasto(gastoDe(rendicion, { fechaUtilizacion: '2026-12-11' }))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { fechaUtilizacion: ['La fecha de utilización no puede ser futura.'] },
    });
    expect(
      rechazo(await acciones.agregarGasto(gastoDe(rendicion, { fechaUtilizacion: '2026-12-07' }))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        fechaUtilizacion: [
          'La fecha de utilización no puede ser anterior a la entrega de la tarjeta, el 08-12-2026.',
        ],
      },
    });
    expect(
      rechazo(await acciones.agregarGasto(gastoDe(rendicion, { fechaUtilizacion: '10-12-2026' }))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { fechaUtilizacion: ['Ingrese una fecha válida.'] },
    });
    expect(await db.gasto.count()).toBe(0);

    // El día de la entrega y hoy se aceptan.
    datos(await acciones.agregarGasto(gastoDe(rendicion, { fechaUtilizacion: '2026-12-08' })));
    datos(await acciones.agregarGasto(gastoDe(rendicion, { fechaUtilizacion: '2026-12-10' })));

    // «Hoy» es el día de Chile: a las 23:30 del 10-12 en Chile, en UTC ya es el 11-12.
    vi.setSystemTime(new Date('2026-12-11T02:30:00.000Z'));
    expect(
      rechazo(await acciones.agregarGasto(gastoDe(rendicion, { fechaUtilizacion: '2026-12-11' }))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { fechaUtilizacion: ['La fecha de utilización no puede ser futura.'] },
    });
    expect(await db.gasto.count()).toBe(2);
  });

  test('E.3 RN-36 no se acepta una fecha de utilización posterior al vencimiento de la tarjeta', async () => {
    const { tarjeta } = await entregada('GC-0001', { fechaVencimiento: '2026-12-09' });
    vi.setSystemTime(HOY);
    const acciones = accionesComo(directoraQueRinde());
    const rendicion = datos(await acciones.crearRendicion({ tarjetaId: tarjeta.id }));

    expect(
      rechazo(await acciones.agregarGasto(gastoDe(rendicion, { fechaUtilizacion: '2026-12-10' }))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        fechaUtilizacion: [
          'La fecha de utilización no puede ser posterior al vencimiento de la tarjeta, el 09-12-2026.',
        ],
      },
    });
    datos(await acciones.agregarGasto(gastoDe(rendicion, { fechaUtilizacion: '2026-12-09' })));
    expect(await db.gasto.count()).toBe(1);
  });

  test('E.2 la descripción del gasto es obligatoria, de 3 a 500 caracteres', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());

    for (const descripcion of ['', '   ', ' ab ', 'x'.repeat(501)]) {
      const error = rechazo(await acciones.agregarGasto(gastoDe(rendicion, { descripcion })));
      expect(error.tipo).toBe('VALIDACION');
      expect(error.campos?.descripcion).toHaveLength(1);
    }
    expect(
      rechazo(await acciones.agregarGasto(gastoDe(rendicion, { descripcion: '' }))),
    ).toMatchObject({ campos: { descripcion: ['Ingrese la descripción del gasto.'] } });
    expect(
      rechazo(await acciones.agregarGasto(gastoDe(rendicion, { descripcion: ' ab ' }))),
    ).toMatchObject({
      campos: { descripcion: ['La descripción debe tener al menos 3 caracteres.'] },
    });
    expect(await db.gasto.count()).toBe(0);
    datos(await acciones.agregarGasto(gastoDe(rendicion, { descripcion: 'Pan' })));
  });

  test('E.1 el gasto exige categoría activa, monto en pesos mayor que cero y tipo de documento', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());

    expect(
      rechazo(
        await acciones.agregarGasto(
          gastoDe(rendicion, { categoriaId: '', monto: '0', tipoDocumento: 'RECIBO' }),
        ),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        categoriaId: ['Elija la categoría.'],
        monto: ['El monto debe ser mayor que cero.'],
        tipoDocumento: ['Elija el tipo de documento.'],
      },
    });
    expect(
      rechazo(await acciones.agregarGasto(gastoDe(rendicion, { monto: '1.500,50' }))),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { monto: [expect.any(String) as string] } });

    // Una categoría desactivada ya no se acepta en un gasto nuevo.
    const calzado = await valor('CATEGORIA_GASTO', 'CALZADO');
    await db.itemCatalogo.update({ where: { id: calzado }, data: { activo: false } });
    expect(
      rechazo(await acciones.agregarGasto(gastoDe(rendicion, { categoriaId: calzado }))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { categoriaId: ['«Calzado» está desactivado. Elija otro.'] },
    });
    expect(await db.gasto.count()).toBe(0);
  });

  test('E.1 RN-40 edita un gasto del borrador y deja en la bitácora solo lo que cambió', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const gasto = datos(await acciones.agregarGasto(gastoDe(rendicion)));

    expect(rechazo(await acciones.editarGasto(edicionDe(gasto, 0)))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'No hay cambios que guardar.',
    });

    datos(
      await acciones.editarGasto(
        edicionDe(gasto, 0, { monto: '12.500', categoriaId: vestuario, numeroDocumento: '' }),
      ),
    );
    expect(await leerGasto(gasto)).toMatchObject({
      monto: 12_500,
      categoriaId: vestuario,
      numeroDocumento: null,
      estado: 'REGISTRADO',
      version: 1,
    });
    expect((await leerRendicion(rendicion)).version).toBe(2);
    const [evento] = await eventosDe('EDITAR_GASTO');
    expect(evento).toMatchObject({
      usuarioId: directora.id,
      entidadTipo: 'Gasto',
      entidadId: gasto.id,
      entidadFolio: 'REN-2026-000001',
      descripcion: 'Editó un gasto de la rendición REN-2026-000001',
    });
    expect(evento?.datosAntes).toEqual({
      categoria: 'Alimentación',
      monto: '$18.990',
      numeroDeDocumento: '004512',
    });
    expect(evento?.datosDespues).toEqual({
      categoria: 'Vestuario',
      monto: '$12.500',
      numeroDeDocumento: null,
    });

    // La fecha editada sigue RN-36.
    expect(
      rechazo(await acciones.editarGasto(edicionDe(gasto, 1, { fechaUtilizacion: '2026-12-07' }))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        fechaUtilizacion: [
          'La fecha de utilización no puede ser anterior a la entrega de la tarjeta, el 08-12-2026.',
        ],
      },
    });
  });

  test('E.1 RN-40 un gasto conserva su categoría desactivada al editarlo', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const gasto = datos(await acciones.agregarGasto(gastoDe(rendicion)));
    await db.itemCatalogo.update({ where: { id: alimentacion }, data: { activo: false } });

    datos(await acciones.editarGasto(edicionDe(gasto, 0, { monto: '20.000' })));
    expect(await leerGasto(gasto)).toMatchObject({ categoriaId: alimentacion, monto: 20_000 });
  });

  test('E.1 RN-40 quitar un gasto lo anula con su motivo, queda en la rendición y deja de sumar', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const primero = datos(await acciones.agregarGasto(gastoDe(rendicion)));
    datos(await acciones.agregarGasto(gastoDe(rendicion, { monto: '12.500' })));
    vi.setSystemTime(new Date(HOY.getTime() + 60_000));

    expect(
      rechazo(await acciones.quitarGasto({ gastoId: primero.id, version: 0, motivo: 'Repetido' })),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { motivo: [expect.any(String) as string] } });
    datos(
      await acciones.quitarGasto({
        gastoId: primero.id,
        version: 0,
        motivo: 'Se registró dos veces la misma boleta.',
      }),
    );

    expect(await leerGasto(primero)).toMatchObject({
      estado: 'ANULADO',
      motivoAnulacion: 'Se registró dos veces la misma boleta.',
      anuladoEn: new Date(HOY.getTime() + 60_000),
      anuladoPorId: directora.id,
      version: 1,
    });
    const [evento] = await eventosDe('QUITAR_GASTO');
    expect(evento).toMatchObject({
      entidadTipo: 'Gasto',
      entidadId: primero.id,
      descripcion: 'Quitó un gasto de $18.990 de la rendición REN-2026-000001',
      datosAntes: { estado: 'Registrado' },
      datosDespues: { estado: 'Anulado', motivo: 'Se registró dos veces la misma boleta.' },
    });

    // Sigue en la lista de la rendición, pero no suma.
    const detalle = await obtenerDetalleDeRendicion(directoraQueRinde(), rendicion.id, gastos());
    expect(detalle).toMatchObject({ totalDeGastos: 12_500, cantidadDeGastos: 1 });
    expect(detalle?.gastos.total).toBe(2);
    expect(detalle?.gastos.filas.find((fila) => fila.id === primero.id)).toMatchObject({
      registrado: false,
      estado: { etiqueta: 'Anulado' },
      anulacion: { motivo: 'Se registró dos veces la misma boleta.', conLaRendicion: false },
    });

    // Un gasto quitado ya no se edita ni se vuelve a quitar.
    expect(
      rechazo(await acciones.editarGasto(edicionDe(primero, 1, { monto: '1.000' }))),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El gasto está «Anulado»: ya no se puede cambiar.',
    });
  });

  test('E.1 solo quien rinde registra, edita y quita los gastos de su rendición', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const gasto = datos(await accionesComo(directoraQueRinde()).agregarGasto(gastoDe(rendicion)));
    const otra = accionesComo(educadoraDeLaResidencia());
    const SOLO_QUIEN_RINDE = {
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La rendición REN-2026-000001 es de Directora de la residencia: solo esa persona registra sus gastos.',
    };

    expect(rechazo(await otra.agregarGasto(gastoDe(rendicion)))).toMatchObject(SOLO_QUIEN_RINDE);
    expect(rechazo(await otra.editarGasto(edicionDe(gasto, 0, { monto: '1.000' })))).toMatchObject(
      SOLO_QUIEN_RINDE,
    );
    expect(
      rechazo(
        await otra.quitarGasto({ gastoId: gasto.id, version: 0, motivo: 'No corresponde a mí.' }),
      ),
    ).toMatchObject(SOLO_QUIEN_RINDE);
    expect(await leerGasto(gasto)).toMatchObject({ estado: 'REGISTRADO', version: 0 });
  });

  test('E.1 RN-40 con cambios simultáneos, el segundo pide recargar', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const gasto = datos(await acciones.agregarGasto(gastoDe(rendicion)));
    datos(await acciones.editarGasto(edicionDe(gasto, 0, { monto: '15.000' })));

    // El diálogo abierto antes del cambio todavía tiene la versión 0 del gasto.
    expect(
      rechazo(await acciones.editarGasto(edicionDe(gasto, 0, { monto: '16.000' }))),
    ).toMatchObject(CONFLICTO);
    expect(
      rechazo(
        await acciones.quitarGasto({
          gastoId: gasto.id,
          version: 0,
          motivo: 'Lo quito por error.',
        }),
      ),
    ).toMatchObject(CONFLICTO);
    // La anulación pedida antes de agregar y editar el gasto tiene la versión 0 de la rendición.
    expect(
      rechazo(
        await accionesComo(encargadoDelBiobio()).anularRendicion({
          rendicionId: rendicion.id,
          version: 0,
          motivo: 'La tarjeta se rendirá más adelante.',
        }),
      ),
    ).toMatchObject(CONFLICTO);
    expect(await leerGasto(gasto)).toMatchObject({ monto: 15_000, version: 1 });
    expect(await leerRendicion(rendicion)).toMatchObject({ estado: 'BORRADOR', version: 2 });
  });
});

describe('E.1 anular la rendición', () => {
  test('E.1 anular el borrador anula sus gastos registrados con el mismo motivo', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const primero = datos(await acciones.agregarGasto(gastoDe(rendicion)));
    const segundo = datos(await acciones.agregarGasto(gastoDe(rendicion, { monto: '12.500' })));
    datos(
      await acciones.quitarGasto({
        gastoId: segundo.id,
        version: 0,
        motivo: 'Se registró dos veces la misma boleta.',
      }),
    );
    const MOTIVO = 'La directora rendirá la tarjeta completa más adelante.';

    expect(
      datos(
        await accionesComo(encargadoDelBiobio()).anularRendicion({
          rendicionId: rendicion.id,
          version: 3,
          motivo: MOTIVO,
        }),
      ),
    ).toEqual({ id: rendicion.id, folio: 'REN-2026-000001', gastos: 1 });

    expect(await leerRendicion(rendicion)).toMatchObject({
      estado: 'ANULADA',
      motivoAnulacion: MOTIVO,
      anuladaEn: HOY,
      anuladaPorId: encargado.id,
      version: 4,
    });
    expect(await leerGasto(primero)).toMatchObject({
      estado: 'ANULADO',
      motivoAnulacion: MOTIVO,
      anuladoPorId: encargado.id,
    });
    // El gasto ya quitado conserva su propio motivo.
    expect(await leerGasto(segundo)).toMatchObject({
      motivoAnulacion: 'Se registró dos veces la misma boleta.',
      anuladoPorId: directora.id,
    });
    const eventos = await eventosDe('ANULAR');
    expect(eventos.map((evento) => [evento.entidadTipo, evento.descripcion])).toEqual([
      ['Rendicion', 'Anuló la rendición REN-2026-000001 de la tarjeta GC-0001, con 1 gasto'],
      ['Gasto', 'Anuló un gasto de $18.990 al anular la rendición REN-2026-000001'],
    ]);
    expect(eventos[0]).toMatchObject({
      datosAntes: { estado: 'Borrador' },
      datosDespues: { estado: 'Anulada', motivo: MOTIVO, gastos: '1 gasto' },
    });

    // El detalle distingue el gasto anulado con la rendición del que se había quitado antes.
    const detalle = await obtenerDetalleDeRendicion(encargadoDelBiobio(), rendicion.id, gastos());
    const anulacionDe = (gasto: { id: string }) =>
      detalle?.gastos.filas.find((fila) => fila.id === gasto.id)?.anulacion;
    expect(anulacionDe(primero)).toEqual({ motivo: MOTIVO, conLaRendicion: true });
    expect(anulacionDe(segundo)).toEqual({
      motivo: 'Se registró dos veces la misma boleta.',
      conLaRendicion: false,
    });
    expect(detalle).toMatchObject({
      anulacion: { motivo: MOTIVO, fecha: HOY, por: 'Encargado del Biobío' },
      totalDeGastos: 0,
      cantidadDeGastos: 0,
    });
  });

  test('E.1 RN-40 una rendición anulada no admite gastos, cambios ni otra anulación', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const gasto = datos(await acciones.agregarGasto(gastoDe(rendicion)));
    datos(
      await accionesComo(encargadoDelBiobio()).anularRendicion({
        rendicionId: rendicion.id,
        version: 1,
        motivo: 'La tarjeta se rendirá más adelante.',
      }),
    );
    const SOLO_EN_BORRADOR = {
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La rendición REN-2026-000001 está «Anulada»: sus gastos se agregan, se editan y se quitan solo en borrador.',
    };

    expect(rechazo(await acciones.agregarGasto(gastoDe(rendicion)))).toMatchObject(
      SOLO_EN_BORRADOR,
    );
    expect(
      rechazo(await acciones.editarGasto(edicionDe(gasto, 1, { monto: '1.000' }))),
    ).toMatchObject(SOLO_EN_BORRADOR);
    expect(
      rechazo(
        await acciones.quitarGasto({ gastoId: gasto.id, version: 1, motivo: 'Ya no corresponde.' }),
      ),
    ).toMatchObject(SOLO_EN_BORRADOR);
    expect(
      rechazo(
        await accionesComo(encargadoDelBiobio()).anularRendicion({
          rendicionId: rendicion.id,
          version: 2,
          motivo: 'La anulo de nuevo por error.',
        }),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La rendición REN-2026-000001 está «Anulada»: solo se anula un borrador.',
    });
  });
});

describe('E.1 permiso y alcance', () => {
  test('E.1 sin `rendiciones.crear` no se crea la rendición ni se registran, editan o quitan gastos', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    const gasto = datos(await accionesComo(directoraQueRinde()).agregarGasto(gastoDe(rendicion)));
    const soloVe = accionesComo(directoraQueRinde(['rendiciones.ver', 'rendiciones.anular']));

    expect(rechazo(await soloVe.crearRendicion({ tarjetaId: tarjeta.id }))).toMatchObject(
      SIN_PERMISO,
    );
    expect(rechazo(await soloVe.agregarGasto(gastoDe(rendicion)))).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(await soloVe.editarGasto(edicionDe(gasto, 0, { monto: '1.000' }))),
    ).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(
        await soloVe.quitarGasto({
          gastoId: gasto.id,
          version: 0,
          motivo: 'Sin permiso para esto.',
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(await db.gasto.count()).toBe(1);
    expect(await leerGasto(gasto)).toMatchObject({ estado: 'REGISTRADO', version: 0 });
  });

  test('E.1 sin `rendiciones.anular` no se anula la rendición', async () => {
    const { rendicion } = await rendicionEnBorrador();

    expect(
      rechazo(
        await accionesComo(directoraQueRinde()).anularRendicion({
          rendicionId: rendicion.id,
          version: 0,
          motivo: 'La tarjeta se rendirá más adelante.',
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect((await leerRendicion(rendicion)).estado).toBe('BORRADOR');
  });

  test('E.1 fuera del alcance, la tarjeta, la rendición y sus gastos no se encuentran', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    const gasto = datos(await accionesComo(directoraQueRinde()).agregarGasto(gastoDe(rendicion)));
    const ajena = accionesComo(deNuble());

    expect(rechazo(await ajena.crearRendicion({ tarjetaId: tarjeta.id }))).toMatchObject(
      NO_ENCONTRADO,
    );
    expect(rechazo(await ajena.agregarGasto(gastoDe(rendicion)))).toMatchObject(NO_ENCONTRADO);
    expect(rechazo(await ajena.editarGasto(edicionDe(gasto, 0, { monto: '1.000' })))).toMatchObject(
      NO_ENCONTRADO,
    );
    expect(
      rechazo(
        await ajena.quitarGasto({ gastoId: gasto.id, version: 0, motivo: 'Fuera de mi alcance.' }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(
        await ajena.anularRendicion({
          rendicionId: rendicion.id,
          version: 1,
          motivo: 'Fuera de mi alcance.',
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(await leerRendicion(rendicion)).toMatchObject({ estado: 'BORRADOR', version: 1 });
    expect(await leerGasto(gasto)).toMatchObject({ estado: 'REGISTRADO', version: 0 });

    // Las consultas tampoco la muestran.
    expect(await listarRendiciones(deNuble(), rendiciones())).toEqual({ filas: [], total: 0 });
    expect(await obtenerDetalleDeRendicion(deNuble(), rendicion.id, gastos())).toBeNull();
    expect(await historialDeRendicion(deNuble(), rendicion.id, historial())).toBeNull();
    expect(await tarjetasParaRendir(deNuble(), paraRendir())).toEqual({ filas: [], total: 0 });
  });

  test('E.1 las consultas de la rendición exigen su permiso', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const sinPermiso = contexto(directora, ['tarjetas.ver'], DE_LA_RESIDENCIA);

    await expect(listarRendiciones(sinPermiso, rendiciones())).rejects.toThrow(ErrorSinPermiso);
    await expect(obtenerDetalleDeRendicion(sinPermiso, rendicion.id, gastos())).rejects.toThrow(
      ErrorSinPermiso,
    );
    await expect(
      tarjetasParaRendir(directoraQueRinde(['rendiciones.ver']), paraRendir()),
    ).rejects.toThrow(ErrorSinPermiso);
  });
});

describe('E.1 RN-06 RN-33 anulaciones de la tarjeta y de la asignación', () => {
  test('D.1 RN-33 no se anula una asignación con gastos; un borrador sin gastos se anula con ella', async () => {
    const { rendicion, asignacion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const gasto = datos(await acciones.agregarGasto(gastoDe(rendicion)));
    const motivoId = await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION');
    const anular = async () =>
      accionesComo(encargadoDelBiobio()).anularAsignacion({
        asignacionId: asignacion.id,
        version: 1,
        motivoId,
        detalle: '',
      });

    expect(rechazo(await anular())).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La tarjeta GC-0001 tiene gastos en la rendición REN-2026-000001: no se puede anular la asignación.',
    });
    expect((await db.asignacion.findUniqueOrThrow({ where: { id: asignacion.id } })).estado).toBe(
      'ENTREGADA',
    );

    // Quitado el gasto, la asignación se anula, y el borrador con ella.
    datos(
      await acciones.quitarGasto({
        gastoId: gasto.id,
        version: 0,
        motivo: 'Se cargó a la tarjeta equivocada.',
      }),
    );
    datos(await anular());
    expect(await leerRendicion(rendicion)).toMatchObject({
      estado: 'ANULADA',
      motivoAnulacion: 'Se anuló la asignación ASG-2026-000001.',
      anuladaPorId: encargado.id,
    });
    const eventos = await eventosDe('ANULAR', 'asignaciones');
    expect(eventos.find((evento) => evento.entidadTipo === 'Rendicion')).toMatchObject({
      entidadId: rendicion.id,
      descripcion:
        'Anuló la rendición REN-2026-000001 de la tarjeta GC-0001, en borrador y sin gastos, al anular la asignación',
      datosAntes: { estado: 'Borrador' },
      datosDespues: { estado: 'Anulada', motivo: 'Se anuló la asignación ASG-2026-000001.' },
    });
  });

  test('C.8 RN-06 no se anula una tarjeta con gastos; un borrador sin gastos se anula con ella', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const gasto = datos(await acciones.agregarGasto(gastoDe(rendicion)));
    datos(
      await accionesComo(gestor()).bloquear({
        tarjetaId: tarjeta.id,
        version: (await leerTarjeta(tarjeta)).version,
        motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
        detalle: '',
        subestadoId: '',
      }),
    );
    const motivoId = await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO');
    const anular = async () =>
      accionesComo(gestor()).anularTarjeta({
        tarjetaId: tarjeta.id,
        version: (await leerTarjeta(tarjeta)).version,
        motivoId,
        detalle: '',
        subestadoId: '',
      });

    expect(rechazo(await anular())).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La tarjeta GC-0001 tiene gastos en la rendición REN-2026-000001: no se puede anular la tarjeta.',
    });
    expect((await leerTarjeta(tarjeta)).estado).toBe('BLOQUEADA');

    datos(
      await acciones.quitarGasto({
        gastoId: gasto.id,
        version: 0,
        motivo: 'Se cargó a la tarjeta equivocada.',
      }),
    );
    datos(await anular());
    expect((await leerTarjeta(tarjeta)).estado).toBe('ANULADA');
    expect(await leerRendicion(rendicion)).toMatchObject({
      estado: 'ANULADA',
      motivoAnulacion: 'Se anuló la tarjeta GC-0001.',
      anuladaPorId: gestion.id,
    });
  });
});

describe('E.1 consultas de la rendición', () => {
  test('E.1 el listado muestra las rendiciones del alcance con su total declarado, con búsqueda, filtros y orden', async () => {
    const { rendicion } = await rendicionEnBorrador('GC-0001');
    const acciones = accionesComo(directoraQueRinde());
    datos(await acciones.agregarGasto(gastoDe(rendicion)));
    const quitado = datos(await acciones.agregarGasto(gastoDe(rendicion, { monto: '5.000' })));
    datos(
      await acciones.quitarGasto({
        gastoId: quitado.id,
        version: 0,
        motivo: 'Se registró dos veces la misma boleta.',
      }),
    );
    vi.setSystemTime(T0);
    const { tarjeta: segunda } = await entregada('GC-0002');
    vi.setSystemTime(new Date(HOY.getTime() + 60_000));
    const otra = datos(await acciones.crearRendicion({ tarjetaId: segunda.id }));
    datos(
      await accionesComo(encargadoDelBiobio()).anularRendicion({
        rendicionId: otra.id,
        version: 0,
        motivo: 'Se creó por error, sin gastos.',
      }),
    );

    const { filas, total } = await listarRendiciones(encargadoDelBiobio(), rendiciones());
    expect(total).toBe(2);
    expect(filas).toEqual([
      {
        id: otra.id,
        folio: 'REN-2026-000002',
        tarjeta: 'GC-0002',
        responsable: 'Directora de la residencia',
        unidad: RESIDENCIA,
        estado: { etiqueta: 'Anulada', tono: 'neutro' },
        totalDeclarado: 0,
        creadoEn: new Date(HOY.getTime() + 60_000),
        // Sin enviar: la fecha de envío y el nivel llegan con el envío (T4.4).
        enviadaEn: null,
        nivelActual: null,
      },
      {
        id: rendicion.id,
        folio: 'REN-2026-000001',
        tarjeta: 'GC-0001',
        responsable: 'Directora de la residencia',
        unidad: RESIDENCIA,
        estado: { etiqueta: 'Borrador', tono: 'neutro' },
        totalDeclarado: 18_990,
        creadoEn: HOY,
        enviadaEn: null,
        nivelActual: null,
      },
    ]);

    const folios = async (busqueda: ParametrosDeBusqueda, usuario = encargadoDelBiobio()) =>
      (await listarRendiciones(usuario, rendiciones(busqueda))).filas.map((fila) => fila.folio);
    expect(await folios({ q: 'ren-2026-000001' })).toEqual(['REN-2026-000001']);
    expect(await folios({ q: 'gc-0002' })).toEqual(['REN-2026-000002']);
    expect(await folios({ estado: 'BORRADOR' })).toEqual(['REN-2026-000001']);
    expect(await folios({ orden: 'creacion', dir: 'asc' })).toEqual([
      'REN-2026-000001',
      'REN-2026-000002',
    ]);
    expect(await folios({ responsable: 'YO' })).toEqual([]);
    expect(await folios({ responsable: 'YO' }, directoraQueRinde())).toEqual([
      'REN-2026-000002',
      'REN-2026-000001',
    ]);
  });

  test('E.1 RN-32 «Nueva rendición» ofrece las tarjetas entregadas a cargo del usuario, con su rendición abierta', async () => {
    const { tarjeta: conRendicion } = await entregada('GC-0001');
    const { tarjeta: sinRendicion } = await entregada('GC-0002');
    const sinEntrega = await registrar('GC-0003');
    await asignarALaResidencia([sinEntrega]);
    vi.setSystemTime(HOY);
    const rendicion = datos(
      await accionesComo(directoraQueRinde()).crearRendicion({ tarjetaId: conRendicion.id }),
    );

    const { filas, total } = await tarjetasParaRendir(directoraQueRinde(), paraRendir());
    expect(total).toBe(2);
    expect(filas.map((fila) => [fila.identificador, fila.abierta?.folio ?? null])).toEqual([
      ['GC-0001', 'REN-2026-000001'],
      ['GC-0002', null],
    ]);
    expect(filas[0]).toMatchObject({
      id: conRendicion.id,
      montoInicial: 50_000,
      estado: { etiqueta: 'Asignada' },
      fechaEntrega: dia('2026-12-08'),
      fechaLimiteRendicion: dia('2027-01-07'),
      abierta: { id: rendicion.id, folio: 'REN-2026-000001', estado: { etiqueta: 'Borrador' } },
    });
    expect(
      (await tarjetasParaRendir(directoraQueRinde(), paraRendir({ q: 'gc-0002' }))).filas.map(
        (fila) => fila.id,
      ),
    ).toEqual([sinRendicion.id]);
    // Otra persona de la residencia no tiene tarjetas a su cargo.
    expect(await tarjetasParaRendir(educadoraDeLaResidencia(), paraRendir())).toEqual({
      filas: [],
      total: 0,
    });
  });

  test('E.1 E.3 el detalle muestra la tarjeta, el total de gastos y lo que cada usuario puede hacer', async () => {
    const { tarjeta, asignacion, rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    datos(await acciones.agregarGasto(gastoDe(rendicion)));
    datos(
      await acciones.agregarGasto(
        gastoDe(rendicion, { fechaUtilizacion: '2026-12-10', monto: '12.500' }),
      ),
    );

    const deLaDirectora = await obtenerDetalleDeRendicion(
      directoraQueRinde(),
      rendicion.id,
      gastos(),
    );
    expect(deLaDirectora).toMatchObject({
      folio: 'REN-2026-000001',
      version: 2,
      estado: { etiqueta: 'Borrador' },
      borrador: true,
      tarjeta: { id: tarjeta.id, identificador: 'GC-0001', montoInicial: 50_000 },
      asignacion: { id: asignacion.id, folio: 'ASG-2026-000001' },
      responsable: 'Directora de la residencia',
      unidad: RESIDENCIA,
      anulacion: null,
      totalDeGastos: 31_490,
      cantidadDeGastos: 2,
      enlaces: { tarjeta: false, asignacion: false },
      puedeRegistrarGastos: true,
      puedeAnular: false,
      limitesDeLaFecha: { hoy: '2026-12-10', entrega: '2026-12-08', vencimiento: '2027-12-31' },
    });
    expect(deLaDirectora?.categorias.map((categoria) => categoria.etiqueta)).toEqual([
      'Alimentación',
      'Vestuario',
      'Calzado',
      'Aseo personal',
      'Otro',
    ]);
    expect(deLaDirectora?.gastos.filas.map((fila) => fila.monto)).toEqual([18_990, 12_500]);
    expect(
      (
        await obtenerDetalleDeRendicion(
          directoraQueRinde(),
          rendicion.id,
          gastos({ orden: 'monto', dir: 'asc' }),
        )
      )?.gastos.filas.map((fila) => fila.monto),
    ).toEqual([12_500, 18_990]);

    // El encargado la ve y la anula, pero no registra gastos.
    expect(
      await obtenerDetalleDeRendicion(encargadoDelBiobio(), rendicion.id, gastos()),
    ).toMatchObject({
      enlaces: { tarjeta: true, asignacion: true },
      puedeRegistrarGastos: false,
      puedeAnular: true,
      categorias: [],
      limitesDeLaFecha: null,
    });

    // Anulada, nadie la cambia.
    datos(
      await accionesComo(encargadoDelBiobio()).anularRendicion({
        rendicionId: rendicion.id,
        version: 2,
        motivo: 'La tarjeta se rendirá más adelante.',
      }),
    );
    expect(
      await obtenerDetalleDeRendicion(directoraQueRinde(), rendicion.id, gastos()),
    ).toMatchObject({
      estado: { etiqueta: 'Anulada' },
      borrador: false,
      anulacion: {
        motivo: 'La tarjeta se rendirá más adelante.',
        fecha: HOY,
        por: 'Encargado del Biobío',
      },
      totalDeGastos: 0,
      puedeRegistrarGastos: false,
      puedeAnular: false,
    });
    expect(
      await obtenerDetalleDeRendicion(directoraQueRinde(), 'no-es-un-id', gastos()),
    ).toBeNull();
  });

  test('B.4 E.1 el historial de la rendición muestra sus eventos y los de sus gastos', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const gasto = datos(await acciones.agregarGasto(gastoDe(rendicion)));
    datos(await acciones.editarGasto(edicionDe(gasto, 0, { monto: '20.000' })));

    const resultado = await historialDeRendicion(directoraQueRinde(), rendicion.id, historial());
    expect(resultado?.registro).toMatchObject({ id: rendicion.id, folio: 'REN-2026-000001' });
    expect(resultado?.total).toBe(3);
  });
});

describe('E.1 la base sostiene la rendición y sus gastos', () => {
  test('E.1 RN-47 la base admite una sola rendición abierta por tarjeta, y un gasto de la tarjeta de su rendición', async () => {
    const { tarjeta: otra } = await entregada('GC-0002');
    const { tarjeta, asignacion, rendicion } = await rendicionEnBorrador();
    const base = {
      tarjetaId: tarjeta.id,
      asignacionId: asignacion.id,
      unidadId: residencia.id,
      responsableId: directora.id,
    };

    await expect(db.rendicion.create({ data: base })).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      db.gasto.create({
        data: {
          rendicionId: rendicion.id,
          tarjetaId: otra.id,
          fechaUtilizacion: dia('2026-12-09'),
          descripcion: 'Gasto de otra tarjeta',
          categoriaId: alimentacion,
          monto: 1_000,
          tipoDocumento: 'BOLETA',
        },
      }),
      // La única llave foránea que no se cumple es la de la rendición con su tarjeta.
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  test('E.1 E.2 la base exige monto positivo, descripción, anulación completa y motivo de 10 a 500 caracteres', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    const gasto = {
      rendicionId: rendicion.id,
      tarjetaId: tarjeta.id,
      fechaUtilizacion: dia('2026-12-09'),
      descripcion: 'Colaciones',
      categoriaId: alimentacion,
      monto: 1_000,
      tipoDocumento: 'BOLETA' as const,
    };

    await expect(db.gasto.create({ data: { ...gasto, monto: 0 } })).rejects.toThrow(
      /gasto_monto_positivo/,
    );
    await expect(db.gasto.create({ data: { ...gasto, descripcion: '  ab  ' } })).rejects.toThrow(
      /gasto_descripcion_largo/,
    );
    await expect(db.gasto.create({ data: { ...gasto, numeroDocumento: '   ' } })).rejects.toThrow(
      /gasto_numero_documento_largo/,
    );
    await expect(db.gasto.create({ data: { ...gasto, estado: 'ANULADO' } })).rejects.toThrow(
      /gasto_anulacion/,
    );
    await expect(
      db.rendicion.update({ where: { id: rendicion.id }, data: { estado: 'ANULADA' } }),
    ).rejects.toThrow(/rendicion_anulacion/);
    await expect(
      db.rendicion.update({
        where: { id: rendicion.id },
        data: {
          estado: 'ANULADA',
          anuladaEn: HOY,
          anuladaPorId: encargado.id,
          motivoAnulacion: 'Corto',
        },
      }),
    ).rejects.toThrow(/rendicion_motivo_anulacion_largo/);
    expect(await db.gasto.count()).toBe(0);
  });

  test('E.1 la aplicación no cambia la tarjeta, la unidad ni el responsable de una rendición, ni la rendición de un gasto, ni los borra', async () => {
    const { tarjeta: otra } = await entregada('GC-0002');
    const { rendicion } = await rendicionEnBorrador();
    const gasto = datos(await accionesComo(directoraQueRinde()).agregarGasto(gastoDe(rendicion)));

    await expect(
      db.rendicion.update({ where: { id: rendicion.id }, data: { responsableId: educadora.id } }),
    ).rejects.toThrow(/permission denied for table rendicion/);
    await expect(
      db.rendicion.update({ where: { id: rendicion.id }, data: { unidadId: r08.id } }),
    ).rejects.toThrow(/permission denied for table rendicion/);
    await expect(
      db.gasto.update({ where: { id: gasto.id }, data: { tarjetaId: otra.id } }),
    ).rejects.toThrow(/permission denied for table gasto/);
    await expect(db.gasto.delete({ where: { id: gasto.id } })).rejects.toThrow(
      /permission denied for table gasto/,
    );
    await expect(db.rendicion.delete({ where: { id: rendicion.id } })).rejects.toThrow(
      /permission denied for table rendicion/,
    );
    expect(await db.gasto.count()).toBe(1);
  });
});
