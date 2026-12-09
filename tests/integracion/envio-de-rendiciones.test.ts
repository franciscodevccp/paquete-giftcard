import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { accionesDeCargaDeDocumentos } from '@/server/acciones/definiciones/carga-de-documentos';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeConfiguracion } from '@/server/acciones/definiciones/configuracion';
import { accionesDeDocumentos } from '@/server/acciones/definiciones/documentos';
import { accionesDeFlujos } from '@/server/acciones/definiciones/flujos';
import { accionesDeRendiciones } from '@/server/acciones/definiciones/rendiciones';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { LISTADO_DE_TARJETAS, listarTarjetas } from '@/server/consultas/listado-de-tarjetas';
import {
  LISTADO_DE_GASTOS,
  LISTADO_DE_RENDICIONES,
  listarRendiciones,
  obtenerDetalleDeRendicion,
} from '@/server/consultas/rendiciones';
import { LISTADO_DE_RESPALDOS, obtenerDocumentosDeLaRendicion } from '@/server/consultas/respaldos';
import { obtenerResumenDeTarjeta } from '@/server/consultas/tarjetas';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { emitirDocumentosPendientes } from '@/server/servicios/documentos-generados';
import { crearFlujosIniciales } from '@/server/servicios/flujos';
import { crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Validación de saldos y envío a revisión (T4.4: E.8, F.1; RN-37, RN-38, RN-43 a RN-46, RN-48 y
 * RN-69; supuestos de T4.4 en docs/05-reglas-de-negocio.md), y los dos criterios de T5.1 (G.1, L.3,
 * J.12: el flujo se elige al enviar y sus niveles se copian a la rendición). El encargado del Biobío
 * asigna tarjetas de $50.000 a la residencia RF-041 y las entrega a la directora el 08-12-2026; ella
 * las rinde el 10-12-2026, a mediodía en Chile, con los flujos de la semilla.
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
const DOCUMENTOS: ClaveDePermiso[] = [
  'documentos.ver',
  'documentos.descargar',
  'documentos.cargar',
];
/** Lo que tiene el rol «Responsable de rendición»: rinde, adjunta sus respaldos y la envía. */
const QUE_RINDE: ClaveDePermiso[] = [
  'rendiciones.ver',
  'rendiciones.crear',
  'rendiciones.enviar',
  ...DOCUMENTOS,
];
/** Un PDF mínimo, como respaldo de un gasto. */
const PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);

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
let boleta: string;
let catalogos: Catalogos | undefined;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
    await crearRolesDeSistema(tx);
    // «General» (dos niveles) y «Monto alto» (tres niveles, desde $500.000), como la semilla.
    await crearFlujosIniciales(tx);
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
  boleta = await valor('TIPO_DOCUMENTAL', 'BOLETA');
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

/** Registra tarjetas en todo el país. */
function gestor(): ContextoDeUsuario {
  return contexto(gestion, ['tarjetas.ver', 'tarjetas.crear']);
}

/** Asigna y entrega tarjetas, ajusta su monto y anula rendiciones en el Biobío. */
function encargadoDelBiobio(): ContextoDeUsuario {
  return contexto(
    encargado,
    [
      'tarjetas.ver',
      'tarjetas.ajustar_monto',
      'asignaciones.ver',
      'asignaciones.crear',
      'asignaciones.registrar_entrega',
      'rendiciones.ver',
      'rendiciones.anular',
    ],
    BIOBIO,
  );
}

/** La directora rinde las tarjetas a su cargo, como el rol «Responsable de rendición». */
function directoraQueRinde(permisos: readonly ClaveDePermiso[] = QUE_RINDE): ContextoDeUsuario {
  return contexto(directora, permisos, DE_LA_RESIDENCIA);
}

/** Otra persona de la residencia, con los mismos permisos, que no tiene la tarjeta a su cargo. */
function educadoraDeLaResidencia(): ContextoDeUsuario {
  return contexto(educadora, QUE_RINDE, DE_LA_RESIDENCIA);
}

/** Todos los permisos de la rendición y de los documentos, pero en Ñuble. */
function deNuble(): ContextoDeUsuario {
  return contexto(encargadaDeNuble, [...QUE_RINDE, 'rendiciones.anular'], NUBLE);
}

/** La administración nacional: flujos y parámetros. */
function administrador(): ContextoDeUsuario {
  return contexto(administracion, ['admin.flujos', 'admin.parametros', 'admin.unidades']);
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
    enviarRendicion: definirAccion(accionesDeRendiciones.enviarRendicion),
    cargar: definirAccion(accionesDeCargaDeDocumentos.cargarDocumento),
    verificar: definirAccion(accionesDeDocumentos.verificarDocumento),
    asignar: definirAccion(accionesDeAsignaciones.crearAsignacion),
    registrarEntrega: definirAccion(accionesDeAsignaciones.registrarEntrega),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    ajustarMonto: definirAccion(accionesDeTarjetas.ajustarMontoDeTarjeta),
    crearProveedor: definirAccion(adquisicion.crearProveedor),
    crearOrigen: definirAccion(adquisicion.crearOrigen),
    crearImputacion: definirAccion(adquisicion.crearImputacion),
    crearCuenta: definirAccion(adquisicion.crearCuenta),
    crearUnidad: definirAccion(accionesDeUnidades.crearUnidad),
    crearCentro: definirAccion(accionesDeUnidades.crearCentro),
    crearFlujo: definirAccion(accionesDeFlujos.crearFlujo),
    editarFlujo: definirAccion(accionesDeFlujos.editarFlujo),
    editarParametro: definirAccion(accionesDeConfiguracion.editarParametro),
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
    await accionesComo(administrador()).crearUnidad({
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
    await accionesComo(administrador()).crearCentro({ codigo, nombre, unidadId: de.id }),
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

/**
 * Una tarjeta de $50.000 registrada, asignada a la residencia y entregada a la directora el
 * 08-12-2026: queda a su cargo, Asignada y en la residencia. El reloj sigue en T0.
 */
async function entregada(
  identificador: string,
): Promise<{ tarjeta: Tarjeta; asignacion: Registro }> {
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
    }),
  );
  const tarjeta = { id, identificador };
  const asignacion = datos(
    await accionesComo(encargadoDelBiobio()).asignar({
      tarjetas: [{ tarjetaId: tarjeta.id, beneficiario: '' }],
      centroId: centroDeLaResidencia,
      responsableId: directora.id,
      finalidadId: finalidad,
      finalidadDetalle: '',
    }),
  );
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

/** «Agregar gasto» a la rendición: una boleta del 09-12-2026 por el monto escrito. */
function gastoDe(rendicion: { id: string }, monto: string, descripcion = 'Colaciones del paseo') {
  return {
    rendicionId: rendicion.id,
    fechaUtilizacion: '2026-12-09',
    descripcion,
    categoriaId: alimentacion,
    monto,
    tipoDocumento: 'BOLETA',
    numeroDocumento: '004512',
  };
}

/** Agrega el gasto como la directora y le adjunta una boleta en PDF, para poder enviarlo (RN-43). */
async function gastoConRespaldo(rendicion: { id: string }, monto: string, descripcion?: string) {
  const acciones = accionesComo(directoraQueRinde());
  const gasto = datos(await acciones.agregarGasto(gastoDe(rendicion, monto, descripcion)));
  datos(
    await acciones.cargar({
      archivo: new File([PDF], `boleta ${monto}.pdf`),
      vinculo: 'GASTO',
      vinculoId: gasto.id,
      tipoDocumentalId: boleta,
      origen: 'CARGA',
    }),
  );
  return gasto;
}

/** La versión vigente de la rendición, como la tiene la pantalla. */
async function versionDe(rendicion: { id: string }): Promise<number> {
  const { version } = await db.rendicion.findUniqueOrThrow({
    where: { id: rendicion.id },
    select: { version: true },
  });
  return version;
}

/** «Enviar a revisión» como la directora, en la versión vigente. */
async function enviar(
  rendicion: { id: string },
  tipo: 'PARCIAL' | 'FINAL' = 'PARCIAL',
  usuario: ContextoDeUsuario = directoraQueRinde(),
) {
  return accionesComo(usuario).enviarRendicion({
    rendicionId: rendicion.id,
    version: await versionDe(rendicion),
    tipo,
    sinMasGastos: tipo === 'FINAL',
  });
}

/** Cambia un parámetro como la administración: «si» o «no» en los booleanos. */
async function editarParametro(clave: string, valorNuevo: string): Promise<void> {
  const { id, version } = await db.parametro.findUniqueOrThrow({
    where: { clave },
    select: { id: true, version: true },
  });
  datos(await accionesComo(administrador()).editarParametro({ id, version, valor: valorNuevo }));
}

function totalesDe(tarjeta: Tarjeta) {
  return db.tarjeta.findUniqueOrThrow({
    where: { id: tarjeta.id },
    select: {
      montoInicial: true,
      totalGastado: true,
      totalEnRevision: true,
      totalAceptado: true,
      totalRechazado: true,
    },
  });
}

function leerRendicion(rendicion: { id: string }) {
  return db.rendicion.findUniqueOrThrow({ where: { id: rendicion.id } });
}

function nivelesDe(rendicion: { id: string }) {
  return db.rendicionNivel.findMany({
    where: { rendicionId: rendicion.id },
    orderBy: { orden: 'asc' },
    select: {
      orden: true,
      nombre: true,
      rolId: true,
      alcance: true,
      plazoDiasHabiles: true,
      requiereFirma: true,
      estado: true,
    },
  });
}

const gastos = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_GASTOS);
const rendiciones = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_RENDICIONES);

async function detalle(rendicion: { id: string }, usuario = directoraQueRinde()) {
  const leido = await obtenerDetalleDeRendicion(usuario, rendicion.id, gastos());
  if (!leido) throw new Error('La rendición no se ve.');
  return leido;
}

/** El saldo disponible de la tarjeta según el listado y el resumen de su ficha. */
async function saldoEnLaFicha(tarjeta: Tarjeta): Promise<{ listado?: number; resumen?: number }> {
  const quien = contexto(encargado, ['tarjetas.ver'], BIOBIO);
  const { filas } = await listarTarjetas(
    quien,
    leerParametrosDeListado({ q: tarjeta.identificador }, LISTADO_DE_TARJETAS),
  );
  const resumen = await obtenerResumenDeTarjeta(quien, tarjeta.id);
  return { listado: filas[0]?.saldoDisponible, resumen: resumen?.saldoDisponible };
}

describe('E.8 RN-37 el saldo disponible al guardar un gasto', () => {
  test('E.8 RN-37 caso C-05: con $5.000 disponibles, un gasto mayor se rechaza e informa el saldo disponible', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador('GC-DEMO-0101');
    const acciones = accionesComo(directoraQueRinde());
    datos(await acciones.agregarGasto(gastoDe(rendicion, '45.000')));
    expect((await detalle(rendicion)).tarjeta.saldoDisponible).toBe(5_000);

    expect(rechazo(await acciones.agregarGasto(gastoDe(rendicion, '5.001')))).toMatchObject({
      tipo: 'VALIDACION',
      mensaje: 'Revise los datos marcados.',
      campos: { monto: ['El monto supera el saldo disponible de la tarjeta, $5.000.'] },
    });
    expect(await db.gasto.count({ where: { rendicionId: rendicion.id } })).toBe(1);
    expect((await totalesDe(tarjeta)).totalGastado).toBe(45_000);

    // El saldo justo se admite, y la tarjeta queda sin saldo.
    datos(await acciones.agregarGasto(gastoDe(rendicion, '5.000')));
    expect(await totalesDe(tarjeta)).toMatchObject({ totalGastado: 50_000 });
    expect((await detalle(rendicion)).tarjeta.saldoDisponible).toBe(0);
    expect(rechazo(await acciones.agregarGasto(gastoDe(rendicion, '1')))).toMatchObject({
      campos: { monto: ['El monto supera el saldo disponible de la tarjeta, $0.'] },
    });
  });

  test('E.8 RN-37 al editar un gasto, el monto nuevo admite el saldo disponible más su monto anterior', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const gasto = datos(await acciones.agregarGasto(gastoDe(rendicion, '40.000')));
    const edicion = (version: number, monto: string) => ({
      ...gastoDe(rendicion, monto),
      rendicionId: undefined,
      gastoId: gasto.id,
      version,
    });

    // Disponibles: $10.000, más los $40.000 del propio gasto.
    expect(rechazo(await acciones.editarGasto(edicion(0, '50.001')))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { monto: ['El monto supera el saldo disponible de la tarjeta, $50.000.'] },
    });
    datos(await acciones.editarGasto(edicion(0, '50.000')));
    expect((await totalesDe(tarjeta)).totalGastado).toBe(50_000);
    datos(await acciones.editarGasto(edicion(1, '12.000')));
    expect((await totalesDe(tarjeta)).totalGastado).toBe(12_000);
  });

  test('E.8 F.1 RN-69 ejemplo numérico de docs/05 con los servicios: tres gastos dejan el saldo disponible en $8.520', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    for (const monto of ['18.990', '12.500', '9.990']) {
      datos(await acciones.agregarGasto(gastoDe(rendicion, monto)));
    }

    expect(await totalesDe(tarjeta)).toEqual({
      montoInicial: 50_000,
      totalGastado: 41_480,
      totalEnRevision: 0,
      totalAceptado: 0,
      totalRechazado: 0,
    });
    const leido = await detalle(rendicion);
    expect(leido).toMatchObject({
      totalDeGastos: 41_480,
      cantidadDeGastos: 3,
      gastosDeOtrasRendiciones: 0,
      tarjeta: { montoInicial: 50_000, totalGastado: 41_480, saldoDisponible: 8_520 },
    });
    // El listado y la ficha de la tarjeta dicen la misma cifra (RN-69).
    expect(await saldoEnLaFicha(tarjeta)).toEqual({ listado: 8_520, resumen: 8_520 });
  });

  test('E.8 RN-38 RN-69 los totales de la tarjeta se recalculan al agregar, editar, quitar, anular y enviar', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const primero = await gastoConRespaldo(rendicion, '18.990');
    const segundo = datos(await acciones.agregarGasto(gastoDe(rendicion, '12.500')));
    expect((await totalesDe(tarjeta)).totalGastado).toBe(31_490);

    datos(
      await acciones.editarGasto({
        ...gastoDe(rendicion, '10.000'),
        rendicionId: undefined,
        gastoId: segundo.id,
        version: 0,
      }),
    );
    expect((await totalesDe(tarjeta)).totalGastado).toBe(28_990);
    datos(
      await acciones.quitarGasto({
        gastoId: segundo.id,
        version: 1,
        motivo: 'La boleta se registró dos veces.',
      }),
    );
    expect((await totalesDe(tarjeta)).totalGastado).toBe(18_990);

    datos(await enviar(rendicion));
    expect(await totalesDe(tarjeta)).toMatchObject({
      totalGastado: 18_990,
      totalEnRevision: 18_990,
    });
    expect(await db.gasto.findUniqueOrThrow({ where: { id: primero.id } })).toMatchObject({
      estado: 'EN_REVISION',
      version: 1,
    });

    // Resuelta la parcial, la tarjeta admite otra rendición (RN-47, RN-68), que ve lo rendido antes
    // (RN-38). Hasta la bandeja de la fase 5 (T5.2), la aceptación se simula en la base.
    await clienteDueno().$executeRaw`
      UPDATE rendicion SET estado = 'ACEPTADA' WHERE id = ${rendicion.id}::uuid`;
    const otra = datos(await acciones.crearRendicion({ tarjetaId: tarjeta.id }));
    datos(await acciones.agregarGasto(gastoDe(otra, '5.000')));
    expect(await detalle(otra)).toMatchObject({
      totalDeGastos: 5_000,
      gastosDeOtrasRendiciones: 18_990,
      tarjeta: { totalGastado: 23_990, saldoDisponible: 26_010 },
    });
    datos(
      await accionesComo(encargadoDelBiobio()).anularRendicion({
        rendicionId: otra.id,
        version: await versionDe(otra),
        motivo: 'La directora la creó por error.',
      }),
    );
    expect(await totalesDe(tarjeta)).toMatchObject({
      totalGastado: 18_990,
      totalEnRevision: 18_990,
    });
    expect(await saldoEnLaFicha(tarjeta)).toEqual({ listado: 31_010, resumen: 31_010 });
  });

  test('E.8 RN-69 «Ajustar monto» no deja el saldo disponible bajo cero', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    datos(await accionesComo(directoraQueRinde()).agregarGasto(gastoDe(rendicion, '30.000')));
    const ajuste = async (montoNuevo: string) => {
      const { version } = await db.tarjeta.findUniqueOrThrow({ where: { id: tarjeta.id } });
      return accionesComo(encargadoDelBiobio()).ajustarMonto({
        tarjetaId: tarjeta.id,
        version,
        montoNuevo,
        detalle: 'Corrección del monto según la orden de compra.',
      });
    };

    expect(rechazo(await ajuste('29.999'))).toMatchObject({
      tipo: 'VALIDACION',
      mensaje: 'Revise los datos marcados.',
      campos: {
        montoNuevo: [
          'Los gastos de la tarjeta suman $30.000: el monto asignado no puede ser menor, porque dejaría el saldo disponible bajo cero.',
        ],
      },
    });
    datos(await ajuste('30.000'));
    expect(await totalesDe(tarjeta)).toMatchObject({ montoInicial: 30_000, totalGastado: 30_000 });
    expect((await detalle(rendicion)).tarjeta.saldoDisponible).toBe(0);
  });
});

describe('E.8 RN-43 a RN-46 enviar a revisión', () => {
  test('E.8 RN-44 RN-45 RN-46 quien rinde envía la parcial: queda «En revisión» en el nivel 1 del flujo, con sus niveles copiados y sus gastos en revisión', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    await gastoConRespaldo(rendicion, '18.990', 'Colaciones del paseo');
    await gastoConRespaldo(rendicion, '12.500', 'Útiles de aseo');
    const general = await db.flujoAprobacion.findFirstOrThrow({ where: { nombre: 'General' } });
    const [revisor, aprobador] = await Promise.all([
      db.rol.findUniqueOrThrow({ where: { nombre: 'Revisor' } }),
      db.rol.findUniqueOrThrow({ where: { nombre: 'Aprobador' } }),
    ]);
    const antes = await versionDe(rendicion);

    expect(datos(await enviar(rendicion))).toEqual({
      id: rendicion.id,
      folio: rendicion.folio,
      tipo: 'PARCIAL',
      nivel: '1 · Revisión regional',
      gastos: 2,
    });

    expect(await leerRendicion(rendicion)).toMatchObject({
      estado: 'EN_REVISION',
      tipo: 'PARCIAL',
      nivelActual: 1,
      flujoId: general.id,
      numeroEnvio: 1,
      enviadaEn: HOY,
      totalDeclarado: 31_490,
      saldoNoUtilizadoDeclarado: null,
      version: antes + 1,
    });
    expect(await nivelesDe(rendicion)).toEqual([
      {
        orden: 1,
        nombre: 'Revisión regional',
        rolId: revisor.id,
        alcance: 'DIRECCION_REGIONAL',
        plazoDiasHabiles: 5,
        requiereFirma: false,
        estado: 'PENDIENTE',
      },
      {
        orden: 2,
        nombre: 'Aprobación regional',
        rolId: aprobador.id,
        alcance: 'DIRECCION_REGIONAL',
        plazoDiasHabiles: 5,
        requiereFirma: true,
        estado: 'PENDIENTE',
      },
    ]);
    expect(
      await db.gasto.findMany({ where: { rendicionId: rendicion.id }, select: { estado: true } }),
    ).toEqual([{ estado: 'EN_REVISION' }, { estado: 'EN_REVISION' }]);
    expect(await totalesDe(tarjeta)).toMatchObject({
      totalGastado: 31_490,
      totalEnRevision: 31_490,
    });

    // La bitácora: el envío de la rendición y el de cada gasto, en la misma operación.
    const eventos = await db.eventoAuditoria.findMany({
      where: { modulo: 'rendiciones', accion: 'ENVIAR', resultado: 'OK' },
      orderBy: { id: 'asc' },
    });
    expect(eventos.map((evento) => evento.entidadTipo)).toEqual(['Rendicion', 'Gasto', 'Gasto']);
    expect(eventos[0]).toMatchObject({
      usuarioId: directora.id,
      entidadId: rendicion.id,
      entidadFolio: rendicion.folio,
      descripcion: `Envió a revisión la rendición parcial ${rendicion.folio} de la tarjeta GC-0001, con 2 gastos por $31.490`,
      datosAntes: { estado: 'Borrador' },
      datosDespues: {
        estado: 'En revisión',
        tipo: 'Parcial',
        flujo: 'General',
        nivel: '1 · Revisión regional',
        gastos: '2 gastos',
        totalDeclarado: '$31.490',
      },
    });

    // Enviada, el detalle muestra su envío y ya no ofrece cambios; el listado, su fecha y su nivel.
    expect(await detalle(rendicion)).toMatchObject({
      borrador: false,
      puedeRegistrarGastos: false,
      envioPosible: null,
      envio: {
        tipo: 'Parcial',
        enviadaEn: HOY,
        numeroEnvio: 1,
        flujo: 'General',
        nivelActual: '1 · Revisión regional',
        cantidadDeNiveles: 2,
        totalDeclarado: 31_490,
        saldoNoUtilizadoDeclarado: null,
      },
    });
    const { filas } = await listarRendiciones(
      directoraQueRinde(),
      rendiciones({ orden: 'envio', dir: 'desc' }),
    );
    expect(filas).toEqual([
      expect.objectContaining({
        folio: rendicion.folio,
        totalDeclarado: 31_490,
        enviadaEn: HOY,
        nivelActual: '1 · Revisión regional',
      }),
    ]);
    expect(
      rechazo(await accionesComo(directoraQueRinde()).agregarGasto(gastoDe(rendicion, '1.000'))),
    ).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO' });
    expect(await db.gasto.count({ where: { rendicionId: rendicion.id } })).toBe(2);
  });

  test('E.8 RN-44 S-06 la final declara el saldo no utilizado y la tarjeta no admite otra rendición', async () => {
    const { tarjeta, rendicion } = await rendicionEnBorrador();
    await gastoConRespaldo(rendicion, '41.480');
    const acciones = accionesComo(directoraQueRinde());

    // La final exige declarar que no habrá más gastos.
    expect(
      rechazo(
        await acciones.enviarRendicion({
          rendicionId: rendicion.id,
          version: await versionDe(rendicion),
          tipo: 'FINAL',
          sinMasGastos: false,
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        sinMasGastos: [
          'Para enviar la rendición final, declare que no habrá más gastos con esta tarjeta.',
        ],
      },
    });
    expect(datos(await enviar(rendicion, 'FINAL'))).toMatchObject({ tipo: 'FINAL' });
    expect(await leerRendicion(rendicion)).toMatchObject({
      tipo: 'FINAL',
      totalDeclarado: 41_480,
      saldoNoUtilizadoDeclarado: 8_520,
    });
    expect((await detalle(rendicion)).envio).toMatchObject({
      tipo: 'Final',
      saldoNoUtilizadoDeclarado: 8_520,
    });

    expect(rechazo(await acciones.crearRendicion({ tarjetaId: tarjeta.id }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: `La tarjeta GC-0001 ya tiene la rendición final ${rendicion.folio}: no admite otra rendición.`,
    });
    expect(await db.rendicion.count({ where: { tarjetaId: tarjeta.id } })).toBe(1);
  });

  test('E.8 RN-44 S-06 con «Rendiciones parciales» apagado, solo se envía la final', async () => {
    const { rendicion } = await rendicionEnBorrador();
    await gastoConRespaldo(rendicion, '10.000');
    await editarParametro('rendicion.permite_parcial', 'no');

    expect((await detalle(rendicion)).envioPosible).toEqual({
      impedimento: null,
      permiteParcial: false,
      gastos: 1,
      total: 10_000,
    });
    expect(rechazo(await enviar(rendicion, 'PARCIAL'))).toMatchObject({
      tipo: 'VALIDACION',
      mensaje: 'Revise los datos marcados.',
      campos: { tipo: ['La plataforma admite solo rendiciones finales: elija «Final».'] },
    });
    expect((await leerRendicion(rendicion)).estado).toBe('BORRADOR');
    datos(await enviar(rendicion, 'FINAL'));
    expect((await leerRendicion(rendicion)).estado).toBe('EN_REVISION');
  });

  test('E.8 RN-43 una rendición sin gastos, o con un gasto sin respaldo, no se envía; con el parámetro apagado se envía sin respaldos', async () => {
    const { rendicion } = await rendicionEnBorrador();
    const acciones = accionesComo(directoraQueRinde());
    const sinGastos = `La rendición ${rendicion.folio} no tiene gastos: agregue al menos uno antes de enviarla.`;
    expect((await detalle(rendicion)).envioPosible?.impedimento).toBe(sinGastos);
    expect(rechazo(await enviar(rendicion))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: sinGastos,
    });

    // Un gasto quitado no cuenta; uno registrado sin respaldo impide el envío.
    const quitado = datos(await acciones.agregarGasto(gastoDe(rendicion, '2.000')));
    datos(
      await acciones.quitarGasto({
        gastoId: quitado.id,
        version: 0,
        motivo: 'La compra se devolvió en la tienda.',
      }),
    );
    await gastoConRespaldo(rendicion, '18.990');
    datos(await acciones.agregarGasto(gastoDe(rendicion, '12.500')));
    const sinRespaldo = `1 gasto no tiene respaldo: adjunte al menos uno a cada gasto antes de enviar la rendición ${rendicion.folio}.`;
    expect((await detalle(rendicion)).envioPosible).toMatchObject({
      impedimento: sinRespaldo,
      gastos: 2,
      total: 31_490,
    });
    expect(rechazo(await enviar(rendicion))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: sinRespaldo,
    });
    expect((await leerRendicion(rendicion)).estado).toBe('BORRADOR');

    await editarParametro('rendicion.exige_respaldo_por_gasto', 'no');
    expect((await detalle(rendicion)).envioPosible?.impedimento).toBeNull();
    expect(datos(await enviar(rendicion))).toMatchObject({ gastos: 2 });
    expect((await leerRendicion(rendicion)).totalDeclarado).toBe(31_490);
  });

  test('E.8 enviar exige el permiso, el alcance, ser quien rinde, la versión vigente y un borrador', async () => {
    const { rendicion } = await rendicionEnBorrador();
    await gastoConRespaldo(rendicion, '10.000');

    expect(
      rechazo(
        await enviar(
          rendicion,
          'PARCIAL',
          directoraQueRinde(['rendiciones.ver', 'rendiciones.crear', ...DOCUMENTOS]),
        ),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(rechazo(await enviar(rendicion, 'PARCIAL', deNuble()))).toMatchObject(NO_ENCONTRADO);
    expect(rechazo(await enviar(rendicion, 'PARCIAL', educadoraDeLaResidencia()))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: `La rendición ${rendicion.folio} es de Directora de la residencia: solo esa persona la envía a revisión.`,
    });
    expect(
      rechazo(
        await accionesComo(directoraQueRinde()).enviarRendicion({
          rendicionId: rendicion.id,
          version: (await versionDe(rendicion)) - 1,
          tipo: 'PARCIAL',
          sinMasGastos: false,
        }),
      ),
    ).toMatchObject(CONFLICTO);
    expect(await leerRendicion(rendicion)).toMatchObject({ estado: 'BORRADOR', tipo: null });
    expect(await db.rendicionNivel.count()).toBe(0);
    expect(await db.eventoAuditoria.count({ where: { accion: 'ENVIAR', resultado: 'OK' } })).toBe(
      0,
    );

    datos(await enviar(rendicion));
    expect(rechazo(await enviar(rendicion))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: `La rendición ${rendicion.folio} está «En revisión»: solo se envía un borrador.`,
    });
    expect(await db.rendicionNivel.count()).toBe(2);
  });
});

describe('G.1 L.3 J.12 RN-45 el flujo se elige al enviar y sus niveles se copian (criterios de T5.1)', () => {
  /** Los niveles del flujo, como los envía el formulario de `/administracion/flujos`. */
  async function nivelesDelFormulario(nombres: readonly string[]) {
    const revisor = await db.rol.findUniqueOrThrow({ where: { nombre: 'Revisor' } });
    const aprobador = await db.rol.findUniqueOrThrow({ where: { nombre: 'Aprobador' } });
    return nombres.map((nombre, indice) => ({
      nombre,
      rolId: indice === 0 ? revisor.id : aprobador.id,
      alcance: indice === nombres.length - 1 ? 'NACIONAL' : 'DIRECCION_REGIONAL',
      plazoDiasHabiles: String(3 + indice),
      requiereFirma: indice === nombres.length - 1,
    }));
  }

  test('G.1 L.3 un flujo de tres niveles creado por la administración hace que una rendición nueva pase por los tres', async () => {
    const { id: flujoId } = datos(
      await accionesComo(administrador()).crearFlujo({
        nombre: 'Residencias',
        prioridad: '20',
        tipoUnidad: 'RESIDENCIA_FAMILIAR',
        regionCodigo: '',
        montoDesde: '',
        montoHasta: '',
        niveles: await nivelesDelFormulario([
          'Revisión de la residencia',
          'Aprobación regional',
          'Aprobación nacional',
        ]),
      }),
    );
    const { rendicion } = await rendicionEnBorrador();
    await gastoConRespaldo(rendicion, '10.000');

    expect(datos(await enviar(rendicion))).toMatchObject({
      nivel: '1 · Revisión de la residencia',
    });
    expect((await leerRendicion(rendicion)).flujoId).toBe(flujoId);
    expect((await nivelesDe(rendicion)).map(({ orden, nombre }) => `${orden} · ${nombre}`)).toEqual(
      ['1 · Revisión de la residencia', '2 · Aprobación regional', '3 · Aprobación nacional'],
    );
    expect((await detalle(rendicion)).envio).toMatchObject({
      flujo: 'Residencias',
      nivelActual: '1 · Revisión de la residencia',
      cantidadDeNiveles: 3,
    });
  });

  test('G.1 J.12 cambiar un flujo no altera las rendiciones ya enviadas', async () => {
    const { rendicion: enviada } = await rendicionEnBorrador('GC-0001');
    await gastoConRespaldo(enviada, '10.000');
    datos(await enviar(enviada));
    const copiados = await nivelesDe(enviada);

    // La administración cambia el flujo general: otro nombre de nivel y un tercer nivel.
    const general = await db.flujoAprobacion.findFirstOrThrow({ where: { nombre: 'General' } });
    datos(
      await accionesComo(administrador()).editarFlujo({
        id: general.id,
        version: general.version,
        nombre: 'General',
        prioridad: String(general.prioridad),
        tipoUnidad: '',
        regionCodigo: '',
        montoDesde: '',
        montoHasta: '',
        niveles: await nivelesDelFormulario([
          'Revisión de la unidad',
          'Aprobación regional',
          'Aprobación nacional',
        ]),
      }),
    );

    expect(await nivelesDe(enviada)).toEqual(copiados);
    expect((await detalle(enviada)).envio).toMatchObject({
      nivelActual: '1 · Revisión regional',
      cantidadDeNiveles: 2,
    });

    // Una rendición enviada después toma el flujo como quedó.
    vi.setSystemTime(T0);
    const { rendicion: nueva } = await rendicionEnBorrador('GC-0002');
    await gastoConRespaldo(nueva, '10.000');
    datos(await enviar(nueva));
    expect((await nivelesDe(nueva)).map(({ nombre }) => nombre)).toEqual([
      'Revisión de la unidad',
      'Aprobación regional',
      'Aprobación nacional',
    ]);
  });
});

describe('E.8 RN-48 comprobante de rendición enviada', () => {
  test('E.8 RN-48 al enviar se genera el comprobante con su código de verificación, que se verifica dentro del alcance', async () => {
    const { rendicion } = await rendicionEnBorrador();
    await gastoConRespaldo(rendicion, '18.990');
    datos(await enviar(rendicion));

    const comprobantes = await db.documento.findMany({
      where: { rendicionId: rendicion.id, plantilla: 'COMPROBANTE_RENDICION' },
    });
    expect(comprobantes).toHaveLength(1);
    const [comprobante] = comprobantes;
    expect(comprobante).toMatchObject({
      origen: 'GENERADO',
      unidadId: residencia.id,
      gastoId: null,
      tarjetaId: null,
      estado: 'VIGENTE',
    });
    const codigo = comprobante?.codigoVerificacion ?? '';
    expect(codigo).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(JSON.stringify(comprobante?.contenido)).toContain(rendicion.folio);

    // El detalle lo ofrece para descargar; la pestaña «Documentos» sigue con solo los respaldos.
    expect((await detalle(rendicion)).documentos).toEqual([
      {
        plantilla: 'COMPROBANTE_RENDICION',
        titulo: 'Comprobante de rendición enviada',
        emitido: { id: comprobante?.id, codigo, emitidoEn: expect.any(Date) },
      },
    ]);
    const documentos = await obtenerDocumentosDeLaRendicion(
      directoraQueRinde(),
      rendicion.id,
      leerParametrosDeListado({}, LISTADO_DE_RESPALDOS),
    );
    expect(documentos?.respaldos?.total).toBe(1);

    // Se verifica con alcance sobre la rendición; fuera de él, «no encontrado».
    expect(datos(await accionesComo(directoraQueRinde()).verificar({ codigo }))).toMatchObject({
      autentico: true,
      documento: { titulo: 'Comprobante de rendición enviada', folio: rendicion.folio },
      registro: { tipo: 'Rendicion', folio: rendicion.folio, ruta: `/rendiciones/${rendicion.id}` },
      descargar: true,
    });
    expect(rechazo(await accionesComo(deNuble()).verificar({ codigo }))).toMatchObject(
      NO_ENCONTRADO,
    );

    // El reintento de los pendientes no lo duplica.
    await emitirDocumentosPendientes();
    expect(
      await db.documento.count({
        where: { rendicionId: rendicion.id, plantilla: 'COMPROBANTE_RENDICION' },
      }),
    ).toBe(1);
  });
});

describe('E.8 la base sostiene los saldos y el envío', () => {
  test('E.8 RN-69 la base rechaza totales negativos, fuera de lo gastado o que dejan el saldo bajo cero', async () => {
    const { tarjeta } = await rendicionEnBorrador();
    const cambiar = (data: Record<string, number>) =>
      db.tarjeta.update({ where: { id: tarjeta.id }, data });

    await expect(cambiar({ totalGastado: 50_001 })).rejects.toThrow(/tarjeta_saldo_disponible/);
    await expect(cambiar({ totalAceptado: -1 })).rejects.toThrow(/tarjeta_totales_no_negativos/);
    await expect(cambiar({ totalGastado: 1_000, totalEnRevision: 1_001 })).rejects.toThrow(
      /tarjeta_totales_dentro_de_lo_gastado/,
    );
    await expect(
      cambiar({ totalGastado: 1_000, totalAceptado: 600, totalRechazado: 401 }),
    ).rejects.toThrow(/tarjeta_totales_dentro_de_lo_gastado/);
    expect((await totalesDe(tarjeta)).totalGastado).toBe(0);
  });

  test('E.8 RN-44 RN-45 la base exige el envío completo y el saldo declarado solo en la final, y nadie cambia los niveles copiados', async () => {
    const { rendicion } = await rendicionEnBorrador();
    await gastoConRespaldo(rendicion, '10.000');
    const cambiar = (data: Record<string, unknown>) =>
      db.rendicion.update({ where: { id: rendicion.id }, data });

    // En borrador no hay datos del envío, y enviada los tiene todos.
    await expect(cambiar({ tipo: 'PARCIAL' })).rejects.toThrow(/rendicion_envio/);
    await expect(cambiar({ estado: 'EN_REVISION' })).rejects.toThrow(/rendicion_envio/);

    datos(await enviar(rendicion));
    await expect(cambiar({ totalDeclarado: 0 })).rejects.toThrow(/rendicion_envio/);
    await expect(cambiar({ saldoNoUtilizadoDeclarado: 40_000 })).rejects.toThrow(
      /rendicion_saldo_no_utilizado_declarado/,
    );
    await expect(cambiar({ tipo: 'FINAL' })).rejects.toThrow(
      /rendicion_saldo_no_utilizado_declarado/,
    );
    await expect(
      db.rendicionNivel.updateMany({
        where: { rendicionId: rendicion.id },
        data: { nombre: 'Otro nivel' },
      }),
    ).rejects.toThrow(/permission denied for table rendicion_nivel/);
    await expect(
      db.rendicionNivel.deleteMany({ where: { rendicionId: rendicion.id } }),
    ).rejects.toThrow(/permission denied for table rendicion_nivel/);
    await expect(
      clienteDueno().rendicionNivel.updateMany({
        where: { rendicionId: rendicion.id },
        data: { plazoDiasHabiles: 0 },
      }),
    ).rejects.toThrow(/rendicion_nivel_plazo/);
    expect(await nivelesDe(rendicion)).toHaveLength(2);
  });

  test('E.8 RN-48 la base admite un comprobante por rendición, vinculado solo a ella', async () => {
    const { rendicion, tarjeta } = await rendicionEnBorrador();
    await gastoConRespaldo(rendicion, '10.000');
    datos(await enviar(rendicion));
    const comprobante = await db.documento.findFirstOrThrow({
      where: { rendicionId: rendicion.id, plantilla: 'COMPROBANTE_RENDICION' },
    });
    const base = {
      tipoDocumentalId: comprobante.tipoDocumentalId,
      origen: 'GENERADO' as const,
      plantilla: 'COMPROBANTE_RENDICION' as const,
      nombreOriginal: 'prueba.pdf',
      mime: 'application/pdf',
      tamanoBytes: 1,
      sha256: 'a'.repeat(64),
      contenido: { prueba: true },
      huellaContenido: 'b'.repeat(64),
      unidadId: residencia.id,
    };
    const insertar = (cambios: Record<string, unknown>) =>
      clienteDueno().documento.create({
        data: { ...base, claveAlmacen: `2026/12/${randomUUID()}`, ...cambios } as never,
      });

    // Un segundo comprobante de la misma rendición.
    await expect(
      insertar({ rendicionId: rendicion.id, codigoVerificacion: '0000-0000-0002' }),
    ).rejects.toMatchObject({ code: 'P2002' });
    // Un comprobante de rendición vinculado a una tarjeta.
    await expect(
      insertar({
        rendicionId: rendicion.id,
        tarjetaId: tarjeta.id,
        codigoVerificacion: '0000-0000-0003',
      }),
    ).rejects.toThrow(/documento_plantilla_de_su_registro/);
  });
});
