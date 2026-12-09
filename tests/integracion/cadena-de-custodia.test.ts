import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeAsignaciones } from '@/server/acciones/definiciones/asignaciones';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { sincronizarConfiguracion } from '@/server/configuracion/sincronizar';
import { cadenaDeCustodia } from '@/server/consultas/cadena-de-custodia';
import { LISTADO_DE_MOVIMIENTOS, lineaDeTrazabilidad } from '@/server/consultas/tarjetas';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { vencerTarjetas } from '@/server/servicios/estados-de-tarjeta';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Cadena de custodia (T3.5: D.6, A.2; RN-34 y supuestos de T3.5 en docs/05-reglas-de-negocio.md):
 * cada eslabón en que una tarjeta pasa de una unidad o de una persona a otra, con su comprobante, y
 * la prueba que recorre todas las tarjetas y confirma que ninguna cadena tiene vacíos. Las tarjetas se
 * registran en el Biobío y se mueven con las acciones reales: asignación a la residencia RF-041, con
 * la directora como responsable, entrega, recepción, anulaciones y traspasos. El reloj queda fijo el
 * 08-12-2026 a mediodía en Chile, y avanza un minuto entre un cambio y el siguiente.
 */

const T0 = new Date('2026-12-08T15:00:00.000Z');
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const NUBLE = ['/nac/r16/'];
const DE_LA_RESIDENCIA = ['/nac/r08/rf-041/'];
const DEL_BIOBIO = 'R08 · Dirección Regional del Biobío';
const RESIDENCIA = 'RF-041 · Residencia Familiar RF-041';
const RESIDENCIA_VECINA = 'RF-042 · Residencia Familiar RF-042';
const PRIMERA_PAGINA = leerParametrosDeListado({}, LISTADO_DE_MOVIMIENTOS);
const CODIGO = /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/;

type Persona = { id: string; nombre: string };
type Unidad = { id: string; codigo: string };
type Tarjeta = { id: string; identificador: string };
type Registro = { id: string; folio: string };
type Catalogos = { proveedorId: string; origenId: string; imputacionId: string; cuentaId: string };

let r08: Unidad;
let residencia: Unidad;
let residenciaVecina: Unidad;
let administracion: Persona;
let gestion: Persona;
let encargado: Persona;
let directora: Persona;
let vecina: Persona;
let encargadaDeNuble: Persona;
let centroDeLaResidencia: string;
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
  residenciaVecina = await crearResidencia('RF-042');
  gestion = await persona('Gestión nacional de prueba', 'gestion@ejemplo.cl');
  encargado = await persona('Encargado del Biobío', 'encargado@ejemplo.cl', r08);
  directora = await persona('Directora de la residencia', 'directora@ejemplo.cl', residencia);
  vecina = await persona(
    'Directora de la residencia vecina',
    'vecina@ejemplo.cl',
    residenciaVecina,
  );
  encargadaDeNuble = await persona('Encargada de Ñuble', 'nuble@ejemplo.cl', r16);
  centroDeLaResidencia = await crearCentro('CR-041', residencia);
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

/** Adelanta el reloj: los movimientos quedan en orden. */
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

/** Asigna, entrega, anula asignaciones y traspasa en el Biobío, como el «Encargado regional». */
function encargadoDelBiobio(): ContextoDeUsuario {
  return contexto(
    encargado,
    [
      'tarjetas.ver',
      'asignaciones.ver',
      'asignaciones.crear',
      'asignaciones.registrar_entrega',
      'asignaciones.anular',
      'asignaciones.traspasar',
    ],
    BIOBIO,
  );
}

/** Consulta las tarjetas, sus registros y sus documentos en todo el país. */
function consultaNacional(): ContextoDeUsuario {
  return contexto(gestion, ['tarjetas.ver', 'asignaciones.ver', 'documentos.descargar']);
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
    confirmarRecepcion: definirAccion(accionesDeAsignaciones.confirmarRecepcion),
    traspasar: definirAccion(accionesDeAsignaciones.registrarTraspaso),
    registrarTarjeta: definirAccion(accionesDeTarjetas.registrarTarjeta),
    bloquear: definirAccion(accionesDeTarjetas.bloquearTarjeta),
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

/** Un centro de responsabilidad de la unidad, creado por la administración (D.1). */
async function crearCentro(codigo: string, de: Unidad): Promise<string> {
  const { id } = datos(
    await accionesComo(contexto(administracion, ['admin.unidades'])).crearCentro({
      codigo,
      nombre: `Centro ${codigo}`,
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
 * Asigna las tarjetas al centro de la residencia RF-041, con la directora como responsable: la
 * residencia pasa a custodiarlas.
 */
async function asignarALaResidencia(tarjetas: readonly Tarjeta[]): Promise<Registro> {
  const { id, folio } = datos(
    await accionesComo(encargadoDelBiobio()).asignar({
      tarjetas: tarjetas.map(({ id: tarjetaId }) => ({ tarjetaId, beneficiario: '' })),
      centroId: centroDeLaResidencia,
      responsableId: directora.id,
      finalidadId: await valor('FINALIDAD_ASIGNACION', 'ALIMENTACION'),
      finalidadDetalle: '',
    }),
  );
  return { id, folio };
}

async function versionDeLaAsignacion(asignacion: Registro): Promise<number> {
  const { version } = await db.asignacion.findUniqueOrThrow({
    where: { id: asignacion.id },
    select: { version: true },
  });
  return version;
}

async function versionDeLaTarjeta(tarjeta: Tarjeta): Promise<number> {
  const { version } = await db.tarjeta.findUniqueOrThrow({
    where: { id: tarjeta.id },
    select: { version: true },
  });
  return version;
}

/** El encargado entrega las tarjetas de la asignación a la directora (RN-30). */
async function entregar(asignacion: Registro): Promise<void> {
  datos(
    await accionesComo(encargadoDelBiobio()).registrarEntrega({
      asignacionId: asignacion.id,
      version: await versionDeLaAsignacion(asignacion),
      fechaEntrega: '2026-12-08',
      entregadoPorId: encargado.id,
    }),
  );
}

/** La directora confirma que recibió las tarjetas (RN-31). */
async function confirmarRecepcion(asignacion: Registro): Promise<void> {
  const directoraDeLaResidencia = contexto(
    directora,
    ['tarjetas.ver', 'asignaciones.ver', 'asignaciones.confirmar_recepcion'],
    DE_LA_RESIDENCIA,
  );
  datos(
    await accionesComo(directoraDeLaResidencia).confirmarRecepcion({
      asignacionId: asignacion.id,
      version: await versionDeLaAsignacion(asignacion),
    }),
  );
}

/** Anula la asignación con el motivo «Error en la asignación» (RN-33). */
async function anularLaAsignacion(asignacion: Registro): Promise<void> {
  datos(
    await accionesComo(encargadoDelBiobio()).anularAsignacion({
      asignacionId: asignacion.id,
      version: await versionDeLaAsignacion(asignacion),
      motivoId: await valor('MOTIVO_ANULACION_ASIGNACION', 'ERROR_EN_LA_ASIGNACION'),
      detalle: '',
    }),
  );
}

/** El encargado traspasa las tarjetas del Biobío a la unidad, donde las recibe `recibe` (RN-26). */
async function traspasar(
  tarjetas: readonly Tarjeta[],
  destino: Unidad,
  recibe: Persona,
  observacion = '',
): Promise<Registro> {
  const { id, folio } = datos(
    await accionesComo(encargadoDelBiobio()).traspasar({
      tarjetaIds: tarjetas.map(({ id: tarjetaId }) => tarjetaId),
      unidadDestinoId: destino.id,
      entregadoPorId: encargado.id,
      recibidoPorId: recibe.id,
      observacion,
    }),
  );
  return { id, folio };
}

async function bloquear(tarjeta: Tarjeta): Promise<void> {
  datos(
    await accionesComo(gestor()).bloquear({
      tarjetaId: tarjeta.id,
      version: await versionDeLaTarjeta(tarjeta),
      motivoId: await valor('MOTIVO_BLOQUEO', 'ROBO'),
      detalle: '',
      subestadoId: '',
    }),
  );
}

async function anularTarjeta(tarjeta: Tarjeta): Promise<void> {
  datos(
    await accionesComo(gestor()).anularTarjeta({
      tarjetaId: tarjeta.id,
      version: await versionDeLaTarjeta(tarjeta),
      motivoId: await valor('MOTIVO_ANULACION', 'ERROR_DE_REGISTRO'),
      detalle: '',
      subestadoId: '',
    }),
  );
}

/** El PDF que generó la plataforma para el registro (O.4), como lo ofrece la cadena. */
async function documentoDe(
  registro: { asignacionId: string } | { traspasoId: string },
  plantilla: 'COMPROBANTE_ASIGNACION' | 'ACTA_ENTREGA' | 'COMPROBANTE_TRASPASO',
) {
  const documento = await db.documento.findFirstOrThrow({
    where: { ...registro, plantilla },
    select: { id: true, codigoVerificacion: true },
  });
  expect(documento.codigoVerificacion).toMatch(CODIGO);
  return { emitido: true, id: documento.id, codigo: documento.codigoVerificacion };
}

async function titulosDeLaCadena(tarjeta: Tarjeta): Promise<string[] | undefined> {
  const cadena = await cadenaDeCustodia(consultaNacional(), tarjeta.id, PRIMERA_PAGINA);
  return cadena?.eslabones.map(({ titulo }) => titulo);
}

describe('D.6 cadena de custodia', () => {
  test('D.6 RN-34 A.2 la cadena muestra cada eslabón, de quién a quién, cuándo y con qué comprobante, sin vacíos', async () => {
    const tarjeta = await registrar('GC-0001');
    avanzar(1);
    const asignacion = await asignarALaResidencia([tarjeta]);
    avanzar(2);
    await entregar(asignacion);
    avanzar(3);
    await confirmarRecepcion(asignacion);
    avanzar(4);
    await anularLaAsignacion(asignacion);
    avanzar(5);
    const traspaso = await traspasar(
      [tarjeta],
      residenciaVecina,
      vecina,
      'Refuerzo para la residencia vecina.',
    );

    const deLaAsignacion = `/asignaciones/${asignacion.id}`;
    expect(await cadenaDeCustodia(consultaNacional(), tarjeta.id, PRIMERA_PAGINA)).toEqual({
      total: 5,
      vacios: [],
      eslabones: [
        {
          id: expect.any(String),
          posicion: 1,
          titulo: 'Registro',
          fecha: T0,
          desde: { tipo: 'PROVEEDOR', proveedor: 'SurCard · 76.123.456-0' },
          hacia: { tipo: 'UNIDAD', unidad: DEL_BIOBIO, persona: null },
          detalles: [],
          comprobante: {
            titulo: 'Orden de compra 4512-118-SE26',
            folio: null,
            enlace: null,
            documento: null,
          },
          registradoPor: 'Gestión nacional de prueba',
        },
        {
          id: expect.any(String),
          posicion: 2,
          titulo: 'Asignación',
          fecha: minuto(1),
          desde: { tipo: 'UNIDAD', unidad: DEL_BIOBIO, persona: null },
          hacia: { tipo: 'UNIDAD', unidad: RESIDENCIA, persona: null },
          detalles: [{ etiqueta: 'Responsable', valor: 'Directora de la residencia' }],
          comprobante: {
            titulo: 'Comprobante de asignación',
            folio: 'ASG-2026-000001',
            enlace: deLaAsignacion,
            documento: await documentoDe({ asignacionId: asignacion.id }, 'COMPROBANTE_ASIGNACION'),
          },
          registradoPor: 'Encargado del Biobío',
        },
        {
          id: expect.any(String),
          posicion: 3,
          titulo: 'Entrega',
          fecha: minuto(2),
          desde: { tipo: 'UNIDAD', unidad: RESIDENCIA, persona: null },
          hacia: { tipo: 'UNIDAD', unidad: RESIDENCIA, persona: 'Directora de la residencia' },
          detalles: [
            { etiqueta: 'Fecha de entrega', valor: '08-12-2026' },
            { etiqueta: 'Entregó', valor: 'Encargado del Biobío' },
            { etiqueta: 'Recibió', valor: 'Directora de la residencia' },
            { etiqueta: 'Recepción', valor: `Confirmada el ${formatearFechaHora(minuto(3))}` },
          ],
          comprobante: {
            titulo: 'Acta de entrega',
            folio: 'ASG-2026-000001',
            enlace: deLaAsignacion,
            documento: await documentoDe({ asignacionId: asignacion.id }, 'ACTA_ENTREGA'),
          },
          registradoPor: 'Encargado del Biobío',
        },
        {
          id: expect.any(String),
          posicion: 4,
          titulo: 'Anulación de la asignación',
          fecha: minuto(4),
          desde: { tipo: 'UNIDAD', unidad: RESIDENCIA, persona: 'Directora de la residencia' },
          hacia: { tipo: 'UNIDAD', unidad: DEL_BIOBIO, persona: null },
          detalles: [{ etiqueta: 'Motivo', valor: 'Error en la asignación' }],
          comprobante: {
            titulo: 'Anulación de la asignación',
            folio: 'ASG-2026-000001',
            enlace: deLaAsignacion,
            documento: null,
          },
          registradoPor: 'Encargado del Biobío',
        },
        {
          id: expect.any(String),
          posicion: 5,
          titulo: 'Traspaso de custodia',
          fecha: minuto(5),
          desde: { tipo: 'UNIDAD', unidad: DEL_BIOBIO, persona: null },
          hacia: { tipo: 'UNIDAD', unidad: RESIDENCIA_VECINA, persona: null },
          detalles: [
            { etiqueta: 'Entregó', valor: 'Encargado del Biobío' },
            { etiqueta: 'Recibió', valor: 'Directora de la residencia vecina' },
            { etiqueta: 'Observación', valor: 'Refuerzo para la residencia vecina.' },
          ],
          comprobante: {
            titulo: 'Comprobante de traspaso de custodia',
            folio: 'TRA-2026-000001',
            enlace: `/asignaciones/traspasos/${traspaso.id}`,
            documento: await documentoDe({ traspasoId: traspaso.id }, 'COMPROBANTE_TRASPASO'),
          },
          registradoPor: 'Encargado del Biobío',
        },
      ],
    });

    // Paginada en el servidor: la página trae sus eslabones, y los vacíos son los de toda la cadena.
    const segunda = await cadenaDeCustodia(consultaNacional(), tarjeta.id, {
      ...PRIMERA_PAGINA,
      pagina: 2,
      tamano: 2,
    });
    expect(segunda?.total).toBe(5);
    expect(segunda?.vacios).toEqual([]);
    expect(segunda?.eslabones.map(({ posicion, titulo }) => [posicion, titulo])).toEqual([
      [3, 'Entrega'],
      [4, 'Anulación de la asignación'],
    ]);
  });

  test('D.6 RN-31 una entrega sin confirmar queda pendiente, y sin confirmar si la tarjeta ya salió de la persona', async () => {
    const tarjeta = await registrar('GC-0001');
    avanzar(1);
    const asignacion = await asignarALaResidencia([tarjeta]);
    avanzar(2);
    await entregar(asignacion);

    const recepcion = async () =>
      (
        await cadenaDeCustodia(consultaNacional(), tarjeta.id, PRIMERA_PAGINA)
      )?.eslabones[2]?.detalles.find(({ etiqueta }) => etiqueta === 'Recepción')?.valor;
    expect(await recepcion()).toBe('Pendiente de confirmar');
    avanzar(3);
    await anularLaAsignacion(asignacion);
    expect(await recepcion()).toBe('No se confirmó');
  });

  test('D.6 RN-34 una tarjeta anulada en manos de su responsable deja el eslabón de su anulación', async () => {
    const tarjeta = await registrar('GC-0001');
    avanzar(1);
    const asignacion = await asignarALaResidencia([tarjeta]);
    avanzar(2);
    await entregar(asignacion);
    avanzar(3);
    await bloquear(tarjeta);
    avanzar(4);
    await anularTarjeta(tarjeta);

    // El movimiento de la anulación dice de qué unidad y de qué persona sale la tarjeta; el del
    // bloqueo, que no la mueve, no nombra unidades ni personas.
    const [bloqueo, anulacion] = await db.movimientoTarjeta.findMany({
      where: { tarjetaId: tarjeta.id, tipo: 'CAMBIO_ESTADO' },
      orderBy: { fecha: 'asc' },
    });
    expect(bloqueo).toMatchObject({
      estadoNuevo: 'BLOQUEADA',
      unidadOrigenId: null,
      responsableOrigenId: null,
    });
    expect(anulacion).toMatchObject({
      estadoNuevo: 'ANULADA',
      unidadOrigenId: residencia.id,
      responsableOrigenId: directora.id,
      unidadDestinoId: null,
      responsableDestinoId: null,
    });

    const cadena = await cadenaDeCustodia(consultaNacional(), tarjeta.id, PRIMERA_PAGINA);
    expect(cadena?.vacios).toEqual([]);
    expect(cadena?.eslabones.map(({ titulo }) => titulo)).toEqual([
      'Registro',
      'Asignación',
      'Entrega',
      'Anulación de la tarjeta',
    ]);
    expect(cadena?.eslabones[2]?.detalles).toContainEqual({
      etiqueta: 'Recepción',
      valor: 'No se confirmó',
    });
    expect(cadena?.eslabones[3]).toEqual({
      id: anulacion?.id,
      posicion: 4,
      titulo: 'Anulación de la tarjeta',
      fecha: minuto(4),
      desde: { tipo: 'UNIDAD', unidad: RESIDENCIA, persona: 'Directora de la residencia' },
      hacia: { tipo: 'UNIDAD', unidad: RESIDENCIA, persona: null },
      detalles: [{ etiqueta: 'Motivo', valor: 'Error de registro' }],
      comprobante: {
        titulo: 'Historial de la tarjeta',
        folio: null,
        enlace: `/tarjetas/${tarjeta.id}/historial`,
        documento: null,
      },
      registradoPor: 'Gestión nacional de prueba',
    });

    // A.2 La trazabilidad lo dice en el paso de la anulación.
    const linea = await lineaDeTrazabilidad(consultaNacional(), tarjeta.id, PRIMERA_PAGINA);
    expect(linea?.pasos.at(-1)?.descripcion).toContain(
      'Deja de estar a cargo de Directora de la residencia.',
    );
  });

  test('D.6 RN-34 la base acepta unidades y personas en un cambio de estado solo cuando anula una tarjeta a cargo de una persona', async () => {
    const tarjeta = await registrar('GC-0001');
    const dueno = clienteDueno();
    const crear = (data: Record<string, unknown>) =>
      dueno.movimientoTarjeta.create({
        data: {
          tarjetaId: tarjeta.id,
          tipo: 'CAMBIO_ESTADO',
          estadoAnterior: 'BLOQUEADA',
          estadoNuevo: 'ANULADA',
          fecha: T0,
          ...data,
        },
      });

    await expect(
      crear({
        estadoNuevo: 'DISPONIBLE',
        unidadOrigenId: r08.id,
        responsableOrigenId: directora.id,
      }),
    ).rejects.toThrow(/movimiento_tarjeta_cambio_de_estado/);
    await expect(crear({ responsableOrigenId: directora.id })).rejects.toThrow(
      /movimiento_tarjeta_cambio_de_estado/,
    );
    await expect(crear({ unidadOrigenId: r08.id })).rejects.toThrow(
      /movimiento_tarjeta_cambio_de_estado/,
    );
    await expect(
      crear({
        unidadOrigenId: r08.id,
        responsableOrigenId: directora.id,
        unidadDestinoId: residencia.id,
      }),
    ).rejects.toThrow(/movimiento_tarjeta_cambio_de_estado/);
    await expect(
      crear({ unidadOrigenId: r08.id, responsableOrigenId: directora.id, fecha: minuto(1) }),
    ).resolves.toMatchObject({ responsableOrigenId: directora.id });

    // La cadena lo muestra como vacío: la tarjeta no estaba a cargo de la directora.
    expect(
      (await cadenaDeCustodia(consultaNacional(), tarjeta.id, PRIMERA_PAGINA))?.vacios,
    ).toEqual([
      { posicion: 2, descripcion: 'Sale de una persona que no tenía la tarjeta a su cargo.' },
    ]);
  });

  test('D.6 RN-34 una tarjeta sin su registro tiene la cadena vacía, y eso es un vacío', async () => {
    const registrada = await registrar('GC-0001');
    const datosDelRegistro = await db.tarjeta.findUniqueOrThrow({
      where: { id: registrada.id },
      select: {
        proveedorId: true,
        origenId: true,
        montoInicial: true,
        imputacionId: true,
        cuentaContableId: true,
        fechaAdquisicion: true,
        fechaVencimiento: true,
        unidadCustodiaId: true,
      },
    });
    // Escrita directo en la base, sin el movimiento «Registro» que deja la plataforma.
    const { id } = await clienteDueno().tarjeta.create({
      data: { ...datosDelRegistro, identificador: 'GC-0002', estado: 'DISPONIBLE' },
      select: { id: true },
    });

    expect(await cadenaDeCustodia(consultaNacional(), id, PRIMERA_PAGINA)).toEqual({
      total: 0,
      vacios: [{ posicion: 0, descripcion: 'La tarjeta no tiene registro.' }],
      eslabones: [],
    });
  });

  test('D.6 RN-34 si falta el eslabón de la entrega de una asignación anulada, la cadena lo muestra como vacío', async () => {
    const tarjeta = await registrar('GC-0001');
    avanzar(1);
    const asignacion = await asignarALaResidencia([tarjeta]);
    // La asignación figura entregada a la directora, pero la tarjeta no tiene su movimiento «Entrega».
    await clienteDueno().asignacion.update({
      where: { id: asignacion.id },
      data: {
        estado: 'ENTREGADA',
        fechaEntrega: new Date('2026-12-08T00:00:00.000Z'),
        entregadoPorId: encargado.id,
        recibidoPorId: directora.id,
        fechaLimiteRendicion: new Date('2027-01-07T00:00:00.000Z'),
      },
    });
    avanzar(2);
    await anularLaAsignacion(asignacion);

    const cadena = await cadenaDeCustodia(consultaNacional(), tarjeta.id, PRIMERA_PAGINA);
    expect(cadena?.eslabones.map(({ titulo }) => titulo)).toEqual([
      'Registro',
      'Asignación',
      'Anulación de la asignación',
    ]);
    expect(cadena?.eslabones[2]?.desde).toEqual({
      tipo: 'UNIDAD',
      unidad: RESIDENCIA,
      persona: 'Directora de la residencia',
    });
    expect(cadena?.vacios).toEqual([
      { posicion: 3, descripcion: 'Sale de una persona que no tenía la tarjeta a su cargo.' },
    ]);
  });

  test(
    'D.6 RN-34 recorre todas las tarjetas y confirma que ninguna cadena tiene vacíos',
    { timeout: 60_000 },
    async () => {
      // Cada camino de la custodia, con el reloj avanzando entre un cambio y el siguiente.
      let minutos = 0;
      const luego = () => avanzar(++minutos);
      const soloRegistrada = await registrar('GC-0101');
      const traspasada = await registrar('GC-0102');
      const asignada = await registrar('GC-0103');
      const recibidaUna = await registrar('GC-0104');
      const recibidaOtra = await registrar('GC-0105');
      const reasignada = await registrar('GC-0106');
      const anuladaSinEntregar = await registrar('GC-0107');
      const anuladaEnManos = await registrar('GC-0108');
      const vencida = await registrar('GC-0109', { fechaVencimiento: '2026-12-08' });
      const deLaResidencia = await registrar('GC-0110');

      luego();
      await traspasar([traspasada], residenciaVecina, vecina);
      luego();
      await asignarALaResidencia([asignada]);
      luego();
      const dos = await asignarALaResidencia([recibidaUna, recibidaOtra]);
      luego();
      await entregar(dos);
      luego();
      await confirmarRecepcion(dos);
      luego();
      const primera = await asignarALaResidencia([reasignada]);
      luego();
      await anularLaAsignacion(primera);
      luego();
      const segunda = await asignarALaResidencia([reasignada]);
      luego();
      await entregar(segunda);
      luego();
      await asignarALaResidencia([anuladaSinEntregar]);
      luego();
      await bloquear(anuladaSinEntregar);
      luego();
      await anularTarjeta(anuladaSinEntregar);
      luego();
      const enManos = await asignarALaResidencia([anuladaEnManos]);
      luego();
      await entregar(enManos);
      luego();
      await bloquear(anuladaEnManos);
      luego();
      await anularTarjeta(anuladaEnManos);
      // Traspasada a la residencia, que la asigna a su propio centro y la entrega.
      luego();
      await traspasar([deLaResidencia], residencia, directora);
      luego();
      const enLaResidencia = await asignarALaResidencia([deLaResidencia]);
      luego();
      await entregar(enLaResidencia);
      // Vence antes de entregarse: al día siguiente la tarea diaria la vence y se anula la
      // asignación, que la devuelve al Biobío, Vencida.
      luego();
      const porVencer = await asignarALaResidencia([vencida]);
      vi.setSystemTime(new Date('2026-12-09T15:00:00.000Z'));
      await db.$transaction((tx) => vencerTarjetas(tx, new Date()));
      vi.setSystemTime(new Date('2026-12-09T15:01:00.000Z'));
      await anularLaAsignacion(porVencer);

      const tarjetas = await db.tarjeta.findMany({
        select: { id: true, identificador: true },
        orderBy: { identificador: 'asc' },
      });
      expect(tarjetas).toHaveLength(10);
      const conVacios: { identificador: string; vacios: unknown }[] = [];
      for (const tarjeta of tarjetas) {
        const cadena = await cadenaDeCustodia(consultaNacional(), tarjeta.id, PRIMERA_PAGINA);
        if (!cadena || cadena.vacios.length > 0) {
          conVacios.push({ identificador: tarjeta.identificador, vacios: cadena?.vacios });
        }
      }
      expect(conVacios).toEqual([]);

      // Cada camino dejó sus eslabones.
      expect(await titulosDeLaCadena(soloRegistrada)).toEqual(['Registro']);
      expect(await titulosDeLaCadena(traspasada)).toEqual(['Registro', 'Traspaso de custodia']);
      expect(await titulosDeLaCadena(asignada)).toEqual(['Registro', 'Asignación']);
      expect(await titulosDeLaCadena(recibidaOtra)).toEqual(['Registro', 'Asignación', 'Entrega']);
      expect(await titulosDeLaCadena(reasignada)).toEqual([
        'Registro',
        'Asignación',
        'Anulación de la asignación',
        'Asignación',
        'Entrega',
      ]);
      expect(await titulosDeLaCadena(anuladaSinEntregar)).toEqual(['Registro', 'Asignación']);
      expect(await titulosDeLaCadena(anuladaEnManos)).toEqual([
        'Registro',
        'Asignación',
        'Entrega',
        'Anulación de la tarjeta',
      ]);
      expect(await titulosDeLaCadena(vencida)).toEqual([
        'Registro',
        'Asignación',
        'Anulación de la asignación',
      ]);
      expect(await titulosDeLaCadena(deLaResidencia)).toEqual([
        'Registro',
        'Traspaso de custodia',
        'Asignación',
        'Entrega',
      ]);
    },
  );
});

describe('D.6 quién ve la cadena', () => {
  /** Registrada en el Biobío, asignada y entregada en la residencia, de vuelta y traspasada a RF-042. */
  async function tarjetaQueRecorrioLaRegion() {
    const tarjeta = await registrar('GC-0001');
    avanzar(1);
    const asignacion = await asignarALaResidencia([tarjeta]);
    avanzar(2);
    await entregar(asignacion);
    avanzar(3);
    await anularLaAsignacion(asignacion);
    avanzar(4);
    const traspaso = await traspasar([tarjeta], residenciaVecina, vecina);
    return { tarjeta, asignacion, traspaso };
  }

  test('D.6 sin el permiso para ver tarjetas, la cadena no existe para el usuario', async () => {
    const { tarjeta } = await tarjetaQueRecorrioLaRegion();
    const sinPermiso = contexto(gestion, ['asignaciones.ver', 'documentos.descargar']);
    expect(await cadenaDeCustodia(sinPermiso, tarjeta.id, PRIMERA_PAGINA)).toBeNull();
  });

  test('D.6 fuera de alcance, la cadena no existe para el usuario, ni con un identificador inválido', async () => {
    const { tarjeta } = await tarjetaQueRecorrioLaRegion();
    const deNuble = contexto(
      encargadaDeNuble,
      ['tarjetas.ver', 'asignaciones.ver', 'documentos.descargar'],
      NUBLE,
    );
    expect(await cadenaDeCustodia(deNuble, tarjeta.id, PRIMERA_PAGINA)).toBeNull();
    expect(await cadenaDeCustodia(consultaNacional(), 'no-es-un-id', PRIMERA_PAGINA)).toBeNull();
  });

  test('D.6 la unidad que custodió antes la tarjeta ve su cadena completa, con enlaces y documentos solo de los registros de su alcance', async () => {
    const { tarjeta, asignacion, traspaso } = await tarjetaQueRecorrioLaRegion();
    const deLaResidencia = (permisos: readonly ClaveDePermiso[]) =>
      cadenaDeCustodia(contexto(directora, permisos, DE_LA_RESIDENCIA), tarjeta.id, PRIMERA_PAGINA);

    const conTodo = await deLaResidencia([
      'tarjetas.ver',
      'asignaciones.ver',
      'documentos.descargar',
    ]);
    expect(conTodo?.total).toBe(5);
    expect(conTodo?.vacios).toEqual([]);
    const comprobantes = conTodo?.eslabones.map(({ comprobante }) => comprobante);
    // La asignación llegó a la residencia: se enlaza y ofrece sus documentos.
    expect(comprobantes?.[1]).toEqual({
      titulo: 'Comprobante de asignación',
      folio: asignacion.folio,
      enlace: `/asignaciones/${asignacion.id}`,
      documento: await documentoDe({ asignacionId: asignacion.id }, 'COMPROBANTE_ASIGNACION'),
    });
    // El traspaso fue del Biobío a RF-042: se nombra su folio, sin enlace ni documento.
    expect(comprobantes?.[4]).toEqual({
      titulo: 'Comprobante de traspaso de custodia',
      folio: traspaso.folio,
      enlace: null,
      documento: null,
    });

    // Sin `documentos.descargar`, ningún eslabón ofrece el PDF; sin `asignaciones.ver`, tampoco el
    // enlace al registro.
    const sinDescargar = await deLaResidencia(['tarjetas.ver', 'asignaciones.ver']);
    expect(sinDescargar?.eslabones.map(({ comprobante }) => comprobante.documento)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(sinDescargar?.eslabones[1]?.comprobante.enlace).toBe(`/asignaciones/${asignacion.id}`);
    const soloTarjetas = await deLaResidencia(['tarjetas.ver']);
    expect(soloTarjetas?.eslabones.map(({ comprobante }) => comprobante.enlace)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(soloTarjetas?.eslabones.map(({ comprobante }) => comprobante.folio)).toEqual([
      null,
      asignacion.folio,
      asignacion.folio,
      asignacion.folio,
      traspaso.folio,
    ]);
  });
});
