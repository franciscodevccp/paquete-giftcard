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
  LISTADO_DE_ASIGNACIONES,
  listarAsignaciones,
  obtenerDetalleDeAsignacion,
} from '@/server/consultas/asignaciones';
import {
  LISTADO_DE_MOVIMIENTOS,
  lineaDeTrazabilidad,
  obtenerFichaDeTarjeta,
  obtenerResumenDeTarjeta,
} from '@/server/consultas/tarjetas';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { vencerTarjetas } from '@/server/servicios/estados-de-tarjeta';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Entrega y recepción (T3.3: D.3; RN-30, RN-31, RN-33, S-04 y supuestos de T3.3 en
 * docs/05-reglas-de-negocio.md): registrar la entrega de una asignación al responsable, confirmar su
 * recepción y lo que muestran después la asignación y la tarjeta, con el cliente de acciones y la
 * bitácora reales. El encargado del Biobío asigna tarjetas de la región a la residencia RF-041, con
 * la directora como responsable. El reloj queda fijo el 08-12-2026 a mediodía en Chile, y avanza un
 * minuto entre un cambio y el siguiente.
 */

const T0 = new Date('2026-12-08T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const NUBLE = ['/nac/r16/'];
const DE_LA_RESIDENCIA = ['/nac/r08/rf-041/'];
const DE_LA_RESIDENCIA_VECINA = ['/nac/r08/rf-042/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
const DEL_BIOBIO = 'R08 · Dirección Regional del Biobío';
const RESIDENCIA = 'RF-041 · Residencia Familiar RF-041';
/** Un día de calendario, como lo guarda la base: medianoche UTC. */
const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Asignacion = { id: string; folio: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };

let r08: Unidad;
let residencia: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let directora: Persona;
let educadora: Persona;
let vecina: Persona;
let encargadaDeNuble: Persona;
let centroDeLaResidencia: string;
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
  const r16 = await unidad('R16');
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  residencia = await crearResidencia('RF-041');
  const residenciaVecina = await crearResidencia('RF-042');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08);
  directora = await persona('Directora de la residencia', 'directora@ejemplo.cl', residencia);
  educadora = await persona('Educadora de la residencia', 'educadora@ejemplo.cl', residencia);
  vecina = await persona(
    'Directora de la residencia vecina',
    'vecina@ejemplo.cl',
    residenciaVecina,
  );
  encargadaDeNuble = await persona('Encargada de Ñuble', 'nuble@ejemplo.cl', r16);
  centroDeLaResidencia = await crearCentro('CR-041', 'Residencia Familiar RF-041', residencia);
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

async function persona(nombre: string, correo: string, unidadPrincipal?: Unidad): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({
    nombre,
    correo,
    clave: 'clave-de-prueba-larga',
    unidadPrincipalId: unidadPrincipal?.id,
  });
  return { id, nombre };
}

/** El instante `minutos` después de T0. */
function minuto(minutos: number): Date {
  return new Date(T0.getTime() + minutos * 60_000);
}

/** Adelanta el reloj: los movimientos y los eventos quedan en orden. */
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

/** Registra tarjetas y cambia su estado en todo el país. */
function gestor(): ContextoDeUsuario {
  return contexto(gestion, ['tarjetas.ver', 'tarjetas.crear', 'tarjetas.cambiar_estado']);
}

/** Asigna, entrega y anula asignaciones en el Biobío, como el rol «Encargado regional». */
function encargadoDelBiobio(
  permisos: readonly ClaveDePermiso[] = [
    'tarjetas.ver',
    'asignaciones.ver',
    'asignaciones.crear',
    'asignaciones.registrar_entrega',
    'asignaciones.anular',
  ],
): ContextoDeUsuario {
  return contexto(encargado, permisos, BIOBIO);
}

/** Recibe las tarjetas y confirma su recepción, como el rol «Responsable de rendición». */
function directoraDeLaResidencia(
  permisos: readonly ClaveDePermiso[] = [
    'tarjetas.ver',
    'asignaciones.ver',
    'asignaciones.confirmar_recepcion',
  ],
): ContextoDeUsuario {
  return contexto(directora, permisos, DE_LA_RESIDENCIA);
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
    registrarEntrega: definirAccion(accionesDeAsignaciones.registrarEntrega),
    confirmarRecepcion: definirAccion(accionesDeAsignaciones.confirmarRecepcion),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    bloquear: definirAccion(accionesDeTarjetas.bloquearTarjeta),
    desbloquear: definirAccion(accionesDeTarjetas.desbloquearTarjeta),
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

/**
 * Asigna las tarjetas al centro de la residencia RF-041, con la finalidad «Alimentación» y la
 * directora como responsable, salvo que se indique otra persona. La residencia pasa a custodiarlas.
 */
async function asignarALaResidencia(
  tarjetas: readonly Tarjeta[],
  responsable: Persona = directora,
): Promise<Asignacion> {
  const { id, folio } = datos(
    await accionesComo(encargadoDelBiobio()).asignar({
      tarjetas: tarjetas.map(({ id: tarjetaId }) => ({ tarjetaId, beneficiario: '' })),
      centroId: centroDeLaResidencia,
      responsableId: responsable.id,
      finalidadId: alimentacion,
      finalidadDetalle: '',
    }),
  );
  return { id, folio };
}

/** La entrega de hoy, del encargado a la responsable, sobre la versión recién asignada. */
function entrega(
  asignacion: { id: string },
  cambios: Partial<{ version: number; fechaEntrega: string; entregadoPorId: string }> = {},
) {
  return {
    asignacionId: asignacion.id,
    version: 0,
    fechaEntrega: '2026-12-08',
    entregadoPorId: encargado.id,
    ...cambios,
  };
}

async function bloquear(tarjeta: Tarjeta, version: number): Promise<void> {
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

async function desbloquear(tarjeta: Tarjeta, version: number): Promise<void> {
  datos(
    await accionesComo(gestor()).desbloquear({
      tarjetaId: tarjeta.id,
      version,
      detalle: 'Apareció en la oficina de la residencia.',
      subestadoId: '',
    }),
  );
}

async function anularTarjeta(tarjeta: Tarjeta, version: number): Promise<void> {
  datos(
    await accionesComo(gestor()).anularTarjeta({
      tarjetaId: tarjeta.id,
      version,
      motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
      detalle: '',
      subestadoId: '',
    }),
  );
}

function leer(tarjeta: Tarjeta) {
  return db.tarjeta.findUniqueOrThrow({
    where: { id: tarjeta.id },
    select: {
      estado: true,
      unidadCustodiaId: true,
      responsableCustodiaId: true,
      fechaEntrega: true,
      fechaLimiteRendicion: true,
      version: true,
    },
  });
}

function leerAsignacion(asignacion: Asignacion) {
  return db.asignacion.findUniqueOrThrow({ where: { id: asignacion.id } });
}

/** Movimientos de la tarjeta, del más antiguo al más reciente. */
function movimientosDe(tarjeta: Tarjeta) {
  return db.movimientoTarjeta.findMany({
    where: { tarjetaId: tarjeta.id },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
  });
}

/** Eventos de la bitácora con esa acción del módulo, en su orden. */
function eventosDe(accion: string, modulo = 'asignaciones') {
  return db.eventoAuditoria.findMany({
    where: { modulo, accion, resultado: 'OK' },
    orderBy: { id: 'asc' },
  });
}

const asignaciones = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_ASIGNACIONES);
const movimientos = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_MOVIMIENTOS);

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

describe('D.3 registrar la entrega', () => {
  test('D.3 RN-30 S-04 registrar la entrega deja las tarjetas a cargo del responsable, con la fecha de entrega y el plazo de rendición, su movimiento y sus eventos', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const asignacion = await asignarALaResidencia([primera, segunda]);
    avanzar(1);

    const resultado = datos(
      await accionesComo(encargadoDelBiobio()).registrarEntrega(entrega(asignacion)),
    );

    // El plazo de rendición inicial es de 30 días corridos desde la entrega (S-04).
    expect(resultado).toEqual({
      id: asignacion.id,
      folio: 'ASG-2026-000001',
      tarjetas: 2,
      fechaLimiteRendicion: '2027-01-07',
    });
    expect(await leerAsignacion(asignacion)).toMatchObject({
      estado: 'ENTREGADA',
      fechaEntrega: dia('2026-12-08'),
      entregadoPorId: encargado.id,
      recibidoPorId: directora.id,
      fechaLimiteRendicion: dia('2027-01-07'),
      recepcionConfirmadaEn: null,
      version: 1,
    });
    // Cada tarjeta sigue Asignada en la residencia y queda a cargo de la directora.
    for (const tarjeta of [primera, segunda]) {
      expect(await leer(tarjeta)).toEqual({
        estado: 'ASIGNADA',
        unidadCustodiaId: residencia.id,
        responsableCustodiaId: directora.id,
        fechaEntrega: dia('2026-12-08'),
        fechaLimiteRendicion: dia('2027-01-07'),
        version: 2,
      });
    }
    // Su movimiento «Entrega»: la tarjeta pasa del encargado a la directora, sin cambiar de unidad.
    const historial = await movimientosDe(primera);
    expect(historial.map(({ tipo }) => tipo)).toEqual(['REGISTRO', 'ASIGNACION', 'ENTREGA']);
    expect(historial.at(-1)).toMatchObject({
      estadoAnterior: 'ASIGNADA',
      estadoNuevo: 'ASIGNADA',
      monto: 50_000,
      unidadOrigenId: residencia.id,
      unidadDestinoId: residencia.id,
      responsableOrigenId: encargado.id,
      responsableDestinoId: directora.id,
      referenciaTipo: 'Asignacion',
      referenciaId: asignacion.id,
      usuarioId: encargado.id,
      fecha: minuto(1),
    });

    // La asignación y cada tarjeta dejan su evento en la bitácora.
    const eventos = await eventosDe('REGISTRAR_ENTREGA');
    expect(eventos).toHaveLength(3);
    expect(eventos[0]).toMatchObject({
      usuarioId: encargado.id,
      entidadTipo: 'Asignacion',
      entidadId: asignacion.id,
      entidadFolio: 'ASG-2026-000001',
      descripcion:
        'Registró la entrega de la asignación ASG-2026-000001: Encargado del Biobío entregó 2 tarjetas a Directora de la residencia el 08-12-2026',
      datosAntes: { estado: 'Emitida' },
      datosDespues: {
        estado: 'Entregada',
        fechaDeEntrega: '08-12-2026',
        entregadoPor: 'Encargado del Biobío',
        recibidoPor: 'Directora de la residencia',
        plazoDeRendicion: '07-01-2027',
      },
    });
    expect(eventos[1]).toMatchObject({
      entidadTipo: 'Tarjeta',
      entidadId: primera.id,
      entidadFolio: 'GC-0001',
      descripcion:
        'Registró la entrega de la tarjeta GC-0001 a Directora de la residencia, con la asignación ASG-2026-000001',
      datosDespues: {
        aCargoDe: 'Directora de la residencia',
        fechaDeEntrega: '08-12-2026',
        plazoDeRendicion: '07-01-2027',
      },
    });
  });

  test('D.3 la fecha de entrega es un día de Chile entre el de la asignación y hoy, y se puede registrar después', async () => {
    // A las 23:30 del 08-12-2026 en Chile: en UTC ya es el 09-12.
    vi.setSystemTime(new Date('2026-12-09T02:30:00.000Z'));
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignarALaResidencia([tarjeta]);
    const acciones = accionesComo(encargadoDelBiobio());

    expect(
      rechazo(await acciones.registrarEntrega(entrega(asignacion, { fechaEntrega: '2026-12-09' }))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { fechaEntrega: ['La fecha de entrega no puede ser posterior a hoy.'] },
    });
    expect(
      rechazo(await acciones.registrarEntrega(entrega(asignacion, { fechaEntrega: '2026-12-07' }))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        fechaEntrega: [
          'La fecha de entrega no puede ser anterior a la de la asignación, el 08-12-2026.',
        ],
      },
    });
    expect((await leerAsignacion(asignacion)).estado).toBe('EMITIDA');

    // Tres días después se anota la entrega hecha el día de la asignación: el plazo corre desde ella.
    vi.setSystemTime(new Date('2026-12-11T15:00:00.000Z'));
    expect(
      datos(await acciones.registrarEntrega(entrega(asignacion, { fechaEntrega: '2026-12-08' }))),
    ).toMatchObject({ fechaLimiteRendicion: '2027-01-07' });
    expect(await leer(tarjeta)).toMatchObject({
      fechaEntrega: dia('2026-12-08'),
      fechaLimiteRendicion: dia('2027-01-07'),
    });
  });

  test('D.3 RN-30 quien entrega es una persona activa del alcance, distinta de quien recibe, de la unidad que custodia las tarjetas o de una superior', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignarALaResidencia([tarjeta]);
    const acciones = accionesComo(encargadoDelBiobio());
    const errorAlEntregar = async (quien: { id: string }) =>
      rechazo(await acciones.registrarEntrega(entrega(asignacion, { entregadoPorId: quien.id })))
        .campos?.entregadoPorId;

    expect(await errorAlEntregar(directora)).toEqual([
      'Quien entrega debe ser una persona distinta de quien recibe.',
    ]);
    // Fuera del alcance de quien registra, o inexistente: no está en la lista.
    expect(await errorAlEntregar(encargadaDeNuble)).toEqual(['Elija de la lista a quién entrega.']);
    expect(await errorAlEntregar({ id: randomUUID() })).toEqual([
      'Elija de la lista a quién entrega.',
    ]);
    // De otra residencia del Biobío: no custodia las tarjetas ni es superior a la que las custodia.
    expect(await errorAlEntregar(vecina)).toEqual([
      `Quien entrega debe pertenecer a la unidad que custodia las tarjetas (${RESIDENCIA}) o a una unidad superior.`,
    ]);
    await db.user.update({ where: { id: educadora.id }, data: { estado: 'INACTIVO' } });
    expect(await errorAlEntregar(educadora)).toEqual([
      'Educadora de la residencia no tiene la cuenta activa. Elija a otra persona.',
    ]);
    expect((await leerAsignacion(asignacion)).estado).toBe('EMITIDA');

    // Una persona de la unidad que custodia las tarjetas, activa, entrega a la directora.
    await db.user.update({ where: { id: educadora.id }, data: { estado: 'ACTIVO' } });
    datos(await acciones.registrarEntrega(entrega(asignacion, { entregadoPorId: educadora.id })));
    expect(await leerAsignacion(asignacion)).toMatchObject({
      estado: 'ENTREGADA',
      entregadoPorId: educadora.id,
      recibidoPorId: directora.id,
    });
  });

  test('D.3 RN-31 quien recibe es el responsable de la asignación, que debe tener la cuenta activa', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignarALaResidencia([tarjeta]);
    await db.user.update({ where: { id: directora.id }, data: { estado: 'BLOQUEADO' } });

    expect(
      rechazo(await accionesComo(encargadoDelBiobio()).registrarEntrega(entrega(asignacion))),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'Directora de la residencia, responsable de la asignación, no tiene la cuenta activa y no puede recibir las tarjetas. Anule la asignación y asígnelas a otra persona.',
    });
    expect(await leer(tarjeta)).toMatchObject({ responsableCustodiaId: null, version: 1 });
  });

  test('D.3 la entrega se registra una vez, en una asignación Emitida cuyas tarjetas siguen Asignadas', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const asignacion = await asignarALaResidencia([primera, segunda]);
    const acciones = accionesComo(encargadoDelBiobio());

    // Una tarjeta Bloqueada se desbloquea antes de entregarla.
    await bloquear(segunda, 1);
    expect(rechazo(await acciones.registrarEntrega(entrega(asignacion)))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta GC-0002 está «Bloqueada»: desbloquéela antes de registrar la entrega.',
    });
    expect(await leer(primera)).toMatchObject({ responsableCustodiaId: null, version: 1 });
    await desbloquear(segunda, 2);
    datos(await acciones.registrarEntrega(entrega(asignacion)));

    // Ya entregada, no se vuelve a entregar.
    expect(
      rechazo(await acciones.registrarEntrega(entrega(asignacion, { version: 1 }))),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La asignación está «Entregada»: la entrega se registra solo en una asignación «Emitida».',
    });

    // Una tarjeta Vencida no se entrega: vence hoy, se asigna y la tarea diaria la vence mañana.
    const venceHoy = await registrar('GC-0003', { fechaVencimiento: '2026-12-08' });
    const otra = await asignarALaResidencia([venceHoy]);
    vi.setSystemTime(new Date('2026-12-09T15:00:00.000Z'));
    await db.$transaction((tx) => vencerTarjetas(tx, new Date()));
    expect(
      rechazo(await acciones.registrarEntrega(entrega(otra, { fechaEntrega: '2026-12-09' }))),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La tarjeta GC-0003 está «Vencida»: no se puede entregar. Anule la asignación y asigne de nuevo las demás tarjetas.',
    });

    // Una asignación anulada tampoco se entrega.
    const cuarta = await registrar('GC-0004');
    const anulada = await asignarALaResidencia([cuarta]);
    datos(
      await acciones.anularAsignacion({
        asignacionId: anulada.id,
        version: 0,
        motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
        detalle: '',
      }),
    );
    expect(
      rechazo(
        await acciones.registrarEntrega(
          entrega(anulada, { version: 1, fechaEntrega: '2026-12-09' }),
        ),
      ),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La asignación está «Anulada»: la entrega se registra solo en una asignación «Emitida».',
    });
  });

  test('D.3 sin el permiso para entregar responde «sin permiso», y fuera del alcance de la unidad de destino la asignación no existe', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignarALaResidencia([tarjeta]);

    const sinPermiso = accionesComo(
      encargadoDelBiobio(['tarjetas.ver', 'asignaciones.ver', 'asignaciones.crear']),
    );
    expect(rechazo(await sinPermiso.registrarEntrega(entrega(asignacion)))).toMatchObject(
      SIN_PERMISO,
    );
    // Con el permiso en Ñuble, la asignación de la residencia del Biobío no existe, como una que no
    // existe.
    const deNuble = accionesComo(
      contexto(encargadaDeNuble, ['asignaciones.ver', 'asignaciones.registrar_entrega'], NUBLE),
    );
    expect(
      rechazo(
        await deNuble.registrarEntrega(
          entrega(asignacion, { entregadoPorId: encargadaDeNuble.id }),
        ),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(rechazo(await deNuble.registrarEntrega(entrega({ id: randomUUID() })))).toMatchObject(
      NO_ENCONTRADO,
    );

    expect((await leerAsignacion(asignacion)).estado).toBe('EMITIDA');
    expect(await db.movimientoTarjeta.count({ where: { tipo: 'ENTREGA' } })).toBe(0);
  });

  test('D.3 si otra persona cambia la asignación o una de sus tarjetas mientras se registra la entrega, se rechaza completa y pide recargar', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const asignacion = await asignarALaResidencia([primera, segunda]);
    const acciones = accionesComo(encargadoDelBiobio());

    // Con una versión de la asignación que ya no es la vigente.
    expect(
      rechazo(await acciones.registrarEntrega(entrega(asignacion, { version: 3 }))),
    ).toMatchObject(CONFLICTO);

    // El bloqueo hace su cambio y espera antes de confirmar, con la fila de la tarjeta tomada.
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
    const bloqueo = accionesComo(gestor(), esperaAntesDeConfirmar).bloquear({
      tarjetaId: segunda.id,
      version: 1,
      motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
      detalle: '',
      subestadoId: '',
    });
    await esperarA(async () => (await leerBloqueos('tarjeta')) > 0);

    // La entrega leyó la versión anterior: espera la fila hasta que el bloqueo confirma.
    const intento = acciones.registrarEntrega(entrega(asignacion));
    await esperarA(async () => (await esperandoUnaFila()) > 0);
    confirmar();

    expect(datos(await bloqueo)).toMatchObject({ estado: 'BLOQUEADA', version: 2 });
    expect(rechazo(await intento)).toMatchObject(CONFLICTO);
    expect(await leerAsignacion(asignacion)).toMatchObject({ estado: 'EMITIDA', version: 0 });
    expect(await leer(primera)).toMatchObject({ responsableCustodiaId: null, version: 1 });
    expect(await db.movimientoTarjeta.count({ where: { tipo: 'ENTREGA' } })).toBe(0);
  });

  test('D.3 S-04 el plazo de rendición es el vigente al registrar la entrega: cambiarlo después no mueve las fechas ya calculadas', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const una = await asignarALaResidencia([primera]);
    const otra = await asignarALaResidencia([segunda]);
    const acciones = accionesComo(encargadoDelBiobio());

    expect(datos(await acciones.registrarEntrega(entrega(una)))).toMatchObject({
      fechaLimiteRendicion: '2027-01-07',
    });
    await db.parametro.update({ where: { clave: 'rendicion.plazo_dias' }, data: { valor: 15 } });
    expect(datos(await acciones.registrarEntrega(entrega(otra)))).toMatchObject({
      fechaLimiteRendicion: '2026-12-23',
    });

    expect((await leerAsignacion(una)).fechaLimiteRendicion).toEqual(dia('2027-01-07'));
    expect((await leer(primera)).fechaLimiteRendicion).toEqual(dia('2027-01-07'));
    expect((await leer(segunda)).fechaLimiteRendicion).toEqual(dia('2026-12-23'));
  });

  test('D.3 la base exige la entrega completa y según el estado de la asignación, con dos personas distintas y el plazo después de la entrega', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignarALaResidencia([tarjeta]);
    const dueno = clienteDueno();
    const entregada = {
      estado: 'ENTREGADA' as const,
      fechaEntrega: dia('2026-12-08'),
      entregadoPorId: encargado.id,
      recibidoPorId: directora.id,
      fechaLimiteRendicion: dia('2027-01-07'),
    };
    const cambiar = (data: Record<string, unknown>) =>
      dueno.asignacion.update({ where: { id: asignacion.id }, data });

    await expect(cambiar({ estado: 'ENTREGADA' })).rejects.toThrow(
      /asignacion_entrega_segun_estado/,
    );
    await expect(cambiar({ estado: 'ENTREGADA', fechaEntrega: dia('2026-12-08') })).rejects.toThrow(
      /asignacion_entrega_completa/,
    );
    await expect(cambiar({ ...entregada, entregadoPorId: directora.id })).rejects.toThrow(
      /asignacion_entrega_personas_distintas/,
    );
    await expect(cambiar({ ...entregada, fechaEntrega: dia('2026-12-07') })).rejects.toThrow(
      /asignacion_entrega_fechas/,
    );
    await expect(
      cambiar({ ...entregada, fechaLimiteRendicion: dia('2026-12-08') }),
    ).rejects.toThrow(/asignacion_entrega_fechas/);
    await expect(cambiar({ ...entregada, estado: 'RECIBIDA' })).rejects.toThrow(
      /asignacion_entrega_segun_estado/,
    );

    await expect(
      dueno.tarjeta.update({
        where: { id: tarjeta.id },
        data: { responsableCustodiaId: directora.id },
      }),
    ).rejects.toThrow(/tarjeta_entrega_completa/);
    await expect(
      dueno.tarjeta.update({
        where: { id: tarjeta.id },
        data: {
          responsableCustodiaId: directora.id,
          fechaEntrega: dia('2026-12-08'),
          fechaLimiteRendicion: dia('2026-12-08'),
        },
      }),
    ).rejects.toThrow(/tarjeta_plazo_de_rendicion/);

    // El movimiento «Entrega» lleva a quien entrega, distinto de quien recibe.
    await expect(
      dueno.movimientoTarjeta.create({
        data: {
          tarjetaId: tarjeta.id,
          tipo: 'ENTREGA',
          estadoAnterior: 'ASIGNADA',
          estadoNuevo: 'ASIGNADA',
          unidadOrigenId: residencia.id,
          unidadDestinoId: residencia.id,
          responsableDestinoId: directora.id,
          referenciaTipo: 'Asignacion',
          referenciaId: asignacion.id,
          fecha: T0,
        },
      }),
    ).rejects.toThrow(/movimiento_tarjeta_entrega/);
    expect(await leerAsignacion(asignacion)).toMatchObject({
      estado: 'EMITIDA',
      fechaEntrega: null,
    });
  });
});

describe('D.3 confirmar la recepción', () => {
  test('D.3 RN-31 confirmar la recepción la hace solo quien recibió, en una asignación Entregada, y deja su movimiento y sus eventos', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const asignacion = await asignarALaResidencia([primera, segunda]);
    const laDirectora = accionesComo(directoraDeLaResidencia());
    const recepcion = (version: number) => ({ asignacionId: asignacion.id, version });

    // Antes de la entrega no hay qué confirmar.
    expect(rechazo(await laDirectora.confirmarRecepcion(recepcion(0)))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La asignación está «Emitida»: la recepción se confirma solo en una asignación «Entregada».',
    });
    avanzar(1);
    datos(await accionesComo(encargadoDelBiobio()).registrarEntrega(entrega(asignacion)));

    // Otra persona no la confirma por quien recibió, aunque tenga el permiso.
    const otraPersona = accionesComo(
      contexto(encargado, ['asignaciones.ver', 'asignaciones.confirmar_recepcion'], BIOBIO),
    );
    expect(rechazo(await otraPersona.confirmarRecepcion(recepcion(1)))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'Solo Directora de la residencia, que recibió las tarjetas, puede confirmar su recepción.',
    });

    // Una tarjeta que se bloqueó después de la entrega no impide confirmar: ya se recibió.
    await bloquear(segunda, 2);
    avanzar(2);
    expect(datos(await laDirectora.confirmarRecepcion(recepcion(1)))).toEqual({
      id: asignacion.id,
      folio: 'ASG-2026-000001',
      tarjetas: 2,
    });
    expect(await leerAsignacion(asignacion)).toMatchObject({
      estado: 'RECIBIDA',
      recepcionConfirmadaEn: minuto(2),
      version: 2,
    });
    // Las tarjetas no cambian: cada una deja su movimiento «Recepción».
    expect(await leer(primera)).toMatchObject({
      estado: 'ASIGNADA',
      responsableCustodiaId: directora.id,
      version: 2,
    });
    expect(await leer(segunda)).toMatchObject({ estado: 'BLOQUEADA', version: 3 });
    expect((await movimientosDe(primera)).at(-1)).toMatchObject({
      tipo: 'RECEPCION',
      estadoAnterior: 'ASIGNADA',
      estadoNuevo: 'ASIGNADA',
      unidadOrigenId: residencia.id,
      unidadDestinoId: residencia.id,
      responsableOrigenId: null,
      responsableDestinoId: directora.id,
      referenciaTipo: 'Asignacion',
      referenciaId: asignacion.id,
      usuarioId: directora.id,
      fecha: minuto(2),
    });
    expect((await movimientosDe(segunda)).at(-1)).toMatchObject({
      tipo: 'RECEPCION',
      estadoAnterior: 'BLOQUEADA',
      estadoNuevo: 'BLOQUEADA',
    });

    const eventos = await eventosDe('CONFIRMAR_RECEPCION');
    expect(eventos).toHaveLength(3);
    expect(eventos[0]).toMatchObject({
      usuarioId: directora.id,
      entidadTipo: 'Asignacion',
      entidadId: asignacion.id,
      descripcion: 'Confirmó la recepción de la asignación ASG-2026-000001: 2 tarjetas',
      datosAntes: { estado: 'Entregada' },
      datosDespues: { estado: 'Recibida', recepcionConfirmada: minuto(2).toISOString() },
    });
    expect(eventos[1]).toMatchObject({
      entidadTipo: 'Tarjeta',
      entidadId: primera.id,
      descripcion: 'Confirmó la recepción de la tarjeta GC-0001, con la asignación ASG-2026-000001',
    });

    // Ya recibida, no se confirma otra vez.
    expect(rechazo(await laDirectora.confirmarRecepcion(recepcion(2)))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La asignación está «Recibida»: la recepción se confirma solo en una asignación «Entregada».',
    });
  });

  test('D.3 sin el permiso para confirmar la recepción responde «sin permiso», y fuera del alcance de la unidad de destino la asignación no existe', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignarALaResidencia([tarjeta]);
    datos(await accionesComo(encargadoDelBiobio()).registrarEntrega(entrega(asignacion)));
    const recepcion = { asignacionId: asignacion.id, version: 1 };

    const sinPermiso = accionesComo(directoraDeLaResidencia(['tarjetas.ver', 'asignaciones.ver']));
    expect(rechazo(await sinPermiso.confirmarRecepcion(recepcion))).toMatchObject(SIN_PERMISO);
    // Con el permiso solo en otra residencia, la asignación no existe para ella.
    const enOtraResidencia = accionesComo(
      contexto(
        directora,
        ['asignaciones.ver', 'asignaciones.confirmar_recepcion'],
        DE_LA_RESIDENCIA_VECINA,
      ),
    );
    expect(rechazo(await enOtraResidencia.confirmarRecepcion(recepcion))).toMatchObject(
      NO_ENCONTRADO,
    );
    expect(await leerAsignacion(asignacion)).toMatchObject({
      estado: 'ENTREGADA',
      recepcionConfirmadaEn: null,
    });
    expect(await db.movimientoTarjeta.count({ where: { tipo: 'RECEPCION' } })).toBe(0);
  });
});

describe('D.3 RN-33 la entrega al anular', () => {
  test('D.3 RN-33 anular una asignación entregada y recibida devuelve sus tarjetas a Disponible, sin persona a cargo, fecha de entrega ni plazo', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const asignacion = await asignarALaResidencia([primera, segunda]);
    avanzar(1);
    datos(await accionesComo(encargadoDelBiobio()).registrarEntrega(entrega(asignacion)));
    avanzar(2);
    datos(
      await accionesComo(directoraDeLaResidencia()).confirmarRecepcion({
        asignacionId: asignacion.id,
        version: 1,
      }),
    );
    avanzar(3);

    datos(
      await accionesComo(encargadoDelBiobio()).anularAsignacion({
        asignacionId: asignacion.id,
        version: 2,
        motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'CAMBIO_DE_RESPONSABLE'),
        detalle: '',
      }),
    );

    for (const tarjeta of [primera, segunda]) {
      expect(await leer(tarjeta)).toEqual({
        estado: 'DISPONIBLE',
        unidadCustodiaId: r08.id,
        responsableCustodiaId: null,
        fechaEntrega: null,
        fechaLimiteRendicion: null,
        version: 3,
      });
    }
    // La asignación conserva su entrega y su recepción.
    expect(await leerAsignacion(asignacion)).toMatchObject({
      estado: 'ANULADA',
      fechaEntrega: dia('2026-12-08'),
      entregadoPorId: encargado.id,
      recibidoPorId: directora.id,
      fechaLimiteRendicion: dia('2027-01-07'),
      recepcionConfirmadaEn: minuto(2),
      version: 3,
    });
    const eventoDeLaTarjeta = (await eventosDe('ANULAR')).find(
      (evento) => evento.entidadId === primera.id,
    );
    expect(eventoDeLaTarjeta).toMatchObject({
      datosAntes: {
        estado: 'Asignada',
        unidadCustodia: RESIDENCIA,
        aCargoDe: 'Directora de la residencia',
        fechaDeEntrega: '08-12-2026',
        plazoDeRendicion: '07-01-2027',
      },
      datosDespues: {
        estado: 'Disponible',
        unidadCustodia: DEL_BIOBIO,
        motivo: 'Cambio de responsable',
        aCargoDe: null,
        fechaDeEntrega: null,
        plazoDeRendicion: null,
      },
    });
    expect((await obtenerFichaDeTarjeta(gestor(), primera.id))?.aCargoDe).toBeNull();
  });

  test('D.3 RN-06 una tarjeta que se anula sale de su asignación y deja de estar a cargo del responsable, y la asignación sigue con las demás', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const tercera = await registrar('GC-0003');
    const asignacion = await asignarALaResidencia([primera, segunda, tercera]);

    // Antes de la entrega: la tercera se bloquea, se anula y sale de la asignación.
    await bloquear(tercera, 1);
    await anularTarjeta(tercera, 2);
    expect(
      await db.asignacionTarjeta.findMany({
        where: { asignacionId: asignacion.id, activa: true },
        select: { tarjetaId: true },
        orderBy: { tarjeta: { identificador: 'asc' } },
      }),
    ).toEqual([{ tarjetaId: primera.id }, { tarjetaId: segunda.id }]);
    // La asignación cambió: quien tenía abierta la entrega con la versión anterior debe recargar.
    expect((await leerAsignacion(asignacion)).version).toBe(1);
    avanzar(1);
    expect(
      rechazo(await accionesComo(encargadoDelBiobio()).registrarEntrega(entrega(asignacion))),
    ).toEqual(expect.objectContaining(CONFLICTO));
    expect(
      datos(
        await accionesComo(encargadoDelBiobio()).registrarEntrega(
          entrega(asignacion, { version: 1 }),
        ),
      ),
    ).toMatchObject({ tarjetas: 2 });

    // Después de la entrega: la segunda se bloquea y se anula, y deja de estar a cargo de la directora.
    await bloquear(segunda, 2);
    avanzar(2);
    await anularTarjeta(segunda, 3);
    expect(await leer(segunda)).toEqual({
      estado: 'ANULADA',
      unidadCustodiaId: residencia.id,
      responsableCustodiaId: null,
      fechaEntrega: null,
      fechaLimiteRendicion: null,
      version: 4,
    });
    const [deLaAsignacion, deLaTarjeta] = (await eventosDe('ANULAR', 'tarjetas')).slice(-2);
    expect(deLaAsignacion).toMatchObject({
      entidadTipo: 'Asignacion',
      entidadId: asignacion.id,
      entidadFolio: 'ASG-2026-000001',
      descripcion: 'Anuló la tarjeta GC-0002, que salió de la asignación ASG-2026-000001',
      datosAntes: { tarjetas: ['GC-0001', 'GC-0002'] },
      datosDespues: { tarjetas: ['GC-0001'] },
    });
    expect(deLaTarjeta).toMatchObject({
      entidadTipo: 'Tarjeta',
      entidadId: segunda.id,
      descripcion: 'Anuló la tarjeta GC-0002',
      datosAntes: {
        estado: 'Bloqueada',
        asignacion: 'ASG-2026-000001',
        aCargoDe: 'Directora de la residencia',
        fechaDeEntrega: '08-12-2026',
        plazoDeRendicion: '07-01-2027',
      },
      datosDespues: {
        estado: 'Anulada',
        asignacion: null,
        aCargoDe: null,
        fechaDeEntrega: null,
        plazoDeRendicion: null,
        motivo: 'Error de registro',
      },
    });

    // La recepción y la anulación de la asignación siguen con la tarjeta que queda, con la versión
    // que dejó la salida de la segunda.
    expect(
      rechazo(
        await accionesComo(directoraDeLaResidencia()).confirmarRecepcion({
          asignacionId: asignacion.id,
          version: 2,
        }),
      ),
    ).toEqual(expect.objectContaining(CONFLICTO));
    expect(
      datos(
        await accionesComo(directoraDeLaResidencia()).confirmarRecepcion({
          asignacionId: asignacion.id,
          version: 3,
        }),
      ),
    ).toMatchObject({ tarjetas: 1 });
    expect(await db.movimientoTarjeta.count({ where: { tipo: 'RECEPCION' } })).toBe(1);
    expect(
      datos(
        await accionesComo(encargadoDelBiobio()).anularAsignacion({
          asignacionId: asignacion.id,
          version: 4,
          motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
          detalle: '',
        }),
      ),
    ).toMatchObject({ tarjetas: 1 });
    expect(await leer(primera)).toMatchObject({ estado: 'DISPONIBLE', unidadCustodiaId: r08.id });
    expect((await leer(segunda)).estado).toBe('ANULADA');
    expect((await leer(tercera)).estado).toBe('ANULADA');
  });
});

describe('D.3 RN-33 una tarjeta que vence antes de la entrega', () => {
  test('D.3 RN-02 RN-33 una tarjeta que venció no se entrega, aunque la tarea diaria todavía no la venza, y la asignación se anula: la Vencida vuelve a la unidad de origen sin cambiar de estado', async () => {
    const venceHoy = await registrar('GC-0001', { fechaVencimiento: '2026-12-08' });
    const otra = await registrar('GC-0002');
    const asignacion = await asignarALaResidencia([venceHoy, otra]);
    const acciones = accionesComo(encargadoDelBiobio());

    // 00:05 del 09-12 en Chile: venció ayer, pero la tarea diaria corre a las 00:10.
    vi.setSystemTime(new Date('2026-12-09T03:05:00.000Z'));
    const vencioAyer =
      'La tarjeta GC-0001 venció el 08-12-2026: no se puede entregar. Anule la asignación y asigne de nuevo las demás tarjetas.';
    expect((await leer(venceHoy)).estado).toBe('ASIGNADA');
    expect(rechazo(await acciones.registrarEntrega(entrega(asignacion)))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: vencioAyer,
    });
    // El detalle no ofrece la entrega y dice por qué, con el mismo mensaje.
    expect(await obtenerDetalleDeAsignacion(encargadoDelBiobio(), asignacion.id)).toMatchObject({
      registrarEntrega: null,
      impedimentoDeEntrega: vencioAyer,
      vencidas: 0,
    });

    // 00:10: la tarea diaria la vence. Sigue sin entregarse, y se anula la asignación.
    vi.setSystemTime(new Date('2026-12-09T03:10:00.000Z'));
    await db.$transaction((tx) => vencerTarjetas(tx, new Date()));
    expect(await obtenerDetalleDeAsignacion(encargadoDelBiobio(), asignacion.id)).toMatchObject({
      registrarEntrega: null,
      impedimentoDeEntrega:
        'La tarjeta GC-0001 está «Vencida»: no se puede entregar. Anule la asignación y asigne de nuevo las demás tarjetas.',
      vencidas: 1,
      anular: { motivos: expect.any(Array) },
    });
    vi.setSystemTime(new Date('2026-12-09T13:00:00.000Z'));
    expect(
      datos(
        await acciones.anularAsignacion({
          asignacionId: asignacion.id,
          version: 0,
          motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
          detalle: '',
        }),
      ),
    ).toEqual({ id: asignacion.id, folio: 'ASG-2026-000001', tarjetas: 2, vencidas: 1 });

    // Las dos vuelven al Biobío: la Vencida sigue Vencida, y la otra queda Disponible.
    expect(await leer(venceHoy)).toEqual({
      estado: 'VENCIDA',
      unidadCustodiaId: r08.id,
      responsableCustodiaId: null,
      fechaEntrega: null,
      fechaLimiteRendicion: null,
      version: 3,
    });
    expect(await leer(otra)).toMatchObject({ estado: 'DISPONIBLE', unidadCustodiaId: r08.id });
    expect((await movimientosDe(venceHoy)).at(-1)).toMatchObject({
      tipo: 'ANULACION_ASIGNACION',
      estadoAnterior: 'VENCIDA',
      estadoNuevo: 'VENCIDA',
      unidadOrigenId: residencia.id,
      unidadDestinoId: r08.id,
      referenciaId: asignacion.id,
    });
    const deLaVencida = (await eventosDe('ANULAR')).find(
      (evento) => evento.entidadId === venceHoy.id,
    );
    expect(deLaVencida).toMatchObject({
      descripcion: 'Anuló la asignación ASG-2026-000001 de la tarjeta GC-0001',
      datosAntes: { estado: 'Vencida', unidadCustodia: RESIDENCIA },
      datosDespues: {
        estado: 'Vencida',
        unidadCustodia: DEL_BIOBIO,
        motivo: 'Error en la asignación',
      },
    });
  });
});

describe('D.3 A.2 lo que muestran la asignación y la tarjeta', () => {
  test('D.3 el listado muestra la fecha de entrega y filtra las asignaciones a cargo del usuario', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const deLaDirectora = await asignarALaResidencia([primera]);
    avanzar(1);
    const deLaEducadora = await asignarALaResidencia([segunda], educadora);
    avanzar(2);
    datos(await accionesComo(encargadoDelBiobio()).registrarEntrega(entrega(deLaDirectora)));

    const todas = await listarAsignaciones(directoraDeLaResidencia(), asignaciones());
    expect(todas.filas.map(({ folio, fechaEntrega }) => ({ folio, fechaEntrega }))).toEqual([
      { folio: deLaEducadora.folio, fechaEntrega: null },
      { folio: deLaDirectora.folio, fechaEntrega: dia('2026-12-08') },
    ]);
    // «A mi cargo»: solo las de quien consulta como responsable.
    const aSuCargo = await listarAsignaciones(
      directoraDeLaResidencia(),
      asignaciones({ responsable: 'YO' }),
    );
    expect(aSuCargo).toMatchObject({ total: 1, filas: [{ id: deLaDirectora.id }] });
    const aCargoDelEncargado = await listarAsignaciones(
      encargadoDelBiobio(),
      asignaciones({ responsable: 'YO' }),
    );
    expect(aCargoDelEncargado.total).toBe(0);
  });

  test('D.3 el detalle muestra la entrega y la recepción, y ofrece «Registrar entrega» y «Confirmar recepción» solo a quien corresponde', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignarALaResidencia([tarjeta]);
    const encargadoQueRecibe = contexto(
      encargado,
      ['asignaciones.ver', 'asignaciones.registrar_entrega', 'asignaciones.confirmar_recepcion'],
      BIOBIO,
    );

    // Emitida: quien entrega en la unidad de destino registra la entrega. Las personas que pueden
    // entregar son las de la residencia o de una superior, del alcance, salvo quien recibe.
    const paraElEncargado = await obtenerDetalleDeAsignacion(encargadoQueRecibe, asignacion.id);
    expect(paraElEncargado).toMatchObject({
      entrega: null,
      confirmarRecepcion: false,
      registrarEntrega: {
        recibe: 'Directora de la residencia',
        personas: [
          { valor: educadora.id, etiqueta: 'Educadora de la residencia · RF-041' },
          { valor: encargado.id, etiqueta: 'Encargado del Biobío · R08' },
        ],
        porOmision: encargado.id,
        hoy: '2026-12-08',
        minimo: '2026-12-08',
        plazoDias: 30,
      },
    });
    expect(
      await obtenerDetalleDeAsignacion(directoraDeLaResidencia(), asignacion.id),
    ).toMatchObject({ registrarEntrega: null, confirmarRecepcion: false });

    avanzar(1);
    datos(await accionesComo(encargadoDelBiobio()).registrarEntrega(entrega(asignacion)));
    const entregada = {
      fecha: dia('2026-12-08'),
      entregadoPor: 'Encargado del Biobío',
      recibidoPor: 'Directora de la residencia',
      fechaLimiteRendicion: dia('2027-01-07'),
    };
    // Entregada: solo quien recibió confirma la recepción.
    expect(await obtenerDetalleDeAsignacion(encargadoQueRecibe, asignacion.id)).toMatchObject({
      registrarEntrega: null,
      confirmarRecepcion: false,
      entrega: { ...entregada, recepcionConfirmada: null },
    });
    expect(
      await obtenerDetalleDeAsignacion(directoraDeLaResidencia(), asignacion.id),
    ).toMatchObject({ confirmarRecepcion: true });

    avanzar(2);
    datos(
      await accionesComo(directoraDeLaResidencia()).confirmarRecepcion({
        asignacionId: asignacion.id,
        version: 1,
      }),
    );
    expect(
      await obtenerDetalleDeAsignacion(directoraDeLaResidencia(), asignacion.id),
    ).toMatchObject({
      confirmarRecepcion: false,
      entrega: { ...entregada, recepcionConfirmada: minuto(2) },
    });
  });

  test('D.3 el detalle dice qué impide la entrega, y sin tarjetas vigentes no ofrece entregar, confirmar ni anular', async () => {
    const emitida = await registrar('GC-0001');
    const entregada = await registrar('GC-0002');
    const sinEntregar = await asignarALaResidencia([emitida]);
    const conEntrega = await asignarALaResidencia([entregada]);
    datos(await accionesComo(encargadoDelBiobio()).registrarEntrega(entrega(conEntrega)));

    // Una tarjeta Bloqueada: la entrega no se ofrece, y el detalle dice por qué.
    await bloquear(emitida, 1);
    expect(await obtenerDetalleDeAsignacion(encargadoDelBiobio(), sinEntregar.id)).toMatchObject({
      registrarEntrega: null,
      impedimentoDeEntrega:
        'La tarjeta GC-0001 está «Bloqueada»: desbloquéela antes de registrar la entrega.',
      anular: { motivos: expect.any(Array) },
    });

    // Anuladas sus tarjetas, las dos asignaciones quedan sin tarjetas vigentes y sin acciones.
    await anularTarjeta(emitida, 2);
    await bloquear(entregada, 2);
    await anularTarjeta(entregada, 3);
    expect(await obtenerDetalleDeAsignacion(encargadoDelBiobio(), sinEntregar.id)).toMatchObject({
      estado: { codigo: 'EMITIDA' },
      registrarEntrega: null,
      impedimentoDeEntrega: null,
      anular: null,
      vencidas: 0,
    });
    expect(
      await obtenerDetalleDeAsignacion(directoraDeLaResidencia(), conEntrega.id),
    ).toMatchObject({ estado: { codigo: 'ENTREGADA' }, confirmarRecepcion: false, anular: null });
  });

  test('D.3 A.2 la tarjeta entregada muestra a quién está a cargo, la entrega en su resumen, y la entrega y la recepción en su trazabilidad', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignarALaResidencia([tarjeta]);
    avanzar(1);
    datos(await accionesComo(encargadoDelBiobio()).registrarEntrega(entrega(asignacion)));
    avanzar(2);
    datos(
      await accionesComo(directoraDeLaResidencia()).confirmarRecepcion({
        asignacionId: asignacion.id,
        version: 1,
      }),
    );
    const laDirectora = directoraDeLaResidencia();

    expect((await obtenerFichaDeTarjeta(laDirectora, tarjeta.id))?.aCargoDe).toBe(
      'Directora de la residencia',
    );
    expect(
      (await obtenerResumenDeTarjeta(laDirectora, tarjeta.id))?.asignacionVigente?.entrega,
    ).toEqual({
      fecha: dia('2026-12-08'),
      entregadoPor: 'Encargado del Biobío',
      recibidoPor: 'Directora de la residencia',
      fechaLimiteRendicion: dia('2027-01-07'),
      recepcionConfirmada: minuto(2),
    });
    const linea = await lineaDeTrazabilidad(laDirectora, tarjeta.id, movimientos());
    expect(linea?.pasos.slice(-2)).toMatchObject([
      {
        etapa: 'Entrega',
        titulo: 'Entrega',
        fecha: minuto(1),
        descripcion: [
          'Entregó Encargado del Biobío y recibió Directora de la residencia, que queda a cargo de la tarjeta.',
          'Fecha de entrega: 08-12-2026.',
          'Asignación ASG-2026-000001.',
          'Plazo de rendición: hasta el 07-01-2027.',
        ],
        usuario: 'Encargado del Biobío',
      },
      {
        etapa: 'Entrega',
        titulo: 'Recepción',
        fecha: minuto(2),
        descripcion: [
          'Directora de la residencia confirmó que recibió la tarjeta.',
          'Asignación ASG-2026-000001.',
        ],
        usuario: 'Directora de la residencia',
      },
    ]);
  });
});
