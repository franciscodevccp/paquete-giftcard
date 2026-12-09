import { createHash, randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { ContenidoDeDocumento } from '@/lib/documentos';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeDocumentos } from '@/server/acciones/definiciones/documentos';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { almacen, reemplazarAlmacen, type Almacen } from '@/server/almacenamiento';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { obtenerDetalleDeAsignacion } from '@/server/consultas/asignaciones';
import { obtenerComprobanteDeTraspaso } from '@/server/consultas/traspasos';
import { db } from '@/server/db';
import { entorno } from '@/server/entorno';
import type { ResultadoDeAccion } from '@/server/errores';
import { huellaDelContenido } from '@/server/pdf/autenticidad';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import {
  emitirDocumento,
  emitirDocumentosPendientes,
} from '@/server/servicios/documentos-generados';
import { crearEstructuraBase } from '@/server/servicios/unidades';
import { reintentoDeDocumentos } from '@/server/trabajos/documentos';
import { ejecutarTarea } from '@/server/trabajos/ejecutar';
import { TAREAS } from '@/server/trabajos/tareas';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Documentos generados (T3.4: D.5, O.4; docs/05-reglas-de-negocio.md, sección 7): el comprobante de
 * asignación, el acta de entrega y el comprobante de traspaso de custodia aparecen solos al confirmar
 * su operación, con el cliente de acciones, la bitácora y el almacén reales. Después se descargan y
 * se verifican con su código. El encargado del Biobío asigna tarjetas de la región a la residencia
 * RF-041, con la directora como responsable. El reloj queda fijo el 08-12-2026 a mediodía en Chile.
 */

const T0 = new Date('2026-12-08T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const NUBLE = ['/nac/r16/'];
const DE_LA_RESIDENCIA = ['/nac/r08/rf-041/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CODIGO = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
const DEL_BIOBIO = 'R08 · Dirección Regional del Biobío';
const DE_NUBLE = 'R16 · Dirección Regional de Ñuble';
const RESIDENCIA = 'RF-041 · Residencia Familiar RF-041';
const CENTRO = 'CR-041 · Residencia Familiar RF-041';
const PERMISOS_DE_DOCUMENTOS: ClaveDePermiso[] = ['documentos.ver', 'documentos.descargar'];

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };

let r08: Unidad;
let r16: Unidad;
let residencia: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let directora: Persona;
let encargadaDeNuble: Persona;
let centroDeLaResidencia: string;
let alimentacion: string;
let catalogos: Catalogos | undefined;
const almacenReal = almacen();

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  reemplazarAlmacen(almacenReal);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  r08 = await unidad('R08');
  r16 = await unidad('R16');
  administracion = await persona('Administración de prueba', 'administracion@ejemplo.cl');
  residencia = await crearResidencia('RF-041');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08);
  directora = await persona('Directora de la residencia', 'directora@ejemplo.cl', residencia);
  encargadaDeNuble = await persona('Encargada de Ñuble', 'nuble@ejemplo.cl', r16);
  centroDeLaResidencia = await crearCentro();
  alimentacion = await valor('FINALIDAD_ASIGNACION', 'ALIMENTACION');
  catalogos = undefined;
});

afterEach(() => {
  vi.useRealTimers();
  reemplazarAlmacen(almacenReal);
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

/** Adelanta el reloj `minutos` desde T0: los registros y los eventos quedan en orden. */
function avanzar(minutos: number): Date {
  const instante = new Date(T0.getTime() + minutos * 60_000);
  vi.setSystemTime(instante);
  return instante;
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

/** Asigna, entrega y anula en el Biobío, y consulta y descarga sus documentos. */
function encargadoDelBiobio(
  permisos: readonly ClaveDePermiso[] = [
    'asignaciones.ver',
    'asignaciones.crear',
    'asignaciones.registrar_entrega',
    'asignaciones.anular',
    ...PERMISOS_DE_DOCUMENTOS,
  ],
): ContextoDeUsuario {
  return contexto(encargado, permisos, BIOBIO);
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
    asignar: definirAccion(accionesDeAsignaciones.crearAsignacion),
    anularAsignacion: definirAccion(accionesDeAsignaciones.anularAsignacion),
    registrarEntrega: definirAccion(accionesDeAsignaciones.registrarEntrega),
    traspasar: definirAccion(accionesDeAsignaciones.registrarTraspaso),
    descargar: definirAccion(accionesDeDocumentos.descargarDocumento),
    verificar: definirAccion(accionesDeDocumentos.verificarDocumento),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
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

async function valor(clave: string, codigo: string): Promise<string> {
  const fila = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave }, codigo },
    select: { id: true },
  });
  return fila.id;
}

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

async function crearCentro(): Promise<string> {
  const { id } = datos(
    await accionesComo(contexto(administracion, ['admin.unidades'])).crearCentro({
      codigo: 'CR-041',
      nombre: 'Residencia Familiar RF-041',
      unidadId: residencia.id,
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

/** Registra una tarjeta Disponible en el Biobío, por $50.000 salvo que se indique otro monto. */
async function registrar(identificador: string, monto = '50.000'): Promise<Tarjeta> {
  catalogos ??= await crearCatalogos();
  const gestor = contexto(gestion, ['tarjetas.ver', 'tarjetas.crear']);
  const { id } = datos(
    await accionesComo(gestor).registrarTarjeta({
      identificador,
      proveedorId: catalogos.proveedorId,
      origenId: catalogos.origenId,
      montoInicial: monto,
      imputacionId: catalogos.imputacionId,
      cuentaContableId: catalogos.cuentaId,
      fechaAdquisicion: '2026-11-25',
      fechaVencimiento: '2027-12-31',
      unidadCustodiaId: r08.id,
    }),
  );
  return { id, identificador };
}

/** Asigna las tarjetas al centro de la residencia, con la directora como responsable. */
async function asignar(
  tarjetas: readonly { tarjeta: Tarjeta; beneficiario?: string }[],
): Promise<{ id: string; folio: string }> {
  const { id, folio } = datos(
    await accionesComo(encargadoDelBiobio()).asignar({
      tarjetas: tarjetas.map(({ tarjeta, beneficiario = '' }) => ({
        tarjetaId: tarjeta.id,
        beneficiario,
      })),
      centroId: centroDeLaResidencia,
      responsableId: directora.id,
      finalidadId: alimentacion,
      finalidadDetalle: 'Compras de alimentación de diciembre.',
    }),
  );
  return { id, folio };
}

async function entregar(asignacion: { id: string }, version = 0) {
  return datos(
    await accionesComo(encargadoDelBiobio()).registrarEntrega({
      asignacionId: asignacion.id,
      version,
      fechaEntrega: '2026-12-08',
      entregadoPorId: encargado.id,
    }),
  );
}

/** Traspasa las tarjetas del Biobío a Ñuble: entrega el encargado y recibe la encargada de Ñuble. */
async function traspasarANuble(tarjetas: readonly Tarjeta[]) {
  return datos(
    await accionesComo(contexto(gestion, ['asignaciones.traspasar'])).traspasar({
      tarjetaIds: tarjetas.map(({ id }) => id),
      unidadDestinoId: r16.id,
      entregadoPorId: encargado.id,
      recibidoPorId: encargadaDeNuble.id,
      observacion: 'Refuerzo para la región.',
    }),
  );
}

function documentosDe(registro: { asignacionId: string } | { traspasoId: string }) {
  return db.documento.findMany({
    where: registro,
    orderBy: { subidoEn: 'asc' },
    include: { tipoDocumental: { select: { codigo: true } } },
  });
}

function eventosDeDocumentos(accion: string) {
  return db.eventoAuditoria.findMany({
    where: { modulo: 'documentos', accion },
    orderBy: { id: 'asc' },
  });
}

const sha256 = (contenido: Uint8Array) => createHash('sha256').update(contenido).digest('hex');

/** Un almacén que guarda y lee como el real, salvo lo que se cambie. */
function almacenCon(cambios: Partial<Almacen>): Almacen {
  return {
    guardar: (clave, contenido) => almacenReal.guardar(clave, contenido),
    leer: (clave) => almacenReal.leer(clave),
    eliminar: (clave) => almacenReal.eliminar(clave),
    ...cambios,
  };
}

describe('D.5 O.4 documentos que la plataforma genera sola', () => {
  test('D.5 O.4 el comprobante de asignación aparece solo al asignar, con folio, tarjetas, responsable, fecha y finalidad', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002', '70.000');
    const asignadaEn = avanzar(1);
    const asignacion = await asignar([
      { tarjeta: segunda },
      { tarjeta: primera, beneficiario: 'NNA-000123' },
    ]);

    const [documento, ...otros] = await documentosDe({ asignacionId: asignacion.id });
    expect(otros).toEqual([]);
    expect(documento).toMatchObject({
      origen: 'GENERADO',
      plantilla: 'COMPROBANTE_ASIGNACION',
      tipoDocumental: { codigo: 'COMPROBANTE' },
      nombreOriginal: 'comprobante-de-asignacion-ASG-2026-000001.pdf',
      mime: 'application/pdf',
      unidadId: residencia.id,
      subidoPorId: encargado.id,
      subidoEn: asignadaEn,
      traspasoId: null,
      loteCargaId: null,
    });
    const codigo = documento?.codigoVerificacion ?? '';
    expect(codigo).toMatch(CODIGO);
    const contenido = documento?.contenido as ContenidoDeDocumento;
    expect(contenido).toEqual({
      formato: 1,
      plantilla: 'COMPROBANTE_ASIGNACION',
      titulo: 'Comprobante de asignación',
      institucion: 'Servicio Nacional de Protección Especializada a la Niñez y Adolescencia',
      plataforma: 'Plataforma de gestión de tarjetas Gift Card',
      folio: 'ASG-2026-000001',
      codigo,
      urlDeVerificacion: `${new URL('/documentos/verificar', entorno().APP_URL).toString()}?codigo=${codigo}`,
      emitidoEn: asignadaEn.toISOString(),
      emisor: encargado.nombre,
      demo: false,
      secciones: [
        {
          titulo: 'Asignación',
          datos: [
            { etiqueta: 'Fecha y hora', valor: '08-12-2026 12:01' },
            { etiqueta: 'Unidad de origen', valor: DEL_BIOBIO },
            { etiqueta: 'Centro de responsabilidad', valor: CENTRO },
            { etiqueta: 'Unidad de destino', valor: RESIDENCIA },
          ],
        },
        {
          titulo: 'Responsable y finalidad',
          datos: [
            { etiqueta: 'Responsable', valor: directora.nombre },
            { etiqueta: 'Finalidad o motivo', valor: 'Alimentación' },
            { etiqueta: 'Detalle de la finalidad', valor: 'Compras de alimentación de diciembre.' },
          ],
        },
      ],
      tabla: {
        titulo: 'Tarjetas asignadas',
        columnas: [
          { titulo: 'N.°', derecha: false, expandir: false },
          { titulo: 'Identificador de la tarjeta', derecha: false, expandir: true },
          { titulo: 'Beneficiario', derecha: false, expandir: false },
          { titulo: 'Monto asignado', derecha: true, expandir: false },
        ],
        filas: [
          ['1', 'GC-0001', 'NNA-000123', '$50.000'],
          ['2', 'GC-0002', 'No corresponde', '$70.000'],
        ],
        total: ['', 'Total: 2 tarjetas', '', '$120.000'],
      },
      nota: null,
      firmas: [],
    });
    // Las huellas del contenido y del archivo guardado son las registradas.
    expect(documento?.huellaContenido).toBe(huellaDelContenido(contenido));
    const archivo = await almacenReal.leer(documento?.claveAlmacen ?? '');
    expect(Buffer.from(archivo.subarray(0, 5)).toString('latin1')).toBe('%PDF-');
    expect(sha256(archivo)).toBe(documento?.sha256);
    expect(documento?.tamanoBytes).toBe(archivo.byteLength);

    // La generación queda en la bitácora a nombre de la plataforma.
    expect(await eventosDeDocumentos('GENERAR')).toEqual([
      expect.objectContaining({
        usuarioId: null,
        resultado: 'OK',
        entidadTipo: 'Documento',
        entidadId: documento?.id,
        entidadFolio: 'ASG-2026-000001',
        descripcion: 'Generó el comprobante de asignación ASG-2026-000001',
        datosDespues: {
          documento: 'Comprobante de asignación',
          folio: 'ASG-2026-000001',
          codigoDeVerificacion: codigo,
          huellaDelContenido: documento?.huellaContenido,
          sha256: documento?.sha256,
        },
      }),
    ]);

    // El detalle lo ofrece a quien puede descargarlo, y no a quien solo ve la asignación.
    expect(
      (await obtenerDetalleDeAsignacion(encargadoDelBiobio(), asignacion.id))?.documentos,
    ).toEqual([
      {
        plantilla: 'COMPROBANTE_ASIGNACION',
        titulo: 'Comprobante de asignación',
        emitido: { id: documento?.id, codigo, emitidoEn: asignadaEn },
      },
    ]);
    expect(
      (await obtenerDetalleDeAsignacion(encargadoDelBiobio(['asignaciones.ver']), asignacion.id))
        ?.documentos,
    ).toBeNull();
  });

  test('D.5 O.4 al registrar la entrega se genera el acta, con quién entrega, quién recibe, el plazo y espacio para las firmas', async () => {
    const tarjeta = await registrar('GC-0001');
    avanzar(1);
    const asignacion = await asignar([{ tarjeta }]);
    const entregadaEn = avanzar(2);
    await entregar(asignacion);

    const documentos = await documentosDe({ asignacionId: asignacion.id });
    expect(documentos.map((documento) => documento.plantilla)).toEqual([
      'COMPROBANTE_ASIGNACION',
      'ACTA_ENTREGA',
    ]);
    const acta = documentos[1];
    expect(acta).toMatchObject({
      tipoDocumental: { codigo: 'ACTA' },
      nombreOriginal: 'acta-de-entrega-ASG-2026-000001.pdf',
      unidadId: residencia.id,
      subidoPorId: encargado.id,
      subidoEn: entregadaEn,
    });
    expect(acta?.codigoVerificacion).not.toBe(documentos[0]?.codigoVerificacion);
    expect(acta?.contenido).toMatchObject({
      plantilla: 'ACTA_ENTREGA',
      titulo: 'Acta de entrega',
      folio: 'ASG-2026-000001',
      emisor: encargado.nombre,
      secciones: [
        {
          titulo: 'Entrega',
          datos: [
            { etiqueta: 'Asignación', valor: 'ASG-2026-000001' },
            { etiqueta: 'Fecha de entrega', valor: '08-12-2026' },
            { etiqueta: 'Fecha y hora del registro', valor: '08-12-2026 12:02' },
            { etiqueta: 'Centro de responsabilidad', valor: CENTRO },
            { etiqueta: 'Unidad de destino', valor: RESIDENCIA },
            { etiqueta: 'Entrega', valor: encargado.nombre },
            { etiqueta: 'Recibe', valor: directora.nombre },
            { etiqueta: 'Plazo de rendición', valor: 'Hasta el 07-01-2027' },
          ],
        },
      ],
      tabla: {
        titulo: 'Tarjetas entregadas',
        filas: [['1', 'GC-0001', 'No corresponde', '$50.000']],
        total: ['', 'Total: 1 tarjeta', '', '$50.000'],
      },
      nota: `Con esta entrega, las tarjetas quedan a cargo de ${directora.nombre}, que rinde sus gastos hasta el 07-01-2027.`,
      firmas: [
        { rol: 'Entrega', nombre: encargado.nombre },
        { rol: 'Recibe', nombre: directora.nombre },
      ],
    });
    expect(
      (await obtenerDetalleDeAsignacion(encargadoDelBiobio(), asignacion.id))?.documentos?.map(
        (documento) => [documento.titulo, documento.emitido?.codigo],
      ),
    ).toEqual([
      ['Comprobante de asignación', documentos[0]?.codigoVerificacion],
      ['Acta de entrega', acta?.codigoVerificacion],
    ]);
  });

  test('O.4 al traspasar se genera el comprobante de traspaso de custodia, con las tarjetas y su monto de ese momento', async () => {
    const primera = await registrar('GC-0001');
    const segunda = await registrar('GC-0002', '30.000');
    const traspasadoEn = avanzar(1);
    const traspaso = await traspasarANuble([segunda, primera]);

    const [documento, ...otros] = await documentosDe({ traspasoId: traspaso.id });
    expect(otros).toEqual([]);
    expect(documento).toMatchObject({
      plantilla: 'COMPROBANTE_TRASPASO',
      tipoDocumental: { codigo: 'COMPROBANTE' },
      nombreOriginal: 'comprobante-de-traspaso-TRA-2026-000001.pdf',
      unidadId: r16.id,
      subidoPorId: gestion.id,
      subidoEn: traspasadoEn,
      asignacionId: null,
    });
    expect(documento?.contenido).toMatchObject({
      titulo: 'Comprobante de traspaso de custodia',
      folio: 'TRA-2026-000001',
      emisor: gestion.nombre,
      secciones: [
        {
          titulo: 'Traspaso de custodia',
          datos: [
            { etiqueta: 'Fecha y hora', valor: '08-12-2026 12:01' },
            { etiqueta: 'Unidad de origen', valor: DEL_BIOBIO },
            { etiqueta: 'Unidad de destino', valor: DE_NUBLE },
            { etiqueta: 'Entrega', valor: encargado.nombre },
            { etiqueta: 'Recibe', valor: encargadaDeNuble.nombre },
            { etiqueta: 'Observación', valor: 'Refuerzo para la región.' },
          ],
        },
      ],
      tabla: {
        titulo: 'Tarjetas traspasadas',
        filas: [
          ['1', 'GC-0001', '$50.000'],
          ['2', 'GC-0002', '$30.000'],
        ],
        total: ['', 'Total: 2 tarjetas', '$80.000'],
      },
      firmas: [
        { rol: 'Entrega', nombre: encargado.nombre },
        { rol: 'Recibe', nombre: encargadaDeNuble.nombre },
      ],
    });
    // La unidad de destino lo descarga desde el comprobante en pantalla.
    expect(
      (
        await obtenerComprobanteDeTraspaso(
          contexto(encargadaDeNuble, ['asignaciones.ver', ...PERMISOS_DE_DOCUMENTOS], NUBLE),
          traspaso.id,
        )
      )?.documentos,
    ).toEqual([
      {
        plantilla: 'COMPROBANTE_TRASPASO',
        titulo: 'Comprobante de traspaso de custodia',
        emitido: {
          id: documento?.id,
          codigo: documento?.codigoVerificacion,
          emitidoEn: traspasadoEn,
        },
      },
    ]);
  });

  test('O.4 hay un solo documento por registro y plantilla, y la base no deja cambiarlo', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignar([{ tarjeta }]);
    const [documento] = await documentosDe({ asignacionId: asignacion.id });

    // Volver a pedirlo, o recorrer los pendientes, no genera otro.
    expect(
      await emitirDocumento({
        plantilla: 'COMPROBANTE_ASIGNACION',
        asignacionId: asignacion.id,
        folio: asignacion.folio,
      }),
    ).toBeNull();
    // Sin entrega, el acta no corresponde.
    expect(
      await emitirDocumento({
        plantilla: 'ACTA_ENTREGA',
        asignacionId: asignacion.id,
        folio: asignacion.folio,
      }),
    ).toBeNull();
    expect(await emitirDocumentosPendientes()).toEqual({ emitidos: 0, fallidos: 0 });
    expect(await documentosDe({ asignacionId: asignacion.id })).toEqual([documento]);

    // La aplicación no puede modificar un documento.
    await expect(
      db.documento.update({
        where: { id: documento?.id ?? '' },
        data: { nombreOriginal: 'otro.pdf' },
      }),
    ).rejects.toThrow(/permission denied|permiso denegado/i);
    await expect(
      clienteDueno().documento.create({
        data: {
          tipoDocumentalId: documento?.tipoDocumentalId ?? '',
          origen: 'GENERADO',
          plantilla: 'COMPROBANTE_ASIGNACION',
          asignacionId: asignacion.id,
          nombreOriginal: 'otro.pdf',
          mime: 'application/pdf',
          tamanoBytes: 1,
          sha256: 'a'.repeat(64),
          claveAlmacen: `2026/12/${randomUUID()}`,
          codigoVerificacion: '0000-0000-0000',
          contenido: {},
          huellaContenido: 'b'.repeat(64),
          unidadId: residencia.id,
        },
      }),
    ).rejects.toThrow(/Unique constraint/i);
  });

  test('O.4 si el almacén falla, la asignación se confirma igual, el fallo queda en la bitácora y el documento se genera en el intento siguiente', async () => {
    reemplazarAlmacen(
      almacenCon({ guardar: () => Promise.reject(new Error('El disco no responde')) }),
    );
    const tarjeta = await registrar('GC-0001');
    avanzar(1);
    const asignacion = await asignar([{ tarjeta }]);

    // La asignación quedó hecha, sin su documento, y el fallo está en la bitácora.
    expect(await documentosDe({ asignacionId: asignacion.id })).toEqual([]);
    expect(await db.tarjeta.findUniqueOrThrow({ where: { id: tarjeta.id } })).toMatchObject({
      estado: 'ASIGNADA',
    });
    expect(await eventosDeDocumentos('GENERAR')).toEqual([
      expect.objectContaining({
        usuarioId: null,
        resultado: 'ERROR',
        entidadTipo: 'Asignacion',
        entidadId: asignacion.id,
        entidadFolio: 'ASG-2026-000001',
        descripcion: expect.stringMatching(
          /^No se pudo generar el comprobante de asignación ASG-2026-000001: se volverá a intentar en los próximos 10 minutos \(código [A-HJKMNP-Z2-9]{8}\)$/,
        ) as string,
      }),
    ]);
    // El detalle lo muestra pendiente.
    expect(
      (await obtenerDetalleDeAsignacion(encargadoDelBiobio(), asignacion.id))?.documentos,
    ).toEqual([
      { plantilla: 'COMPROBANTE_ASIGNACION', titulo: 'Comprobante de asignación', emitido: null },
    ]);

    // El intento siguiente, al iniciar el servidor o en la tarea de cada 10 minutos, genera los que
    // faltan, una sola vez.
    reemplazarAlmacen(almacenReal);
    const generadoEn = avanzar(10);
    expect(await emitirDocumentosPendientes()).toEqual({ emitidos: 1, fallidos: 0 });
    expect(await emitirDocumentosPendientes()).toEqual({ emitidos: 0, fallidos: 0 });
    const [documento, ...otros] = await documentosDe({ asignacionId: asignacion.id });
    expect(otros).toEqual([]);
    expect(documento).toMatchObject({
      plantilla: 'COMPROBANTE_ASIGNACION',
      subidoEn: generadoEn,
      // Quien registró la asignación sigue siendo el usuario emisor.
      subidoPorId: encargado.id,
    });
    expect((documento?.contenido as ContenidoDeDocumento).emisor).toBe(encargado.nombre);
    expect((await eventosDeDocumentos('GENERAR')).map((evento) => evento.resultado)).toEqual([
      'ERROR',
      'OK',
    ]);
  });

  // Genera tres documentos en PDF: con varios carriles corriendo pruebas puede superar los 5 s de Vitest.
  test('D.5 O.4 la tarea de cada 10 minutos genera los documentos que fallaron, y repetirla no los duplica', async () => {
    expect(TAREAS).toContain(reintentoDeDocumentos);
    expect(reintentoDeDocumentos).toMatchObject({
      nombre: 'documentos.emitir_pendientes',
      horario: '*/10 * * * *',
    });
    // El almacén falla al asignar, al entregar y al traspasar: los tres documentos quedan pendientes.
    reemplazarAlmacen(
      almacenCon({ guardar: () => Promise.reject(new Error('El disco no responde')) }),
    );
    const [primera, segunda] = [await registrar('GC-0001'), await registrar('GC-0002')];
    const asignacion = await asignar([{ tarjeta: primera }]);
    await entregar(asignacion);
    const traspaso = await traspasarANuble([segunda]);
    expect(await db.documento.count()).toBe(0);
    const fallidos = await eventosDeDocumentos('GENERAR');
    expect(fallidos.map((evento) => evento.resultado)).not.toContain('OK');

    // Sin que nadie reinicie la plataforma, la ejecución siguiente los genera.
    reemplazarAlmacen(almacenReal);
    avanzar(10);
    expect(await ejecutarTarea(reintentoDeDocumentos, new Date(), db)).toBe('ejecutada');
    expect(
      (await documentosDe({ asignacionId: asignacion.id })).map((documento) => documento.plantilla),
    ).toEqual(['COMPROBANTE_ASIGNACION', 'ACTA_ENTREGA']);
    expect(
      (await documentosDe({ traspasoId: traspaso.id })).map((documento) => documento.plantilla),
    ).toEqual(['COMPROBANTE_TRASPASO']);

    // Repetir la misma franja, o correr la siguiente, no genera otro documento.
    expect(await ejecutarTarea(reintentoDeDocumentos, new Date(), db)).toBe('ya-ejecutada');
    avanzar(20);
    expect(await ejecutarTarea(reintentoDeDocumentos, new Date(), db)).toBe('ejecutada');
    expect(await db.documento.count()).toBe(3);
    expect(
      (await eventosDeDocumentos('GENERAR'))
        .slice(fallidos.length)
        .map((evento) => evento.resultado),
    ).toEqual(['OK', 'OK', 'OK']);
    expect(
      await db.ejecucionTarea.count({ where: { tarea: 'documentos.emitir_pendientes' } }),
    ).toBe(2);
  }, 30_000);

  // Genera cuatro documentos en PDF: con varios carriles corriendo pruebas superó los 5 s de Vitest.
  test('O.4 los registros anteriores a los documentos reciben los suyos al iniciar el servidor', async () => {
    // Asignaciones, entregas y traspasos registrados sin documentos, como los de antes de T3.4.
    reemplazarAlmacen(
      almacenCon({ guardar: () => Promise.reject(new Error('Sin almacén todavía')) }),
    );
    const [primera, segunda, tercera] = [
      await registrar('GC-0001'),
      await registrar('GC-0002'),
      await registrar('GC-0003'),
    ];
    const entregada = await asignar([{ tarjeta: primera }]);
    await entregar(entregada);
    const emitida = await asignar([{ tarjeta: segunda }]);
    const traspaso = await traspasarANuble([tercera]);
    expect(await db.documento.count()).toBe(0);

    reemplazarAlmacen(almacenReal);
    expect(await emitirDocumentosPendientes()).toEqual({ emitidos: 4, fallidos: 0 });
    expect(
      (await documentosDe({ asignacionId: entregada.id })).map((documento) => documento.plantilla),
    ).toEqual(['COMPROBANTE_ASIGNACION', 'ACTA_ENTREGA']);
    expect(
      (await documentosDe({ asignacionId: emitida.id })).map((documento) => documento.plantilla),
    ).toEqual(['COMPROBANTE_ASIGNACION']);
    expect(
      (await documentosDe({ traspasoId: traspaso.id })).map((documento) => documento.plantilla),
    ).toEqual(['COMPROBANTE_TRASPASO']);
  }, 30_000);
});

describe('O.4 RN-103 descarga de los documentos', () => {
  test('O.4 RN-103 descargar entrega el PDF emitido, con su nombre, y deja su evento', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignar([{ tarjeta }]);
    const [documento] = await documentosDe({ asignacionId: asignacion.id });
    const directoraConDocumentos = contexto(directora, PERMISOS_DE_DOCUMENTOS, DE_LA_RESIDENCIA);
    avanzar(5);

    const descarga = datos(
      await accionesComo(directoraConDocumentos).descargar({ id: documento?.id ?? '' }),
    );

    expect(descarga.nombre).toBe('comprobante-de-asignacion-ASG-2026-000001.pdf');
    expect(descarga.mime).toBe('application/pdf');
    expect(sha256(descarga.contenido)).toBe(documento?.sha256);
    expect(await eventosDeDocumentos('DESCARGAR')).toEqual([
      expect.objectContaining({
        usuarioId: directora.id,
        resultado: 'OK',
        entidadTipo: 'Documento',
        entidadId: documento?.id,
        entidadFolio: 'ASG-2026-000001',
        descripcion: 'Descargó el comprobante de asignación ASG-2026-000001',
        datosDespues: {
          documento: 'Comprobante de asignación',
          codigoDeVerificacion: documento?.codigoVerificacion,
        },
      }),
    ]);
  });

  test('O.4 RN-103 descargar exige documentos.descargar y alcance sobre la unidad de origen o la de destino', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignar([{ tarjeta }]);
    const [documento] = await documentosDe({ asignacionId: asignacion.id });
    const id = documento?.id ?? '';

    // Sin el permiso, aunque vea los documentos.
    expect(
      rechazo(
        await accionesComo(contexto(directora, ['documentos.ver'], BIOBIO)).descargar({ id }),
      ),
    ).toMatchObject(SIN_PERMISO);
    // Fuera del alcance de la asignación, como si no existiera.
    expect(
      rechazo(
        await accionesComo(contexto(encargadaDeNuble, PERMISOS_DE_DOCUMENTOS, NUBLE)).descargar({
          id,
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(
        await accionesComo(contexto(gestion, PERMISOS_DE_DOCUMENTOS)).descargar({
          id: randomUUID(),
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(await accionesComo(contexto(gestion, PERMISOS_DE_DOCUMENTOS)).descargar({ id: 'x' })),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { id: ['Falta el documento.'] } });
    // Con alcance sobre la unidad de origen, o sobre la de destino, sí.
    expect(
      (await accionesComo(contexto(encargado, PERMISOS_DE_DOCUMENTOS, BIOBIO)).descargar({ id }))
        .ok,
    ).toBe(true);
    expect(
      (
        await accionesComo(contexto(directora, PERMISOS_DE_DOCUMENTOS, DE_LA_RESIDENCIA)).descargar(
          {
            id,
          },
        )
      ).ok,
    ).toBe(true);
    expect((await eventosDeDocumentos('DESCARGAR')).map((evento) => evento.resultado)).toEqual([
      'DENEGADO',
      'DENEGADO',
      'DENEGADO',
      'ERROR',
      'OK',
      'OK',
    ]);
  });

  test('O.4 RN-103 quien puede descargar documentos solo fuera del registro no ve su sección «Documentos»', async () => {
    const tarjeta = await registrar('GC-0001');
    const otra = await registrar('GC-0002');
    const asignacion = await asignar([{ tarjeta }]);
    const traspaso = await traspasarANuble([otra]);
    // Ve las asignaciones y los traspasos de todo el país, pero descarga documentos solo en `descargarEn`.
    const descargaEn = (descargarEn: readonly string[]): ContextoDeUsuario => ({
      id: gestion.id,
      nombre: gestion.nombre,
      rol: 'Rol de prueba',
      permisos: new Set<ClaveDePermiso>(['asignaciones.ver', ...PERMISOS_DE_DOCUMENTOS]),
      alcances: new Map<ClaveDePermiso, readonly string[]>([
        ['asignaciones.ver', TODO_EL_PAIS],
        ['documentos.ver', TODO_EL_PAIS],
        ['documentos.descargar', descargarEn],
      ]),
    });

    // La asignación va del Biobío a la residencia, y el traspaso, del Biobío a Ñuble.
    expect(
      (await obtenerDetalleDeAsignacion(descargaEn(NUBLE), asignacion.id))?.documentos,
    ).toBeNull();
    expect(
      (await obtenerComprobanteDeTraspaso(descargaEn(DE_LA_RESIDENCIA), traspaso.id))?.documentos,
    ).toBeNull();
    // Sobre la unidad de destino de cada registro, sí.
    expect(
      (await obtenerDetalleDeAsignacion(descargaEn(DE_LA_RESIDENCIA), asignacion.id))?.documentos,
    ).toEqual([expect.objectContaining({ plantilla: 'COMPROBANTE_ASIGNACION' })]);
    expect(
      (await obtenerComprobanteDeTraspaso(descargaEn(NUBLE), traspaso.id))?.documentos,
    ).toEqual([expect.objectContaining({ plantilla: 'COMPROBANTE_TRASPASO' })]);
  });
});

describe('O.4 verificación de los documentos', () => {
  test('O.4 el código de verificación confirma el documento, con su registro y su estado actual', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignadaEn = avanzar(1);
    const asignacion = await asignar([{ tarjeta }]);
    const [documento] = await documentosDe({ asignacionId: asignacion.id });
    const codigo = documento?.codigoVerificacion ?? '';
    const directoraConDocumentos = contexto(directora, PERMISOS_DE_DOCUMENTOS, DE_LA_RESIDENCIA);

    // Escrito en minúsculas y con espacios, o con la dirección completa del QR.
    const verificado = datos(
      await accionesComo(directoraConDocumentos).verificar({
        codigo: ` ${codigo.toLowerCase().replaceAll('-', ' ')} `,
      }),
    );
    expect(verificado).toEqual({
      autentico: true,
      contenidoIntegro: true,
      archivo: 'COINCIDE',
      documento: {
        id: documento?.id,
        titulo: 'Comprobante de asignación',
        folio: 'ASG-2026-000001',
        codigo,
        emitidoEn: asignadaEn,
        emisor: encargado.nombre,
        huellaContenido: documento?.huellaContenido,
        sha256: documento?.sha256,
        tamanoBytes: documento?.tamanoBytes,
      },
      contenido: documento?.contenido,
      registro: {
        tipo: 'Asignacion',
        id: asignacion.id,
        folio: 'ASG-2026-000001',
        estado: { etiqueta: 'Emitida', tono: expect.any(String) as string },
        ruta: `/asignaciones/${asignacion.id}`,
      },
      descargar: true,
    });
    const desdeElQr = datos(
      await accionesComo(directoraConDocumentos).verificar({
        codigo: (documento?.contenido as ContenidoDeDocumento).urlDeVerificacion,
      }),
    );
    expect(desdeElQr.autentico).toBe(true);
    expect(await eventosDeDocumentos('VERIFICAR')).toEqual([
      expect.objectContaining({
        usuarioId: directora.id,
        resultado: 'OK',
        entidadTipo: 'Documento',
        entidadId: documento?.id,
        entidadFolio: 'ASG-2026-000001',
        descripcion: 'Verificó el comprobante de asignación ASG-2026-000001: auténtico',
        datosDespues: {
          documento: 'Comprobante de asignación',
          codigoDeVerificacion: codigo,
          verificacion: 'Auténtico',
        },
      }),
      expect.objectContaining({ resultado: 'OK' }),
    ]);

    // Anular la asignación no cambia el documento: la verificación muestra el estado actual.
    avanzar(5);
    datos(
      await accionesComo(encargadoDelBiobio()).anularAsignacion({
        asignacionId: asignacion.id,
        version: 0,
        motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
        detalle: '',
      }),
    );
    const despuesDeAnular = datos(
      await accionesComo(contexto(directora, ['documentos.ver'], DE_LA_RESIDENCIA)).verificar({
        codigo,
      }),
    );
    expect(despuesDeAnular).toMatchObject({
      autentico: true,
      registro: { estado: { etiqueta: 'Anulada' } },
      // Sin `documentos.descargar`, la verificación no ofrece descargarlo.
      descargar: false,
    });
  });

  test('O.4 verificar exige documentos.ver y alcance; un código que no existe o fuera de alcance no se encuentra', async () => {
    const tarjeta = await registrar('GC-0001');
    const traspaso = await traspasarANuble([tarjeta]);
    const [documento] = await documentosDe({ traspasoId: traspaso.id });
    const codigo = documento?.codigoVerificacion ?? '';

    expect(
      rechazo(
        await accionesComo(contexto(encargado, ['documentos.descargar'], BIOBIO)).verificar({
          codigo,
        }),
      ),
    ).toMatchObject(SIN_PERMISO);
    // Fuera del alcance del traspaso: ni el origen (Biobío) ni el destino (Ñuble).
    expect(
      rechazo(
        await accionesComo(contexto(directora, ['documentos.ver'], DE_LA_RESIDENCIA)).verificar({
          codigo,
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    // Un código bien escrito que no existe.
    expect(
      rechazo(
        await accionesComo(contexto(gestion, ['documentos.ver'])).verificar({
          codigo: codigo === '0000-0000-0000' ? '1111-1111-1111' : '0000-0000-0000',
        }),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    // Un texto que no es un código.
    expect(
      rechazo(
        await accionesComo(contexto(gestion, ['documentos.ver'])).verificar({ codigo: 'ABC' }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { codigo: ['El código tiene 12 letras y números, como 7KQ2-M9XD-4TRA.'] },
    });
    // Desde el origen o desde el destino, sí.
    for (const usuario of [
      contexto(encargado, ['documentos.ver'], BIOBIO),
      contexto(encargadaDeNuble, ['documentos.ver'], NUBLE),
    ]) {
      expect(datos(await accionesComo(usuario).verificar({ codigo }))).toMatchObject({
        autentico: true,
        registro: {
          tipo: 'Traspaso',
          folio: 'TRA-2026-000001',
          estado: { etiqueta: 'Emitido', tono: 'informacion' },
          ruta: `/asignaciones/traspasos/${traspaso.id}`,
        },
      });
    }
  });

  test('O.4 la verificación detecta un archivo o un contenido alterado, y la descarga rechaza un archivo alterado', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignar([{ tarjeta }]);
    const [documento] = await documentosDe({ asignacionId: asignacion.id });
    const codigo = documento?.codigoVerificacion ?? '';
    const acciones = accionesComo(contexto(encargado, PERMISOS_DE_DOCUMENTOS, BIOBIO));

    // Un byte distinto en el archivo guardado.
    reemplazarAlmacen(
      almacenCon({
        leer: async (clave) => {
          const archivo = Uint8Array.from(await almacenReal.leer(clave));
          const posicion = archivo.length - 20;
          archivo[posicion] = (archivo[posicion] ?? 0) ^ 1;
          return archivo;
        },
      }),
    );
    expect(datos(await acciones.verificar({ codigo }))).toMatchObject({
      autentico: false,
      contenidoIntegro: true,
      archivo: 'NO_COINCIDE',
    });
    expect(rechazo(await acciones.descargar({ id: documento?.id ?? '' }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'El archivo del documento no coincide con el que se guardó. Escriba a soporte e indique el código de referencia.',
    });
    expect((await eventosDeDocumentos('VERIFICAR')).at(-1)).toMatchObject({
      descripcion:
        'Verificó el comprobante de asignación ASG-2026-000001: no coincide con sus huellas',
      datosDespues: { verificacion: 'No coincide con sus huellas' },
    });

    // Un archivo que no se puede leer no se da por alterado.
    reemplazarAlmacen(
      almacenCon({ leer: () => Promise.reject(new Error('El disco no responde')) }),
    );
    expect(datos(await acciones.verificar({ codigo }))).toMatchObject({
      autentico: false,
      contenidoIntegro: true,
      archivo: 'NO_DISPONIBLE',
    });

    // Un contenido cambiado directamente en la base, sin pasar por la plataforma.
    reemplazarAlmacen(almacenReal);
    await clienteDueno().$executeRaw`
      UPDATE documento SET contenido = jsonb_set(contenido, '{emisor}', '"Otra persona"')
      WHERE id = ${documento?.id ?? ''}::uuid`;
    expect(datos(await acciones.verificar({ codigo }))).toMatchObject({
      autentico: false,
      contenidoIntegro: false,
      archivo: 'COINCIDE',
    });
  });

  test('O.4 la base sostiene los documentos generados: su plantilla, su vínculo, su código y sus huellas', async () => {
    const tarjeta = await registrar('GC-0001');
    const asignacion = await asignar([{ tarjeta }]);
    const traspaso = await traspasarANuble([await registrar('GC-0002')]);
    const [documento] = await documentosDe({ asignacionId: asignacion.id });
    const base = {
      tipoDocumentalId: documento?.tipoDocumentalId ?? '',
      origen: 'GENERADO' as const,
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

    // El acta es de una asignación, no de un traspaso.
    await expect(
      insertar({
        plantilla: 'ACTA_ENTREGA',
        traspasoId: traspaso.id,
        codigoVerificacion: '0000-0000-0001',
      }),
    ).rejects.toThrow(/documento_plantilla_de_su_registro/);
    // Un documento generado lleva su código, su contenido y su huella.
    await expect(
      insertar({
        plantilla: 'COMPROBANTE_TRASPASO',
        traspasoId: traspaso.id,
        codigoVerificacion: null,
      }),
    ).rejects.toThrow(/documento_generado_completo/);
    // Lo genera la plataforma: no viene de una carga.
    await expect(
      insertar({
        plantilla: 'COMPROBANTE_TRASPASO',
        traspasoId: traspaso.id,
        codigoVerificacion: '0000-0000-0002',
        origen: 'CARGA',
      }),
    ).rejects.toThrow(/documento_generado_por_la_plataforma/);
    // El código tiene el formato de Crockford y la huella es hexadecimal.
    await expect(
      insertar({
        plantilla: 'COMPROBANTE_TRASPASO',
        traspasoId: traspaso.id,
        codigoVerificacion: 'OOOO-0000-0003',
      }),
    ).rejects.toThrow(/documento_codigo_de_verificacion/);
    await expect(
      insertar({
        plantilla: 'COMPROBANTE_TRASPASO',
        traspasoId: traspaso.id,
        codigoVerificacion: '0000-0000-0004',
        huellaContenido: 'X'.repeat(64),
      }),
    ).rejects.toThrow(/documento_huella_contenido_hexadecimal/);
    // Todo documento está vinculado a un registro.
    await expect(
      insertar({
        plantilla: null,
        codigoVerificacion: null,
        // Sin contenido: un JSON `null` no es un valor vacío.
        contenido: undefined,
        huellaContenido: null,
      }),
    ).rejects.toThrow(/documento_vinculado/);
  });
});
