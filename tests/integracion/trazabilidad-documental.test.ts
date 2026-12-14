import { createHash, randomUUID } from 'node:crypto';

import sharp from 'sharp';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { COLUMNAS_DE_LA_CARGA_DE_TARJETAS } from '@/lib/carga-de-tarjetas';
import { leerParametrosDeListado } from '@/lib/listados';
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
  consultasDelDocumento,
  historialDeDocumento,
  LISTADO_DEL_HISTORIAL,
} from '@/server/consultas/auditoria';
import { fichaDeDocumento } from '@/server/consultas/fichas-de-documentos';
import { LISTADO_DE_GASTOS, obtenerDetalleDeRendicion } from '@/server/consultas/rendiciones';
import {
  LISTADO_DE_DOCUMENTOS,
  listarDocumentos,
} from '@/server/consultas/repositorio-de-documentos';
import { LISTADO_DE_RESPALDOS, obtenerRespaldosDelGasto } from '@/server/consultas/respaldos';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { asignarDePrueba } from './utilidades/asignaciones';
import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Trazabilidad documental (T8.2: I.8, RN-101, RN-104, RN-105; docs/05-reglas-de-negocio.md, sección
 * 7): la versión nueva y la anulación de un documento cargado en una tarjeta y de un respaldo de una
 * rendición, la ficha del documento con sus versiones y sus consultas, y su historial, con el cliente
 * de acciones, la bitácora y el almacén reales. La tarjeta GC-2026-0001 es del Biobío: su encargado
 * le carga una boleta, se asigna a Gestión, que la recibe y la rinde con un gasto, la boleta de ese
 * gasto y un respaldo general. Ñuble es la región ajena. El reloj parte el 09-12-2026 a mediodía en
 * Chile, y cada paso ocurre un minuto después del anterior.
 */

const T0 = new Date('2026-12-09T15:00:00.000Z');
const MINUTO = 60_000;
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const NUBLE = ['/nac/r16/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const VIGENTE = { etiqueta: 'Vigente', tono: 'exito' };
const REEMPLAZADO = { etiqueta: 'Reemplazado', tono: 'neutro' };
const ANULADO = { etiqueta: 'Anulado', tono: 'peligro' };
const DOCUMENTOS: ClaveDePermiso[] = [
  'documentos.ver',
  'documentos.descargar',
  'documentos.cargar',
  'documentos.anular',
];
/** Lo que necesita quien rinde la tarjeta: crear la rendición, sus gastos y sus respaldos. */
const QUE_RINDE: ClaveDePermiso[] = [
  'rendiciones.ver',
  'rendiciones.crear',
  'documentos.ver',
  'documentos.descargar',
  'documentos.cargar',
];
const BOLETA = 'boleta de diciembre.jpg';
const BOLETA_CORREGIDA = 'boleta de diciembre, legible.pdf';
const BOLETA_DEL_GASTO = 'boleta del gasto.jpg';
const RESUMEN = 'resumen de la rendición.pdf';
const MOTIVO_DE_LA_VERSION = 'La foto anterior quedó borrosa y no se leía el monto.';
const MOTIVO_DE_LA_ANULACION = 'Se cargó en la tarjeta equivocada por error.';

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };

let r08: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let otraPersona: Persona;
let encargadaDeNuble: Persona;
const tipos = { boleta: '', otro: '' };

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
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08);
  otraPersona = await persona('Otra persona del Biobío', 'otra@ejemplo.cl', r08);
  encargadaDeNuble = await persona('Encargada de Ñuble', 'nuble@ejemplo.cl', r16);
  tipos.boleta = await valor('TIPO_DOCUMENTAL', 'BOLETA');
  tipos.otro = await valor('TIPO_DOCUMENTAL', 'OTRO_ANTECEDENTE');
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

const delBiobio = (permisos: readonly ClaveDePermiso[] = DOCUMENTOS) =>
  contexto(encargado, permisos, BIOBIO);
const deNuble = (permisos: readonly ClaveDePermiso[] = DOCUMENTOS) =>
  contexto(encargadaDeNuble, permisos, NUBLE);
const queRinde = () => contexto(gestion, QUE_RINDE);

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
    nuevaVersion: definirAccion(accionesDeCargaDeDocumentos.nuevaVersionDeDocumento),
    anularDocumento: definirAccion(accionesDeDocumentos.anularDocumento),
    anularRespaldo: definirAccion(accionesDeDocumentos.anularRespaldo),
    ver: definirAccion(accionesDeDocumentos.verDocumento),
    descargar: definirAccion(accionesDeDocumentos.descargarDocumento),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    cargarTarjetas: definirAccion(accionesDeTarjetas.cargarTarjetas),
    registrarEntrega: definirAccion(accionesDeAsignaciones.registrarEntrega),
    crearRendicion: definirAccion(accionesDeRendiciones.crearRendicion),
    agregarGasto: definirAccion(accionesDeRendiciones.agregarGasto),
    quitarGasto: definirAccion(accionesDeRendiciones.quitarGasto),
    anularRendicion: definirAccion(accionesDeRendiciones.anularRendicion),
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

function rechazo(resultado: ResultadoDeAccion<unknown>) {
  if (resultado.ok) throw new Error('Se esperaba que la acción se rechazara.');
  return { tipo: resultado.error.tipo, mensaje: resultado.error.mensaje };
}

/** Pone el reloj `minutos` después del inicio. */
function alMinuto(minutos: number): Date {
  const instante = new Date(T0.getTime() + minutos * MINUTO);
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
      numero: 'OC-2026-0042',
      descripcion: 'Compra de tarjetas del segundo semestre',
      fecha: '2026-11-03',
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

type Preparados = {
  tarjeta: Tarjeta;
  /** La boleta que el encargado del Biobío cargó en la tarjeta. */
  boleta: string;
  /** El comprobante de asignación que generó la plataforma. */
  comprobante: string;
  rendicion: { id: string; folio: string };
  gastoId: string;
  respaldoDelGasto: string;
  respaldoGeneral: string;
};

/** Arma la tarjeta, su boleta, su asignación con su comprobante, su entrega y su rendición. */
async function preparar(): Promise<Preparados> {
  alMinuto(0);
  const catalogos = await crearCatalogos();
  const { id: tarjetaId } = datos(
    await accionesComo(contexto(gestion, ['tarjetas.ver', 'tarjetas.crear'])).registrarTarjeta({
      identificador: 'GC-2026-0001',
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      montoInicial: '50.000',
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
      fechaAdquisicion: '2026-11-05',
      fechaVencimiento: '2027-12-31',
      unidadCustodiaId: r08.id,
    }),
  );
  const tarjeta = { id: tarjetaId, identificador: 'GC-2026-0001' };
  alMinuto(1);
  const { id: boleta } = datos(
    await accionesComo(delBiobio()).cargarDocumento({
      archivo: new File([await foto()], BOLETA),
      vinculo: 'TARJETA',
      vinculoId: tarjeta.id,
      tipoDocumentalId: tipos.boleta,
      origen: 'CARGA',
    }),
  );
  alMinuto(2);
  const { id: asignacionId } = await asignarDePrueba(gestion, [tarjeta.id]);
  const { id: comprobante } = await db.documento.findFirstOrThrow({
    where: { asignacionId, plantilla: 'COMPROBANTE_ASIGNACION' },
    select: { id: true },
  });
  alMinuto(3);
  datos(
    await accionesComo(
      contexto(encargado, ['asignaciones.registrar_entrega'], BIOBIO),
    ).registrarEntrega({
      asignacionId,
      version: 0,
      fechaEntrega: '2026-12-09',
      entregadoPorId: encargado.id,
    }),
  );
  alMinuto(4);
  const acciones = accionesComo(queRinde());
  const rendicion = datos(await acciones.crearRendicion({ tarjetaId: tarjeta.id }));
  const { id: gastoId } = datos(
    await acciones.agregarGasto({
      rendicionId: rendicion.id,
      fechaUtilizacion: '2026-12-09',
      descripcion: 'Colaciones para la salida al parque',
      categoriaId: await valor('CATEGORIA_GASTO', 'ALIMENTACION'),
      monto: '18.990',
      tipoDocumento: 'BOLETA',
      numeroDocumento: '004512',
    }),
  );
  alMinuto(5);
  const { id: respaldoDelGasto } = datos(
    await acciones.cargarDocumento({
      archivo: new File([await foto()], BOLETA_DEL_GASTO),
      vinculo: 'GASTO',
      vinculoId: gastoId,
      tipoDocumentalId: tipos.boleta,
      origen: 'CAMARA',
    }),
  );
  const { id: respaldoGeneral } = datos(
    await acciones.cargarDocumento({
      archivo: new File([pdf(2_200)], RESUMEN),
      vinculo: 'RENDICION',
      vinculoId: rendicion.id,
      tipoDocumentalId: tipos.otro,
      origen: 'CARGA',
    }),
  );
  return {
    tarjeta,
    boleta,
    comprobante,
    rendicion: { id: rendicion.id, folio: rendicion.folio },
    gastoId,
    respaldoDelGasto,
    respaldoGeneral,
  };
}

/** Una fila de la carga masiva, con los valores de `crearCatalogos`. */
const FILA_DE_LA_CARGA = {
  rut_proveedor: '76.123.456-0',
  tipo_origen: 'Orden de compra',
  numero_origen: 'OC-2026-0042',
  monto: '50.000',
  codigo_imputacion: '24-01-008',
  codigo_cuenta: '5310201',
  fecha_adquisicion: '05-11-2026',
  fecha_vencimiento: '31-12-2027',
  codigo_unidad: 'R08',
};

/** CSV de la carga masiva, en UTF-8 y separado por punto y coma, con una tarjeta. */
function archivoDeCarga(identificador: string): File {
  const fila: Record<string, string> = { ...FILA_DE_LA_CARGA, identificador };
  const lineas = [
    COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => columna.titulo).join(';'),
    COLUMNAS_DE_LA_CARGA_DE_TARJETAS.map((columna) => fila[columna.columna]).join(';'),
  ];
  return new File([`\uFEFF${lineas.join('\r\n')}\r\n`], 'tarjetas de diciembre.csv', {
    type: 'text/csv',
  });
}

/** La versión nueva de `documentoId`, como `usuario`. */
function nuevaVersion(
  usuario: ContextoDeUsuario,
  documentoId: string,
  archivo: File,
  motivo = MOTIVO_DE_LA_VERSION,
) {
  return accionesComo(usuario).nuevaVersion({ documentoId, archivo, motivo });
}

async function fila(id: string) {
  return db.documento.findUniqueOrThrow({
    where: { id },
    select: {
      raizId: true,
      numeroVersion: true,
      estado: true,
      esVersionVigente: true,
      motivoVersion: true,
      motivoAnulacion: true,
      anuladoEn: true,
      anuladoPorId: true,
      nombreOriginal: true,
      tipoDocumentalId: true,
      tarjetaId: true,
      rendicionId: true,
      gastoId: true,
      unidadId: true,
      sha256: true,
      claveAlmacen: true,
      subidoPorId: true,
      subidoEn: true,
    },
  });
}

const historial = () => leerParametrosDeListado({}, LISTADO_DEL_HISTORIAL);

describe('I.8 trazabilidad documental', { timeout: 60_000 }, () => {
  test('I.8 RN-101 «Nueva versión» deja la anterior «Reemplazado» y la nueva «Vigente», con su motivo, su raíz y el registro de la anterior', async () => {
    const { boleta, tarjeta } = await preparar();
    const anterior = await fila(boleta);
    const contenido = pdf(4_000);

    const ahora = alMinuto(10);
    const { id } = datos(
      await nuevaVersion(delBiobio(), boleta, new File([contenido], BOLETA_CORREGIDA)),
    );

    expect(await fila(boleta)).toMatchObject({
      estado: 'REEMPLAZADO',
      esVersionVigente: false,
      claveAlmacen: anterior.claveAlmacen,
      sha256: anterior.sha256,
    });
    const nueva = await fila(id);
    expect(nueva).toMatchObject({
      raizId: boleta,
      numeroVersion: 2,
      estado: 'VIGENTE',
      esVersionVigente: true,
      motivoVersion: MOTIVO_DE_LA_VERSION,
      nombreOriginal: BOLETA_CORREGIDA,
      tipoDocumentalId: tipos.boleta,
      tarjetaId: tarjeta.id,
      rendicionId: null,
      gastoId: null,
      unidadId: r08.id,
      sha256: sha256(contenido),
      subidoPorId: encargado.id,
      subidoEn: ahora,
    });
    // Los dos archivos siguen en el almacén: ninguna versión se borra.
    expect(sha256(await almacen().leer(nueva.claveAlmacen))).toBe(sha256(contenido));
    expect(sha256(await almacen().leer(anterior.claveAlmacen))).toBe(anterior.sha256);

    const evento = await db.eventoAuditoria.findFirstOrThrow({
      where: { accion: 'NUEVA_VERSION' },
      select: {
        modulo: true,
        resultado: true,
        entidadTipo: true,
        entidadId: true,
        entidadFolio: true,
        descripcion: true,
        datosAntes: true,
        datosDespues: true,
      },
    });
    expect(evento).toMatchObject({
      modulo: 'documentos',
      resultado: 'OK',
      entidadTipo: 'Documento',
      entidadId: id,
      entidadFolio: tarjeta.identificador,
      descripcion: `Cargó la versión 2 del documento «${BOLETA}» en la tarjeta GC-2026-0001`,
      datosAntes: { version: 1, documento: BOLETA },
      datosDespues: {
        version: 2,
        documento: BOLETA_CORREGIDA,
        motivo: MOTIVO_DE_LA_VERSION,
        tipoDocumental: 'Boleta',
        identificador: tarjeta.identificador,
        sha256: sha256(contenido),
      },
    });

    // Una tercera versión conserva la raíz de la primera.
    alMinuto(11);
    const { id: tercera } = datos(
      await nuevaVersion(delBiobio(), id, new File([pdf(1_000)], 'boleta, tercera copia.pdf')),
    );
    expect(await fila(tercera)).toMatchObject({ raizId: boleta, numeroVersion: 3 });
    expect(await fila(id)).toMatchObject({ estado: 'REEMPLAZADO', esVersionVigente: false });
    expect(await db.documento.count({ where: { raizId: boleta, esVersionVigente: true } })).toBe(1);
  });

  test('I.8 I.5 el repositorio muestra la versión vigente, y la ficha, todas las versiones con su motivo', async () => {
    const { boleta } = await preparar();
    alMinuto(10);
    const { id } = datos(
      await nuevaVersion(delBiobio(), boleta, new File([pdf(4_000)], BOLETA_CORREGIDA)),
    );

    const repositorio = await listarDocumentos(
      delBiobio(),
      leerParametrosDeListado({ tarjeta: 'GC-2026-0001' }, LISTADO_DE_DOCUMENTOS),
    );
    expect(repositorio.filas.map((documento) => documento.nombre)).toContain(BOLETA_CORREGIDA);
    expect(repositorio.filas.map((documento) => documento.nombre)).not.toContain(BOLETA);

    const ficha = await fichaDeDocumento(delBiobio(), id);
    expect(ficha).toMatchObject({
      id,
      nombre: BOLETA_CORREGIDA,
      tipo: 'Boleta',
      numeroVersion: 2,
      esVersionVigente: true,
      motivoVersion: MOTIVO_DE_LA_VERSION,
      estado: VIGENTE,
      anulacion: null,
      registro: { etiqueta: 'Tarjeta GC-2026-0001' },
      unidad: 'R08 · Dirección Regional del Biobío',
      subidoPor: encargado.nombre,
      cambios: { nuevaVersion: true, anular: 'DOCUMENTO' },
    });
    expect(ficha?.versiones).toEqual([
      expect.objectContaining({
        id,
        numero: 2,
        nombre: BOLETA_CORREGIDA,
        estado: VIGENTE,
        motivo: MOTIVO_DE_LA_VERSION,
        subidoPor: encargado.nombre,
        esLaVigente: true,
        esEsta: true,
      }),
      expect.objectContaining({
        id: boleta,
        numero: 1,
        nombre: BOLETA,
        estado: REEMPLAZADO,
        motivo: null,
        esLaVigente: false,
        esEsta: false,
      }),
    ]);

    // La ficha de la versión reemplazada se sigue abriendo, sin cambios posibles.
    expect(await fichaDeDocumento(delBiobio(), boleta)).toMatchObject({
      numeroVersion: 1,
      esVersionVigente: false,
      estado: REEMPLAZADO,
      cambios: { nuevaVersion: false, anular: null },
    });
  });

  test('I.8 RN-101 «Anular» deja el documento anulado con su motivo, quién y cuándo, y ya no admite una versión nueva', async () => {
    const { boleta } = await preparar();
    const ahora = alMinuto(10);
    expect(
      datos(
        await accionesComo(delBiobio()).anularDocumento({
          documentoId: boleta,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual({ id: boleta });

    expect(await fila(boleta)).toMatchObject({
      estado: 'ANULADO',
      esVersionVigente: true,
      motivoAnulacion: MOTIVO_DE_LA_ANULACION,
      anuladoEn: ahora,
      anuladoPorId: encargado.id,
    });
    const evento = await db.eventoAuditoria.findFirstOrThrow({
      where: { accion: 'ANULAR', entidadId: boleta },
      select: { modulo: true, descripcion: true, datosAntes: true, datosDespues: true },
    });
    expect(evento).toMatchObject({
      modulo: 'documentos',
      descripcion: `Anuló el documento «${BOLETA}» en la tarjeta GC-2026-0001`,
      datosAntes: { estado: 'Vigente' },
      datosDespues: { estado: 'Anulado', motivo: MOTIVO_DE_LA_ANULACION, documento: BOLETA },
    });

    // Sigue en el repositorio y en su ficha, «Anulado».
    const repositorio = await listarDocumentos(
      delBiobio(),
      leerParametrosDeListado({ tarjeta: 'GC-2026-0001' }, LISTADO_DE_DOCUMENTOS),
    );
    expect(repositorio.filas.find((documento) => documento.id === boleta)?.estado).toEqual(ANULADO);
    expect(await fichaDeDocumento(delBiobio(), boleta)).toMatchObject({
      estado: ANULADO,
      anulacion: { motivo: MOTIVO_DE_LA_ANULACION, en: ahora, por: encargado.nombre },
      cambios: { nuevaVersion: false, anular: null },
    });

    alMinuto(11);
    expect(
      rechazo(await nuevaVersion(delBiobio(), boleta, new File([pdf(900)], 'otra.pdf'))),
    ).toEqual({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: `El documento «${BOLETA}» está anulado: ya no recibe versiones nuevas.`,
    });
    expect(
      rechazo(
        await accionesComo(delBiobio()).anularDocumento({
          documentoId: boleta,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual({ tipo: 'REGLA_DE_NEGOCIO', mensaje: `El documento «${BOLETA}» ya está anulado.` });
    expect(await db.documento.count({ where: { raizId: boleta } })).toBe(1);
  });

  test('I.8 RN-101 una versión reemplazada no recibe otra versión ni se anula', async () => {
    const { boleta } = await preparar();
    alMinuto(10);
    datos(await nuevaVersion(delBiobio(), boleta, new File([pdf(4_000)], BOLETA_CORREGIDA)));

    const reemplazada = {
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: `La versión 1 de «${BOLETA}» ya fue reemplazada por la versión 2: abra la versión vigente.`,
    };
    expect(
      rechazo(await nuevaVersion(delBiobio(), boleta, new File([pdf(900)], 'otra.pdf'))),
    ).toEqual(reemplazada);
    expect(
      rechazo(
        await accionesComo(delBiobio()).anularDocumento({
          documentoId: boleta,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual(reemplazada);
    expect(await db.documento.count({ where: { raizId: boleta } })).toBe(2);
  });

  test('I.8 sin permiso, «Nueva versión» y «Anular» responden «sin permiso» y no cambian nada', async () => {
    const { boleta, respaldoGeneral } = await preparar();
    alMinuto(10);
    const soloVer = delBiobio(['documentos.ver']);
    expect(rechazo(await nuevaVersion(soloVer, boleta, new File([pdf(900)], 'otra.pdf')))).toEqual(
      SIN_PERMISO,
    );
    expect(
      rechazo(
        await accionesComo(delBiobio(['documentos.ver', 'documentos.cargar'])).anularDocumento({
          documentoId: boleta,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual(SIN_PERMISO);
    expect(
      rechazo(
        await accionesComo(contexto(gestion, ['rendiciones.ver', 'documentos.ver'])).anularRespaldo(
          { documentoId: respaldoGeneral, motivo: MOTIVO_DE_LA_ANULACION },
        ),
      ),
    ).toEqual(SIN_PERMISO);
    expect(await fila(boleta)).toMatchObject({ estado: 'VIGENTE', esVersionVigente: true });
    expect(await fila(respaldoGeneral)).toMatchObject({ estado: 'VIGENTE' });
    expect(await db.documento.count()).toBe(5);
  });

  test('I.8 RN-103 fuera del alcance, «Nueva versión» y «Anular» responden «no encontrado» y no cambian nada', async () => {
    const { boleta, respaldoDelGasto } = await preparar();
    alMinuto(10);
    // Ñuble no ve la tarjeta del Biobío ni la rendición de su unidad.
    expect(
      rechazo(await nuevaVersion(deNuble(), boleta, new File([pdf(900)], 'otra.pdf'))),
    ).toEqual(NO_ENCONTRADO);
    expect(
      rechazo(
        await accionesComo(deNuble()).anularDocumento({
          documentoId: boleta,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual(NO_ENCONTRADO);
    expect(
      rechazo(
        await accionesComo(deNuble()).anularRespaldo({
          documentoId: respaldoDelGasto,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual(NO_ENCONTRADO);
    // Con «Anular» solo en Ñuble, tampoco.
    expect(
      rechazo(
        await accionesComo(
          contexto(encargadaDeNuble, ['documentos.ver', 'documentos.anular'], NUBLE),
        ).anularDocumento({ documentoId: boleta, motivo: MOTIVO_DE_LA_ANULACION }),
      ),
    ).toEqual(NO_ENCONTRADO);
    // Un documento que no existe responde igual.
    expect(
      rechazo(await nuevaVersion(delBiobio(), randomUUID(), new File([pdf(900)], 'otra.pdf'))),
    ).toEqual(NO_ENCONTRADO);

    expect(await fila(boleta)).toMatchObject({ estado: 'VIGENTE', esVersionVigente: true });
    expect(await fila(respaldoDelGasto)).toMatchObject({ estado: 'VIGENTE' });
    expect(await db.documento.count()).toBe(5);
  });

  test('I.8 RN-101 un documento generado y el archivo original de una carga masiva no reciben versiones nuevas ni se anulan', async () => {
    const { comprobante } = await preparar();
    alMinuto(10);
    const nacional = contexto(gestion, [...DOCUMENTOS, 'asignaciones.ver']);
    const generado = {
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'Este documento lo emitió la plataforma y describe su registro como se emitió: no recibe versiones nuevas ni se anula.',
    };
    expect(
      rechazo(await nuevaVersion(nacional, comprobante, new File([pdf(900)], 'otro.pdf'))),
    ).toEqual(generado);
    expect(
      rechazo(
        await accionesComo(nacional).anularDocumento({
          documentoId: comprobante,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual(generado);
    // Quien no ve el comprobante recibe «no encontrado», no la explicación.
    expect(
      rechazo(await nuevaVersion(deNuble(), comprobante, new File([pdf(900)], 'otro.pdf'))),
    ).toEqual(NO_ENCONTRADO);

    // El archivo original de una carga masiva.
    datos(
      await accionesComo(
        contexto(gestion, [
          'tarjetas.ver',
          'tarjetas.crear',
          'tarjetas.cargar_masivo',
          'tarjetas.cambiar_estado',
        ]),
      ).cargarTarjetas({
        archivo: archivoDeCarga('GC-LOTE-0001'),
      }),
    );
    const { id: archivoDelLote } = await db.documento.findFirstOrThrow({
      where: { loteCargaId: { not: null } },
      select: { id: true },
    });
    const delLote = {
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'El archivo original de una carga masiva es la evidencia de la carga: no recibe versiones nuevas ni se anula. Para dejar la carga sin efecto, anule el lote.',
    };
    expect(
      rechazo(await nuevaVersion(nacional, archivoDelLote, new File([pdf(900)], 'otro.pdf'))),
    ).toEqual(delLote);
    expect(
      rechazo(
        await accionesComo(nacional).anularDocumento({
          documentoId: archivoDelLote,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual(delLote);
    expect(await fila(comprobante)).toMatchObject({ estado: 'VIGENTE', numeroVersion: 1 });
    expect(await fila(archivoDelLote)).toMatchObject({ estado: 'VIGENTE', numeroVersion: 1 });
    expect(await fichaDeDocumento(nacional, comprobante)).toMatchObject({
      cambios: { nuevaVersion: false, anular: null },
    });
  });

  test('I.8 E.4 RN-105 un respaldo recibe una versión nueva y se anula solo de quien rinde, en borrador', async () => {
    const { rendicion, gastoId, respaldoDelGasto, respaldoGeneral, boleta } = await preparar();
    const { version: antes } = await db.rendicion.findUniqueOrThrow({
      where: { id: rendicion.id },
      select: { version: true },
    });

    alMinuto(10);
    const contenido = await foto();
    const { id } = datos(
      await nuevaVersion(
        queRinde(),
        respaldoDelGasto,
        new File([contenido], 'boleta, otra foto.jpg'),
      ),
    );
    expect(await fila(id)).toMatchObject({
      raizId: respaldoDelGasto,
      numeroVersion: 2,
      rendicionId: rendicion.id,
      gastoId,
      tarjetaId: null,
      tipoDocumentalId: tipos.boleta,
    });
    expect(await fila(respaldoDelGasto)).toMatchObject({ estado: 'REEMPLAZADO' });
    // La versión de la rendición aumenta: un envío pedido antes pide recargar.
    const { version: despues } = await db.rendicion.findUniqueOrThrow({
      where: { id: rendicion.id },
      select: { version: true },
    });
    expect(despues).toBe(antes + 1);
    expect(await fichaDeDocumento(queRinde(), id)).toMatchObject({
      registro: { etiqueta: `Gasto de $18.990 de la rendición ${rendicion.folio}` },
      cambios: { nuevaVersion: true, anular: 'RESPALDO' },
    });

    alMinuto(11);
    datos(
      await accionesComo(queRinde()).anularRespaldo({
        documentoId: respaldoGeneral,
        motivo: 'El resumen corresponde a otra rendición.',
      }),
    );
    expect(await fila(respaldoGeneral)).toMatchObject({
      estado: 'ANULADO',
      anuladoPorId: gestion.id,
    });
    expect(
      await db.eventoAuditoria.findFirstOrThrow({
        where: { accion: 'ANULAR', entidadId: respaldoGeneral },
        select: { descripcion: true, entidadFolio: true },
      }),
    ).toEqual({
      descripcion: `Anuló el respaldo «${RESUMEN}» en la rendición ${rendicion.folio}`,
      entidadFolio: rendicion.folio,
    });

    // Otra persona, aunque cargue documentos en todo el país, no cambia los respaldos de Gestión.
    const otra = contexto(otraPersona, QUE_RINDE);
    const deGestion = {
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: `La rendición ${rendicion.folio} es de ${gestion.nombre}: solo esa persona carga sus respaldos.`,
    };
    expect(rechazo(await nuevaVersion(otra, id, new File([pdf(900)], 'otra.pdf')))).toEqual(
      deGestion,
    );
    expect(
      rechazo(
        await accionesComo(otra).anularRespaldo({
          documentoId: id,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual(deGestion);
    // «Anular» de un documento de tarjeta no sirve para un respaldo, ni al revés.
    expect(
      rechazo(
        await accionesComo(contexto(gestion, DOCUMENTOS)).anularDocumento({
          documentoId: id,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'Un respaldo de una rendición lo anula quien rinde, mientras la rendición está en borrador.',
    });
    expect(
      rechazo(
        await accionesComo(delBiobio()).anularRespaldo({
          documentoId: boleta,
          motivo: MOTIVO_DE_LA_ANULACION,
        }),
      ),
    ).toEqual({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'Este documento no es un respaldo de una rendición: lo anula quien tiene el permiso para anular documentos.',
    });
    expect(await fila(id)).toMatchObject({ estado: 'VIGENTE' });
    expect(await fila(boleta)).toMatchObject({ estado: 'VIGENTE' });
  });

  test('I.8 E.4 un respaldo anulado sigue en la lista con su estado y no cuenta entre los respaldos de su gasto', async () => {
    const { rendicion, gastoId, respaldoDelGasto } = await preparar();
    const respaldosDelGasto = async () => {
      const detalle = await obtenerDetalleDeRendicion(
        queRinde(),
        rendicion.id,
        leerParametrosDeListado({}, LISTADO_DE_GASTOS),
      );
      return detalle?.gastos.filas.find((gasto) => gasto.id === gastoId)?.respaldos;
    };
    expect(await respaldosDelGasto()).toBe(1);

    alMinuto(10);
    datos(
      await accionesComo(queRinde()).anularRespaldo({
        documentoId: respaldoDelGasto,
        motivo: 'La foto es de otra boleta de la misma salida.',
      }),
    );
    expect(await respaldosDelGasto()).toBe(0);
    const pagina = await obtenerRespaldosDelGasto(
      queRinde(),
      rendicion.id,
      gastoId,
      leerParametrosDeListado({}, LISTADO_DE_RESPALDOS),
    );
    expect(pagina?.respaldos?.filas).toEqual([
      expect.objectContaining({ id: respaldoDelGasto, nombre: BOLETA_DEL_GASTO, estado: ANULADO }),
    ]);
  });

  test('I.8 RN-105 un gasto quitado y una rendición que dejó el borrador ya no cambian sus respaldos', async () => {
    const { rendicion, gastoId, respaldoDelGasto, respaldoGeneral } = await preparar();
    alMinuto(10);
    const { version: versionDelGasto } = await db.gasto.findUniqueOrThrow({
      where: { id: gastoId },
      select: { version: true },
    });
    datos(
      await accionesComo(queRinde()).quitarGasto({
        gastoId,
        version: versionDelGasto,
        motivo: 'El gasto se registró dos veces.',
      }),
    );
    expect(
      rechazo(await nuevaVersion(queRinde(), respaldoDelGasto, new File([pdf(900)], 'otra.pdf'))),
    ).toEqual({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El gasto está «Anulado»: ya no admite respaldos.',
    });

    alMinuto(11);
    const { version } = await db.rendicion.findUniqueOrThrow({
      where: { id: rendicion.id },
      select: { version: true },
    });
    datos(
      await accionesComo(
        contexto(administracion, ['rendiciones.ver', 'rendiciones.anular']),
      ).anularRendicion({
        rendicionId: rendicion.id,
        version,
        motivo: 'La rendición se creó por error.',
      }),
    );
    const fueraDeBorrador = rechazo(
      await accionesComo(queRinde()).anularRespaldo({
        documentoId: respaldoGeneral,
        motivo: MOTIVO_DE_LA_ANULACION,
      }),
    );
    expect(fueraDeBorrador.tipo).toBe('REGLA_DE_NEGOCIO');
    expect(fueraDeBorrador.mensaje).toMatch(
      new RegExp(
        `^La rendición ${rendicion.folio} está «.+»: sus respaldos se cargan solo en borrador\\.$`,
      ),
    );
    expect(await fila(respaldoGeneral)).toMatchObject({ estado: 'VIGENTE' });
    expect(await fila(respaldoDelGasto)).toMatchObject({ estado: 'VIGENTE' });
  });

  test('I.8 RN-101 dos cambios a la vez sobre la misma versión: uno se guarda y el otro se rechaza', async () => {
    const { boleta } = await preparar();
    alMinuto(10);
    const resultados = await Promise.all([
      nuevaVersion(delBiobio(), boleta, new File([pdf(1_100)], 'primera.pdf')),
      nuevaVersion(delBiobio(), boleta, new File([pdf(1_200)], 'segunda.pdf')),
      accionesComo(delBiobio()).anularDocumento({
        documentoId: boleta,
        motivo: MOTIVO_DE_LA_ANULACION,
      }),
    ]);
    expect(resultados.filter((resultado) => resultado.ok)).toHaveLength(1);
    for (const resultado of resultados.filter((resultado) => !resultado.ok)) {
      expect(['CONFLICTO', 'REGLA_DE_NEGOCIO']).toContain(rechazo(resultado).tipo);
    }
    const versiones = await db.documento.findMany({
      where: { raizId: boleta },
      select: { estado: true, esVersionVigente: true },
    });
    expect(versiones.filter((version) => version.esVersionVigente)).toHaveLength(1);
    // Si ganó una versión nueva, hay dos filas; si ganó la anulación, una sola, anulada.
    expect(versiones.length === 2 || versiones[0]?.estado === 'ANULADO').toBe(true);
  });

  test('I.8 RN-104 la ficha trae sus consultas y descargas, y el historial, los eventos de todas sus versiones', async () => {
    const { boleta } = await preparar();
    const lectora = contexto(otraPersona, ['documentos.ver', 'documentos.descargar'], BIOBIO);
    alMinuto(10);
    datos(await accionesComo(lectora).ver({ id: boleta }));
    alMinuto(11);
    datos(await accionesComo(lectora).descargar({ id: boleta }));
    alMinuto(12);
    const { id } = datos(
      await nuevaVersion(delBiobio(), boleta, new File([pdf(4_000)], BOLETA_CORREGIDA)),
    );
    alMinuto(13);
    datos(await accionesComo(lectora).ver({ id }));

    const deLaPrimera = await consultasDelDocumento(lectora, boleta, historial());
    expect(deLaPrimera?.total).toBe(2);
    expect(
      deLaPrimera?.filas.map((fila) => [fila.accion, fila.usuario.nombre, fila.resultado]),
    ).toEqual([
      ['DESCARGAR', otraPersona.nombre, 'OK'],
      ['VER_DOCUMENTO', otraPersona.nombre, 'OK'],
    ]);
    const deLaSegunda = await consultasDelDocumento(lectora, id, historial());
    expect(deLaSegunda?.filas.map((fila) => fila.accion)).toEqual(['VER_DOCUMENTO']);

    const eventos = await historialDeDocumento(lectora, id, historial());
    expect(eventos?.registro).toMatchObject({ id, nombreOriginal: BOLETA_CORREGIDA });
    expect(eventos?.filas.map((fila) => fila.accion)).toEqual([
      'VER_DOCUMENTO',
      'NUEVA_VERSION',
      'DESCARGAR',
      'VER_DOCUMENTO',
      'CARGAR_DOCUMENTO',
    ]);
    // Abrir la ficha no deja un evento.
    const antes = await db.eventoAuditoria.count();
    await fichaDeDocumento(lectora, id);
    expect(await db.eventoAuditoria.count()).toBe(antes);
  });

  test('I.8 RN-103 la ficha, sus consultas y su historial no se abren fuera del alcance, y ofrecen solo los cambios que el usuario puede hacer', async () => {
    const { boleta, respaldoDelGasto } = await preparar();
    expect(await fichaDeDocumento(deNuble(), boleta)).toBeNull();
    expect(await consultasDelDocumento(deNuble(), boleta, historial())).toBeNull();
    expect(await historialDeDocumento(deNuble(), boleta, historial())).toBeNull();
    expect(await fichaDeDocumento(delBiobio(), 'no-es-un-identificador')).toBeNull();
    expect(await fichaDeDocumento(delBiobio(), randomUUID())).toBeNull();

    expect(await fichaDeDocumento(delBiobio(['documentos.ver']), boleta)).toMatchObject({
      cambios: { nuevaVersion: false, anular: null },
    });
    expect(
      await fichaDeDocumento(delBiobio(['documentos.ver', 'documentos.cargar']), boleta),
    ).toMatchObject({ cambios: { nuevaVersion: true, anular: null } });
    // Un respaldo: solo quien rinde lo cambia, aunque otra persona tenga todos los permisos.
    expect(await fichaDeDocumento(queRinde(), respaldoDelGasto)).toMatchObject({
      cambios: { nuevaVersion: true, anular: 'RESPALDO' },
    });
    expect(
      await fichaDeDocumento(contexto(otraPersona, DOCUMENTOS), respaldoDelGasto),
    ).toMatchObject({ cambios: { nuevaVersion: false, anular: null } });
  });
});

describe('I.8 la base sostiene las versiones y la anulación', { timeout: 60_000 }, () => {
  test('I.8 la base exige el motivo de cada versión nueva y la anulación completa, y no cambia un documento reemplazado o anulado', async () => {
    const { boleta } = await preparar();
    const dueno = clienteDueno();
    const anterior = await fila(boleta);
    const version2 = (cambios: Record<string, unknown>) =>
      dueno.$transaction(async (tx) => {
        await tx.documento.update({
          where: { id: boleta },
          data: { estado: 'REEMPLAZADO', esVersionVigente: false },
        });
        await tx.documento.create({
          data: {
            raizId: boleta,
            numeroVersion: 2,
            tipoDocumentalId: anterior.tipoDocumentalId,
            origen: 'CARGA',
            nombreOriginal: 'version 2.pdf',
            mime: 'application/pdf',
            tamanoBytes: 10,
            sha256: 'b'.repeat(64),
            claveAlmacen: `2026/12/${randomUUID()}`,
            tarjetaId: anterior.tarjetaId,
            unidadId: anterior.unidadId,
            ...cambios,
          } as never,
        });
      });

    // Una versión nueva lleva su motivo, de 10 a 500 caracteres; la primera, ninguno.
    await expect(version2({})).rejects.toThrow(/documento_motivo_de_la_version/);
    await expect(version2({ motivoVersion: 'corto' })).rejects.toThrow(
      /documento_motivo_de_la_version_largo/,
    );
    await expect(
      dueno.documento.update({
        where: { id: boleta },
        data: { motivoVersion: 'Un motivo largo.' },
      }),
    ).rejects.toThrow(/documento_motivo_de_la_version/);

    // La anulación lleva juntos el estado, el motivo, quién y cuándo.
    await expect(
      dueno.documento.update({ where: { id: boleta }, data: { estado: 'ANULADO' } }),
    ).rejects.toThrow(/documento_anulacion/);
    const despues = new Date(T0.getTime() + 10 * MINUTO);
    await expect(
      dueno.documento.update({
        where: { id: boleta },
        data: { estado: 'ANULADO', anuladoEn: despues, anuladoPorId: encargado.id },
      }),
    ).rejects.toThrow(/documento_anulacion/);
    await expect(
      dueno.documento.update({
        where: { id: boleta },
        data: {
          estado: 'ANULADO',
          motivoAnulacion: 'corto',
          anuladoEn: despues,
          anuladoPorId: encargado.id,
        },
      }),
    ).rejects.toThrow(/documento_motivo_anulacion_largo/);
    // Ni antes de la carga del documento.
    await expect(
      dueno.documento.update({
        where: { id: boleta },
        data: {
          estado: 'ANULADO',
          motivoAnulacion: MOTIVO_DE_LA_ANULACION,
          anuladoEn: T0,
          anuladoPorId: encargado.id,
        },
      }),
    ).rejects.toThrow(/documento_anulado_despues_de_subido/);

    // Un documento anulado ya no cambia, ni para volver a «Vigente».
    await dueno.documento.update({
      where: { id: boleta },
      data: {
        estado: 'ANULADO',
        motivoAnulacion: MOTIVO_DE_LA_ANULACION,
        anuladoEn: despues,
        anuladoPorId: encargado.id,
      },
    });
    await expect(
      dueno.documento.update({
        where: { id: boleta },
        data: { estado: 'VIGENTE', motivoAnulacion: null, anuladoEn: null, anuladoPorId: null },
      }),
    ).rejects.toThrow(/ya está reemplazado o anulado/);
  });

  test('I.8 la aplicación cambia del documento solo su estado, su vigencia y su anulación', async () => {
    const { boleta } = await preparar();
    await expect(
      db.documento.update({ where: { id: boleta }, data: { nombreOriginal: 'otro nombre.jpg' } }),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.documento.update({ where: { id: boleta }, data: { sha256: 'c'.repeat(64) } }),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.documento.update({ where: { id: boleta }, data: { motivoVersion: 'Otro motivo largo.' } }),
    ).rejects.toThrow(/permission denied/);
    await expect(db.documento.delete({ where: { id: boleta } })).rejects.toThrow(
      /permission denied/,
    );
    expect(await fila(boleta)).toMatchObject({ nombreOriginal: BOLETA, estado: 'VIGENTE' });
  });
});
