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
import { historialDeTraspaso, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { LISTADO_DE_TARJETAS, listarTarjetas } from '@/server/consultas/listado-de-tarjetas';
import {
  LISTADO_DE_MOVIMIENTOS,
  lineaDeTrazabilidad,
  listarMovimientosDeTarjeta,
  obtenerFichaDeTarjeta,
} from '@/server/consultas/tarjetas';
import {
  LISTADO_DE_TARJETAS_PARA_TRASPASAR,
  LISTADO_DE_TRASPASOS,
  listarTraspasos,
  obtenerComprobanteDeTraspaso,
  opcionesDelListadoDeTraspasos,
  opcionesParaTraspasar,
  tarjetasParaTraspasar,
} from '@/server/consultas/traspasos';
import { db } from '@/server/db';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Traspaso de custodia (T3.1: D.6, A.2; RN-26 y supuestos de T3.1 en docs/05-reglas-de-negocio.md):
 * registrar el traspaso con el cliente de acciones y la bitácora reales, el listado, el comprobante,
 * las opciones del formulario y lo que ve después la unidad de origen. El reloj queda fijo el
 * 08-12-2026 a mediodía en Chile, y avanza un minuto entre un cambio y el siguiente.
 */

const T0 = new Date('2026-12-08T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const NUBLE = ['/nac/r16/'];
const METROPOLITANA = ['/nac/r13/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
const NINGUNA_ACCION = {
  bloquear: null,
  desbloquear: null,
  anular: null,
  cambiarSubestado: null,
  editar: false,
  ajustarMonto: null,
};
const DEL_BIOBIO = 'R08 · Dirección Regional del Biobío';
const DE_NUBLE = 'R16 · Dirección Regional de Ñuble';
const METROPOLITANA_R13 = 'R13 · Dirección Regional Metropolitana';
const RESIDENCIA = 'RF-041 · Residencia Familiar RF-041';
const OBSERVACION = 'Tarjetas para el programa de verano de la residencia.';
const EMITIDO = { etiqueta: 'Emitido', tono: 'informacion' };

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };
type EntradaDeTraspaso = {
  tarjetaIds: string[];
  unidadDestinoId: string;
  entregadoPorId: string;
  recibidoPorId: string;
  observacion: string;
};

let r08: Unidad;
let r13: Unidad;
let r16: Unidad;
let residencia: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let directora: Persona;
let encargadaDeNuble: Persona;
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
  r13 = await unidad('R13');
  r16 = await unidad('R16');
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  residencia = await crearResidencia('RF-041');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08, 'Encargado');
  directora = await persona('Directora de la residencia', 'directora@ejemplo.cl', residencia);
  encargadaDeNuble = await persona('Encargada de Ñuble', 'nuble@ejemplo.cl', r16);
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

/** Adelanta el reloj: los movimientos y los traspasos quedan en orden. */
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

/** Gestiona las tarjetas y los traspasos en todo el país. */
function gestor(): ContextoDeUsuario {
  return contexto(gestion, [
    'tarjetas.ver',
    'tarjetas.crear',
    'tarjetas.cambiar_estado',
    'asignaciones.ver',
    'asignaciones.traspasar',
  ]);
}

/** Traspasa tarjetas en el Biobío. */
function encargadoDelBiobio(
  permisos: readonly ClaveDePermiso[] = [
    'tarjetas.ver',
    'asignaciones.ver',
    'asignaciones.traspasar',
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
    traspasar: definirAccion(accionesDeAsignaciones.registrarTraspaso),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    bloquear: definirAccion(accionesDeTarjetas.bloquearTarjeta),
    cambiarSubestado: definirAccion(accionesDeTarjetas.cambiarSubestado),
    crearProveedor: definirAccion(adquisicion.crearProveedor),
    crearOrigen: definirAccion(adquisicion.crearOrigen),
    crearImputacion: definirAccion(adquisicion.crearImputacion),
    crearCuenta: definirAccion(adquisicion.crearCuenta),
    crearUnidad: definirAccion(accionesDeUnidades.crearUnidad),
    cambiarEstadoDeUnidad: definirAccion(accionesDeUnidades.cambiarEstadoDeUnidad),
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

async function desactivar(unidadADesactivar: Unidad): Promise<void> {
  const { version } = await db.unidadOrganizacional.findUniqueOrThrow({
    where: { id: unidadADesactivar.id },
  });
  datos(
    await accionesComo(contexto(administracion, ['admin.unidades'])).cambiarEstadoDeUnidad({
      id: unidadADesactivar.id,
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

async function bloquear(tarjeta: Tarjeta): Promise<void> {
  datos(
    await accionesComo(gestor()).bloquear({
      tarjetaId: tarjeta.id,
      version: 0,
      motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
      detalle: '',
      subestadoId: '',
    }),
  );
}

/** Traspaso de las tarjetas a la residencia RF-041: entrega el encargado y recibe la directora. */
function haciaLaResidencia(
  tarjetas: readonly Tarjeta[],
  cambios: Partial<EntradaDeTraspaso> = {},
): EntradaDeTraspaso {
  return {
    tarjetaIds: tarjetas.map(({ id }) => id),
    unidadDestinoId: residencia.id,
    entregadoPorId: encargado.id,
    recibidoPorId: directora.id,
    observacion: '',
    ...cambios,
  };
}

/** Traspaso de las tarjetas a la Dirección Regional de Ñuble: recibe la encargada de Ñuble. */
function haciaNuble(
  tarjetas: readonly Tarjeta[],
  cambios: Partial<EntradaDeTraspaso> = {},
): EntradaDeTraspaso {
  return haciaLaResidencia(tarjetas, {
    unidadDestinoId: r16.id,
    recibidoPorId: encargadaDeNuble.id,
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

/** Ningún traspaso registrado ni movimiento de traspaso en ninguna tarjeta. */
async function sinTraspasos(): Promise<void> {
  expect(await db.traspaso.count()).toBe(0);
  expect(await db.traspasoTarjeta.count()).toBe(0);
  expect(await db.movimientoTarjeta.count({ where: { tipo: 'TRASPASO_CUSTODIA' } })).toBe(0);
}

const movimientos = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_MOVIMIENTOS);
const historial = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
const listado = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_TARJETAS);
const traspasos = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_TRASPASOS);
const paraTraspasar = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_TARJETAS_PARA_TRASPASAR);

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

describe('D.6 registrar un traspaso de custodia', () => {
  test('D.6 RN-26 traspasa tarjetas Disponibles a otra unidad: cambian de unidad, siguen Disponibles con su subestado y el movimiento queda en su historial', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const otra = await registrar('GC-0003');
    const enTransito = await valor('SUBESTADO_TARJETA', 'EN_TRANSITO');
    avanzar(1);
    datos(
      await accionesComo(gestor()).cambiarSubestado({
        tarjetaId: segunda.id,
        version: 0,
        subestadoId: enTransito,
        detalle: 'Va camino a la residencia de Los Ángeles.',
      }),
    );

    avanzar(2);
    const registrado = datos(
      await accionesComo(encargadoDelBiobio()).traspasar(
        haciaLaResidencia([segunda, primera], { observacion: `  ${OBSERVACION}  ` }),
      ),
    );
    expect(registrado).toEqual({ id: expect.any(String), folio: 'TRA-2026-000001', tarjetas: 2 });

    // Cambian de unidad y siguen Disponibles, con su subestado. La que no se eligió, no cambia.
    expect(await leer(primera)).toEqual({
      estado: 'DISPONIBLE',
      subestadoId: null,
      unidadCustodiaId: residencia.id,
      version: 1,
    });
    expect(await leer(segunda)).toEqual({
      estado: 'DISPONIBLE',
      subestadoId: enTransito,
      unidadCustodiaId: residencia.id,
      version: 2,
    });
    expect(await leer(otra)).toEqual({
      estado: 'DISPONIBLE',
      subestadoId: null,
      unidadCustodiaId: r08.id,
      version: 0,
    });

    // El traspaso, con su folio, quién entrega, quién recibe y sus tarjetas.
    expect(await db.traspaso.findUniqueOrThrow({ where: { id: registrado.id } })).toMatchObject({
      folio: 'TRA-2026-000001',
      unidadOrigenId: r08.id,
      unidadDestinoId: residencia.id,
      entregadoPorId: encargado.id,
      recibidoPorId: directora.id,
      fecha: minuto(2),
      observacion: OBSERVACION,
      estado: 'EMITIDO',
      creadoPorId: encargado.id,
      version: 0,
    });
    const delTraspaso = await db.traspasoTarjeta.findMany({
      where: { traspasoId: registrado.id },
      select: { tarjetaId: true },
    });
    expect(delTraspaso.map(({ tarjetaId }) => tarjetaId).sort()).toEqual(
      [primera.id, segunda.id].sort(),
    );

    // El movimiento queda en el historial de cada tarjeta (C.9).
    const [registro, traspaso, ...otros] = await movimientosDe(primera);
    expect(otros).toEqual([]);
    expect(registro).toMatchObject({ tipo: 'REGISTRO', fecha: T0 });
    expect(traspaso).toMatchObject({
      tipo: 'TRASPASO_CUSTODIA',
      estadoAnterior: 'DISPONIBLE',
      estadoNuevo: 'DISPONIBLE',
      subestadoId: null,
      monto: 50_000,
      unidadOrigenId: r08.id,
      unidadDestinoId: residencia.id,
      responsableOrigenId: encargado.id,
      responsableDestinoId: directora.id,
      detalle: OBSERVACION,
      referenciaTipo: 'Traspaso',
      referenciaId: registrado.id,
      usuarioId: encargado.id,
      fecha: minuto(2),
    });
    expect((await movimientosDe(segunda)).at(-1)).toMatchObject({
      tipo: 'TRASPASO_CUSTODIA',
      subestadoId: enTransito,
      referenciaId: registrado.id,
    });
    expect(await movimientosDe(otra)).toHaveLength(1);
    expect(
      await listarMovimientosDeTarjeta(encargadoDelBiobio(), primera.id, movimientos()),
    ).toMatchObject({
      total: 2,
      filas: [
        { tipo: 'Registro', fecha: T0 },
        {
          tipo: 'Traspaso de custodia',
          fecha: minuto(2),
          estadoAnterior: { etiqueta: 'Disponible' },
          estadoNuevo: { etiqueta: 'Disponible' },
          unidadOrigen: DEL_BIOBIO,
          unidadDestino: RESIDENCIA,
          monto: 50_000,
          detalle: OBSERVACION,
          usuario: encargado.nombre,
        },
      ],
    });

    // Un evento del traspaso y uno de cada tarjeta, en la misma transacción.
    const [delRegistro, ...deLasTarjetas] = await db.eventoAuditoria.findMany({
      where: { accion: 'TRASPASAR' },
      orderBy: { id: 'asc' },
    });
    expect(delRegistro).toMatchObject({
      modulo: 'asignaciones',
      resultado: 'OK',
      usuarioId: encargado.id,
      entidadTipo: 'Traspaso',
      entidadId: registrado.id,
      entidadFolio: 'TRA-2026-000001',
      descripcion: 'Registró el traspaso de custodia TRA-2026-000001: 2 tarjetas de R08 a RF-041',
      datosDespues: {
        folio: 'TRA-2026-000001',
        unidadDeOrigen: DEL_BIOBIO,
        unidadDeDestino: RESIDENCIA,
        entrega: encargado.nombre,
        recibe: directora.nombre,
        tarjetas: ['GC-0001', 'GC-0002'],
        observacion: OBSERVACION,
      },
    });
    expect(
      deLasTarjetas.map((evento) => [
        evento.entidadTipo,
        evento.entidadId,
        evento.descripcion,
        evento.datosAntes,
        evento.datosDespues,
      ]),
    ).toEqual(
      [primera, segunda].map((tarjeta) => [
        'Tarjeta',
        tarjeta.id,
        `Traspasó la custodia de la tarjeta ${tarjeta.identificador} con el traspaso TRA-2026-000001`,
        { unidadCustodia: DEL_BIOBIO },
        { unidadCustodia: RESIDENCIA, traspaso: 'TRA-2026-000001' },
      ]),
    );

    // De vuelta a la dirección regional: el folio sigue la numeración.
    avanzar(3);
    expect(
      datos(
        await accionesComo(encargadoDelBiobio()).traspasar({
          tarjetaIds: [primera.id],
          unidadDestinoId: r08.id,
          entregadoPorId: directora.id,
          recibidoPorId: encargado.id,
          observacion: '',
        }),
      ),
    ).toMatchObject({ folio: 'TRA-2026-000002', tarjetas: 1 });
    expect(await leer(primera)).toMatchObject({ unidadCustodiaId: r08.id, version: 2 });
    expect((await movimientosDe(primera)).at(-1)).toMatchObject({
      tipo: 'TRASPASO_CUSTODIA',
      unidadOrigenId: residencia.id,
      unidadDestinoId: r08.id,
      responsableOrigenId: directora.id,
      responsableDestinoId: encargado.id,
      detalle: null,
      fecha: minuto(3),
    });
  });

  test('D.6 RN-26 solo traspasa tarjetas Disponibles de una misma unidad de origen, hacia otra unidad activa', async () => {
    const disponible = await registrar('GC-0001');
    const bloqueada = await registrar('GC-0002');
    const enLaResidencia = await registrar('GC-0003', residencia);
    await bloquear(bloqueada);
    const cerrada = await crearResidencia('RF-042');
    await desactivar(cerrada);
    const acciones = accionesComo(encargadoDelBiobio());

    expect(
      rechazo(await acciones.traspasar(haciaLaResidencia([disponible, bloqueada]))),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'La tarjeta GC-0002 está «Bloqueada»: solo se traspasan tarjetas «Disponible».',
    });
    expect(
      rechazo(await acciones.traspasar(haciaLaResidencia([disponible, enLaResidencia]))),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        tarjetaIds: [
          `Las tarjetas de un traspaso deben estar en la misma unidad de origen: GC-0003 está en ${RESIDENCIA}.`,
        ],
      },
    });
    expect(
      rechazo(
        await acciones.traspasar(haciaLaResidencia([disponible], { unidadDestinoId: r08.id })),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        unidadDestinoId: ['La unidad de destino debe ser distinta de la unidad de origen.'],
      },
    });
    expect(
      rechazo(
        await acciones.traspasar(haciaLaResidencia([disponible], { unidadDestinoId: cerrada.id })),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        unidadDestinoId: ['La unidad de destino está desactivada. Elija una unidad activa.'],
      },
    });

    await sinTraspasos();
    expect(await leer(disponible)).toMatchObject({ unidadCustodiaId: r08.id, version: 0 });
    expect(await leer(enLaResidencia)).toMatchObject({
      unidadCustodiaId: residencia.id,
      version: 0,
    });
  });

  test('D.6 entrega y recibe dos personas distintas y activas: de la unidad de origen y de la de destino, o de una superior', async () => {
    const tarjeta = await registrar('GC-0001');
    const otraResidencia = await crearResidencia('RF-042');
    const acciones = accionesComo(encargadoDelBiobio());
    const campos = async (cambios: Partial<EntradaDeTraspaso>) =>
      rechazo(await acciones.traspasar(haciaLaResidencia([tarjeta], cambios)));

    expect(await campos({ recibidoPorId: encargado.id })).toMatchObject({
      tipo: 'VALIDACION',
      campos: { recibidoPorId: ['Quien recibe debe ser una persona distinta de quien entrega.'] },
    });
    // La directora es de una unidad que depende de la de origen, no de una superior.
    expect(
      await campos({ entregadoPorId: directora.id, recibidoPorId: encargado.id }),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        entregadoPorId: [
          `Quien entrega debe pertenecer a la unidad de origen (${DEL_BIOBIO}) o a una unidad superior.`,
        ],
      },
    });
    expect(await campos({ unidadDestinoId: otraResidencia.id })).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        recibidoPorId: [
          'Quien recibe debe pertenecer a la unidad de destino (RF-042 · Residencia Familiar RF-042) o a una unidad superior.',
        ],
      },
    });
    // Fuera del alcance de quien registra, o inexistente, la persona no está en la lista.
    expect(await campos({ recibidoPorId: encargadaDeNuble.id })).toMatchObject({
      tipo: 'VALIDACION',
      campos: { recibidoPorId: ['Elija quién recibe de la lista.'] },
    });
    expect(await campos({ entregadoPorId: randomUUID() })).toMatchObject({
      tipo: 'VALIDACION',
      campos: { entregadoPorId: ['Elija quién entrega de la lista.'] },
    });
    // Una cuenta bloqueada no entrega ni recibe.
    await db.user.update({ where: { id: directora.id }, data: { estado: 'BLOQUEADO' } });
    expect(await campos({})).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        recibidoPorId: [
          'Directora de la residencia no tiene la cuenta activa. Elija a otra persona.',
        ],
      },
    });
    await sinTraspasos();

    // Con alcance nacional, recibe una persona de la Dirección Nacional, superior de todas.
    expect(
      datos(
        await accionesComo(gestor()).traspasar(
          haciaLaResidencia([tarjeta], { recibidoPorId: gestion.id }),
        ),
      ),
    ).toMatchObject({ folio: 'TRA-2026-000001', tarjetas: 1 });
  });

  test('D.6 rechaza un traspaso sin tarjetas, con más de 500, con una tarjeta repetida o con una observación de más de 500 caracteres', async () => {
    const tarjeta = await registrar('GC-0001');
    const acciones = accionesComo(encargadoDelBiobio());

    expect(rechazo(await acciones.traspasar(haciaLaResidencia([])))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { tarjetaIds: ['Elija al menos una tarjeta.'] },
    });
    expect(
      rechazo(
        await acciones.traspasar({
          ...haciaLaResidencia([tarjeta]),
          tarjetaIds: Array.from({ length: 501 }, () => randomUUID()),
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        tarjetaIds: ['Un traspaso lleva hasta 500 tarjetas. Divídalas en varios traspasos.'],
      },
    });
    expect(rechazo(await acciones.traspasar(haciaLaResidencia([tarjeta, tarjeta])))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { tarjetaIds: ['Hay una tarjeta repetida.'] },
    });
    expect(
      rechazo(
        await acciones.traspasar(haciaLaResidencia([tarjeta], { observacion: 'x'.repeat(501) })),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { observacion: ['La observación puede tener hasta 500 caracteres.'] },
    });
    await sinTraspasos();
  });

  test('D.6 sin el permiso para traspasar, registrar un traspaso responde «sin permiso» y no cambia nada', async () => {
    const tarjeta = await registrar('GC-0001');
    const soloVe = encargadoDelBiobio(['tarjetas.ver', 'asignaciones.ver']);

    expect(
      rechazo(await accionesComo(soloVe).traspasar(haciaLaResidencia([tarjeta]))),
    ).toMatchObject(SIN_PERMISO);
    expect(await leer(tarjeta)).toMatchObject({ unidadCustodiaId: r08.id, version: 0 });
    await sinTraspasos();

    // Las consultas del formulario también lo exigen.
    await expect(opcionesParaTraspasar(soloVe)).rejects.toBeInstanceOf(ErrorSinPermiso);
    await expect(
      tarjetasParaTraspasar(soloVe, paraTraspasar({ origen: r08.id }), []),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);
  });

  test('D.6 fuera del alcance de quien registra, la tarjeta y la unidad de destino no existen', async () => {
    const delBiobio = await registrar('GC-0001');
    const deNuble = await registrar('GC-0002', r16);
    const acciones = accionesComo(encargadoDelBiobio());

    expect(rechazo(await acciones.traspasar(haciaLaResidencia([deNuble])))).toMatchObject(
      NO_ENCONTRADO,
    );
    expect(rechazo(await acciones.traspasar(haciaNuble([delBiobio])))).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(
        await acciones.traspasar({
          ...haciaLaResidencia([delBiobio]),
          tarjetaIds: [delBiobio.id, randomUUID()],
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);

    await sinTraspasos();
    expect(await leer(delBiobio)).toMatchObject({ unidadCustodiaId: r08.id, version: 0 });
    expect(await leer(deNuble)).toMatchObject({ unidadCustodiaId: r16.id, version: 0 });
  });

  test('D.6 si otra persona cambia una de las tarjetas mientras se registra el traspaso, se rechaza completo y pide recargar', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const robo = await valor('MOTIVO_BLOQUEO', 'ROBO');

    // El bloqueo hace su cambio y espera antes de confirmar, con la fila de la segunda tarjeta tomada.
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
      version: 0,
      motivoId: robo,
      detalle: '',
      subestadoId: '',
    });
    await esperarA(async () => (await leerBloqueos('tarjeta')) > 0);

    // El traspaso todavía la ve Disponible: espera su fila hasta que el bloqueo confirma.
    const traspaso = accionesComo(encargadoDelBiobio()).traspasar(
      haciaLaResidencia([primera, segunda]),
    );
    await esperarA(async () => (await esperandoUnaFila()) > 0);
    confirmar();

    expect(datos(await bloqueo)).toMatchObject({ estado: 'BLOQUEADA', version: 1 });
    expect(rechazo(await traspaso)).toMatchObject(CONFLICTO);
    expect(await leer(primera)).toMatchObject({
      estado: 'DISPONIBLE',
      unidadCustodiaId: r08.id,
      version: 0,
    });
    expect(await leer(segunda)).toMatchObject({
      estado: 'BLOQUEADA',
      unidadCustodiaId: r08.id,
      version: 1,
    });
    await sinTraspasos();
  });

  test('D.6 si otra persona cambia el subestado de una de las tarjetas mientras se registra el traspaso, también se rechaza completo', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const enTransito = await valor('SUBESTADO_TARJETA', 'EN_TRANSITO');

    // El cambio de subestado deja la tarjeta Disponible y en su unidad: solo cambia su versión.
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

    const traspaso = accionesComo(encargadoDelBiobio()).traspasar(
      haciaLaResidencia([primera, segunda]),
    );
    await esperarA(async () => (await esperandoUnaFila()) > 0);
    confirmar();

    expect(datos(await cambio)).toMatchObject({ estado: 'DISPONIBLE', version: 1 });
    expect(rechazo(await traspaso)).toMatchObject(CONFLICTO);
    expect(await leer(primera)).toMatchObject({ unidadCustodiaId: r08.id, version: 0 });
    expect(await leer(segunda)).toMatchObject({
      estado: 'DISPONIBLE',
      subestadoId: enTransito,
      unidadCustodiaId: r08.id,
      version: 1,
    });
    await sinTraspasos();
  });
});

describe('D.6 folio del traspaso', () => {
  test('D.6 el folio del traspaso lleva el año de su fecha en Chile, también en la noche de Año Nuevo, y no se corta al pasar de 999.999', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002');
    const tercera = await registrar('GC-0003');
    const acciones = accionesComo(encargadoDelBiobio());

    // El 31-12-2026 a las 23:30 en Chile ya es 01-01-2027 en UTC.
    vi.setSystemTime(new Date('2027-01-01T02:30:00.000Z'));
    expect(datos(await acciones.traspasar(haciaLaResidencia([primera])))).toMatchObject({
      folio: 'TRA-2026-000001',
    });
    // A las 00:30 del 01-01-2027 en Chile, el año nuevo. El correlativo no se reinicia.
    vi.setSystemTime(new Date('2027-01-01T03:30:00.000Z'));
    expect(datos(await acciones.traspasar(haciaLaResidencia([segunda])))).toMatchObject({
      folio: 'TRA-2027-000002',
    });
    await clienteDueno().$executeRaw`SELECT setval('folio_traspaso_seq', 999999)`;
    expect(datos(await acciones.traspasar(haciaLaResidencia([tercera])))).toMatchObject({
      folio: 'TRA-2027-1000000',
    });
  });
});

describe('D.6 A.2 la tarjeta después del traspaso', () => {
  test('D.6 la unidad de origen sigue viendo la tarjeta traspasada, su ficha y su trazabilidad, pero ya no actúa sobre ella', async () => {
    const traspasada = await registrar('GC-0001');
    const deNuble = await registrar('GC-0002', r16);
    avanzar(1);
    datos(await accionesComo(gestor()).traspasar(haciaNuble([traspasada])));

    const permisos: ClaveDePermiso[] = [
      'tarjetas.ver',
      'tarjetas.cambiar_estado',
      'tarjetas.editar',
      'tarjetas.ajustar_monto',
    ];
    const visorDelBiobio = contexto(encargado, permisos, BIOBIO);
    const visoraDeNuble = contexto(encargadaDeNuble, permisos, NUBLE);
    const visorMetropolitano = contexto(gestion, permisos, METROPOLITANA);
    const identificadores = async (usuario: ContextoDeUsuario) =>
      (await listarTarjetas(usuario, listado())).filas.map(({ identificador, unidad: de }) => [
        identificador,
        de,
      ]);

    // En el listado, con la unidad que la custodia ahora. La de Ñuble que nunca custodió, no.
    expect(await identificadores(visorDelBiobio)).toEqual([['GC-0001', DE_NUBLE]]);
    expect(await identificadores(visoraDeNuble)).toEqual([
      ['GC-0001', DE_NUBLE],
      ['GC-0002', DE_NUBLE],
    ]);
    expect(await identificadores(visorMetropolitano)).toEqual([]);

    // La ficha y la trazabilidad, sin acciones: el servidor las rechaza igual.
    expect(await obtenerFichaDeTarjeta(visorDelBiobio, traspasada.id)).toMatchObject({
      identificador: 'GC-0001',
      unidad: { codigo: 'R16' },
      acciones: NINGUNA_ACCION,
    });
    expect((await lineaDeTrazabilidad(visorDelBiobio, traspasada.id, movimientos()))?.total).toBe(
      2,
    );
    expect(
      rechazo(
        await accionesComo(visorDelBiobio).bloquear({
          tarjetaId: traspasada.id,
          version: 1,
          motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
          detalle: '',
          subestadoId: '',
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);

    // La unidad que la custodia ahora sí actúa: «Editar», porque nunca fue asignada.
    const enNuble = await obtenerFichaDeTarjeta(visoraDeNuble, traspasada.id);
    expect(enNuble?.acciones.bloquear).not.toBe(null);
    expect(enNuble?.acciones.editar).toBe(true);

    // Fuera del alcance de ambas unidades, no existe.
    expect(await obtenerFichaDeTarjeta(visorMetropolitano, traspasada.id)).toBe(null);
    expect(await obtenerFichaDeTarjeta(visorDelBiobio, deNuble.id)).toBe(null);
  });

  test('A.2 D.6 la trazabilidad muestra el traspaso en la etapa «Custodia», con quién entrega, quién recibe y el folio de su comprobante', async () => {
    const tarjeta = await registrar('GC-0001');
    avanzar(1);
    datos(
      await accionesComo(gestor()).traspasar(haciaNuble([tarjeta], { observacion: OBSERVACION })),
    );

    const linea = await lineaDeTrazabilidad(gestor(), tarjeta.id, movimientos());
    expect(linea?.total).toBe(2);
    expect(linea?.pasos[1]).toEqual({
      id: expect.any(String),
      fecha: minuto(1),
      etapa: 'Custodia',
      titulo: 'Traspaso de custodia',
      descripcion: [
        `La custodia pasó de ${DEL_BIOBIO} a ${DE_NUBLE}.`,
        `Entregó ${encargado.nombre} y recibió ${encargadaDeNuble.nombre}.`,
        'Comprobante de traspaso TRA-2026-000001.',
        `Observación: ${OBSERVACION}`,
      ],
      motivo: null,
      estado: { etiqueta: 'Disponible', tono: expect.any(String) },
      usuario: gestion.nombre,
    });
  });
});

describe('D.6 listado, comprobante y formulario', () => {
  test('D.6 el listado de traspasos muestra los que salen de las unidades del alcance o llegan a ellas, con búsqueda por folio, filtros y orden', async () => {
    const [primera, segunda, tercera] = [
      await registrar('GC-0001'),
      await registrar('GC-0002'),
      await registrar('GC-0003'),
    ];
    const metropolitana = await registrar('GC-0004', r13);
    avanzar(1);
    const { id: primero } = datos(
      await accionesComo(gestor()).traspasar(haciaNuble([primera, segunda])),
    );
    avanzar(2);
    datos(await accionesComo(encargadoDelBiobio()).traspasar(haciaLaResidencia([tercera])));
    avanzar(3);
    datos(
      await accionesComo(gestor()).traspasar(
        haciaNuble([metropolitana], { entregadoPorId: gestion.id }),
      ),
    );

    const ve = (alcance: readonly string[]) => contexto(gestion, ['asignaciones.ver'], alcance);
    const folios = async (usuario: ContextoDeUsuario, busqueda: ParametrosDeBusqueda = {}) =>
      (await listarTraspasos(usuario, traspasos(busqueda))).filas.map(({ folio }) => folio);

    // Del más reciente al más antiguo, los que salen de las unidades del alcance o llegan a ellas.
    expect(await folios(ve(TODO_EL_PAIS))).toEqual([
      'TRA-2026-000003',
      'TRA-2026-000002',
      'TRA-2026-000001',
    ]);
    expect(await folios(ve(BIOBIO))).toEqual(['TRA-2026-000002', 'TRA-2026-000001']);
    expect(await folios(ve(NUBLE))).toEqual(['TRA-2026-000003', 'TRA-2026-000001']);
    expect(await folios(ve(METROPOLITANA))).toEqual(['TRA-2026-000003']);
    expect(await folios(ve(['/nac/r05/']))).toEqual([]);
    expect(await listarTraspasos(ve(BIOBIO), traspasos())).toEqual({
      total: 2,
      filas: [
        expect.objectContaining({ folio: 'TRA-2026-000002' }),
        {
          id: primero,
          folio: 'TRA-2026-000001',
          fecha: minuto(1),
          unidadOrigen: DEL_BIOBIO,
          unidadDestino: DE_NUBLE,
          entrega: encargado.nombre,
          recibe: encargadaDeNuble.nombre,
          tarjetas: 2,
          estado: EMITIDO,
        },
      ],
    });

    // Búsqueda por folio, sin distinguir mayúsculas ni espacios.
    expect(await folios(ve(TODO_EL_PAIS), { q: ' tra-2026-000002 ' })).toEqual(['TRA-2026-000002']);
    // La unidad del filtro puede ser la de origen o la de destino; una fuera del alcance no trae nada.
    expect(await folios(ve(TODO_EL_PAIS), { unidad: r16.id })).toEqual([
      'TRA-2026-000003',
      'TRA-2026-000001',
    ]);
    expect(await folios(ve(TODO_EL_PAIS), { unidad: residencia.id })).toEqual(['TRA-2026-000002']);
    expect(await folios(ve(BIOBIO), { unidad: r13.id })).toEqual([]);
    // Fechas en hora de Chile.
    expect(
      await folios(ve(TODO_EL_PAIS), { desde: '2026-12-08', hasta: '2026-12-08' }),
    ).toHaveLength(3);
    expect(await folios(ve(TODO_EL_PAIS), { desde: '2026-12-09' })).toEqual([]);
    expect(await folios(ve(TODO_EL_PAIS), { hasta: '2026-12-07' })).toEqual([]);
    // Por cantidad de tarjetas, y paginado en el servidor.
    expect(await folios(ve(TODO_EL_PAIS), { orden: 'tarjetas', dir: 'desc' })).toEqual([
      'TRA-2026-000001',
      'TRA-2026-000003',
      'TRA-2026-000002',
    ]);
    expect(
      await listarTraspasos(ve(TODO_EL_PAIS), traspasos({ tamano: '10', pagina: '2' })),
    ).toEqual({ filas: [], total: 3 });

    // El filtro ofrece las unidades del alcance.
    expect(
      (await opcionesDelListadoDeTraspasos(ve(BIOBIO))).unidades.map(({ etiqueta }) => etiqueta),
    ).toEqual([DEL_BIOBIO, RESIDENCIA]);
    expect(
      (await opcionesDelListadoDeTraspasos(ve(METROPOLITANA))).unidades.map(
        ({ etiqueta }) => etiqueta,
      ),
    ).toEqual([METROPOLITANA_R13]);

    // Sin el permiso para ver los traspasos, ni el listado ni sus opciones.
    const sinPermiso = contexto(gestion, ['asignaciones.traspasar', 'tarjetas.ver']);
    await expect(listarTraspasos(sinPermiso, traspasos())).rejects.toBeInstanceOf(ErrorSinPermiso);
    await expect(opcionesDelListadoDeTraspasos(sinPermiso)).rejects.toBeInstanceOf(ErrorSinPermiso);
  });

  test('D.6 el comprobante de traspaso muestra quién entrega, quién recibe y cada tarjeta con su monto, y su historial; fuera del alcance no existe', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002', r08, { montoInicial: '30.000' });
    avanzar(1);
    const { id } = datos(
      await accionesComo(gestor()).traspasar(
        haciaNuble([segunda, primera], { observacion: OBSERVACION }),
      ),
    );

    expect(
      await obtenerComprobanteDeTraspaso(
        contexto(encargado, ['asignaciones.ver', 'tarjetas.ver'], BIOBIO),
        id,
      ),
    ).toEqual({
      id,
      folio: 'TRA-2026-000001',
      fecha: minuto(1),
      estado: EMITIDO,
      unidadOrigen: DEL_BIOBIO,
      unidadDestino: DE_NUBLE,
      entrega: { nombre: encargado.nombre, cargo: 'Encargado' },
      recibe: { nombre: encargadaDeNuble.nombre, cargo: null },
      observacion: OBSERVACION,
      registradoPor: gestion.nombre,
      tarjetas: [
        { id: primera.id, identificador: 'GC-0001', monto: 50_000 },
        { id: segunda.id, identificador: 'GC-0002', monto: 30_000 },
      ],
      montoTotal: 80_000,
      enlazarTarjetas: true,
      // Sin `documentos.descargar`, la sección «Documentos» no se muestra (O.4).
      documentos: null,
    });
    // Desde la unidad de destino también. Sin permiso para ver tarjetas, no se enlazan.
    expect(
      await obtenerComprobanteDeTraspaso(
        contexto(encargadaDeNuble, ['asignaciones.ver'], NUBLE),
        id,
      ),
    ).toMatchObject({ folio: 'TRA-2026-000001', enlazarTarjetas: false });
    // Fuera del alcance, sin permiso o con un identificador que no es válido, no existe.
    expect(
      await obtenerComprobanteDeTraspaso(
        contexto(gestion, ['asignaciones.ver'], METROPOLITANA),
        id,
      ),
    ).toBe(null);
    expect(await obtenerComprobanteDeTraspaso(contexto(gestion, ['tarjetas.ver']), id)).toBe(null);
    expect(
      await obtenerComprobanteDeTraspaso(
        contexto(gestion, ['asignaciones.ver']),
        'TRA-2026-000001',
      ),
    ).toBe(null);

    // Su historial: el registro en la bitácora de auditoría.
    expect(
      await historialDeTraspaso(contexto(encargado, ['asignaciones.ver'], BIOBIO), id, historial()),
    ).toMatchObject({
      registro: { id, folio: 'TRA-2026-000001' },
      total: 1,
      filas: [
        {
          modulo: 'asignaciones',
          accion: 'TRASPASAR',
          registro: { tipo: 'Traspaso', id, folio: 'TRA-2026-000001' },
          descripcion: 'Registró el traspaso de custodia TRA-2026-000001: 2 tarjetas de R08 a R16',
          usuario: { nombre: gestion.nombre },
          resultado: 'OK',
        },
      ],
    });
    expect(
      await historialDeTraspaso(
        contexto(gestion, ['asignaciones.ver'], METROPOLITANA),
        id,
        historial(),
      ),
    ).toBe(null);
  });

  test('D.6 el formulario ofrece las unidades, las personas y las tarjetas Disponibles del alcance de quien registra', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002', r08, { fechaVencimiento: '2027-06-30' });
    const bloqueada = await registrar('GC-0003');
    await registrar('GC-0004', r16);
    await bloquear(bloqueada);
    const cerrada = await crearResidencia('RF-042');
    await desactivar(cerrada);
    const suplente = await persona('Suplente del Biobío', 'suplente@ejemplo.cl', r08);
    await db.user.update({ where: { id: suplente.id }, data: { estado: 'BLOQUEADO' } });
    const usuario = encargadoDelBiobio();

    // Unidades y personas del alcance: sin la residencia desactivada ni la cuenta bloqueada.
    const opciones = await opcionesParaTraspasar(usuario);
    expect(opciones.origenes).toEqual([{ valor: r08.id, etiqueta: DEL_BIOBIO }]);
    expect(opciones.destinos).toEqual([
      { valor: r08.id, etiqueta: DEL_BIOBIO, ruta: '/nac/r08/' },
      { valor: residencia.id, etiqueta: RESIDENCIA, ruta: '/nac/r08/rf-041/' },
    ]);
    expect(opciones.personas).toEqual([
      { valor: directora.id, etiqueta: `${directora.nombre} · RF-041`, ruta: '/nac/r08/rf-041/' },
      { valor: encargado.id, etiqueta: `${encargado.nombre} · R08`, ruta: '/nac/r08/' },
    ]);

    // Las tarjetas Disponibles de la unidad de origen, y quienes pueden entregarlas.
    expect(
      await tarjetasParaTraspasar(usuario, paraTraspasar({ origen: r08.id }), opciones.personas),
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
          fechaVencimiento: new Date('2027-06-30T00:00:00.000Z'),
          lote: null,
        },
      ],
      lotes: [],
      entregan: [{ valor: encargado.id, etiqueta: `${encargado.nombre} · R08` }],
    });
    // Búsqueda por identificador, sin distinguir mayúsculas.
    const buscadas = await tarjetasParaTraspasar(
      usuario,
      paraTraspasar({ origen: r08.id, q: 'gc-0002' }),
      opciones.personas,
    );
    expect(buscadas?.filas.map(({ identificador }) => identificador)).toEqual(['GC-0002']);
    // Sin unidad de origen, o con una fuera del alcance, no hay tarjetas que elegir.
    expect(await tarjetasParaTraspasar(usuario, paraTraspasar(), opciones.personas)).toBe(null);
    expect(
      await tarjetasParaTraspasar(usuario, paraTraspasar({ origen: r16.id }), opciones.personas),
    ).toBe(null);
  });
});
