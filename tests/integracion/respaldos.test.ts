import { randomUUID } from 'node:crypto';

import sharp from 'sharp';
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
import { accionesDeDocumentos } from '@/server/acciones/definiciones/documentos';
import { accionesDeRendiciones } from '@/server/acciones/definiciones/rendiciones';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { almacen } from '@/server/almacenamiento';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { historialDeRendicion, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { LISTADO_DE_GASTOS, obtenerDetalleDeRendicion } from '@/server/consultas/rendiciones';
import {
  LISTADO_DE_RESPALDOS,
  obtenerDocumentosDeLaRendicion,
  obtenerRespaldosDelGasto,
} from '@/server/consultas/respaldos';
import { db } from '@/server/db';
import { entorno } from '@/server/entorno';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Respaldos de la rendición (T4.3: E.4, E.5, E.6, O.5; supuestos de T4.3 en
 * docs/05-reglas-de-negocio.md, sección 7), con el cliente de acciones, la bitácora y el almacén
 * reales. El encargado del Biobío entrega una tarjeta a la directora de la residencia RF-041 el
 * 08-12-2026; ella crea su rendición y registra un gasto el 10-12-2026, a mediodía en Chile, y le
 * adjunta sus respaldos. Las fotos de prueba se crean aquí con sharp: ninguna es una boleta real.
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
const TIPOS_ACEPTADOS = 'El archivo debe ser una imagen JPEG, PNG o WebP, o un PDF.';
const DOCUMENTOS: ClaveDePermiso[] = [
  'documentos.ver',
  'documentos.descargar',
  'documentos.cargar',
];
/** Lo que tiene el rol «Responsable de rendición»: rinde y adjunta sus respaldos. */
const QUE_RINDE: ClaveDePermiso[] = ['rendiciones.ver', 'rendiciones.crear', ...DOCUMENTOS];

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Registro = { id: string; folio: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };
type TipoDocumental = 'boleta' | 'factura' | 'comprobante' | 'otro' | 'archivoDeCarga';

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
let catalogos: Catalogos | undefined;
const tipos: Record<TipoDocumental, string> = {
  boleta: '',
  factura: '',
  comprobante: '',
  otro: '',
  archivoDeCarga: '',
};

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
  tipos.boleta = await valor('TIPO_DOCUMENTAL', 'BOLETA');
  tipos.factura = await valor('TIPO_DOCUMENTAL', 'FACTURA');
  tipos.comprobante = await valor('TIPO_DOCUMENTAL', 'COMPROBANTE');
  tipos.otro = await valor('TIPO_DOCUMENTAL', 'OTRO_ANTECEDENTE');
  tipos.archivoDeCarga = await valor('TIPO_DOCUMENTAL', 'ARCHIVO_DE_CARGA');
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

/** Asigna y entrega tarjetas en el Biobío, y ve, descarga y carga documentos ahí. */
function encargadoDelBiobio(
  permisos: readonly ClaveDePermiso[] = [
    'tarjetas.ver',
    'asignaciones.ver',
    'asignaciones.crear',
    'asignaciones.registrar_entrega',
    'rendiciones.ver',
    'rendiciones.anular',
    ...DOCUMENTOS,
  ],
): ContextoDeUsuario {
  return contexto(encargado, permisos, BIOBIO);
}

/** La directora rinde las tarjetas a su cargo, como el rol «Responsable de rendición». */
function directoraQueRinde(permisos: readonly ClaveDePermiso[] = QUE_RINDE): ContextoDeUsuario {
  return contexto(directora, permisos, DE_LA_RESIDENCIA);
}

/** Otra persona de la residencia, con los mismos permisos, que no rinde esta tarjeta. */
function educadoraDeLaResidencia(): ContextoDeUsuario {
  return contexto(educadora, QUE_RINDE, DE_LA_RESIDENCIA);
}

/** Todos los permisos, pero en Ñuble: fuera del alcance de la residencia. */
function deNuble(): ContextoDeUsuario {
  return contexto(encargadaDeNuble, [...QUE_RINDE, 'rendiciones.anular'], NUBLE);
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
    cargar: definirAccion(accionesDeCargaDeDocumentos.cargarDocumento),
    ver: definirAccion(accionesDeDocumentos.verDocumento),
    descargar: definirAccion(accionesDeDocumentos.descargarDocumento),
    crearRendicion: definirAccion(accionesDeRendiciones.crearRendicion),
    agregarGasto: definirAccion(accionesDeRendiciones.agregarGasto),
    quitarGasto: definirAccion(accionesDeRendiciones.quitarGasto),
    anularRendicion: definirAccion(accionesDeRendiciones.anularRendicion),
    asignar: definirAccion(accionesDeAsignaciones.crearAsignacion),
    registrarEntrega: definirAccion(accionesDeAsignaciones.registrarEntrega),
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

/** Un valor de catálogo por su código, por ejemplo el tipo de documento «Boleta». */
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

/**
 * Una tarjeta de $50.000 registrada en el Biobío, asignada a la residencia y entregada a la
 * directora el 08-12-2026: queda a su cargo. El reloj sigue en T0.
 */
async function entregada(identificador: string): Promise<Tarjeta> {
  vi.setSystemTime(T0);
  catalogos ??= await crearCatalogos();
  const gestor = contexto(gestion, ['tarjetas.ver', 'tarjetas.crear']);
  const { id } = datos(
    await accionesComo(gestor).registrarTarjeta({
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
  const asignacion = datos(
    await accionesComo(encargadoDelBiobio()).asignar({
      tarjetas: [{ tarjetaId: id, beneficiario: '' }],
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
  return { id, identificador };
}

/**
 * La rendición en borrador de una tarjeta entregada, creada por la directora el 10-12-2026, con un
 * gasto de $18.990 del tipo pedido.
 */
async function rendicionConGasto(
  identificador = 'GC-0001',
  tipoDocumento: 'BOLETA' | 'FACTURA' | 'COMPROBANTE' | 'OTRO' = 'BOLETA',
): Promise<{ rendicion: Registro; gasto: { id: string } }> {
  const tarjeta = await entregada(identificador);
  vi.setSystemTime(HOY);
  const acciones = accionesComo(directoraQueRinde());
  const rendicion = datos(await acciones.crearRendicion({ tarjetaId: tarjeta.id }));
  const gasto = datos(
    await acciones.agregarGasto({
      rendicionId: rendicion.id,
      fechaUtilizacion: '2026-12-09',
      descripcion: 'Colaciones para la salida al parque',
      categoriaId: alimentacion,
      monto: '18.990',
      tipoDocumento,
      numeroDocumento: '004512',
    }),
  );
  return { rendicion, gasto };
}

/** Una foto de prueba de 40 × 20 con la marca del teléfono y la ubicación en sus metadatos. */
async function foto(): Promise<Uint8Array<ArrayBuffer>> {
  const salida = await sharp({
    create: { width: 40, height: 20, channels: 3, background: { r: 30, g: 120, b: 60 } },
  })
    .jpeg()
    .withExif({
      IFD0: { Make: 'TelefonoDePrueba', Model: 'ModeloSecreto' },
      IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '36/1 49/1 37/1' },
    })
    .toBuffer();
  return new Uint8Array(salida);
}

const PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);

function archivo(contenido: Uint8Array<ArrayBuffer>, nombre: string, tipo = ''): File {
  return new File([contenido], nombre, { type: tipo });
}

/** El respaldo como lo envía la pantalla de carga: el archivo, su registro, su tipo y su origen. */
function respaldo(
  vinculo: 'RENDICION' | 'GASTO',
  vinculoId: string,
  elArchivo: File,
  cambios: { tipoDocumentalId?: string; origen?: 'CARGA' | 'CAMARA'; giro?: string } = {},
) {
  return {
    archivo: elArchivo,
    vinculo,
    vinculoId,
    tipoDocumentalId: tipos.boleta,
    origen: 'CARGA' as const,
    ...cambios,
  };
}

async function boleta(nombre = 'boleta de diciembre.jpg'): Promise<File> {
  return archivo(await foto(), nombre, 'image/jpeg');
}

function leerDocumento(id: string) {
  return db.documento.findUniqueOrThrow({
    where: { id },
    select: {
      rendicionId: true,
      gastoId: true,
      tarjetaId: true,
      unidadId: true,
      subidoPorId: true,
      origen: true,
      mime: true,
      nombreOriginal: true,
      claveAlmacen: true,
      tipoDocumental: { select: { codigo: true } },
    },
  });
}

/** Eventos de los documentos con esa acción, en su orden. */
function eventosDe(accion: string) {
  return db.eventoAuditoria.findMany({
    where: { modulo: 'documentos', accion, resultado: 'OK' },
    orderBy: { id: 'asc' },
    select: {
      descripcion: true,
      entidadTipo: true,
      entidadId: true,
      entidadFolio: true,
      datosDespues: true,
      usuarioId: true,
    },
  });
}

/** Respaldos guardados en la base: los documentos de la asignación y de la entrega no cuentan. */
const respaldosGuardados = () => db.documento.count({ where: { rendicionId: { not: null } } });

const deRespaldos = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_RESPALDOS);

describe('E.4 E.5 adjuntar respaldos', () => {
  test('E.4 E.5 quien rinde adjunta una boleta al gasto y un respaldo general a la rendición', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    const acciones = accionesComo(directoraQueRinde());
    const { version: antes } = await db.rendicion.findUniqueOrThrow({
      where: { id: rendicion.id },
    });

    const delGasto = datos(await acciones.cargar(respaldo('GASTO', gasto.id, await boleta())));
    const general = datos(
      await acciones.cargar(
        respaldo('RENDICION', rendicion.id, archivo(PDF, 'resumen de compras.pdf'), {
          tipoDocumentalId: tipos.otro,
        }),
      ),
    );

    expect(await leerDocumento(delGasto.id)).toMatchObject({
      rendicionId: rendicion.id,
      gastoId: gasto.id,
      tarjetaId: null,
      unidadId: residencia.id,
      subidoPorId: directora.id,
      origen: 'CARGA',
      mime: 'image/jpeg',
      nombreOriginal: 'boleta de diciembre.jpg',
      tipoDocumental: { codigo: 'BOLETA' },
    });
    expect(await leerDocumento(general.id)).toMatchObject({
      rendicionId: rendicion.id,
      gastoId: null,
      tarjetaId: null,
      unidadId: residencia.id,
      mime: 'application/pdf',
      tipoDocumental: { codigo: 'OTRO_ANTECEDENTE' },
    });
    // Cada carga toma la rendición y aumenta su versión, como agregar un gasto.
    const { version } = await db.rendicion.findUniqueOrThrow({ where: { id: rendicion.id } });
    expect(version).toBe(antes + 2);

    const eventos = await eventosDe('CARGAR_DOCUMENTO');
    expect(eventos).toEqual([
      expect.objectContaining({
        descripcion: `Cargó el respaldo «boleta de diciembre.jpg» (Boleta) del gasto de $18.990 de la rendición ${rendicion.folio}`,
        entidadTipo: 'Documento',
        entidadId: delGasto.id,
        entidadFolio: rendicion.folio,
        usuarioId: directora.id,
        datosDespues: expect.objectContaining({
          documento: 'boleta de diciembre.jpg',
          tipoDocumental: 'Boleta',
          folio: rendicion.folio,
          gasto: 'Colaciones para la salida al parque',
          monto: '$18.990',
          origenDelArchivo: 'Archivo del equipo',
        }) as unknown,
      }),
      expect.objectContaining({
        descripcion: `Cargó el respaldo «resumen de compras.pdf» (Otro antecedente) en la rendición ${rendicion.folio}`,
        entidadId: general.id,
        entidadFolio: rendicion.folio,
      }),
    ]);
  });

  test('E.5 el respaldo se clasifica como boleta, factura, comprobante u otro antecedente y admite imagen o PDF', async () => {
    const { gasto } = await rendicionConGasto();
    const acciones = accionesComo(directoraQueRinde());
    const casos: [TipoDocumental, File][] = [
      ['boleta', await boleta('boleta.jpg')],
      ['factura', archivo(PDF, 'factura.pdf', 'application/pdf')],
      ['comprobante', archivo(await foto(), 'comprobante.jpg')],
      ['otro', archivo(PDF, 'otro antecedente.pdf')],
    ];
    for (const [tipo, elArchivo] of casos) {
      const { id } = datos(
        await acciones.cargar(
          respaldo('GASTO', gasto.id, elArchivo, { tipoDocumentalId: tipos[tipo] }),
        ),
      );
      const documento = await leerDocumento(id);
      expect(documento.gastoId).toBe(gasto.id);
    }
    const guardados = await db.documento.findMany({
      where: { gastoId: gasto.id },
      orderBy: { subidoEn: 'asc' },
      select: { mime: true, tipoDocumental: { select: { codigo: true } } },
    });
    expect(guardados.map((documento) => documento.tipoDocumental.codigo).sort()).toEqual([
      'BOLETA',
      'COMPROBANTE',
      'FACTURA',
      'OTRO_ANTECEDENTE',
    ]);
    expect(new Set(guardados.map((documento) => documento.mime))).toEqual(
      new Set(['image/jpeg', 'application/pdf']),
    );

    // «Archivo de carga» es de los lotes, y un texto renombrado como foto no es una imagen.
    expect(
      rechazo(
        await acciones.cargar(
          respaldo('GASTO', gasto.id, await boleta(), { tipoDocumentalId: tipos.archivoDeCarga }),
        ),
      ).campos,
    ).toEqual({ tipoDocumentalId: ['Elija un valor de la lista.'] });
    expect(
      rechazo(
        await acciones.cargar(
          respaldo(
            'GASTO',
            gasto.id,
            archivo(new TextEncoder().encode('<html>boleta</html>'), 'boleta.jpg', 'image/jpeg'),
          ),
        ),
      ).campos,
    ).toEqual({ archivo: [TIPOS_ACEPTADOS] });
    expect(await db.documento.count({ where: { gastoId: gasto.id } })).toBe(4);
  });

  test('O.5 la foto de la cámara se guarda con el giro pedido, sin la ubicación ni los datos del teléfono', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    const { id } = datos(
      await accionesComo(directoraQueRinde()).cargar(
        respaldo('GASTO', gasto.id, await boleta('foto.jpg'), { origen: 'CAMARA', giro: '90' }),
      ),
    );

    const documento = await leerDocumento(id);
    expect(documento.origen).toBe('CAMARA');
    const guardada = await almacen().leer(documento.claveAlmacen);
    const metadatos = await sharp(guardada).metadata();
    // La foto de 40 × 20 queda de 20 × 40: girada un cuarto de vuelta.
    expect({ ancho: metadatos.width, alto: metadatos.height }).toEqual({ ancho: 20, alto: 40 });
    expect(metadatos.exif).toBeUndefined();
    expect(Buffer.from(guardada).includes('TelefonoDePrueba')).toBe(false);

    const [evento] = await eventosDe('CARGAR_DOCUMENTO');
    expect(evento?.entidadFolio).toBe(rendicion.folio);
    expect(evento?.datosDespues).toMatchObject({
      origenDelArchivo: 'Cámara del teléfono',
      giroDeLaFoto: '90°',
    });
  });

  test('O.5 un PDF no se gira y un giro desconocido se rechaza', async () => {
    const { gasto } = await rendicionConGasto();
    const acciones = accionesComo(directoraQueRinde());
    expect(
      rechazo(
        await acciones.cargar(
          respaldo('GASTO', gasto.id, archivo(PDF, 'factura.pdf'), { giro: '90' }),
        ),
      ).campos,
    ).toEqual({ giro: ['Solo se giran las fotos: un PDF se guarda tal como llega.'] });
    expect(
      rechazo(await acciones.cargar(respaldo('GASTO', gasto.id, await boleta(), { giro: '45' })))
        .campos,
    ).toEqual({ giro: ['El giro de la foto no es válido.'] });
    expect(await db.documento.count({ where: { gastoId: gasto.id } })).toBe(0);
  });
});

describe('E.4 quién adjunta respaldos', () => {
  test('E.4 sin documentos.cargar no se adjunta un respaldo', async () => {
    const { gasto } = await rendicionConGasto();
    const sinCargar = directoraQueRinde(['rendiciones.ver', 'rendiciones.crear', 'documentos.ver']);
    expect(
      rechazo(await accionesComo(sinCargar).cargar(respaldo('GASTO', gasto.id, await boleta()))),
    ).toMatchObject(SIN_PERMISO);
    expect(await respaldosGuardados()).toBe(0);
  });

  test('E.4 fuera del alcance de la unidad de la rendición, la rendición y el gasto no se encuentran', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    const acciones = accionesComo(deNuble());
    expect(
      rechazo(await acciones.cargar(respaldo('GASTO', gasto.id, await boleta()))),
    ).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(await acciones.cargar(respaldo('RENDICION', rendicion.id, await boleta()))),
    ).toMatchObject(NO_ENCONTRADO);
    // Un gasto o una rendición que no existen, tampoco.
    expect(
      rechazo(
        await accionesComo(directoraQueRinde()).cargar(
          respaldo('GASTO', randomUUID(), await boleta()),
        ),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(
        await accionesComo(directoraQueRinde()).cargar(
          respaldo('RENDICION', randomUUID(), await boleta()),
        ),
      ),
    ).toMatchObject(NO_ENCONTRADO);
    expect(await respaldosGuardados()).toBe(0);
  });

  test('E.4 solo quien rinde adjunta respaldos, aunque otra persona tenga el permiso en la unidad', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    const mensaje = `La rendición ${rendicion.folio} es de Directora de la residencia: solo esa persona carga sus respaldos.`;
    for (const usuario of [educadoraDeLaResidencia(), encargadoDelBiobio()]) {
      expect(
        rechazo(await accionesComo(usuario).cargar(respaldo('GASTO', gasto.id, await boleta()))),
      ).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO', mensaje });
    }
    expect(await respaldosGuardados()).toBe(0);
  });

  test('E.4 una rendición anulada no admite respaldos, ni un gasto quitado', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    const acciones = accionesComo(directoraQueRinde());
    datos(
      await acciones.quitarGasto({
        gastoId: gasto.id,
        version: 0,
        motivo: 'Se registró en la rendición equivocada.',
      }),
    );
    expect(
      rechazo(await acciones.cargar(respaldo('GASTO', gasto.id, await boleta()))),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El gasto está «Anulado»: ya no admite respaldos.',
    });

    const { version } = await db.rendicion.findUniqueOrThrow({ where: { id: rendicion.id } });
    datos(
      await accionesComo(encargadoDelBiobio()).anularRendicion({
        rendicionId: rendicion.id,
        version,
        motivo: 'La tarjeta se rendirá completa más adelante.',
      }),
    );
    expect(
      rechazo(await acciones.cargar(respaldo('RENDICION', rendicion.id, await boleta()))),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: `La rendición ${rendicion.folio} está «Anulada»: sus respaldos se cargan solo en borrador.`,
    });
    expect(await respaldosGuardados()).toBe(0);
  });

  test('E.4 adjuntar un respaldo cambia la versión de la rendición: una anulación pedida antes pide recargar', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    const { version } = await db.rendicion.findUniqueOrThrow({ where: { id: rendicion.id } });
    datos(
      await accionesComo(directoraQueRinde()).cargar(respaldo('GASTO', gasto.id, await boleta())),
    );
    expect(
      rechazo(
        await accionesComo(encargadoDelBiobio()).anularRendicion({
          rendicionId: rendicion.id,
          version,
          motivo: 'La tarjeta se rendirá completa más adelante.',
        }),
      ),
    ).toMatchObject(CONFLICTO);
  });
});

describe('E.6 varios respaldos con vista previa', () => {
  test('E.6 una rendición admite varios respaldos y todos se listan con vista previa', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    const acciones = accionesComo(directoraQueRinde());
    // Un minuto entre cada carga, para que el orden por fecha de carga sea el de la prueba.
    let minuto = 0;
    const despues = () => vi.setSystemTime(new Date(HOY.getTime() + ++minuto * 60_000));
    for (const nombre of ['boleta 1.jpg', 'boleta 2.jpg', 'boleta 3.jpg']) {
      despues();
      datos(await acciones.cargar(respaldo('GASTO', gasto.id, await boleta(nombre))));
    }
    despues();
    datos(
      await acciones.cargar(
        respaldo('RENDICION', rendicion.id, archivo(PDF, 'resumen.pdf'), {
          tipoDocumentalId: tipos.otro,
        }),
      ),
    );

    // La pestaña «Documentos» lista los cuatro, y dice de qué es respaldo cada uno.
    const documentos = await obtenerDocumentosDeLaRendicion(
      directoraQueRinde(),
      rendicion.id,
      deRespaldos(),
    );
    expect(documentos?.respaldos?.total).toBe(4);
    expect(
      documentos?.respaldos?.filas.map((fila) => [fila.nombre, fila.gasto?.id ?? null, fila.vista]),
    ).toEqual([
      ['boleta 1.jpg', gasto.id, 'IMAGEN'],
      ['boleta 2.jpg', gasto.id, 'IMAGEN'],
      ['boleta 3.jpg', gasto.id, 'IMAGEN'],
      ['resumen.pdf', null, 'PDF'],
    ]);
    expect(documentos?.respaldos?.filas[0]).toMatchObject({
      tipoDocumental: 'Boleta',
      formato: 'JPEG',
      origen: 'Archivo del equipo',
      subidoPor: 'Directora de la residencia',
      puedeDescargar: true,
    });
    // La búsqueda por nombre y la paginación van en la base.
    const buscados = await obtenerDocumentosDeLaRendicion(
      directoraQueRinde(),
      rendicion.id,
      deRespaldos({ q: 'RESUMEN' }),
    );
    expect(buscados?.respaldos?.filas.map((fila) => fila.nombre)).toEqual(['resumen.pdf']);
    const segunda = await obtenerDocumentosDeLaRendicion(
      directoraQueRinde(),
      rendicion.id,
      deRespaldos({ tamano: '10', pagina: '2' }),
    );
    expect(segunda?.respaldos).toEqual({ total: 4, filas: [] });

    // La página del gasto lista solo los suyos, y la lista de gastos los cuenta.
    const delGasto = await obtenerRespaldosDelGasto(
      directoraQueRinde(),
      rendicion.id,
      gasto.id,
      deRespaldos(),
    );
    expect(delGasto?.respaldos?.filas.map((fila) => fila.nombre)).toEqual([
      'boleta 1.jpg',
      'boleta 2.jpg',
      'boleta 3.jpg',
    ]);
    const detalle = await obtenerDetalleDeRendicion(
      directoraQueRinde(),
      rendicion.id,
      leerParametrosDeListado({}, LISTADO_DE_GASTOS),
    );
    expect(detalle?.gastos.filas.map((fila) => fila.respaldos)).toEqual([3]);

    // La vista previa entrega el archivo y deja su evento con el folio de la rendición.
    const primero = documentos?.respaldos?.filas[0];
    if (!primero) throw new Error('Falta el primer respaldo.');
    const vista = datos(await acciones.ver({ id: primero.id }));
    expect(vista).toMatchObject({ nombre: 'boleta 1.jpg', mime: 'image/jpeg' });
    expect(await eventosDe('VER_DOCUMENTO')).toEqual([
      expect.objectContaining({
        descripcion: `Vio el respaldo «boleta 1.jpg» de un gasto de la rendición ${rendicion.folio}`,
        entidadId: primero.id,
        entidadFolio: rendicion.folio,
      }),
    ]);
  });

  test('E.6 la vista previa y la descarga de un respaldo exigen el alcance de la unidad de la rendición', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    const { id } = datos(
      await accionesComo(directoraQueRinde()).cargar(respaldo('GASTO', gasto.id, await boleta())),
    );

    // El encargado del Biobío ve y descarga los respaldos de la residencia, que depende de él.
    const delBiobio = accionesComo(encargadoDelBiobio());
    expect(datos(await delBiobio.ver({ id })).nombre).toBe('boleta de diciembre.jpg');
    expect(datos(await delBiobio.descargar({ id })).nombre).toBe('boleta de diciembre.jpg');
    // Ñuble no los encuentra, y sin el permiso no se descargan.
    expect(rechazo(await accionesComo(deNuble()).ver({ id }))).toMatchObject(NO_ENCONTRADO);
    expect(rechazo(await accionesComo(deNuble()).descargar({ id }))).toMatchObject(NO_ENCONTRADO);
    expect(
      rechazo(await accionesComo(encargadoDelBiobio(['documentos.ver'])).descargar({ id })),
    ).toMatchObject(SIN_PERMISO);

    // Las consultas de la pantalla, igual: fuera del alcance, la rendición no se encuentra.
    expect(
      await obtenerRespaldosDelGasto(deNuble(), rendicion.id, gasto.id, deRespaldos()),
    ).toBeNull();
    expect(await obtenerDocumentosDeLaRendicion(deNuble(), rendicion.id, deRespaldos())).toBeNull();
  });

  test('E.6 sin documentos.ver la rendición se ve sin sus respaldos', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    datos(
      await accionesComo(directoraQueRinde()).cargar(respaldo('GASTO', gasto.id, await boleta())),
    );
    const sinDocumentos = encargadoDelBiobio(['rendiciones.ver']);
    const delGasto = await obtenerRespaldosDelGasto(
      sinDocumentos,
      rendicion.id,
      gasto.id,
      deRespaldos(),
    );
    expect(delGasto).toMatchObject({ respaldos: null, carga: null });
    const detalle = await obtenerDetalleDeRendicion(
      sinDocumentos,
      rendicion.id,
      leerParametrosDeListado({}, LISTADO_DE_GASTOS),
    );
    expect(detalle?.veRespaldos).toBe(false);
    expect(detalle?.gastos.filas.map((fila) => fila.respaldos)).toEqual([null]);
  });

  test('E.6 el historial de la rendición muestra la carga y la vista previa de sus respaldos', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    const acciones = accionesComo(directoraQueRinde());
    const { id } = datos(await acciones.cargar(respaldo('GASTO', gasto.id, await boleta())));
    datos(await acciones.ver({ id }));
    const historial = await historialDeRendicion(
      directoraQueRinde(),
      rendicion.id,
      leerParametrosDeListado({}, LISTADO_DEL_HISTORIAL),
    );
    const descripciones = historial?.filas.map((fila) => fila.descripcion) ?? [];
    expect(descripciones).toContain(
      `Vio el respaldo «boleta de diciembre.jpg» de un gasto de la rendición ${rendicion.folio}`,
    );
    expect(descripciones).toContain(
      `Cargó el respaldo «boleta de diciembre.jpg» (Boleta) del gasto de $18.990 de la rendición ${rendicion.folio}`,
    );
  });
});

describe('O.5 la carga en la pantalla', () => {
  test('O.5 la carga se ofrece a quien rinde, en borrador, con el tipo del gasto y la dirección para el teléfono', async () => {
    const { rendicion, gasto } = await rendicionConGasto('GC-0001', 'FACTURA');
    const delGasto = await obtenerRespaldosDelGasto(
      directoraQueRinde(),
      rendicion.id,
      gasto.id,
      deRespaldos(),
    );
    expect(delGasto?.carga).toMatchObject({
      vinculo: 'GASTO',
      vinculoId: gasto.id,
      tipoPorOmision: tipos.factura,
      tamanoMaximoMb: 10,
      // El código QR abre este mismo gasto (O.5, criterio 3).
      direccionEnElTelefono: new URL(
        `/rendiciones/${rendicion.id}/gastos/${gasto.id}`,
        entorno().APP_URL,
      ).toString(),
    });
    // Los tipos activos, sin «Archivo de carga», que es de los lotes.
    const ofrecidos = delGasto?.carga?.tipos.map((tipo) => tipo.valor) ?? [];
    expect(ofrecidos).toEqual(
      expect.arrayContaining([tipos.boleta, tipos.factura, tipos.comprobante, tipos.otro]),
    );
    expect(ofrecidos).not.toContain(tipos.archivoDeCarga);

    const documentos = await obtenerDocumentosDeLaRendicion(
      directoraQueRinde(),
      rendicion.id,
      deRespaldos(),
    );
    expect(documentos?.carga).toMatchObject({
      vinculo: 'RENDICION',
      vinculoId: rendicion.id,
      tipoPorOmision: tipos.otro,
      direccionEnElTelefono: new URL(
        `/rendiciones/${rendicion.id}/documentos`,
        entorno().APP_URL,
      ).toString(),
    });

    // Otra persona de la residencia ve los respaldos, pero no los carga.
    const deLaEducadora = await obtenerRespaldosDelGasto(
      educadoraDeLaResidencia(),
      rendicion.id,
      gasto.id,
      deRespaldos(),
    );
    expect(deLaEducadora).toMatchObject({ carga: null, respaldos: { total: 0 } });
  });

  test('O.5 un gasto quitado o una rendición anulada ya no ofrecen la carga', async () => {
    const { rendicion, gasto } = await rendicionConGasto();
    datos(
      await accionesComo(directoraQueRinde()).quitarGasto({
        gastoId: gasto.id,
        version: 0,
        motivo: 'Se registró en la rendición equivocada.',
      }),
    );
    expect(
      (await obtenerRespaldosDelGasto(directoraQueRinde(), rendicion.id, gasto.id, deRespaldos()))
        ?.carga,
    ).toBeNull();
    const { version } = await db.rendicion.findUniqueOrThrow({ where: { id: rendicion.id } });
    datos(
      await accionesComo(encargadoDelBiobio()).anularRendicion({
        rendicionId: rendicion.id,
        version,
        motivo: 'La tarjeta se rendirá completa más adelante.',
      }),
    );
    expect(
      (await obtenerDocumentosDeLaRendicion(directoraQueRinde(), rendicion.id, deRespaldos()))
        ?.carga,
    ).toBeNull();
    // Un gasto de otra rendición no se muestra con esta.
    const otra = await rendicionConGasto('GC-0002');
    expect(
      await obtenerRespaldosDelGasto(
        directoraQueRinde(),
        rendicion.id,
        otra.gasto.id,
        deRespaldos(),
      ),
    ).toBeNull();
  });
});

describe('E.4 la base sostiene los respaldos', () => {
  test('E.4 la base exige que el respaldo de un gasto sea de su rendición y que un respaldo sea solo de ella', async () => {
    const { rendicion, gasto } = await rendicionConGasto('GC-0001');
    const otra = await rendicionConGasto('GC-0002');
    const tarjeta = await db.tarjeta.findFirstOrThrow({ select: { id: true } });
    const base = {
      tipoDocumentalId: tipos.boleta,
      origen: 'CARGA' as const,
      nombreOriginal: 'boleta.jpg',
      mime: 'image/jpeg',
      tamanoBytes: 1,
      sha256: 'a'.repeat(64),
      unidadId: residencia.id,
      rendicionId: rendicion.id,
    };
    const insertar = (cambios: Record<string, unknown> = {}) =>
      clienteDueno().documento.create({
        data: { ...base, claveAlmacen: `2026/12/${randomUUID()}`, ...cambios } as never,
        select: { id: true },
      });

    await expect(insertar({ gastoId: gasto.id })).resolves.toMatchObject({
      id: expect.any(String) as unknown,
    });
    // El gasto de otra rendición no es respaldo de esta.
    await expect(insertar({ gastoId: otra.gasto.id })).rejects.toThrow(
      /foreign key|gasto_id_rendicion_id/i,
    );
    // El respaldo de un gasto lleva su rendición.
    await expect(
      insertar({ rendicionId: null, gastoId: gasto.id, tarjetaId: tarjeta.id }),
    ).rejects.toThrow(/documento_gasto_con_su_rendicion/);
    // Un respaldo es solo de su rendición: no también de una tarjeta.
    await expect(insertar({ tarjetaId: tarjeta.id })).rejects.toThrow(
      /documento_respaldo_solo_de_su_rendicion/,
    );
  });
});
