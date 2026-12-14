import { createHash, randomUUID } from 'node:crypto';

import sharp from 'sharp';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type Bitacora,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { accionesDeCargaDeDocumentos } from '@/server/acciones/definiciones/carga-de-documentos';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeDocumentos } from '@/server/acciones/definiciones/documentos';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import {
  almacen,
  nuevaClaveDeAlmacen,
  reemplazarAlmacen,
  type Almacen,
} from '@/server/almacenamiento';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Almacén de documentos (T4.1: E.4, E.5, I.5, I.7; docs/05-reglas-de-negocio.md, sección 7): la
 * carga de un documento en una tarjeta, su vista previa y su descarga, con el cliente de acciones,
 * la bitácora y el almacén reales. Las tarjetas son del Biobío; la encargada de Ñuble es la usuaria
 * de otra región. El reloj queda fijo el 09-12-2026 a mediodía en Chile.
 */

const T0 = new Date('2026-12-09T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const NUBLE = ['/nac/r16/'];
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const TODOS_LOS_PERMISOS: ClaveDePermiso[] = [
  'documentos.ver',
  'documentos.descargar',
  'documentos.cargar',
];
const TIPOS_ACEPTADOS = 'El archivo debe ser una imagen JPEG, PNG o WebP, o un PDF.';

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };

let r08: Unidad;
let r16: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let encargadaDeNuble: Persona;
let catalogos: Catalogos | undefined;
const tipos: Record<'boleta' | 'factura' | 'otro' | 'archivoDeCarga', string> = {
  boleta: '',
  factura: '',
  otro: '',
  archivoDeCarga: '',
};
const almacenReal = almacen();
/** Claves que el almacén recibió para guardar en cada prueba, se hayan confirmado o no. */
let guardadas: string[] = [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  guardadas = [];
  reemplazarAlmacen({
    guardar: async (clave, contenido) => {
      guardadas.push(clave);
      await almacenReal.guardar(clave, contenido);
    },
    leer: (clave) => almacenReal.leer(clave),
    eliminar: (clave) => almacenReal.eliminar(clave),
  });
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
  tipos.otro = await valor('TIPO_DOCUMENTAL', 'OTRO_ANTECEDENTE');
  tipos.archivoDeCarga = await valor('TIPO_DOCUMENTAL', 'ARCHIVO_DE_CARGA');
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

const delBiobio = (permisos: readonly ClaveDePermiso[] = TODOS_LOS_PERMISOS) =>
  contexto(encargado, permisos, BIOBIO);
const deNuble = (permisos: readonly ClaveDePermiso[] = TODOS_LOS_PERMISOS) =>
  contexto(encargadaDeNuble, permisos, NUBLE);

/** Las acciones ejecutadas como `usuario`, con la bitácora de la aplicación u otra. */
function accionesComo(usuario: ContextoDeUsuario, bitacora: Bitacora = bitacoraDeLaAplicacion) {
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => Promise.resolve(usuario),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora,
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
  const adquisicion = accionesDeCatalogosDeAdquisicion;
  return {
    cargar: definirAccion(accionesDeCargaDeDocumentos.cargarDocumento),
    ver: definirAccion(accionesDeDocumentos.verDocumento),
    descargar: definirAccion(accionesDeDocumentos.descargarDocumento),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    traspasar: definirAccion(accionesDeAsignaciones.registrarTraspaso),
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
  return resultado.error;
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

/** Registra una tarjeta Disponible en el Biobío. */
async function registrar(identificador: string): Promise<Tarjeta> {
  catalogos ??= await crearCatalogos();
  const { id } = datos(
    await accionesComo(contexto(gestion, ['tarjetas.ver', 'tarjetas.crear'])).registrarTarjeta({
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
  return { id, identificador };
}

/** Traspasa la tarjeta del Biobío a Ñuble: la región de origen la sigue viendo. */
async function traspasarANuble(tarjeta: Tarjeta) {
  datos(
    await accionesComo(contexto(gestion, ['asignaciones.traspasar'])).traspasar({
      tarjetaIds: [tarjeta.id],
      unidadDestinoId: r16.id,
      entregadoPorId: encargado.id,
      recibidoPorId: encargadaDeNuble.id,
      observacion: 'Refuerzo para la región.',
    }),
  );
}

const sha256 = (contenido: Uint8Array) => createHash('sha256').update(contenido).digest('hex');

/** Una foto de prueba con la marca del teléfono y la ubicación en sus metadatos. */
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

/** Carga el archivo en la tarjeta, como `usuario`. */
function cargar(
  usuario: ContextoDeUsuario,
  tarjeta: { id: string },
  elArchivo: File,
  tipoDocumentalId = tipos.boleta,
  origen: 'CARGA' | 'CAMARA' = 'CARGA',
) {
  return accionesComo(usuario).cargar({
    archivo: elArchivo,
    vinculo: 'TARJETA',
    vinculoId: tarjeta.id,
    tipoDocumentalId,
    origen,
  });
}

async function cargarBoleta(tarjeta: Tarjeta): Promise<{ id: string }> {
  return datos(
    await cargar(delBiobio(), tarjeta, archivo(await foto(), 'boleta de diciembre.jpg')),
  );
}

const existe = (clave: string) =>
  almacenReal.leer(clave).then(
    () => true,
    () => false,
  );

function eventosDeDocumentos() {
  return db.eventoAuditoria.findMany({
    where: { modulo: 'documentos' },
    orderBy: { id: 'asc' },
    select: {
      accion: true,
      resultado: true,
      descripcion: true,
      entidadTipo: true,
      entidadId: true,
      entidadFolio: true,
      datosDespues: true,
      usuarioId: true,
    },
  });
}

describe('E.4 E.5 I.5 carga de documentos', () => {
  test('E.4 E.5 I.5 RN-102 carga una boleta en una tarjeta: la guarda con su tipo, su huella y su vínculo, y deja su evento', async () => {
    const tarjeta = await registrar('GC-0001');

    const { id } = await cargarBoleta(tarjeta);

    const documento = await db.documento.findUniqueOrThrow({
      where: { id },
      include: { tipoDocumental: { select: { codigo: true } } },
    });
    expect(documento).toMatchObject({
      tarjetaId: tarjeta.id,
      tipoDocumental: { codigo: 'BOLETA' },
      origen: 'CARGA',
      nombreOriginal: 'boleta de diciembre.jpg',
      mime: 'image/jpeg',
      unidadId: r08.id,
      subidoPorId: encargado.id,
      subidoEn: T0,
      // Es la versión 1 de sí mismo, y queda «Vigente».
      raizId: id,
      numeroVersion: 1,
      esVersionVigente: true,
      estado: 'VIGENTE',
      plantilla: null,
      codigoVerificacion: null,
      asignacionId: null,
      traspasoId: null,
      loteCargaId: null,
    });
    // La clave es aleatoria y no lleva el nombre del archivo.
    expect(documento.claveAlmacen).toMatch(/^2026\/12\/[0-9a-f-]{36}$/);
    expect(guardadas).toEqual([documento.claveAlmacen]);

    // El archivo guardado es la foto sin metadatos, y su huella es la registrada.
    const guardado = await almacenReal.leer(documento.claveAlmacen);
    expect(documento.sha256).toBe(sha256(guardado));
    expect(documento.tamanoBytes).toBe(guardado.byteLength);
    expect((await sharp(guardado).metadata()).exif).toBeUndefined();
    expect(Buffer.from(guardado).includes('ModeloSecreto')).toBe(false);

    expect(await eventosDeDocumentos()).toEqual([
      {
        accion: 'CARGAR_DOCUMENTO',
        resultado: 'OK',
        descripcion: 'Cargó el documento «boleta de diciembre.jpg» (Boleta) en la tarjeta GC-0001',
        entidadTipo: 'Documento',
        entidadId: id,
        entidadFolio: 'GC-0001',
        datosDespues: {
          documento: 'boleta de diciembre.jpg',
          tipoDocumental: 'Boleta',
          identificador: 'GC-0001',
          tipoDeArchivo: 'JPEG',
          tamanoEnBytes: guardado.byteLength,
          sha256: documento.sha256,
          origenDelArchivo: 'Archivo del equipo',
        },
        usuarioId: encargado.id,
      },
    ]);
  });

  test('E.5 RN-97 el respaldo se clasifica como factura u otro antecedente, en PDF o en imagen, y registra si vino de la cámara', async () => {
    const tarjeta = await registrar('GC-0001');
    const png = new Uint8Array(
      await sharp({
        create: { width: 10, height: 10, channels: 3, background: { r: 0, g: 0, b: 0 } },
      })
        .png()
        .toBuffer(),
    );

    const factura = datos(
      await cargar(delBiobio(), tarjeta, archivo(PDF, 'factura 0981.pdf'), tipos.factura),
    );
    const captura = datos(
      await cargar(delBiobio(), tarjeta, archivo(png, 'captura.png'), tipos.otro, 'CAMARA'),
    );

    expect(
      await db.documento.findMany({
        where: { tarjetaId: tarjeta.id },
        orderBy: { subidoEn: 'asc' },
        select: {
          id: true,
          mime: true,
          origen: true,
          sha256: true,
          tipoDocumental: { select: { codigo: true } },
        },
      }),
    ).toEqual([
      {
        id: factura.id,
        mime: 'application/pdf',
        origen: 'CARGA',
        // Un PDF se guarda tal como llega.
        sha256: sha256(PDF),
        tipoDocumental: { codigo: 'FACTURA' },
      },
      {
        id: captura.id,
        mime: 'image/png',
        origen: 'CAMARA',
        sha256: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
        tipoDocumental: { codigo: 'OTRO_ANTECEDENTE' },
      },
    ]);
  });

  test('E.4 sin permiso para cargar documentos, la carga se rechaza y no guarda nada', async () => {
    const tarjeta = await registrar('GC-0001');

    const resultado = await cargar(
      delBiobio(['documentos.ver', 'documentos.descargar']),
      tarjeta,
      archivo(PDF, 'factura.pdf'),
    );

    expect(rechazo(resultado)).toMatchObject(SIN_PERMISO);
    expect(await db.documento.count()).toBe(0);
    expect(guardadas).toEqual([]);
    expect(await eventosDeDocumentos()).toMatchObject([
      { accion: 'CARGAR_DOCUMENTO', resultado: 'DENEGADO' },
    ]);
  });

  test('E.4 una tarjeta fuera del alcance responde «no encontrado», también para la unidad que solo la custodió antes', async () => {
    const tarjeta = await registrar('GC-0001');

    // Ñuble no custodia la tarjeta del Biobío; una tarjeta que no existe responde igual.
    expect(rechazo(await cargar(deNuble(), tarjeta, archivo(PDF, 'f.pdf')))).toMatchObject(
      NO_ENCONTRADO,
    );
    expect(
      rechazo(await cargar(deNuble(), { id: randomUUID() }, archivo(PDF, 'f.pdf'))),
    ).toMatchObject(NO_ENCONTRADO);

    // Después del traspaso, el Biobío la ve, pero solo Ñuble, que la custodia, le carga documentos.
    await traspasarANuble(tarjeta);
    expect(rechazo(await cargar(delBiobio(), tarjeta, archivo(PDF, 'f.pdf')))).toMatchObject(
      NO_ENCONTRADO,
    );
    const deLaCustodia = datos(await cargar(deNuble(), tarjeta, archivo(PDF, 'f.pdf')));

    // El traspaso generó además su comprobante, que no es de la tarjeta.
    expect(
      await db.documento.findMany({
        where: { tarjetaId: tarjeta.id },
        select: { id: true, unidadId: true },
      }),
    ).toEqual([{ id: deLaCustodia.id, unidadId: r16.id }]);
  });

  test('E.5 RN-98 un ejecutable renombrado como imagen se rechaza, y no deja documento ni archivo', async () => {
    const tarjeta = await registrar('GC-0001');
    const ejecutable = new Uint8Array(512);
    ejecutable.set(new TextEncoder().encode('MZ'));

    const error = rechazo(
      await cargar(delBiobio(), tarjeta, archivo(ejecutable, 'boleta.jpg', 'image/jpeg')),
    );

    expect(error).toMatchObject({ tipo: 'VALIDACION', campos: { archivo: [TIPOS_ACEPTADOS] } });
    expect(await db.documento.count()).toBe(0);
    expect(guardadas).toEqual([]);
  });

  test('E.5 el tipo de documento es un valor activo de su catálogo, y no «Archivo de carga»', async () => {
    const tarjeta = await registrar('GC-0001');
    const conTipo = async (tipoDocumentalId: string) =>
      rechazo(await cargar(delBiobio(), tarjeta, archivo(PDF, 'f.pdf'), tipoDocumentalId));

    expect(await conTipo(tipos.archivoDeCarga)).toMatchObject({
      tipo: 'VALIDACION',
      campos: { tipoDocumentalId: ['Elija un valor de la lista.'] },
    });
    // Un valor de otro catálogo.
    expect(await conTipo(await valor('FINALIDAD_ASIGNACION', 'ALIMENTACION'))).toMatchObject({
      campos: { tipoDocumentalId: ['Elija un valor de la lista.'] },
    });
    await db.itemCatalogo.update({ where: { id: tipos.otro }, data: { activo: false } });
    expect(await conTipo(tipos.otro)).toMatchObject({
      campos: { tipoDocumentalId: ['«Otro antecedente» está desactivado. Elija otro.'] },
    });
    expect(await db.documento.count()).toBe(0);
  });

  test('E.5 RN-97 el tamaño máximo es el del parámetro vigente', async () => {
    const tarjeta = await registrar('GC-0001');
    await db.parametro.update({ where: { clave: 'documento.tamano_max_mb' }, data: { valor: 1 } });
    const pesado = new Uint8Array(1024 * 1024 + 1);
    pesado.set(PDF);

    expect(
      rechazo(await cargar(delBiobio(), tarjeta, archivo(pesado, 'pesado.pdf'))),
    ).toMatchObject({
      campos: { archivo: ['El archivo pesa más de 1 MB. Elija uno más liviano.'] },
    });
    datos(await cargar(delBiobio(), tarjeta, archivo(pesado.slice(0, 1024 * 1024), 'justo.pdf')));
  });

  test('I.5 RN-101 si la operación no se confirma, el archivo que alcanzó a guardarse se borra del almacén', async () => {
    const tarjeta = await registrar('GC-0001');
    const bitacoraQueFalla: Bitacora = {
      registrar: (eventos, tx) =>
        eventos.some((evento) => evento.resultado === 'OK')
          ? Promise.reject(new Error('La bitácora no responde'))
          : bitacoraDeLaAplicacion.registrar(eventos, tx),
    };

    const resultado = await accionesComo(delBiobio(), bitacoraQueFalla).cargar({
      archivo: archivo(PDF, 'factura.pdf'),
      vinculo: 'TARJETA',
      vinculoId: tarjeta.id,
      tipoDocumentalId: tipos.factura,
      origen: 'CARGA',
    });

    expect(rechazo(resultado)).toMatchObject({ tipo: 'ERROR_INTERNO' });
    expect(await db.documento.count()).toBe(0);
    // El archivo alcanzó a guardarse, y se borró al deshacerse la operación.
    expect(guardadas).toHaveLength(1);
    expect(await existe(guardadas[0] ?? '')).toBe(false);
  });
});

describe('I.7 RN-103 vista previa y descarga', () => {
  test('I.7 RN-103 un usuario de otra región no puede ver ni descargar el documento aunque conozca su dirección', async () => {
    const tarjeta = await registrar('GC-0001');
    const { id } = await cargarBoleta(tarjeta);
    const deOtraRegion = accionesComo(deNuble());

    expect(rechazo(await deOtraRegion.ver({ id }))).toMatchObject(NO_ENCONTRADO);
    expect(rechazo(await deOtraRegion.descargar({ id }))).toMatchObject(NO_ENCONTRADO);
    // Igual que un documento que no existe.
    expect(rechazo(await deOtraRegion.ver({ id: randomUUID() }))).toMatchObject(NO_ENCONTRADO);

    expect(
      (await eventosDeDocumentos()).map(({ accion, resultado }) => [accion, resultado]),
    ).toEqual([
      ['CARGAR_DOCUMENTO', 'OK'],
      ['VER_DOCUMENTO', 'DENEGADO'],
      ['DESCARGAR', 'DENEGADO'],
      ['VER_DOCUMENTO', 'DENEGADO'],
    ]);
  });

  test('I.7 RN-103 quien ve la tarjeta ve y descarga sus documentos, con un evento cada vez; también la unidad que la custodió antes', async () => {
    const tarjeta = await registrar('GC-0001');
    const { id } = await cargarBoleta(tarjeta);
    const documento = await db.documento.findUniqueOrThrow({ where: { id } });
    const guardado = await almacenReal.leer(documento.claveAlmacen);

    const delBiobioAcciones = accionesComo(delBiobio());
    expect(datos(await delBiobioAcciones.ver({ id }))).toEqual({
      nombre: 'boleta de diciembre.jpg',
      mime: 'image/jpeg',
      contenido: guardado,
    });
    expect(datos(await delBiobioAcciones.descargar({ id }))).toMatchObject({
      nombre: 'boleta de diciembre.jpg',
      mime: 'image/jpeg',
    });

    // Traspasada a Ñuble: la custodia nueva y la anterior la ven.
    await traspasarANuble(tarjeta);
    datos(await accionesComo(deNuble()).ver({ id }));
    datos(await delBiobioAcciones.descargar({ id }));

    // Sin la carga ni el comprobante que generó el traspaso.
    const eventos = (await eventosDeDocumentos()).filter(({ accion }) =>
      ['VER_DOCUMENTO', 'DESCARGAR'].includes(accion),
    );
    expect(eventos).toEqual([
      expect.objectContaining({
        accion: 'VER_DOCUMENTO',
        resultado: 'OK',
        descripcion: 'Vio el documento «boleta de diciembre.jpg» de la tarjeta GC-0001',
        entidadTipo: 'Documento',
        entidadId: id,
        entidadFolio: 'GC-0001',
        datosDespues: {
          documento: 'boleta de diciembre.jpg',
          tipoDocumental: 'Boleta',
          identificador: 'GC-0001',
        },
        usuarioId: encargado.id,
      }),
      expect.objectContaining({
        accion: 'DESCARGAR',
        resultado: 'OK',
        descripcion: 'Descargó el documento «boleta de diciembre.jpg» de la tarjeta GC-0001',
      }),
      expect.objectContaining({ accion: 'VER_DOCUMENTO', usuarioId: encargadaDeNuble.id }),
      expect.objectContaining({ accion: 'DESCARGAR', usuarioId: encargado.id }),
    ]);
  });

  test('I.7 RN-103 la vista previa exige permiso para consultar documentos, y la descarga, para descargarlos', async () => {
    const tarjeta = await registrar('GC-0001');
    const { id } = await cargarBoleta(tarjeta);

    expect(
      rechazo(await accionesComo(delBiobio(['documentos.descargar'])).ver({ id })),
    ).toMatchObject(SIN_PERMISO);
    expect(
      rechazo(await accionesComo(delBiobio(['documentos.ver'])).descargar({ id })),
    ).toMatchObject(SIN_PERMISO);
    datos(await accionesComo(delBiobio(['documentos.ver'])).ver({ id }));
    datos(await accionesComo(delBiobio(['documentos.descargar'])).descargar({ id }));
  });

  test('I.5 RN-100 un archivo que ya no coincide con su huella no se entrega', async () => {
    const tarjeta = await registrar('GC-0001');
    const { id } = await cargarBoleta(tarjeta);
    const alterado: Almacen = {
      guardar: (clave, contenido) => almacenReal.guardar(clave, contenido),
      leer: async (clave) => {
        const contenido = await almacenReal.leer(clave);
        return new Uint8Array([...contenido, 0]);
      },
      eliminar: (clave) => almacenReal.eliminar(clave),
    };
    reemplazarAlmacen(alterado);

    for (const resultado of [
      await accionesComo(delBiobio()).ver({ id }),
      await accionesComo(delBiobio()).descargar({ id }),
    ]) {
      expect(rechazo(resultado)).toMatchObject({
        tipo: 'REGLA_DE_NEGOCIO',
        mensaje:
          'El archivo del documento no coincide con el que se guardó. Escriba a soporte e indique el código de referencia.',
      });
    }
  });

  test('I.7 RN-103 el archivo original de un lote se ve y se descarga con alcance sobre la unidad del lote', async () => {
    const lote = await db.loteCarga.create({
      data: { tipo: 'TARJETAS', totalFilas: 1, unidadId: r08.id, creadoPorId: gestion.id },
      select: { id: true },
    });
    const contenido = new TextEncoder().encode('identificador;monto\nGC-0009;50000\n');
    const clave = nuevaClaveDeAlmacen(T0);
    await almacenReal.guardar(clave, contenido);
    const { id } = await db.documento.create({
      data: {
        tipoDocumentalId: tipos.archivoDeCarga,
        origen: 'CARGA',
        nombreOriginal: 'tarjetas.csv',
        mime: 'text/csv',
        tamanoBytes: contenido.byteLength,
        sha256: sha256(contenido),
        claveAlmacen: clave,
        loteCargaId: lote.id,
        unidadId: r08.id,
        subidoPorId: gestion.id,
        subidoEn: T0,
      },
      select: { id: true },
    });

    expect(datos(await accionesComo(delBiobio()).descargar({ id }))).toEqual({
      nombre: 'tarjetas.csv',
      mime: 'text/csv',
      contenido,
    });
    expect(rechazo(await accionesComo(deNuble()).ver({ id }))).toMatchObject(NO_ENCONTRADO);
    expect(
      (await eventosDeDocumentos()).filter(({ resultado }) => resultado === 'OK'),
    ).toMatchObject([
      {
        accion: 'DESCARGAR',
        descripcion: 'Descargó el archivo original «tarjetas.csv» de un lote de carga',
        entidadFolio: null,
        datosDespues: { documento: 'tarjetas.csv', tipoDocumental: 'Archivo de carga' },
      },
    ]);
  });
});

describe('I.5 RN-101 RN-102 la base sostiene los documentos', () => {
  test('I.5 RN-102 la base exige un vínculo, deja la versión 1 como su propia raíz y una sola versión vigente', async () => {
    const tarjeta = await registrar('GC-0001');
    const base = {
      tipoDocumentalId: tipos.boleta,
      origen: 'CARGA' as const,
      nombreOriginal: 'boleta.jpg',
      mime: 'image/jpeg',
      tamanoBytes: 1,
      sha256: 'a'.repeat(64),
      unidadId: r08.id,
      tarjetaId: tarjeta.id,
    };
    // Desde T8.2, toda versión que no es la 1 lleva su motivo (`documento_motivo_de_la_version`).
    const insertar = (cambios: Record<string, unknown> = {}) =>
      clienteDueno().documento.create({
        data: {
          ...base,
          claveAlmacen: `2026/12/${randomUUID()}`,
          ...(cambios.numeroVersion !== undefined &&
            cambios.numeroVersion !== 1 && { motivoVersion: 'Versión nueva de la prueba.' }),
          ...cambios,
        } as never,
        select: { id: true, raizId: true, numeroVersion: true, estado: true },
      });

    // La versión 1 es su propia raíz, aunque se pida otra.
    const primero = await insertar();
    expect(primero).toEqual({
      id: primero.id,
      raizId: primero.id,
      numeroVersion: 1,
      estado: 'VIGENTE',
    });
    const otro = await insertar({ raizId: primero.id });
    expect(otro.raizId).toBe(otro.id);

    // Todo documento está vinculado a un registro.
    await expect(insertar({ tarjetaId: null })).rejects.toThrow(/documento_vinculado/);
    // Una versión posterior no es su propia raíz.
    const id = randomUUID();
    await expect(insertar({ id, raizId: id, numeroVersion: 2 })).rejects.toThrow(
      /documento_raiz_de_su_version/,
    );
    await expect(insertar({ numeroVersion: 0 })).rejects.toThrow(/documento_numero_de_version/);
    // Una versión reemplazada no es la vigente.
    await expect(insertar({ estado: 'REEMPLAZADO' })).rejects.toThrow(
      /documento_vigencia_de_su_estado/,
    );
    // Una sola versión vigente por raíz, y un número por versión.
    await expect(insertar({ raizId: primero.id, numeroVersion: 2 })).rejects.toThrow(
      /Unique constraint/,
    );
    const segunda = await insertar({
      raizId: primero.id,
      numeroVersion: 2,
      estado: 'REEMPLAZADO',
      esVersionVigente: false,
    });
    expect(segunda).toMatchObject({ raizId: primero.id, numeroVersion: 2 });
    await expect(
      insertar({
        raizId: primero.id,
        numeroVersion: 2,
        estado: 'REEMPLAZADO',
        esVersionVigente: false,
      }),
    ).rejects.toThrow(/Unique constraint/);

    // Desde T8.2, la aplicación cambia de un documento solo su estado, su vigencia y su anulación
    // (RN-101), y la base exige la anulación completa, con su motivo, quién y cuándo. El archivo, su
    // huella y sus vínculos no cambian.
    await expect(
      db.documento.update({ where: { id: primero.id }, data: { estado: 'ANULADO' } }),
    ).rejects.toThrow(/documento_anulacion/);
    await expect(
      db.documento.update({ where: { id: primero.id }, data: { nombreOriginal: 'otro.pdf' } }),
    ).rejects.toThrow(/permission denied|permiso denegado/i);
  });
});
