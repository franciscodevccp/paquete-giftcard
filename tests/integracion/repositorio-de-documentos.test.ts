import { createHash, randomUUID } from 'node:crypto';

import sharp from 'sharp';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  COLUMNAS_DE_LA_CARGA_DE_TARJETAS,
  type ColumnaDeCargaDeTarjetas,
} from '@/lib/carga-de-tarjetas';
import { nombreDelDocumento } from '@/lib/documentos';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { accionesDeCargaDeDocumentos } from '@/server/acciones/definiciones/carga-de-documentos';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeDocumentos } from '@/server/acciones/definiciones/documentos';
import { accionesDeRendiciones } from '@/server/acciones/definiciones/rendiciones';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { almacen } from '@/server/almacenamiento';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import {
  LISTADO_DE_DOCUMENTOS,
  LISTADO_DE_DOCUMENTOS_DEL_REGISTRO,
  listarDocumentos,
  opcionesDelRepositorio,
  type VinculoDelDocumento,
} from '@/server/consultas/repositorio-de-documentos';
import { db } from '@/server/db';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { asignarDePrueba } from './utilidades/asignaciones';
import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Repositorio de documentos (T8.1: I.5, I.6, I.7; docs/05-reglas-de-negocio.md, sección 7): el
 * listado `/documentos` y las pestañas «Documentos» de la tarjeta y de la asignación, con el cliente
 * de acciones, la bitácora y el almacén reales. Cada prueba arma el mismo expediente en cuatro
 * fechas: en marzo de 2025, una boleta en la tarjeta GC-2025-0001 del Biobío, su asignación y su
 * entrega, con su comprobante y su acta; en abril de 2025, su rendición, con la boleta de un gasto y
 * un respaldo general (T4.3); en junio de 2026, una factura en la GC-2025-0002 y su traspaso a
 * Ñuble, con su comprobante, y en diciembre de 2026, una carga masiva en el Biobío, con su archivo
 * original, y un acta que Ñuble carga en la GC-2025-0002. Cada paso ocurre un minuto después del
 * anterior.
 */

/** 12-03-2025 a mediodía en Chile (UTC-3). */
const MARZO_2025 = new Date('2025-03-12T15:00:00.000Z');
/** 02-04-2025 a mediodía en Chile (UTC-3, antes del cambio de hora del 06-04). */
const ABRIL_2025 = new Date('2025-04-02T15:00:00.000Z');
/** 17-06-2026 a mediodía en Chile (UTC-4). */
const JUNIO_2026 = new Date('2026-06-17T16:00:00.000Z');
/** 09-12-2026 a mediodía en Chile (UTC-3). */
const DICIEMBRE_2026 = new Date('2026-12-09T15:00:00.000Z');
const MINUTO = 60_000;
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const NUBLE = ['/nac/r16/'];
/** Una región sin documentos. */
const ARICA = ['/nac/r15/'];
const DEL_BIOBIO = 'R08 · Dirección Regional del Biobío';
const DE_NUBLE = 'R16 · Dirección Regional de Ñuble';
const CODIGO = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
const HUELLA = /^[0-9a-f]{64}$/;
const VIGENTE = { etiqueta: 'Vigente', tono: 'exito' };
const PARA_VER: ClaveDePermiso[] = ['documentos.ver'];
const DOCUMENTOS: ClaveDePermiso[] = [
  'documentos.ver',
  'documentos.descargar',
  'documentos.cargar',
];
const OPERACION: ClaveDePermiso[] = [
  'tarjetas.ver',
  'tarjetas.crear',
  'tarjetas.cargar_masivo',
  'tarjetas.cambiar_estado',
];
const BOLETA = 'boleta de marzo.jpg';
const FACTURA = 'factura 0981.pdf';
const ARCHIVO_DEL_LOTE = 'tarjetas de diciembre.csv';
const ACTA = 'acta de recepción.pdf';
/** La boleta del gasto de la rendición, fotografiada con el teléfono. */
const BOLETA_DEL_GASTO = 'boleta de abril.jpg';
/** El respaldo general de la rendición. */
const RESUMEN = 'resumen de la rendición.pdf';
/** Lo que necesita quien rinde la GC-2025-0001: crear la rendición, sus gastos y sus respaldos. */
const QUE_RINDE: ClaveDePermiso[] = ['rendiciones.ver', 'rendiciones.crear', ...DOCUMENTOS];

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Registro = { id: string; folio: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };
type Listado = Awaited<ReturnType<typeof listarDocumentos>>;

let r08: Unidad;
let r16: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let encargadaDeNuble: Persona;
const tipos = { boleta: '', factura: '', comprobante: '', otro: '', archivoDeCarga: '' };
const almacenReal = almacen();

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MARZO_2025);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  r08 = await unidad('R08');
  r16 = await unidad('R16');
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08);
  encargadaDeNuble = await persona('Encargada de Ñuble', 'nuble@ejemplo.cl', r16);
  tipos.boleta = await valor('TIPO_DOCUMENTAL', 'BOLETA');
  tipos.factura = await valor('TIPO_DOCUMENTAL', 'FACTURA');
  tipos.comprobante = await valor('TIPO_DOCUMENTAL', 'COMPROBANTE');
  tipos.otro = await valor('TIPO_DOCUMENTAL', 'OTRO_ANTECEDENTE');
  tipos.archivoDeCarga = await valor('TIPO_DOCUMENTAL', 'ARCHIVO_DE_CARGA');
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

async function valor(clave: string, codigo: string): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave }, codigo },
    select: { id: true },
  });
  return fila.id;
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

/** Ve y descarga los documentos de todo el país, y ve las tarjetas, las asignaciones y las rendiciones. */
const nacional = () =>
  contexto(gestion, [
    'documentos.ver',
    'documentos.descargar',
    'tarjetas.ver',
    'asignaciones.ver',
    'rendiciones.ver',
  ]);
const delBiobio = (permisos: readonly ClaveDePermiso[] = DOCUMENTOS) =>
  contexto(encargado, permisos, BIOBIO);
const deNuble = (permisos: readonly ClaveDePermiso[] = DOCUMENTOS) =>
  contexto(encargadaDeNuble, permisos, NUBLE);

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
    cargarDocumento: definirAccion(accionesDeCargaDeDocumentos.cargarDocumento),
    ver: definirAccion(accionesDeDocumentos.verDocumento),
    descargar: definirAccion(accionesDeDocumentos.descargarDocumento),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    cargarTarjetas: definirAccion(accionesDeTarjetas.cargarTarjetas),
    traspasar: definirAccion(accionesDeAsignaciones.registrarTraspaso),
    registrarEntrega: definirAccion(accionesDeAsignaciones.registrarEntrega),
    crearRendicion: definirAccion(accionesDeRendiciones.crearRendicion),
    agregarGasto: definirAccion(accionesDeRendiciones.agregarGasto),
    crearProveedor: definirAccion(adquisicion.crearProveedor),
    crearOrigen: definirAccion(adquisicion.crearOrigen),
    crearImputacion: definirAccion(adquisicion.crearImputacion),
    crearCuenta: definirAccion(adquisicion.crearCuenta),
  };
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

/** Pone el reloj `minutos` después de `base`. */
function alMinuto(base: Date, minutos: number): Date {
  const instante = new Date(base.getTime() + minutos * MINUTO);
  vi.setSystemTime(instante);
  return instante;
}

const sha256 = (contenido: Uint8Array) => createHash('sha256').update(contenido).digest('hex');

/** Una foto de boleta de prueba. */
async function foto(): Promise<Uint8Array<ArrayBuffer>> {
  const salida = await sharp({
    create: { width: 40, height: 20, channels: 3, background: { r: 240, g: 240, b: 230 } },
  })
    .jpeg()
    .toBuffer();
  return new Uint8Array(salida);
}

/** Un PDF de prueba de `tamano` bytes: su cabecera y un relleno. */
function pdf(tamano: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(tamano);
  bytes.set(new TextEncoder().encode('%PDF-1.4\n'));
  return bytes;
}

/** Los proveedores, el origen, la imputación y la cuenta de las tarjetas y de la carga masiva. */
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
      numero: 'OC-2025-0042',
      descripcion: 'Compra de tarjetas del primer semestre',
      fecha: '2025-03-03',
      proveedorId,
      montoTotal: '15.000.000',
    }),
  );
  const { id: imputacionId } = datos(
    await acciones.crearImputacion({
      codigo: '24-01-008',
      subtitulo: '24',
      item: '01',
      asignacion: '008',
      denominacion: 'Programa de protección especializada',
    }),
  );
  const { id: cuentaId } = datos(
    await acciones.crearCuenta({ codigo: '5310201', nombre: 'Tarjetas de prepago' }),
  );
  return { proveedorId, origenId, imputacionId, cuentaId };
}

/** Registra una tarjeta Disponible en el Biobío. */
async function registrar(catalogos: Catalogos, identificador: string): Promise<Tarjeta> {
  const { id } = datos(
    await accionesComo(contexto(gestion, ['tarjetas.ver', 'tarjetas.crear'])).registrarTarjeta({
      identificador,
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      montoInicial: '50.000',
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
      fechaAdquisicion: '2025-03-05',
      fechaVencimiento: '2027-12-31',
      unidadCustodiaId: r08.id,
    }),
  );
  return { id, identificador };
}

/** Carga el archivo en la tarjeta, como `usuario`. Devuelve el id del documento. */
async function cargar(
  usuario: ContextoDeUsuario,
  tarjeta: Tarjeta,
  nombre: string,
  contenido: Uint8Array<ArrayBuffer>,
  tipoDocumentalId: string,
): Promise<string> {
  const { id } = datos(
    await accionesComo(usuario).cargarDocumento({
      archivo: new File([contenido], nombre),
      vinculo: 'TARJETA',
      vinculoId: tarjeta.id,
      tipoDocumentalId,
      origen: 'CARGA',
    }),
  );
  return id;
}

/** Una fila del archivo de carga masiva, con los valores de `crearCatalogos`. */
const FILA_DE_LA_CARGA: Record<ColumnaDeCargaDeTarjetas, string> = {
  identificador: '',
  rut_proveedor: '76.123.456-0',
  tipo_origen: 'Orden de compra',
  numero_origen: 'OC-2025-0042',
  monto: '50.000',
  codigo_imputacion: '24-01-008',
  codigo_cuenta: '5310201',
  fecha_adquisicion: '05-03-2025',
  fecha_vencimiento: '31-12-2027',
  codigo_unidad: 'R08',
};

/** CSV de la carga masiva, en UTF-8 y separado por punto y coma, con esas tarjetas. */
function archivoDeCarga(identificadores: readonly string[]): File {
  const lineas = [
    COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => columna.titulo).join(';'),
    ...identificadores.map((identificador) => {
      const fila = { ...FILA_DE_LA_CARGA, identificador };
      return COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => fila[columna.columna]).join(';');
    }),
  ];
  return new File([`﻿${lineas.join('\r\n')}\r\n`], ARCHIVO_DEL_LOTE, { type: 'text/csv' });
}

async function documentoDe(
  registro:
    | { asignacionId: string; plantilla: 'COMPROBANTE_ASIGNACION' | 'ACTA_ENTREGA' }
    | { traspasoId: string; plantilla: 'COMPROBANTE_TRASPASO' },
): Promise<string> {
  const { id } = await db.documento.findFirstOrThrow({ where: registro, select: { id: true } });
  return id;
}

/** Carga un respaldo de la rendición o de uno de sus gastos, como quien rinde (T4.3). */
async function cargarRespaldo(
  vinculo: 'RENDICION' | 'GASTO',
  vinculoId: string,
  nombre: string,
  contenido: Uint8Array<ArrayBuffer>,
  tipoDocumentalId: string,
  origen: 'CARGA' | 'CAMARA',
): Promise<string> {
  const { id } = datos(
    await accionesComo(contexto(gestion, QUE_RINDE)).cargarDocumento({
      archivo: new File([contenido], nombre),
      vinculo,
      vinculoId,
      tipoDocumentalId,
      origen,
    }),
  );
  return id;
}

type Expediente = {
  tarjetaA: Tarjeta;
  tarjetaB: Tarjeta;
  tarjetaDelLote: Tarjeta;
  asignacion: Registro;
  rendicion: Registro;
  gastoId: string;
  traspaso: Registro;
  loteId: string;
  boleta: string;
  comprobanteDeAsignacion: string;
  actaDeEntrega: string;
  boletaDelGasto: string;
  resumen: string;
  factura: string;
  comprobanteDeTraspaso: string;
  archivoDelLote: string;
  acta: string;
  /** Nombres de los comprobantes y del acta que genera la plataforma. */
  asignacionPdf: string;
  entregaPdf: string;
  traspasoPdf: string;
};

/** Arma el expediente de la prueba, del 12-03-2025 al 09-12-2026. */
async function prepararExpediente(): Promise<Expediente> {
  // Marzo de 2025: dos tarjetas del Biobío. La A recibe una boleta y se asigna.
  alMinuto(MARZO_2025, 0);
  const catalogos = await crearCatalogos();
  const tarjetaA = await registrar(catalogos, 'GC-2025-0001');
  const tarjetaB = await registrar(catalogos, 'GC-2025-0002');
  alMinuto(MARZO_2025, 1);
  const boleta = await cargar(delBiobio(), tarjetaA, BOLETA, await foto(), tipos.boleta);
  alMinuto(MARZO_2025, 2);
  const { id: asignacionId, folio: folioDeAsignacion } = await asignarDePrueba(gestion, [
    tarjetaA.id,
  ]);
  const comprobanteDeAsignacion = await documentoDe({
    asignacionId,
    plantilla: 'COMPROBANTE_ASIGNACION',
  });
  // El Biobío se la entrega a Gestión, la responsable, que queda a cargo de rendirla (T3.3).
  alMinuto(MARZO_2025, 3);
  datos(
    await accionesComo(
      contexto(encargado, ['asignaciones.registrar_entrega'], BIOBIO),
    ).registrarEntrega({
      asignacionId,
      version: 0,
      fechaEntrega: '2025-03-12',
      entregadoPorId: encargado.id,
    }),
  );
  const actaDeEntrega = await documentoDe({ asignacionId, plantilla: 'ACTA_ENTREGA' });

  // Abril de 2025: Gestión rinde la A, con la boleta de un gasto y un respaldo general (T4.3).
  alMinuto(ABRIL_2025, 0);
  const queRinde = accionesComo(contexto(gestion, QUE_RINDE));
  const rendicion = datos(await queRinde.crearRendicion({ tarjetaId: tarjetaA.id }));
  const { id: gastoId } = datos(
    await queRinde.agregarGasto({
      rendicionId: rendicion.id,
      fechaUtilizacion: '2025-03-28',
      descripcion: 'Colaciones para la salida al parque',
      categoriaId: await valor('CATEGORIA_GASTO', 'ALIMENTACION'),
      monto: '18.990',
      tipoDocumento: 'BOLETA',
      numeroDocumento: '004512',
    }),
  );
  alMinuto(ABRIL_2025, 1);
  const boletaDelGasto = await cargarRespaldo(
    'GASTO',
    gastoId,
    BOLETA_DEL_GASTO,
    await foto(),
    tipos.boleta,
    'CAMARA',
  );
  alMinuto(ABRIL_2025, 2);
  const resumen = await cargarRespaldo(
    'RENDICION',
    rendicion.id,
    RESUMEN,
    pdf(2_200),
    tipos.otro,
    'CARGA',
  );

  // Junio de 2026: la B recibe una factura y se traspasa a Ñuble.
  alMinuto(JUNIO_2026, 0);
  const factura = await cargar(delBiobio(), tarjetaB, FACTURA, pdf(3_000), tipos.factura);
  alMinuto(JUNIO_2026, 1);
  const { id: traspasoId } = datos(
    await accionesComo(contexto(gestion, ['asignaciones.traspasar'])).traspasar({
      tarjetaIds: [tarjetaB.id],
      unidadDestinoId: r16.id,
      entregadoPorId: encargado.id,
      recibidoPorId: encargadaDeNuble.id,
      observacion: 'Refuerzo para la región.',
    }),
  );
  const { folio: folioDeTraspaso } = await db.traspaso.findUniqueOrThrow({
    where: { id: traspasoId },
    select: { folio: true },
  });
  const comprobanteDeTraspaso = await documentoDe({
    traspasoId,
    plantilla: 'COMPROBANTE_TRASPASO',
  });

  // Diciembre de 2026: una carga masiva en el Biobío, y Ñuble carga un acta en la B.
  alMinuto(DICIEMBRE_2026, 0);
  datos(
    await accionesComo(contexto(gestion, OPERACION)).cargarTarjetas({
      archivo: archivoDeCarga(['GC-LOTE-0001', 'GC-LOTE-0002']),
    }),
  );
  const delLote = await db.documento.findFirstOrThrow({
    where: { loteCargaId: { not: null } },
    select: { id: true, loteCargaId: true },
  });
  const tarjetaDelLote = await db.tarjeta.findUniqueOrThrow({
    where: { identificador: 'GC-LOTE-0002' },
    select: { id: true, identificador: true },
  });
  alMinuto(DICIEMBRE_2026, 1);
  const acta = await cargar(deNuble(), tarjetaB, ACTA, pdf(1_500), tipos.otro);

  return {
    tarjetaA,
    tarjetaB,
    tarjetaDelLote,
    asignacion: { id: asignacionId, folio: folioDeAsignacion },
    rendicion: { id: rendicion.id, folio: rendicion.folio },
    gastoId,
    traspaso: { id: traspasoId, folio: folioDeTraspaso },
    loteId: String(delLote.loteCargaId),
    boleta,
    comprobanteDeAsignacion,
    actaDeEntrega,
    boletaDelGasto,
    resumen,
    factura,
    comprobanteDeTraspaso,
    archivoDelLote: delLote.id,
    acta,
    asignacionPdf: nombreDelDocumento('COMPROBANTE_ASIGNACION', folioDeAsignacion),
    entregaPdf: nombreDelDocumento('ACTA_ENTREGA', folioDeAsignacion),
    traspasoPdf: nombreDelDocumento('COMPROBANTE_TRASPASO', folioDeTraspaso),
  };
}

/** El repositorio como lo pide la pantalla, con 50 filas por página salvo que se pida otra cosa. */
function listar(usuario: ContextoDeUsuario, busqueda: ParametrosDeBusqueda = {}) {
  return listarDocumentos(
    usuario,
    leerParametrosDeListado({ tamano: '50', ...busqueda }, LISTADO_DE_DOCUMENTOS),
  );
}

/** La pestaña «Documentos» de una tarjeta o de una asignación. */
function listarDelRegistro(
  usuario: ContextoDeUsuario,
  vinculo: VinculoDelDocumento,
  busqueda: ParametrosDeBusqueda = {},
) {
  return listarDocumentos(
    usuario,
    leerParametrosDeListado({ tamano: '50', ...busqueda }, LISTADO_DE_DOCUMENTOS_DEL_REGISTRO),
    vinculo,
  );
}

const nombres = (listado: Listado) => listado.filas.map((fila) => fila.nombre);
const ids = (listado: Listado) => listado.filas.map((fila) => fila.id);

// Cada prueba arma el expediente completo, con dos PDF generados y una carga masiva: con el equipo
// cargado, tarda más que el plazo de 5 s de Vitest.
describe('I.5 I.6 I.7 repositorio de documentos', { timeout: 60_000 }, () => {
  test('I.6 encuentra documentos de cualquier fecha, del más reciente al más antiguo y por período en días de Chile', async () => {
    const e = await prepararExpediente();
    const usuario = delBiobio(PARA_VER);
    const { asignacionPdf, entregaPdf, traspasoPdf } = e;

    expect(nombres(await listar(usuario))).toEqual([
      ACTA,
      ARCHIVO_DEL_LOTE,
      traspasoPdf,
      FACTURA,
      RESUMEN,
      BOLETA_DEL_GASTO,
      entregaPdf,
      asignacionPdf,
      BOLETA,
    ]);
    expect(nombres(await listar(usuario, { desde: '2025-03-01', hasta: '2025-03-31' }))).toEqual([
      entregaPdf,
      asignacionPdf,
      BOLETA,
    ]);
    expect(nombres(await listar(usuario, { desde: '2025-04-01', hasta: '2025-04-30' }))).toEqual([
      RESUMEN,
      BOLETA_DEL_GASTO,
    ]);
    expect(nombres(await listar(usuario, { desde: '2026-06-17', hasta: '2026-06-17' }))).toEqual([
      traspasoPdf,
      FACTURA,
    ]);
    expect(nombres(await listar(usuario, { desde: '2026-12-01' }))).toEqual([
      ACTA,
      ARCHIVO_DEL_LOTE,
    ]);
    expect(nombres(await listar(usuario, { hasta: '2025-12-31' }))).toEqual([
      RESUMEN,
      BOLETA_DEL_GASTO,
      entregaPdf,
      asignacionPdf,
      BOLETA,
    ]);
    expect((await listar(usuario, { desde: '2025-04-03', hasta: '2026-06-16' })).total).toBe(0);

    // A las 23:30 del 09-12-2026 en Chile ya es 10-12 en UTC: el documento es del 09-12.
    alMinuto(new Date('2026-12-10T02:30:00.000Z'), 0);
    const nocturna = await cargar(
      delBiobio(),
      e.tarjetaA,
      'boleta nocturna.pdf',
      pdf(2_500),
      tipos.boleta,
    );
    expect(ids(await listar(usuario, { desde: '2026-12-09', hasta: '2026-12-09' }))).toEqual([
      nocturna,
      e.acta,
      e.archivoDelLote,
    ]);
    expect((await listar(usuario, { desde: '2026-12-10' })).total).toBe(0);
  });

  test('I.6 filtra por tipo de documento, por unidad y por tarjeta, que trae su expediente completo', async () => {
    const e = await prepararExpediente();
    const usuario = nacional();
    const { asignacionPdf, traspasoPdf } = e;

    expect(nombres(await listar(usuario, { tipo: tipos.comprobante }))).toEqual([
      traspasoPdf,
      asignacionPdf,
    ]);
    expect(nombres(await listar(usuario, { tipo: tipos.archivoDeCarga }))).toEqual([
      ARCHIVO_DEL_LOTE,
    ]);
    // La unidad del documento es la de su registro: la que custodiaba la tarjeta al cargarlo, la de
    // destino de la asignación o el traspaso, o la del lote.
    expect(nombres(await listar(usuario, { unidad: r16.id }))).toEqual([ACTA, traspasoPdf]);
    expect(nombres(await listar(usuario, { unidad: r08.id }))).toEqual([
      ARCHIVO_DEL_LOTE,
      FACTURA,
      RESUMEN,
      BOLETA_DEL_GASTO,
      e.entregaPdf,
      asignacionPdf,
      BOLETA,
    ]);
    // Una tarjeta trae sus documentos, los de sus asignaciones y traspasos, los de sus rendiciones y
    // el archivo de su lote, con el identificador escrito como sea.
    expect(nombres(await listar(usuario, { tarjeta: ' gc-2025-0002 ' }))).toEqual([
      ACTA,
      traspasoPdf,
      FACTURA,
    ]);
    expect(nombres(await listar(usuario, { tarjeta: 'GC-2025-0001' }))).toEqual([
      RESUMEN,
      BOLETA_DEL_GASTO,
      e.entregaPdf,
      asignacionPdf,
      BOLETA,
    ]);
    expect(nombres(await listar(usuario, { tarjeta: e.tarjetaDelLote.identificador }))).toEqual([
      ARCHIVO_DEL_LOTE,
    ]);
    expect((await listar(usuario, { tarjeta: 'GC-NO-EXISTE' })).total).toBe(0);
    // Los filtros se combinan.
    expect(
      nombres(await listar(usuario, { tarjeta: 'GC-2025-0002', tipo: tipos.factura })),
    ).toEqual([FACTURA]);
    expect(
      nombres(await listar(usuario, { tarjeta: 'GC-2025-0002', desde: '2026-12-01' })),
    ).toEqual([ACTA]);
    // Un filtro que no es válido se ignora, como en todo listado.
    expect(
      (await listar(usuario, { tipo: 'BOLETA', unidad: 'R08', desde: '31-31-2026' })).total,
    ).toBe(9);
  });

  test('I.6 busca por el nombre del archivo, sin distinguir mayúsculas, y por el código de verificación', async () => {
    const e = await prepararExpediente();
    const usuario = nacional();

    expect(nombres(await listar(usuario, { q: 'FACTURA' }))).toEqual([FACTURA]);
    expect(nombres(await listar(usuario, { q: 'comprobante' }))).toEqual([
      e.traspasoPdf,
      e.asignacionPdf,
    ]);
    const { codigoVerificacion } = await db.documento.findUniqueOrThrow({
      where: { id: e.comprobanteDeTraspaso },
      select: { codigoVerificacion: true },
    });
    expect(codigoVerificacion).toMatch(CODIGO);
    // El código se lee sin guiones ni mayúsculas, como en «Verificar documento».
    const codigo = String(codigoVerificacion).replaceAll('-', '').toLowerCase();
    expect(nombres(await listar(usuario, { q: codigo }))).toEqual([e.traspasoPdf]);
    expect((await listar(usuario, { q: 'rendición de enero' })).total).toBe(0);
  });

  test('I.6 ordena por fecha, nombre y tamaño, y pagina en el servidor', async () => {
    const e = await prepararExpediente();
    for (let numero = 1; numero <= 7; numero += 1) {
      alMinuto(DICIEMBRE_2026, 1 + numero);
      await cargar(
        delBiobio(),
        e.tarjetaA,
        `respaldo ${numero}.pdf`,
        pdf(2_000 + numero),
        tipos.otro,
      );
    }
    const usuario = delBiobio(PARA_VER);

    const todos = await listar(usuario, { tamano: '25' });
    expect(todos.total).toBe(16);
    const primera = await listar(usuario, { tamano: '10' });
    const segunda = await listar(usuario, { tamano: '10', pagina: '2' });
    expect([primera.total, segunda.total]).toEqual([16, 16]);
    expect([primera.filas.length, segunda.filas.length]).toEqual([10, 6]);
    expect([...ids(primera), ...ids(segunda)]).toEqual(ids(todos));

    const fechas = todos.filas.map((fila) => fila.subidoEn.getTime());
    expect(fechas).toEqual([...fechas].sort((a, b) => b - a));
    expect(ids(await listar(usuario, { tamano: '25', dir: 'asc' }))).toEqual(
      [...ids(todos)].reverse(),
    );
    // El orden alfabético de la base no distingue mayúsculas y no mira los espacios ni los guiones.
    expect(nombres(await listar(usuario, { tamano: '25', orden: 'nombre', dir: 'asc' }))).toEqual([
      e.entregaPdf,
      ACTA,
      BOLETA_DEL_GASTO,
      BOLETA,
      e.asignacionPdf,
      e.traspasoPdf,
      FACTURA,
      ...[1, 2, 3, 4, 5, 6, 7].map((numero) => `respaldo ${numero}.pdf`),
      RESUMEN,
      ARCHIVO_DEL_LOTE,
    ]);
    const tamanos = (
      await listar(usuario, { tamano: '25', orden: 'tamano', dir: 'desc' })
    ).filas.map((fila) => fila.tamanoBytes);
    expect(tamanos).toEqual([...tamanos].sort((a, b) => b - a));
    // Un orden que no está en la lista se ignora.
    expect(ids(await listar(usuario, { tamano: '25', orden: 'sha256' }))).toEqual(ids(todos));
  });

  test('I.5 cada documento trae su tipo, su registro, su unidad, su fecha, su tamaño y la huella SHA-256 del archivo guardado', async () => {
    const e = await prepararExpediente();
    const { filas } = await listar(nacional());
    expect(filas).toHaveLength(9);

    for (const fila of filas) {
      const { claveAlmacen } = await db.documento.findUniqueOrThrow({
        where: { id: fila.id },
        select: { claveAlmacen: true },
      });
      const guardado = await almacenReal.leer(claveAlmacen);
      expect(fila.sha256, fila.nombre).toBe(sha256(guardado));
      expect(fila.tamanoBytes, fila.nombre).toBe(guardado.byteLength);
      expect(fila.estado, fila.nombre).toEqual(VIGENTE);
    }
    const fila = (id: string) => filas.find((candidata) => candidata.id === id);
    expect(fila(e.boleta)).toEqual({
      id: e.boleta,
      nombre: BOLETA,
      tipo: 'Boleta',
      formato: 'JPEG',
      vista: 'IMAGEN',
      tamanoBytes: expect.any(Number) as number,
      sha256: expect.stringMatching(HUELLA) as string,
      subidoEn: new Date(MARZO_2025.getTime() + MINUTO),
      subidoPor: 'Encargado del Biobío',
      unidad: DEL_BIOBIO,
      estado: VIGENTE,
      codigoVerificacion: null,
      registro: { etiqueta: 'Tarjeta GC-2025-0001', enlace: `/tarjetas/${e.tarjetaA.id}` },
      puedeDescargar: true,
    });
    expect(fila(e.comprobanteDeTraspaso)).toEqual({
      id: e.comprobanteDeTraspaso,
      nombre: e.traspasoPdf,
      tipo: 'Comprobante',
      formato: 'PDF',
      vista: 'PDF',
      tamanoBytes: expect.any(Number) as number,
      sha256: expect.stringMatching(HUELLA) as string,
      subidoEn: new Date(JUNIO_2026.getTime() + MINUTO),
      subidoPor: 'Gestión nacional de prueba',
      unidad: DE_NUBLE,
      estado: VIGENTE,
      codigoVerificacion: expect.stringMatching(CODIGO) as string,
      registro: {
        etiqueta: `Traspaso de custodia ${e.traspaso.folio}`,
        enlace: `/asignaciones/traspasos/${e.traspaso.id}`,
      },
      puedeDescargar: true,
    });
    expect(fila(e.comprobanteDeAsignacion)).toMatchObject({
      nombre: e.asignacionPdf,
      tipo: 'Comprobante',
      unidad: DEL_BIOBIO,
      codigoVerificacion: expect.stringMatching(CODIGO) as string,
      registro: {
        etiqueta: `Asignación ${e.asignacion.folio}`,
        enlace: `/asignaciones/${e.asignacion.id}`,
      },
    });
    expect(fila(e.actaDeEntrega)).toMatchObject({
      nombre: e.entregaPdf,
      tipo: 'Acta',
      unidad: DEL_BIOBIO,
      codigoVerificacion: expect.stringMatching(CODIGO) as string,
      registro: {
        etiqueta: `Asignación ${e.asignacion.folio}`,
        enlace: `/asignaciones/${e.asignacion.id}`,
      },
    });
    // I.7: el respaldo de un gasto dice a qué gasto y a qué rendición pertenece; uno general, a qué
    // rendición. Su unidad es la de la rendición.
    expect(fila(e.boletaDelGasto)).toEqual({
      id: e.boletaDelGasto,
      nombre: BOLETA_DEL_GASTO,
      tipo: 'Boleta',
      formato: 'JPEG',
      vista: 'IMAGEN',
      tamanoBytes: expect.any(Number) as number,
      sha256: expect.stringMatching(HUELLA) as string,
      subidoEn: new Date(ABRIL_2025.getTime() + MINUTO),
      subidoPor: 'Gestión nacional de prueba',
      unidad: DEL_BIOBIO,
      estado: VIGENTE,
      codigoVerificacion: null,
      registro: {
        etiqueta: `Gasto de $18.990 de la rendición ${e.rendicion.folio}`,
        enlace: `/rendiciones/${e.rendicion.id}/gastos/${e.gastoId}`,
      },
      puedeDescargar: true,
    });
    expect(fila(e.resumen)).toMatchObject({
      nombre: RESUMEN,
      tipo: 'Otro antecedente',
      formato: 'PDF',
      vista: 'PDF',
      subidoEn: new Date(ABRIL_2025.getTime() + 2 * MINUTO),
      unidad: DEL_BIOBIO,
      registro: {
        etiqueta: `Rendición ${e.rendicion.folio}`,
        enlace: `/rendiciones/${e.rendicion.id}`,
      },
    });
    expect(fila(e.archivoDelLote)).toEqual({
      id: e.archivoDelLote,
      nombre: ARCHIVO_DEL_LOTE,
      tipo: 'Archivo de carga',
      formato: 'CSV',
      vista: null,
      tamanoBytes: expect.any(Number) as number,
      sha256: expect.stringMatching(HUELLA) as string,
      subidoEn: DICIEMBRE_2026,
      subidoPor: 'Gestión nacional de prueba',
      unidad: DEL_BIOBIO,
      estado: VIGENTE,
      codigoVerificacion: null,
      registro: { etiqueta: 'Lote de carga del 09-12-2026', enlace: `/tarjetas?lote=${e.loteId}` },
      puedeDescargar: true,
    });

    // Sin permiso para ver la tarjeta, la asignación, el traspaso o la rendición, el registro se
    // nombra sin enlace, y sin permiso para descargar, «Descargar» no se ofrece.
    const soloVer = await listar(contexto(gestion, PARA_VER));
    expect(soloVer.filas.map((otra) => otra.registro)).toEqual(
      filas.map((otra) => ({ etiqueta: otra.registro.etiqueta, enlace: null })),
    );
    expect(soloVer.filas.map((otra) => otra.puedeDescargar)).toEqual(filas.map(() => false));
  });

  test('I.7 RN-103 cada usuario ve los documentos de las tarjetas que custodia o custodió, los de los registros y las rendiciones de su unidad y el archivo de los lotes de su unidad', async () => {
    const e = await prepararExpediente();
    const { asignacionPdf, entregaPdf, traspasoPdf } = e;

    // El Biobío custodió la GC-2025-0002 antes del traspaso: también ve el acta que cargó Ñuble.
    expect(nombres(await listar(delBiobio(PARA_VER)))).toEqual([
      ACTA,
      ARCHIVO_DEL_LOTE,
      traspasoPdf,
      FACTURA,
      RESUMEN,
      BOLETA_DEL_GASTO,
      entregaPdf,
      asignacionPdf,
      BOLETA,
    ]);
    // Ñuble ve la tarjeta que hoy custodia, con su factura anterior al traspaso, y el comprobante
    // del traspaso que recibió; no ve la asignación, la rendición ni el lote del Biobío.
    expect(nombres(await listar(deNuble(PARA_VER)))).toEqual([ACTA, traspasoPdf, FACTURA]);
    expect((await listar(deNuble(PARA_VER), { tarjeta: 'GC-2025-0001' })).total).toBe(0);
    expect((await listar(deNuble(PARA_VER), { rendicion: e.rendicion.folio })).total).toBe(0);
    expect((await listar(deNuble(PARA_VER), { tipo: tipos.archivoDeCarga })).total).toBe(0);
    // Otra región no ve nada, aunque filtre por una tarjeta, una rendición, una unidad o un nombre
    // del Biobío.
    const deArica = contexto(encargado, PARA_VER, ARICA);
    for (const busqueda of [
      {},
      { tarjeta: 'GC-2025-0001' },
      { rendicion: e.rendicion.folio },
      { unidad: r08.id },
      { q: 'boleta' },
    ]) {
      expect((await listar(deArica, busqueda)).total, JSON.stringify(busqueda)).toBe(0);
    }
  });

  test('I.7 RN-103 el listado trae justo los documentos que cada usuario puede abrir, y «Descargar» en los que puede descargar', async () => {
    await prepararExpediente();
    const documentos = await db.documento.findMany({ select: { id: true } });
    const veTodoYDescargaEnNuble: ContextoDeUsuario = {
      ...contexto(gestion, ['documentos.ver', 'documentos.descargar']),
      alcances: new Map<ClaveDePermiso, readonly string[]>([
        ['documentos.ver', TODO_EL_PAIS],
        ['documentos.descargar', NUBLE],
      ]),
    };
    const casos: [string, ContextoDeUsuario, number, number][] = [
      ['todo el país', nacional(), 9, 9],
      ['Biobío', delBiobio(), 9, 9],
      ['Ñuble', deNuble(), 3, 3],
      ['Arica', contexto(encargado, DOCUMENTOS, ARICA), 0, 0],
      ['solo ver', contexto(gestion, PARA_VER), 9, 0],
      ['ve todo el país y descarga en Ñuble', veTodoYDescargaEnNuble, 9, 3],
    ];

    for (const [quien, usuario, cuantosVe, cuantosDescarga] of casos) {
      const listado = await listar(usuario);
      const acciones = accionesComo(usuario);
      const abre = new Set<string>();
      const descarga = new Set<string>();
      for (const { id } of documentos) {
        if ((await acciones.ver({ id })).ok) abre.add(id);
        if ((await acciones.descargar({ id })).ok) descarga.add(id);
      }
      expect(new Set(ids(listado)), quien).toEqual(abre);
      expect([listado.total, abre.size], quien).toEqual([cuantosVe, cuantosVe]);
      const ofrecidos = listado.filas.filter((fila) => fila.puedeDescargar).map((fila) => fila.id);
      expect(new Set(ofrecidos), quien).toEqual(descarga);
      expect(descarga.size, quien).toBe(cuantosDescarga);
    }
  });

  test('I.7 la pestaña «Documentos» de la tarjeta trae su expediente, con los respaldos de sus rendiciones, y la de la asignación sus documentos, con el alcance de cada uno', async () => {
    const e = await prepararExpediente();
    const usuario = nacional();

    expect(nombres(await listarDelRegistro(usuario, { tarjetaId: e.tarjetaB.id }))).toEqual([
      ACTA,
      e.traspasoPdf,
      FACTURA,
    ]);
    expect(nombres(await listarDelRegistro(usuario, { tarjetaId: e.tarjetaA.id }))).toEqual([
      RESUMEN,
      BOLETA_DEL_GASTO,
      e.entregaPdf,
      e.asignacionPdf,
      BOLETA,
    ]);
    expect(nombres(await listarDelRegistro(usuario, { tarjetaId: e.tarjetaDelLote.id }))).toEqual([
      ARCHIVO_DEL_LOTE,
    ]);
    expect(nombres(await listarDelRegistro(usuario, { asignacionId: e.asignacion.id }))).toEqual([
      e.entregaPdf,
      e.asignacionPdf,
    ]);
    // La pestaña busca por nombre; los filtros del repositorio no le corresponden.
    const tarjetaB = { tarjetaId: e.tarjetaB.id };
    expect(nombres(await listarDelRegistro(usuario, tarjetaB, { q: 'acta' }))).toEqual([ACTA]);
    expect((await listarDelRegistro(usuario, tarjetaB, { tipo: tipos.factura })).total).toBe(3);
    // Fuera de su alcance, la pestaña no trae nada.
    expect((await listarDelRegistro(deNuble(PARA_VER), { tarjetaId: e.tarjetaA.id })).total).toBe(
      0,
    );
    expect(
      (await listarDelRegistro(deNuble(PARA_VER), { asignacionId: e.asignacion.id })).total,
    ).toBe(0);
  });

  test('I.6 I.7 filtra por rendición, con el folio escrito como sea: trae sus respaldos y los de sus gastos, cada uno con su registro', async () => {
    const e = await prepararExpediente();
    const usuario = nacional();
    const { rendicion, gastoId } = e;

    expect(
      nombres(await listar(usuario, { rendicion: ` ${rendicion.folio.toLowerCase()} ` })),
    ).toEqual([RESUMEN, BOLETA_DEL_GASTO]);
    // Los filtros se combinan, y un folio que no existe no trae nada.
    expect(
      nombres(await listar(usuario, { rendicion: rendicion.folio, tipo: tipos.boleta })),
    ).toEqual([BOLETA_DEL_GASTO]);
    expect(
      nombres(await listar(usuario, { rendicion: rendicion.folio, tarjeta: 'GC-2025-0001' })),
    ).toEqual([RESUMEN, BOLETA_DEL_GASTO]);
    expect(
      (await listar(usuario, { rendicion: rendicion.folio, tarjeta: 'GC-2025-0002' })).total,
    ).toBe(0);
    expect((await listar(usuario, { rendicion: 'REN-2025-999999' })).total).toBe(0);

    // Cada respaldo dice a qué rendición y a qué gasto pertenece, con su enlace.
    const { filas } = await listar(usuario, { rendicion: rendicion.folio });
    expect(filas.map((fila) => fila.registro)).toEqual([
      { etiqueta: `Rendición ${rendicion.folio}`, enlace: `/rendiciones/${rendicion.id}` },
      {
        etiqueta: `Gasto de $18.990 de la rendición ${rendicion.folio}`,
        enlace: `/rendiciones/${rendicion.id}/gastos/${gastoId}`,
      },
    ]);
    // El enlace se ofrece solo a quien ve la rendición: con `rendiciones.ver` en otra región, el
    // registro se nombra sin enlace.
    const veLasRendicionesDeNuble: ContextoDeUsuario = {
      ...contexto(gestion, ['documentos.ver', 'rendiciones.ver']),
      alcances: new Map<ClaveDePermiso, readonly string[]>([
        ['documentos.ver', TODO_EL_PAIS],
        ['rendiciones.ver', NUBLE],
      ]),
    };
    const sinEnlace = await listar(veLasRendicionesDeNuble, { rendicion: rendicion.folio });
    expect(sinEnlace.filas.map((fila) => fila.registro)).toEqual(
      filas.map((fila) => ({ etiqueta: fila.registro.etiqueta, enlace: null })),
    );
  });

  test('I.6 los filtros ofrecen todos los tipos de documento, también los desactivados, y las unidades del alcance', async () => {
    await db.itemCatalogo.updateMany({
      where: { catalogo: { clave: 'TIPO_DOCUMENTAL' }, codigo: 'FACTURA' },
      data: { activo: false },
    });

    const delBiobioOpciones = await opcionesDelRepositorio(delBiobio(PARA_VER));
    expect(delBiobioOpciones.unidades).toEqual([{ valor: r08.id, etiqueta: DEL_BIOBIO }]);
    expect(delBiobioOpciones.tipos.map((tipo) => tipo.etiqueta)).toEqual([
      'Boleta',
      'Factura (desactivado)',
      'Comprobante',
      'Otro antecedente',
      'Acta',
      'Archivo de carga',
    ]);
    const deTodoElPais = await opcionesDelRepositorio(nacional());
    expect(deTodoElPais.unidades.map((opcion) => opcion.etiqueta)).toEqual(
      expect.arrayContaining([DEL_BIOBIO, DE_NUBLE]) as string[],
    );
  });

  test('I.7 sin el permiso para ver documentos no hay repositorio ni pestañas', async () => {
    const sinPermiso = contexto(gestion, [
      'documentos.descargar',
      'documentos.cargar',
      'tarjetas.ver',
      'asignaciones.ver',
    ]);
    await expect(listar(sinPermiso)).rejects.toBeInstanceOf(ErrorSinPermiso);
    await expect(listarDelRegistro(sinPermiso, { tarjetaId: randomUUID() })).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
    await expect(opcionesDelRepositorio(sinPermiso)).rejects.toBeInstanceOf(ErrorSinPermiso);
  });
});
