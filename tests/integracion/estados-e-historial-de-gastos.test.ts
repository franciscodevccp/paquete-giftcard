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
import { accionesDeRendiciones } from '@/server/acciones/definiciones/rendiciones';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import {
  LISTADO_DE_GASTOS_DE_LA_TARJETA,
  listarGastosDeLaTarjeta,
  opcionesDeGastosDeLaTarjeta,
  type GastoDeLaTarjeta,
} from '@/server/consultas/gastos-de-tarjeta';
import {
  LISTADO_DE_GASTOS,
  LISTADO_DE_RENDICIONES,
  listarRendiciones,
  obtenerDetalleDeRendicion,
  opcionesDelListadoDeRendiciones,
} from '@/server/consultas/rendiciones';
import { db } from '@/server/db';
import { ErrorSinPermiso, type ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { crearFlujosIniciales } from '@/server/servicios/flujos';
import { crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Estados, listado e historial de gastos (T4.5: E.7, E.9). El encargado del Biobío asigna tarjetas
 * de $50.000 a la residencia RF-041 y las entrega a la directora el 08-12-2026; ella las rinde el
 * 10-12-2026, a mediodía en Chile. Hasta la bandeja de la fase 5 (T5.2), las decisiones de la
 * revisión (aceptar, observar, rechazar) se simulan en la base, con el usuario dueño, sobre
 * rendiciones enviadas con el servicio real.
 */

const T0 = new Date('2026-12-08T15:00:00.000Z');
const HOY = new Date('2026-12-10T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const NUBLE = ['/nac/r16/'];
const DE_LA_RF_041 = ['/nac/r08/rf-041/'];
const DE_LA_RF_042 = ['/nac/r08/rf-042/'];
/** Lo que tiene el rol «Responsable de rendición»: ve sus tarjetas, rinde, adjunta y envía. */
const QUE_RINDE: ClaveDePermiso[] = [
  'tarjetas.ver',
  'rendiciones.ver',
  'rendiciones.crear',
  'rendiciones.enviar',
  'documentos.ver',
  'documentos.cargar',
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
let rf041: Unidad;
let rf042: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let directora: Persona;
let director: Persona;
let encargadaDeNuble: Persona;
let centroDeLaRf041: string;
let centroDeLaRf042: string;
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
  rf041 = await crearResidencia('RF-041');
  rf042 = await crearResidencia('RF-042');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08);
  directora = await persona('Directora de la RF-041', 'directora@ejemplo.cl', rf041);
  director = await persona('Director de la RF-042', 'director@ejemplo.cl', rf042);
  encargadaDeNuble = await persona('Encargada de Ñuble', 'nuble@ejemplo.cl', r16);
  centroDeLaRf041 = await crearCentro('CR-041', 'Residencia Familiar RF-041', rf041);
  centroDeLaRf042 = await crearCentro('CR-042', 'Residencia Familiar RF-042', rf042);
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

/** Asigna, entrega y anula asignaciones, y ve y anula rendiciones en el Biobío. */
function encargadoDelBiobio(): ContextoDeUsuario {
  return contexto(
    encargado,
    [
      'tarjetas.ver',
      'asignaciones.ver',
      'asignaciones.crear',
      'asignaciones.registrar_entrega',
      'asignaciones.anular',
      'rendiciones.ver',
      'rendiciones.anular',
    ],
    BIOBIO,
  );
}

/** La directora de la RF-041 rinde las tarjetas a su cargo. */
function directoraQueRinde(): ContextoDeUsuario {
  return contexto(directora, QUE_RINDE, DE_LA_RF_041);
}

/** El director de la RF-042 rinde las tarjetas a su cargo. */
function directorQueRinde(): ContextoDeUsuario {
  return contexto(director, QUE_RINDE, DE_LA_RF_042);
}

/** Ve tarjetas y rendiciones, pero en Ñuble. */
function deNuble(): ContextoDeUsuario {
  return contexto(encargadaDeNuble, ['tarjetas.ver', 'rendiciones.ver'], NUBLE);
}

/** La administración nacional: unidades, centros y catálogos. */
function administrador(): ContextoDeUsuario {
  return contexto(administracion, ['admin.unidades', 'admin.catalogos']);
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
    quitarGasto: definirAccion(accionesDeRendiciones.quitarGasto),
    anularRendicion: definirAccion(accionesDeRendiciones.anularRendicion),
    enviarRendicion: definirAccion(accionesDeRendiciones.enviarRendicion),
    cargar: definirAccion(accionesDeCargaDeDocumentos.cargarDocumento),
    asignar: definirAccion(accionesDeAsignaciones.crearAsignacion),
    registrarEntrega: definirAccion(accionesDeAsignaciones.registrarEntrega),
    anularAsignacion: definirAccion(accionesDeAsignaciones.anularAsignacion),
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
  const acciones = accionesComo(administrador());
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

/** Asigna la tarjeta al centro de la residencia y la entrega a su responsable el día indicado. */
async function asignarYEntregar(
  tarjeta: Tarjeta,
  centroId: string,
  responsable: Persona,
  fechaEntrega: string,
): Promise<Registro> {
  const acciones = accionesComo(encargadoDelBiobio());
  const asignacion = datos(
    await acciones.asignar({
      tarjetas: [{ tarjetaId: tarjeta.id, beneficiario: '' }],
      centroId,
      responsableId: responsable.id,
      finalidadId: finalidad,
      finalidadDetalle: '',
    }),
  );
  datos(
    await acciones.registrarEntrega({
      asignacionId: asignacion.id,
      version: 0,
      fechaEntrega,
      entregadoPorId: encargado.id,
    }),
  );
  return asignacion;
}

/**
 * Una tarjeta de $50.000 registrada, asignada a la RF-041 y entregada a la directora el 08-12-2026:
 * queda a su cargo, Asignada y en la residencia. El reloj sigue en T0.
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
  const asignacion = await asignarYEntregar(tarjeta, centroDeLaRf041, directora, '2026-12-08');
  return { tarjeta, asignacion };
}

/** «Agregar gasto» a la rendición: una boleta del día indicado por el monto escrito. */
function gastoDe(rendicion: { id: string }, monto: string, descripcion: string, fecha: string) {
  return {
    rendicionId: rendicion.id,
    fechaUtilizacion: fecha,
    descripcion,
    categoriaId: alimentacion,
    monto,
    tipoDocumento: 'BOLETA',
    numeroDocumento: '004512',
  };
}

/** Agrega el gasto como `quien` y le adjunta una boleta en PDF, para poder enviarlo (RN-43). */
async function gastoConRespaldo(
  rendicion: { id: string },
  gasto: ReturnType<typeof gastoDe>,
  quien: ContextoDeUsuario = directoraQueRinde(),
) {
  const acciones = accionesComo(quien);
  const agregado = datos(await acciones.agregarGasto(gasto));
  datos(
    await acciones.cargar({
      archivo: new File([PDF], `boleta ${gasto.monto}.pdf`),
      vinculo: 'GASTO',
      vinculoId: agregado.id,
      tipoDocumentalId: boleta,
      origen: 'CARGA',
    }),
  );
  return agregado;
}

/** La versión vigente de la rendición, como la tiene la pantalla. */
async function versionDe(rendicion: { id: string }): Promise<number> {
  const { version } = await db.rendicion.findUniqueOrThrow({
    where: { id: rendicion.id },
    select: { version: true },
  });
  return version;
}

/** «Enviar a revisión» como parcial, como la directora, en la versión vigente. */
async function enviar(rendicion: { id: string }) {
  datos(
    await accionesComo(directoraQueRinde()).enviarRendicion({
      rendicionId: rendicion.id,
      version: await versionDe(rendicion),
      tipo: 'PARCIAL',
      sinMasGastos: false,
    }),
  );
}

/**
 * Simula la decisión de la revisión sobre una rendición enviada, con el usuario dueño de la base:
 * la rendición queda en `estado`, y sus gastos en revisión, en el del gasto que corresponde.
 */
async function resolver(
  rendicion: { id: string },
  estado: 'ACEPTADA' | 'OBSERVADA' | 'RECHAZADA',
): Promise<void> {
  const dueno = clienteDueno();
  const delGasto = {
    ACEPTADA: 'ACEPTADO',
    OBSERVADA: 'OBSERVADO',
    RECHAZADA: 'RECHAZADO',
  } as const;
  await dueno.rendicion.update({ where: { id: rendicion.id }, data: { estado } });
  await dueno.gasto.updateMany({
    where: { rendicionId: rendicion.id, estado: 'EN_REVISION' },
    data: { estado: delGasto[estado] },
  });
}

const rendiciones = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_RENDICIONES);
const gastosDeLaTarjeta = (busqueda: ParametrosDeBusqueda = {}) =>
  leerParametrosDeListado(busqueda, LISTADO_DE_GASTOS_DE_LA_TARJETA);

/** Lo que muestra cada fila de la pestaña «Gastos»: el gasto, su estado y su rendición. */
function enPantalla(gasto: GastoDeLaTarjeta) {
  return {
    descripcion: gasto.descripcion,
    monto: gasto.monto,
    estado: gasto.estado.etiqueta,
    anulacion: gasto.motivoDeAnulacion,
    rendicion: `${gasto.rendicion.folio} · ${gasto.rendicion.estado.etiqueta}`,
  };
}

// Plazo propio: cada prueba registra, asigna y entrega tarjetas, y envía rendiciones con su boleta.
describe('E.9 estados de la rendición', { timeout: 60_000 }, () => {
  test('E.9 las rendiciones Aceptada, Observada y Rechazada se ven en el listado y en el detalle, y se filtran por su estado', async () => {
    const creadas: Tarjeta[] = [];
    for (const identificador of ['GC-0001', 'GC-0002', 'GC-0003', 'GC-0004']) {
      creadas.push((await entregada(identificador)).tarjeta);
    }
    vi.setSystemTime(HOY);
    const acciones = accionesComo(directoraQueRinde());
    const folios: Registro[] = [];
    for (const tarjeta of creadas) {
      folios.push(datos(await acciones.crearRendicion({ tarjetaId: tarjeta.id })));
    }
    const decisiones = ['ACEPTADA', 'OBSERVADA', 'RECHAZADA'] as const;
    for (const [indice, estado] of decisiones.entries()) {
      const rendicion = folios[indice]!;
      await gastoConRespaldo(rendicion, gastoDe(rendicion, '10.000', 'Colaciones', '2026-12-09'));
      await enviar(rendicion);
      await resolver(rendicion, estado);
    }
    const encargadoQueVe = encargadoDelBiobio();

    // El listado muestra cada rendición con su estado, en palabras (E.9).
    const { filas, total } = await listarRendiciones(encargadoQueVe, rendiciones());
    expect(total).toBe(4);
    expect(new Map(filas.map((fila) => [fila.folio, fila.estado.etiqueta]))).toEqual(
      new Map([
        [folios[0]!.folio, 'Aceptada'],
        [folios[1]!.folio, 'Observada'],
        [folios[2]!.folio, 'Rechazada'],
        [folios[3]!.folio, 'Borrador'],
      ]),
    );

    // El filtro «Estado» ofrece todos los estados, y cada uno trae solo sus rendiciones.
    expect((await opcionesDelListadoDeRendiciones(encargadoQueVe)).estados).toEqual([
      { valor: 'BORRADOR', etiqueta: 'Borrador' },
      { valor: 'EN_REVISION', etiqueta: 'En revisión' },
      { valor: 'OBSERVADA', etiqueta: 'Observada' },
      { valor: 'ACEPTADA', etiqueta: 'Aceptada' },
      { valor: 'RECHAZADA', etiqueta: 'Rechazada' },
      { valor: 'ANULADA', etiqueta: 'Anulada' },
    ]);
    for (const [indice, estado] of decisiones.entries()) {
      const filtrado = await listarRendiciones(encargadoQueVe, rendiciones({ estado }));
      expect(filtrado.total).toBe(1);
      expect(filtrado.filas.map((fila) => fila.folio)).toEqual([folios[indice]!.folio]);
    }
    expect(
      (await listarRendiciones(encargadoQueVe, rendiciones({ estado: 'EN_REVISION' }))).total,
    ).toBe(0);

    // El detalle muestra el estado con su texto y su color (docs/06, regla de las etiquetas).
    const tonos = [
      { etiqueta: 'Aceptada', tono: 'exito' },
      { etiqueta: 'Observada', tono: 'advertencia' },
      { etiqueta: 'Rechazada', tono: 'peligro' },
    ];
    for (const [indice, esperado] of tonos.entries()) {
      const detalle = await obtenerDetalleDeRendicion(
        encargadoQueVe,
        folios[indice]!.id,
        leerParametrosDeListado({}, LISTADO_DE_GASTOS),
      );
      expect(detalle?.estado).toEqual(esperado);
    }
  });
});

describe('E.7 gastos de la tarjeta', { timeout: 60_000 }, () => {
  test('E.7 la pestaña «Gastos» trae todos los gastos de la tarjeta, de todas sus rendiciones, con su estado y su rendición', async () => {
    const { tarjeta } = await entregada('GC-0001');
    const { tarjeta: otra } = await entregada('GC-0002');
    vi.setSystemTime(HOY);
    const acciones = accionesComo(directoraQueRinde());

    // La primera rendición: un gasto con su boleta y otro que se quita antes de enviarla.
    const primera = datos(await acciones.crearRendicion({ tarjetaId: tarjeta.id }));
    await gastoConRespaldo(
      primera,
      gastoDe(primera, '18.990', 'Colaciones del paseo', '2026-12-08'),
    );
    const repetido = datos(
      await acciones.agregarGasto(
        gastoDe(primera, '2.000', 'Estacionamiento del paseo', '2026-12-09'),
      ),
    );
    datos(
      await acciones.quitarGasto({
        gastoId: repetido.id,
        version: 0,
        motivo: 'La boleta se registró dos veces.',
      }),
    );
    await enviar(primera);
    await resolver(primera, 'ACEPTADA');
    // Resuelta la primera, la tarjeta admite otra rendición (RN-47), con un gasto en borrador.
    const segunda = datos(await acciones.crearRendicion({ tarjetaId: tarjeta.id }));
    datos(await acciones.agregarGasto(gastoDe(segunda, '3.500', 'Útiles de aseo', '2026-12-10')));
    // Un gasto de otra tarjeta no aparece.
    const deOtra = datos(await acciones.crearRendicion({ tarjetaId: otra.id }));
    datos(await acciones.agregarGasto(gastoDe(deOtra, '7.000', 'Pasajes', '2026-12-10')));

    const encargadoQueVe = encargadoDelBiobio();
    const listado = await listarGastosDeLaTarjeta(encargadoQueVe, tarjeta.id, gastosDeLaTarjeta());
    expect(listado.total).toBe(3);
    // El total suma los gastos que cuentan: el quitado sigue en la lista, pero no suma (RN-40).
    expect(listado.vigentes).toEqual({ cantidad: 2, monto: 22_490 });
    // Por omisión, del más reciente al más antiguo.
    expect(listado.filas.map(enPantalla)).toEqual([
      {
        descripcion: 'Útiles de aseo',
        monto: 3_500,
        estado: 'Registrado',
        anulacion: null,
        rendicion: `${segunda.folio} · Borrador`,
      },
      {
        descripcion: 'Estacionamiento del paseo',
        monto: 2_000,
        estado: 'Anulado',
        anulacion: 'La boleta se registró dos veces.',
        rendicion: `${primera.folio} · Aceptada`,
      },
      {
        descripcion: 'Colaciones del paseo',
        monto: 18_990,
        estado: 'Aceptado',
        anulacion: null,
        rendicion: `${primera.folio} · Aceptada`,
      },
    ]);
    expect(listado.filas[2]).toMatchObject({
      fechaUtilizacion: new Date('2026-12-08T00:00:00.000Z'),
      categoria: 'Alimentación',
      tipoDocumento: 'BOLETA',
      numeroDocumento: '004512',
      rendicion: { id: primera.id, folio: primera.folio, estado: { tono: 'exito' } },
    });

    // Filtros por estado, búsqueda por descripción o por folio, y orden por monto.
    const descripciones = async (busqueda: ParametrosDeBusqueda) =>
      (
        await listarGastosDeLaTarjeta(encargadoQueVe, tarjeta.id, gastosDeLaTarjeta(busqueda))
      ).filas.map((gasto) => gasto.descripcion);
    expect(await descripciones({ estado: 'ACEPTADO' })).toEqual(['Colaciones del paseo']);
    expect(await descripciones({ estado: 'ANULADO' })).toEqual(['Estacionamiento del paseo']);
    expect(await descripciones({ estado: 'REGISTRADO' })).toEqual(['Útiles de aseo']);
    expect(await descripciones({ estado: 'RECHAZADO' })).toEqual([]);
    expect(await descripciones({ q: 'PASEO' })).toEqual([
      'Estacionamiento del paseo',
      'Colaciones del paseo',
    ]);
    expect(await descripciones({ q: segunda.folio.toLowerCase() })).toEqual(['Útiles de aseo']);
    expect(await descripciones({ orden: 'monto', dir: 'asc' })).toEqual([
      'Estacionamiento del paseo',
      'Útiles de aseo',
      'Colaciones del paseo',
    ]);

    // El filtro «Estado» ofrece los estados del gasto con sus etiquetas.
    expect((await opcionesDeGastosDeLaTarjeta(encargadoQueVe)).estados).toEqual([
      { valor: 'REGISTRADO', etiqueta: 'Registrado' },
      { valor: 'EN_REVISION', etiqueta: 'En revisión' },
      { valor: 'ACEPTADO', etiqueta: 'Aceptado' },
      { valor: 'OBSERVADO', etiqueta: 'Observado' },
      { valor: 'RECHAZADO', etiqueta: 'Rechazado' },
      { valor: 'ANULADO', etiqueta: 'Anulado' },
    ]);
  });

  test('E.7 cada unidad ve los gastos de las rendiciones de su alcance, y sin rendiciones.ver no se consultan', async () => {
    const { tarjeta, asignacion } = await entregada('GC-0001');
    vi.setSystemTime(HOY);

    // En la RF-041, un borrador con un gasto, que el encargado anula con él.
    const primera = datos(
      await accionesComo(directoraQueRinde()).crearRendicion({ tarjetaId: tarjeta.id }),
    );
    datos(
      await accionesComo(directoraQueRinde()).agregarGasto(
        gastoDe(primera, '12.500', 'Almuerzo de la salida', '2026-12-09'),
      ),
    );
    datos(
      await accionesComo(encargadoDelBiobio()).anularRendicion({
        rendicionId: primera.id,
        version: await versionDe(primera),
        motivo: 'La tarjeta pasa a la otra residencia.',
      }),
    );
    // La asignación se anula y la tarjeta pasa a la RF-042, donde se rinde otra vez.
    const { version } = await db.asignacion.findUniqueOrThrow({
      where: { id: asignacion.id },
      select: { version: true },
    });
    datos(
      await accionesComo(encargadoDelBiobio()).anularAsignacion({
        asignacionId: asignacion.id,
        version,
        motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
        detalle: '',
      }),
    );
    await asignarYEntregar(tarjeta, centroDeLaRf042, director, '2026-12-10');
    const segunda = datos(
      await accionesComo(directorQueRinde()).crearRendicion({ tarjetaId: tarjeta.id }),
    );
    datos(
      await accionesComo(directorQueRinde()).agregarGasto(
        gastoDe(segunda, '3.500', 'Útiles de aseo', '2026-12-10'),
      ),
    );

    const descripciones = async (usuario: ContextoDeUsuario) =>
      (await listarGastosDeLaTarjeta(usuario, tarjeta.id, gastosDeLaTarjeta())).filas.map(
        (gasto) => gasto.descripcion,
      );
    // El encargado del Biobío ve los gastos de las dos residencias.
    expect(await descripciones(encargadoDelBiobio())).toEqual([
      'Útiles de aseo',
      'Almuerzo de la salida',
    ]);
    // La RF-041 sigue viendo la tarjeta, que custodió antes (docs/03), pero solo los gastos de su
    // rendición; la RF-042, los de la suya.
    expect(await descripciones(directoraQueRinde())).toEqual(['Almuerzo de la salida']);
    expect(await descripciones(directorQueRinde())).toEqual(['Útiles de aseo']);
    // Fuera de alcance, nada: ni con la tarjeta fuera de él, ni con la tarjeta a la vista y las
    // rendiciones fuera de él (dos roles de alcance distinto).
    expect(await descripciones(deNuble())).toEqual([]);
    const dosRoles: ContextoDeUsuario = {
      ...deNuble(),
      alcances: new Map([
        ['tarjetas.ver', BIOBIO],
        ['rendiciones.ver', NUBLE],
      ]),
    };
    expect(await listarGastosDeLaTarjeta(dosRoles, tarjeta.id, gastosDeLaTarjeta())).toEqual({
      filas: [],
      total: 0,
      vigentes: { cantidad: 0, monto: 0 },
    });
    // Sin `rendiciones.ver`, la consulta se rechaza: la pantalla responde 403.
    const soloTarjetas = contexto(encargado, ['tarjetas.ver'], BIOBIO);
    await expect(
      listarGastosDeLaTarjeta(soloTarjetas, tarjeta.id, gastosDeLaTarjeta()),
    ).rejects.toThrow(ErrorSinPermiso);
    await expect(opcionesDeGastosDeLaTarjeta(soloTarjetas)).rejects.toThrow(ErrorSinPermiso);
  });
});
