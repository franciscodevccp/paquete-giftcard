import sharp from 'sharp';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeCargaDeDocumentos } from '@/server/acciones/definiciones/carga-de-documentos';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeDocumentos } from '@/server/acciones/definiciones/documentos';
import { accionesDeSoporte } from '@/server/acciones/definiciones/soporte';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { historialDeTicket, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import {
  LISTADO_DE_DOCUMENTOS,
  listarDocumentos,
} from '@/server/consultas/repositorio-de-documentos';
import { obtenerTicket } from '@/server/consultas/tickets';
import { reemplazarCorreo } from '@/server/correo';
import { crearCorreoEnMemoria } from '@/server/correo/memoria';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { cargarContexto } from '@/server/permisos/contexto';
import { crearRegistro } from '@/server/registro';
import { asignarRolDeSistema, crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Adjuntos de los tickets (K.4; supuestos de K.4 en docs/05-reglas-de-negocio.md, sección 9): quien
 * registra un ticket y soporte le adjuntan archivos, con el almacén de documentos (T4.1), y los ven
 * quienes ven el ticket. Con el cliente de acciones, la bitácora, los roles reales y el almacén de las
 * pruebas. El reloj queda fijo el miércoles 09-12-2026 a las 10:00 en Chile.
 */

const T0 = new Date('2026-12-09T13:00:00.000Z');
const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const CONFLICTO = {
  tipo: 'CONFLICTO',
  mensaje:
    'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
};
const SOLO_QUIEN_REGISTRA_Y_SOPORTE = {
  tipo: 'REGLA_DE_NEGOCIO',
  mensaje: 'Solo quien registró el ticket y soporte adjuntan archivos.',
};
const FOLIO = 'TKT-2026-000001';

type Persona = { id: string; nombre: string; correo: string };
type Unidad = { id: string; codigo: string };

let r08: Unidad;
/** Registra el ticket en el Biobío. */
let ana: Persona;
/** Responsable de rendición en la Región Metropolitana: no ve el ticket de Ana. */
let bruno: Persona;
/** Auditora del Biobío: sin `documentos.cargar`, igual adjunta a sus tickets. */
let auditora: Persona;
/** Soporte del proveedor con alcance nacional. */
let mesa: Persona;
/** Soporte del proveedor en el Biobío. */
let tecnica: Persona;
/** Soporte del proveedor en la Región Metropolitana: el ticket de Ana queda fuera de su alcance. */
let metropolitana: Persona;
/** Administración de la plataforma: ve todos los tickets, pero no los gestiona. */
let administracion: Persona;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await sincronizarConfiguracion(tx);
  });
  await db.$transaction((tx) => crearRolesDeSistema(tx));
  const nac = await unidad('NAC');
  r08 = await unidad('R08');
  const r13 = await unidad('R13');
  ana = await persona('Ana Rivas', 'ana@ejemplo.cl', r08, 'Responsable de rendición');
  bruno = await persona('Bruno Díaz', 'bruno@ejemplo.cl', r13, 'Responsable de rendición');
  auditora = await persona('Auditora del Biobío', 'auditora@ejemplo.cl', r08, 'Auditor');
  mesa = await persona('Mesa de ayuda nacional', 'mesa@ejemplo.cl', nac, 'Soporte del proveedor');
  tecnica = await persona('Técnica del Biobío', 'tecnica@ejemplo.cl', r08, 'Soporte del proveedor');
  metropolitana = await persona(
    'Soporte metropolitano',
    'metropolitana@ejemplo.cl',
    r13,
    'Soporte del proveedor',
  );
  administracion = await persona(
    'Administración de prueba',
    'administracion@ejemplo.cl',
    nac,
    'Administrador de plataforma',
  );
  reemplazarCorreo(crearCorreoEnMemoria());
});

afterEach(() => {
  reemplazarCorreo(undefined);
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

/** Una persona activa con su unidad principal y un rol de sistema en esa unidad. */
async function persona(
  nombre: string,
  correo: string,
  unidadPrincipal: Unidad,
  rol: string,
): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({
    nombre,
    correo,
    clave: 'clave-de-prueba-larga',
    unidadPrincipalId: unidadPrincipal.id,
  });
  await db.$transaction((tx) =>
    asignarRolDeSistema(tx, { usuarioId: id, nombreDeRol: rol, unidadId: unidadPrincipal.id }),
  );
  return { id, nombre, correo };
}

/** Contexto de la persona como lo arma la sesión: con sus roles vigentes en la base. */
function contextoDe(quien: Persona): Promise<ContextoDeUsuario> {
  return cargarContexto(db, quien, new Date());
}

/** Un contexto armado a mano, para un perfil que ningún rol inicial tiene. */
function contexto(
  quien: Persona,
  permisos: readonly ClaveDePermiso[],
  alcance: readonly string[] = ['/nac/'],
): ContextoDeUsuario {
  return {
    id: quien.id,
    nombre: quien.nombre,
    rol: 'Rol de prueba',
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, alcance])),
  };
}

/** Las acciones de los tickets y de sus adjuntos, ejecutadas como `quien`, con la bitácora real. */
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
    registrar: definirAccion(accionesDeSoporte.registrarTicket),
    resolver: definirAccion(accionesDeSoporte.resolverTicket),
    cerrar: definirAccion(accionesDeSoporte.cerrarTicket),
    adjuntar: definirAccion(accionesDeCargaDeDocumentos.adjuntarAlTicket),
    verAdjunto: definirAccion(accionesDeDocumentos.verAdjuntoDeTicket),
    descargarAdjunto: definirAccion(accionesDeDocumentos.descargarAdjuntoDeTicket),
    verDocumento: definirAccion(accionesDeDocumentos.verDocumento),
    descargarDocumento: definirAccion(accionesDeDocumentos.descargarDocumento),
    cargarDocumento: definirAccion(accionesDeCargaDeDocumentos.cargarDocumento),
    crearProveedor: definirAccion(accionesDeCatalogosDeAdquisicion.crearProveedor),
    crearOrigen: definirAccion(accionesDeCatalogosDeAdquisicion.crearOrigen),
    crearImputacion: definirAccion(accionesDeCatalogosDeAdquisicion.crearImputacion),
    crearCuenta: definirAccion(accionesDeCatalogosDeAdquisicion.crearCuenta),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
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

/** Un PDF de prueba. */
function pdf(nombre = 'error-al-descargar.pdf'): File {
  return new File(
    ['%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n'],
    nombre,
    { type: 'application/pdf' },
  );
}

/** Una captura de pantalla de prueba: una imagen PNG blanca de 8 × 8. */
async function captura(nombre = 'captura.png'): Promise<File> {
  const contenido = await sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 255, g: 255, b: 255 } },
  })
    .png()
    .toBuffer();
  return new File([new Uint8Array(contenido)], nombre, { type: 'image/png' });
}

/** Registra un ticket de nivel Alto a nombre de `quien`. */
async function registrar(quien: Persona) {
  const categoria = await db.itemCatalogo.findFirstOrThrow({
    where: { catalogo: { clave: 'CATEGORIA_TICKET' }, codigo: 'ERROR' },
    select: { id: true },
  });
  return datos(
    await accionesComo(quien).registrar({
      titulo: 'No puedo descargar el comprobante',
      descripcion: 'Al pulsar «Descargar» en la asignación aparece un error y no baja el PDF.',
      nivel: 'ALTO',
      categoriaId: categoria.id,
    }),
  );
}

function adjuntar(quien: Persona | ContextoDeUsuario, ticketId: string, archivo: File) {
  return accionesComo(quien).adjuntar({
    archivo,
    vinculo: 'TICKET',
    vinculoId: ticketId,
    origen: 'CARGA',
  });
}

async function version(ticketId: string): Promise<number> {
  const ticket = await db.ticket.findUniqueOrThrow({
    where: { id: ticketId },
    select: { version: true },
  });
  return ticket.version;
}

describe('K.4 adjuntos de quien registra el ticket', () => {
  test('K.4 quien registró el ticket le adjunta archivos: quedan como «Adjunto de ticket» en la unidad del ticket, en el detalle y en la bitácora', async () => {
    const ticket = await registrar(ana);
    expect(ticket.folio).toBe(FOLIO);

    const { id } = datos(await adjuntar(ana, ticket.id, await captura()));
    const documento = await db.documento.findUniqueOrThrow({
      where: { id },
      select: {
        ticketId: true,
        tarjetaId: true,
        rendicionId: true,
        unidadId: true,
        origen: true,
        mime: true,
        nombreOriginal: true,
        subidoPorId: true,
        estado: true,
        tipoDocumental: { select: { codigo: true, nombre: true } },
      },
    });
    expect(documento).toEqual({
      ticketId: ticket.id,
      tarjetaId: null,
      rendicionId: null,
      unidadId: r08.id,
      origen: 'CARGA',
      mime: 'image/png',
      nombreOriginal: 'captura.png',
      subidoPorId: ana.id,
      estado: 'VIGENTE',
      tipoDocumental: { codigo: 'ADJUNTO_DE_TICKET', nombre: 'Adjunto de ticket' },
    });
    // Adjuntar cambia el ticket, como un comentario: un diálogo abierto antes pide recargar.
    expect(await version(ticket.id)).toBe(1);

    const evento = await db.eventoAuditoria.findFirstOrThrow({
      where: { accion: 'CARGAR_DOCUMENTO' },
      select: {
        modulo: true,
        usuarioId: true,
        resultado: true,
        descripcion: true,
        entidadTipo: true,
        entidadId: true,
        entidadFolio: true,
        datosDespues: true,
      },
    });
    expect(evento).toMatchObject({
      modulo: 'soporte',
      usuarioId: ana.id,
      resultado: 'OK',
      descripcion: `Cargó el adjunto «captura.png» (Adjunto de ticket) en el ticket ${FOLIO}`,
      entidadTipo: 'Documento',
      entidadId: id,
      entidadFolio: FOLIO,
      datosDespues: {
        documento: 'captura.png',
        tipoDocumental: 'Adjunto de ticket',
        folio: FOLIO,
        tipoDeArchivo: 'PNG',
        origenDelArchivo: 'Archivo del equipo',
      },
    });

    datos(await adjuntar(ana, ticket.id, pdf()));
    const detalle = await obtenerTicket(await contextoDe(ana), ticket.id);
    expect(detalle).toMatchObject({ puedeAdjuntar: true, puedeAbrirAdjuntos: true });
    expect(detalle?.tamanoMaximoMb).toBe(10);
    expect(detalle?.adjuntos).toEqual([
      expect.objectContaining({
        id,
        nombre: 'captura.png',
        formato: 'PNG',
        vista: 'IMAGEN',
        subidoPor: 'Ana Rivas',
        subidoEn: T0,
      }),
      expect.objectContaining({
        nombre: 'error-al-descargar.pdf',
        formato: 'PDF',
        vista: 'PDF',
        subidoPor: 'Ana Rivas',
      }),
    ]);
  });

  test('K.4 cualquier usuario adjunta archivos a su ticket, también sin permisos de documentos', async () => {
    const ticket = await registrar(auditora);
    const { id } = datos(await adjuntar(auditora, ticket.id, pdf()));
    const visto = datos(await accionesComo(auditora).verAdjunto({ id }));
    expect(visto).toMatchObject({ nombre: 'error-al-descargar.pdf', mime: 'application/pdf' });

    // Con solo `soporte.crear_ticket`, quien lo registró sigue adjuntando y viendo sus archivos.
    const soloTickets = contexto(auditora, ['soporte.crear_ticket'], ['/nac/r08/']);
    datos(await adjuntar(soloTickets, ticket.id, pdf('segundo.pdf')));
    datos(await accionesComo(soloTickets).descargarAdjunto({ id }));
  });

  test('K.4 un archivo que no es una imagen ni un PDF se rechaza, como en cualquier documento', async () => {
    const ticket = await registrar(ana);
    const falso = new File(['MZ ejecutable de prueba'], 'captura.png', { type: 'image/png' });
    expect(rechazo(await adjuntar(ana, ticket.id, falso))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { archivo: ['El archivo debe ser una imagen JPEG, PNG o WebP, o un PDF.'] },
    });
    expect(await db.documento.count()).toBe(0);
    expect(await version(ticket.id)).toBe(0);
  });
});

describe('K.4 historial de los adjuntos', () => {
  test('K.4 la pestaña «Historial» del ticket muestra quién adjuntó, vio y descargó cada archivo', async () => {
    const ticket = await registrar(ana);
    const { id } = datos(await adjuntar(ana, ticket.id, await captura()));
    datos(await accionesComo(tecnica).verAdjunto({ id }));
    datos(await accionesComo(tecnica).descargarAdjunto({ id }));

    const parametros = leerParametrosDeListado({ dir: 'asc' }, LISTADO_DEL_HISTORIAL);
    for (const quien of [ana, tecnica]) {
      const historial = await historialDeTicket(await contextoDe(quien), ticket.id, parametros);
      expect(historial?.filas.map(({ accion, descripcion }) => [accion, descripcion])).toEqual([
        ['REGISTRAR', `Registró el ticket ${FOLIO}: No puedo descargar el comprobante`],
        [
          'CARGAR_DOCUMENTO',
          `Cargó el adjunto «captura.png» (Adjunto de ticket) en el ticket ${FOLIO}`,
        ],
        ['VER_DOCUMENTO', `Vio el adjunto «captura.png» del ticket ${FOLIO}`],
        ['DESCARGAR', `Descargó el adjunto «captura.png» del ticket ${FOLIO}`],
      ]);
    }
    expect(await historialDeTicket(await contextoDe(bruno), ticket.id, parametros)).toBeNull();
  });
});

describe('K.4 adjuntos y soporte', () => {
  test('K.4 soporte ve, descarga y adjunta archivos en los tickets de su alcance, sin permisos de documentos', async () => {
    const ticket = await registrar(ana);
    const { id } = datos(await adjuntar(ana, ticket.id, pdf()));

    for (const quien of [tecnica, mesa]) {
      const visto = datos(await accionesComo(quien).verAdjunto({ id }));
      expect(visto).toMatchObject({ nombre: 'error-al-descargar.pdf', mime: 'application/pdf' });
      expect(new TextDecoder().decode(visto.contenido)).toContain('%PDF-1.4');
      datos(await accionesComo(quien).descargarAdjunto({ id }));
    }
    const eventos = await db.eventoAuditoria.findMany({
      where: { modulo: 'soporte', accion: { in: ['VER_DOCUMENTO', 'DESCARGAR'] } },
      orderBy: { fecha: 'asc' },
      select: { usuarioId: true, accion: true, descripcion: true, entidadFolio: true },
    });
    expect(eventos).toHaveLength(4);
    expect(eventos[0]).toEqual({
      usuarioId: tecnica.id,
      accion: 'VER_DOCUMENTO',
      descripcion: `Vio el adjunto «error-al-descargar.pdf» del ticket ${FOLIO}`,
      entidadFolio: FOLIO,
    });

    // Soporte adjunta, por ejemplo, la captura de la solución.
    datos(await adjuntar(tecnica, ticket.id, await captura('solucion.png')));
    const detalle = await obtenerTicket(await contextoDe(tecnica), ticket.id);
    expect(detalle?.adjuntos.map(({ nombre, subidoPor }) => [nombre, subidoPor])).toEqual([
      ['error-al-descargar.pdf', 'Ana Rivas'],
      ['solucion.png', 'Técnica del Biobío'],
    ]);
    expect(detalle?.puedeAdjuntar).toBe(true);

    // Cada adjunto cambia la versión del ticket: una resolución pensada antes pide recargar.
    expect(
      rechazo(
        await accionesComo(tecnica).resolver({
          ticketId: ticket.id,
          version: 0,
          solucion: 'Se corrigió el permiso de descarga. Pruebe de nuevo.',
        }),
      ),
    ).toMatchObject(CONFLICTO);
  });

  test('K.4 quien ve todos los tickets sin gestionarlos abre los adjuntos, pero no adjunta', async () => {
    const ticket = await registrar(ana);
    const { id } = datos(await adjuntar(ana, ticket.id, pdf()));
    datos(await accionesComo(administracion).verAdjunto({ id }));
    expect(rechazo(await adjuntar(administracion, ticket.id, pdf()))).toMatchObject(
      SOLO_QUIEN_REGISTRA_Y_SOPORTE,
    );
    const detalle = await obtenerTicket(await contextoDe(administracion), ticket.id);
    expect(detalle).toMatchObject({ puedeAdjuntar: false, puedeAbrirAdjuntos: true });
  });

  test('K.4 un ticket cerrado ya no admite adjuntos, y los que tiene se siguen viendo', async () => {
    const ticket = await registrar(ana);
    const { id } = datos(await adjuntar(ana, ticket.id, pdf()));
    datos(
      await accionesComo(mesa).resolver({
        ticketId: ticket.id,
        version: await version(ticket.id),
        solucion: 'Se corrigió el permiso de descarga. Pruebe de nuevo.',
      }),
    );
    // Resuelto todavía admite adjuntos: quien lo registró puede reabrirlo con una captura nueva.
    datos(await adjuntar(ana, ticket.id, pdf('sigue-fallando.pdf')));
    datos(
      await accionesComo(mesa).cerrar({ ticketId: ticket.id, version: await version(ticket.id) }),
    );

    for (const quien of [ana, mesa]) {
      expect(rechazo(await adjuntar(quien, ticket.id, pdf('tarde.pdf')))).toMatchObject({
        tipo: 'REGLA_DE_NEGOCIO',
        mensaje: 'El ticket está «Cerrado»: ya no admite adjuntos.',
      });
    }
    datos(await accionesComo(ana).verAdjunto({ id }));
    const detalle = await obtenerTicket(await contextoDe(ana), ticket.id);
    expect(detalle).toMatchObject({ puedeAdjuntar: false, puedeAbrirAdjuntos: true });
    expect(detalle?.adjuntos).toHaveLength(2);
  });
});

describe('K.4 permiso y alcance de los adjuntos', () => {
  test('K.4 sin `soporte.crear_ticket` no se adjunta ni se abre un adjunto', async () => {
    const ticket = await registrar(ana);
    const { id } = datos(await adjuntar(ana, ticket.id, pdf()));
    const sinSoporte = contexto(ana, [
      'documentos.ver',
      'documentos.descargar',
      'documentos.cargar',
    ]);
    expect(rechazo(await adjuntar(sinSoporte, ticket.id, pdf()))).toMatchObject(SIN_PERMISO);
    expect(rechazo(await accionesComo(sinSoporte).verAdjunto({ id }))).toMatchObject(SIN_PERMISO);
    expect(rechazo(await accionesComo(sinSoporte).descargarAdjunto({ id }))).toMatchObject(
      SIN_PERMISO,
    );
  });

  test('K.4 quien no ve el ticket, o soporte fuera de su alcance, no adjunta ni abre sus archivos: «no encontrado»', async () => {
    const ticket = await registrar(ana);
    const { id } = datos(await adjuntar(ana, ticket.id, pdf()));
    for (const quien of [bruno, metropolitana]) {
      expect(rechazo(await adjuntar(quien, ticket.id, pdf()))).toMatchObject(NO_ENCONTRADO);
      expect(rechazo(await accionesComo(quien).verAdjunto({ id }))).toMatchObject(NO_ENCONTRADO);
      expect(rechazo(await accionesComo(quien).descargarAdjunto({ id }))).toMatchObject(
        NO_ENCONTRADO,
      );
    }
    expect(await obtenerTicket(await contextoDe(bruno), ticket.id)).toBeNull();
    expect(await db.documento.count()).toBe(1);
  });

  test('K.4 la vista previa y la descarga de los documentos no entregan un adjunto, ni a quien registró el ticket', async () => {
    const ticket = await registrar(ana);
    const { id } = datos(await adjuntar(ana, ticket.id, pdf()));
    // Ana y Bruno tienen `documentos.ver` y `documentos.descargar`, pero un adjunto se abre solo
    // desde su ticket, con las acciones de los adjuntos.
    for (const quien of [ana, bruno]) {
      expect(rechazo(await accionesComo(quien).verDocumento({ id }))).toMatchObject(NO_ENCONTRADO);
      expect(rechazo(await accionesComo(quien).descargarDocumento({ id }))).toMatchObject(
        NO_ENCONTRADO,
      );
    }
    datos(await accionesComo(ana).descargarAdjunto({ id }));
  });

  test('K.4 el repositorio de documentos no lista los adjuntos de los tickets', async () => {
    const ticket = await registrar(ana);
    datos(await adjuntar(ana, ticket.id, pdf()));
    const parametros = leerParametrosDeListado({ tamano: '50' }, LISTADO_DE_DOCUMENTOS);
    for (const quien of [ana, auditora, administracion]) {
      expect(await listarDocumentos(await contextoDe(quien), parametros)).toEqual({
        filas: [],
        total: 0,
      });
    }
  });

  test('K.4 la vista de los adjuntos entrega solo adjuntos de tickets, y la carga de documentos no recibe el vínculo ni el tipo de los tickets', async () => {
    // Una tarjeta del Biobío con un documento: Ana la ve con `documentos.ver` y con
    // `soporte.crear_ticket` sobre su unidad, pero la vista de los adjuntos no la entrega.
    const gestion = contexto(ana, [
      'admin.catalogos',
      'tarjetas.ver',
      'tarjetas.crear',
      'documentos.ver',
      'documentos.cargar',
      'soporte.crear_ticket',
    ]);
    const acciones = accionesComo(gestion);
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
    const { id: cuentaContableId } = datos(
      await acciones.crearCuenta({ codigo: '5310101', nombre: 'Gastos en bienes de consumo' }),
    );
    const { id: tarjetaId } = datos(
      await acciones.registrarTarjeta({
        identificador: 'GC-PRUEBA-ADJ-0001',
        proveedorId,
        origenId,
        montoInicial: '50.000',
        imputacionId,
        cuentaContableId,
        fechaAdquisicion: '2026-11-25',
        fechaVencimiento: '2027-11-25',
        unidadCustodiaId: r08.id,
      }),
    );
    const tipos = await db.itemCatalogo.findMany({
      where: {
        catalogo: { clave: 'TIPO_DOCUMENTAL' },
        codigo: { in: ['BOLETA', 'ADJUNTO_DE_TICKET'] },
      },
      select: { id: true, codigo: true },
    });
    const tipo = (codigo: string) => tipos.find((fila) => fila.codigo === codigo)?.id ?? '';
    const { id: deLaTarjeta } = datos(
      await acciones.cargarDocumento({
        archivo: pdf('boleta.pdf'),
        vinculo: 'TARJETA',
        vinculoId: tarjetaId,
        tipoDocumentalId: tipo('BOLETA'),
        origen: 'CARGA',
      }),
    );
    expect(rechazo(await acciones.verAdjunto({ id: deLaTarjeta }))).toMatchObject(NO_ENCONTRADO);
    expect(rechazo(await acciones.descargarAdjunto({ id: deLaTarjeta }))).toMatchObject(
      NO_ENCONTRADO,
    );
    datos(await acciones.verDocumento({ id: deLaTarjeta }));

    // «Adjunto de ticket» lo pone la plataforma: no se elige para otro registro.
    expect(
      rechazo(
        await acciones.cargarDocumento({
          archivo: pdf(),
          vinculo: 'TARJETA',
          vinculoId: tarjetaId,
          tipoDocumentalId: tipo('ADJUNTO_DE_TICKET'),
          origen: 'CARGA',
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { tipoDocumentalId: ['Elija un valor de la lista.'] },
    });
    // Y la carga de documentos no recibe tickets: van por la acción de los adjuntos.
    const ticket = await registrar(ana);
    expect(
      rechazo(
        await acciones.cargarDocumento({
          archivo: pdf(),
          vinculo: 'TICKET',
          vinculoId: ticket.id,
          tipoDocumentalId: tipo('BOLETA'),
          origen: 'CARGA',
        }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { vinculo: ['Falta el registro del documento.'] },
    });
    expect(await db.documento.count({ where: { ticketId: { not: null } } })).toBe(0);
  });
});
