import { readSheet } from 'read-excel-file/node';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { EventoAcceso, MetodoAcceso, ResultadoEvento } from '@/generated/prisma/client';
import {
  ACCIONES_DE_LA_BITACORA,
  EVENTOS_DE_ACCESO,
  METODOS_DE_ACCESO,
  MODULOS_DE_LA_BITACORA,
  RESULTADOS_DEL_EVENTO,
} from '@/lib/auditoria';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ClienteDeTransaccion,
  type ContextoDeUsuario,
  type EventoDeBitacora,
} from '@/server/acciones/cliente';
import { accionesDeAuditoria } from '@/server/acciones/definiciones/auditoria';
import { accionesDeCatalogosDeAdquisicion } from '@/server/acciones/definiciones/catalogos-de-adquisicion';
import { accionesDeConfiguracion } from '@/server/acciones/definiciones/configuracion';
import { accionesDeReportes } from '@/server/acciones/definiciones/reportes';
import { accionesDeRoles } from '@/server/acciones/definiciones/roles';
import { accionesDeTarjetas } from '@/server/acciones/definiciones/tarjetas';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { accionesDeUsuarios } from '@/server/acciones/definiciones/usuarios';
import { bitacoraDeLaAplicacion, registrarEnBitacora } from '@/server/auditoria/bitacora';
import { verificarCadena } from '@/server/auditoria/cadena';
import { registrarAcceso } from '@/server/auditoria/registro-de-accesos';
import {
  historialDeCentro,
  historialDeRol,
  historialDeUnidad,
  historialDeUsuario,
  LISTADO_DE_ACCESOS,
  LISTADO_DE_LA_BITACORA,
  LISTADO_DEL_HISTORIAL,
  listarAccesos,
  listarEventos,
  obtenerEvento,
  ultimaVerificacionDeLaCadena,
} from '@/server/consultas/auditoria';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import { COLUMNAS_DE_ACCESOS, COLUMNAS_DE_LA_BITACORA } from '@/server/exportaciones/columnas';
import { armarExcel } from '@/server/exportaciones/excel';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import {
  exportarBitacora,
  MAXIMO_DE_FILAS_EXPORTADAS,
  motivoParaNoExportar,
} from '@/server/servicios/exportaciones';
import { crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';
import { ejecutarTarea } from '@/server/trabajos/ejecutar';
import { verificacionDeLaCadena } from '@/server/trabajos/verificar-cadena';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Consultas, historial y exportación de la auditoría (T1.6: B.3, B.4, J.13). Los eventos de los
 * filtros se escriben con fechas fijas alrededor de la medianoche de Chile (UTC−3 en diciembre). La
 * hora de la plataforma se fija en T0: 10:00 del 2 de diciembre en Chile.
 */

const T0 = new Date('2026-12-02T13:00:00.000Z');
const CLAVE = 'clave-de-prueba-larga';
const IP = '203.0.113.7';
const NAVEGADOR = 'Navegador de prueba';
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ROL = 'Administrador de plataforma';
const TODO_EL_PAIS = ['/nac/'];
const BIOBIO = ['/nac/r08/'];
const PERMISOS_DE_ADMINISTRACION: readonly ClaveDePermiso[] = [
  'admin.unidades',
  'admin.usuarios',
  'admin.roles',
];
const PERMISOS_DE_AUDITORIA: readonly ClaveDePermiso[] = [
  'auditoria.ver_bitacora',
  'auditoria.ver_accesos',
  'auditoria.exportar',
];

type Persona = { id: string; nombre: string; correo: string };

let administracion: Persona;
let ana: Persona;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await crearRolesDeSistema(tx);
  });
  administracion = await crearPersona('Administración de prueba', 'administracion@ejemplo.cl');
  ana = await crearPersona('Ana Pérez Soto', 'ana.perez@ejemplo.cl', 'R08');
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

function unidad(codigo: string) {
  return db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo } });
}

async function crearPersona(nombre: string, correo: string, codigo = 'NAC'): Promise<Persona> {
  const { id: unidadPrincipalId } = await unidad(codigo);
  const { id } = await crearUsuarioDePrueba({ nombre, correo, clave: CLAVE, unidadPrincipalId });
  return { id, nombre, correo };
}

/** Contexto de `persona` con cada permiso en su alcance: todo el país, si no se indica otro. */
function contexto(
  persona: Persona,
  permisos: readonly ClaveDePermiso[],
  alcances: Partial<Record<ClaveDePermiso, string[]>> = {},
): ContextoDeUsuario {
  return {
    id: persona.id,
    nombre: persona.nombre,
    rol: ROL,
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, alcances[permiso] ?? TODO_EL_PAIS])),
  };
}

/** `definirAccion` con la sesión de `usuario` y la bitácora real de la aplicación. */
function clienteComo(usuario: ContextoDeUsuario) {
  return crearClienteDeAcciones({
    obtenerSesion: () => Promise.resolve(usuario),
    obtenerOrigen: () => Promise.resolve({ ip: IP, agenteUsuario: NAVEGADOR }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

function bitacora(parametros: ParametrosDeBusqueda) {
  return leerParametrosDeListado(parametros, LISTADO_DE_LA_BITACORA);
}

function accesos(parametros: ParametrosDeBusqueda) {
  return leerParametrosDeListado(parametros, LISTADO_DE_ACCESOS);
}

const HISTORIAL = leerParametrosDeListado({}, LISTADO_DEL_HISTORIAL);

function evento(
  fecha: string,
  persona: Persona | null,
  cambios: Partial<EventoDeBitacora> = {},
): EventoDeBitacora {
  return {
    fecha: new Date(fecha),
    usuario: persona && { id: persona.id, nombre: persona.nombre, rol: ROL },
    modulo: 'unidades',
    accion: 'EDITAR',
    descripcion: 'Editó la unidad «Residencia Familiar Los Aromos» (RF-10)',
    entidadTipo: 'UnidadOrganizacional',
    entidadId: 'unidad-10',
    entidadFolio: 'RF-10',
    datosAntes: { nombre: 'Residencia Familiar Los Aromos' },
    datosDespues: { nombre: 'Residencia Familiar Los Aromos Norte' },
    resultado: 'OK',
    ip: IP,
    agenteUsuario: NAVEGADOR,
    ...cambios,
  };
}

/**
 * Cuatro eventos alrededor de dos medianoches de Chile: el 30 de noviembre a las 23:59:59,999, el
 * 1 de diciembre a las 00:00 y a las 23:59:59,999, y el 2 de diciembre a las 00:00.
 */
async function escribirEventosDePrueba() {
  await db.$transaction((tx) =>
    registrarEnBitacora(tx, [
      evento('2026-12-01T02:59:59.999Z', ana, { accion: 'CREAR', datosAntes: undefined }),
      evento('2026-12-01T03:00:00.000Z', ana),
      evento('2026-12-02T02:59:59.999Z', administracion, {
        modulo: 'usuarios',
        accion: 'BLOQUEAR',
        descripcion: 'Intentó bloquear la cuenta de Ana Pérez Soto',
        entidadTipo: 'Usuario',
        entidadId: ana.id,
        entidadFolio: ana.correo,
        datosAntes: undefined,
        datosDespues: undefined,
        resultado: 'DENEGADO',
      }),
      evento('2026-12-02T03:00:00.000Z', null, {
        modulo: 'usuarios',
        accion: 'CERRAR_SESIONES',
        descripcion: '=HYPERLINK("https://ejemplo.cl") con un\u0007control',
        entidadTipo: undefined,
        entidadId: undefined,
        entidadFolio: undefined,
        datosAntes: undefined,
        datosDespues: undefined,
        resultado: 'ERROR',
        ip: null,
        agenteUsuario: null,
      }),
    ]),
  );
  return db.eventoAuditoria.findMany({ orderBy: { id: 'asc' }, select: { id: true, hash: true } });
}

describe('B.4 J.13 consulta de la bitácora', () => {
  test('B.4 la bitácora filtra por usuario, módulo, acción, registro, resultado y días de Chile, y «hasta» incluye el día completo', async () => {
    const [primero, segundo, tercero, cuarto] = (await escribirEventosDePrueba()).map(({ id }) =>
      id.toString(),
    );
    const auditor = contexto(administracion, ['auditoria.ver_bitacora']);
    const ids = async (parametros: ParametrosDeBusqueda) =>
      (await listarEventos(auditor, bitacora(parametros))).filas.map(({ id }) => id);

    // Lo más reciente primero.
    expect(await ids({})).toEqual([cuarto, tercero, segundo, primero]);
    expect(await ids({ dir: 'asc' })).toEqual([primero, segundo, tercero, cuarto]);
    // Días en hora de Chile: el 1 de diciembre va de las 03:00 UTC del 1 a las 03:00 UTC del 2.
    expect(await ids({ desde: '2026-12-01', hasta: '2026-12-01' })).toEqual([tercero, segundo]);
    expect(await ids({ desde: '2026-12-02' })).toEqual([cuarto]);
    expect(await ids({ hasta: '2026-11-30' })).toEqual([primero]);
    // Un día inválido no filtra.
    expect(await ids({ desde: '2026-02-30' })).toHaveLength(4);
    // Usuario por nombre o correo, sin distinguir mayúsculas.
    expect(await ids({ q: 'ana pérez' })).toEqual([segundo, primero]);
    expect(await ids({ q: 'ANA.PEREZ@' })).toEqual([segundo, primero]);
    expect(await ids({ modulo: 'unidades' })).toEqual([segundo, primero]);
    expect(await ids({ accion: 'BLOQUEAR' })).toEqual([tercero]);
    expect(await ids({ resultado: 'DENEGADO' })).toEqual([tercero]);
    expect(await ids({ resultado: 'ERROR', modulo: 'usuarios' })).toEqual([cuarto]);
    // Registro por su código, o por su identificador exacto.
    expect(await ids({ registro: 'rf-10' })).toEqual([segundo, primero]);
    expect(await ids({ registro: ana.id })).toEqual([tercero]);
    // Un valor fuera de la lista cerrada se ignora.
    expect(await ids({ modulo: 'tarjetas; DROP TABLE' })).toHaveLength(4);

    const { filas, total } = await listarEventos(auditor, bitacora({ accion: 'BLOQUEAR' }));
    expect(total).toBe(1);
    expect(filas[0]).toEqual({
      id: tercero,
      fecha: new Date('2026-12-02T02:59:59.999Z'),
      usuario: { id: administracion.id, nombre: administracion.nombre, rol: ROL },
      modulo: 'usuarios',
      accion: 'BLOQUEAR',
      registro: { tipo: 'Usuario', id: ana.id, folio: ana.correo },
      descripcion: 'Intentó bloquear la cuenta de Ana Pérez Soto',
      resultado: 'DENEGADO',
      ip: IP,
    });
  });

  test('B.4 sin auditoria.ver_bitacora no se lee ningún evento, y un permiso regional igual ve todo el país', async () => {
    await escribirEventosDePrueba();
    const sinPermiso = contexto(administracion, PERMISOS_DE_ADMINISTRACION);

    expect(await listarEventos(sinPermiso, bitacora({}))).toEqual({ filas: [], total: 0 });
    const primero = await db.eventoAuditoria.findFirstOrThrow({ orderBy: { id: 'asc' } });
    expect(await obtenerEvento(sinPermiso, primero.id.toString())).toBeNull();

    // La bitácora no se filtra por unidad (docs/03, «Reglas de alcance»).
    const regional = contexto(ana, ['auditoria.ver_bitacora'], {
      'auditoria.ver_bitacora': BIOBIO,
    });
    expect((await listarEventos(regional, bitacora({}))).total).toBe(4);
  });

  test('B.4 J.13 el detalle de un evento trae sus valores anteriores y nuevos y su huella, y un número inválido no existe', async () => {
    const [primero, segundo] = await escribirEventosDePrueba();
    const auditor = contexto(administracion, ['auditoria.ver_bitacora']);

    expect(await obtenerEvento(auditor, String(segundo?.id))).toMatchObject({
      id: String(segundo?.id),
      modulo: 'unidades',
      accion: 'EDITAR',
      usuario: { nombre: ana.nombre, rol: ROL },
      datosAntes: { nombre: 'Residencia Familiar Los Aromos' },
      datosDespues: { nombre: 'Residencia Familiar Los Aromos Norte' },
      agenteUsuario: NAVEGADOR,
      hash: segundo?.hash,
      hashAnterior: primero?.hash,
    });
    for (const invalido of ['0', '-1', 'abc', '1e3', ' 1', '12345678901234567890', '999999']) {
      expect(await obtenerEvento(auditor, invalido), invalido).toBeNull();
    }
  });

  test('J.13 la pantalla de la bitácora muestra el resultado de la última verificación de la cadena', async () => {
    const auditor = contexto(administracion, ['auditoria.ver_bitacora']);
    expect(await ultimaVerificacionDeLaCadena(auditor)).toBeNull();

    await escribirEventosDePrueba();
    await ejecutarTarea(verificacionDeLaCadena, new Date('2026-12-03T04:30:00Z'), db);

    expect(await ultimaVerificacionDeLaCadena(auditor)).toEqual({
      fecha: expect.any(Date),
      resultado: {
        eventos: 4,
        integra: true,
        motivo: null,
        primerEventoAlterado: null,
        huellaFinal: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
    });
    expect(
      await ultimaVerificacionDeLaCadena(contexto(administracion, PERMISOS_DE_ADMINISTRACION)),
    ).toBeNull();
  });
});

/** Tres accesos: un ingreso de Ana, un intento con un correo sin cuenta y un bloqueo de Ana. */
async function escribirAccesosDePrueba() {
  await registrarAcceso(db, {
    evento: 'INGRESO_OK',
    usuarioId: ana.id,
    metodo: 'CLAVE',
    ip: IP,
    agenteUsuario: CHROME,
    fecha: new Date('2026-12-01T12:00:00.000Z'),
  });
  await registrarAcceso(db, {
    evento: 'INGRESO_FALLIDO',
    correoIntentado: 'nadie@ejemplo.cl',
    metodo: 'CLAVE',
    ip: IP,
    agenteUsuario: CHROME,
    detalle: { motivo: 'CREDENCIALES' },
    fecha: new Date('2026-12-02T02:59:59.999Z'),
  });
  await registrarAcceso(db, {
    evento: 'BLOQUEO_AUTOMATICO',
    usuarioId: ana.id,
    ip: IP,
    detalle: { minutos: 15 },
    fecha: new Date('2026-12-02T03:00:00.000Z'),
  });
}

describe('B.3 consulta del registro de accesos', () => {
  test('B.3 el registro de accesos filtra por usuario, correo intentado, evento y días de Chile', async () => {
    await escribirAccesosDePrueba();
    const auditor = contexto(administracion, ['auditoria.ver_accesos']);
    const eventos = async (parametros: ParametrosDeBusqueda) =>
      (await listarAccesos(auditor, accesos(parametros))).filas.map(({ evento: tipo }) => tipo);

    expect(await eventos({})).toEqual(['BLOQUEO_AUTOMATICO', 'INGRESO_FALLIDO', 'INGRESO_OK']);
    expect(await eventos({ q: 'ANA' })).toEqual(['BLOQUEO_AUTOMATICO', 'INGRESO_OK']);
    expect(await eventos({ evento: 'INGRESO_OK' })).toEqual(['INGRESO_OK']);
    expect(await eventos({ desde: '2026-12-02' })).toEqual(['BLOQUEO_AUTOMATICO']);
    expect(await eventos({ hasta: '2026-12-01' })).toEqual(['INGRESO_FALLIDO', 'INGRESO_OK']);

    const { filas } = await listarAccesos(auditor, accesos({ q: 'nadie' }));
    expect(filas).toEqual([
      expect.objectContaining({
        usuario: null,
        correoIntentado: 'nadie@ejemplo.cl',
        evento: 'INGRESO_FALLIDO',
        metodo: 'CLAVE',
        ip: IP,
        navegador: 'Chrome en Windows',
        detalle: 'correo o contraseña incorrectos',
      }),
    ]);
    expect(
      (await listarAccesos(auditor, accesos({ evento: 'BLOQUEO_AUTOMATICO' }))).filas[0],
    ).toMatchObject({
      usuario: { id: ana.id, nombre: ana.nombre, correo: ana.correo },
      detalle: 'por 15 minutos',
    });
  });

  test('B.3 sin auditoria.ver_accesos no se lee ningún acceso', async () => {
    await escribirAccesosDePrueba();

    expect(
      await listarAccesos(contexto(administracion, ['auditoria.ver_bitacora']), accesos({})),
    ).toEqual({ filas: [], total: 0 });
  });
});

describe('B.4 historial de las fichas', () => {
  test('B.4 el historial de una unidad y de un centro trae solo sus eventos, y fuera del alcance no existe', async () => {
    const definir = clienteComo(contexto(administracion, PERMISOS_DE_ADMINISTRACION));
    const r08 = await unidad('R08');
    const { id: aromos } = datos(
      await definir(accionesDeUnidades.crearUnidad)({
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: 'RF-1',
        nombre: 'Residencia Familiar Los Aromos',
        padreId: r08.id,
      }),
    );
    datos(
      await definir(accionesDeUnidades.editarUnidad)({
        id: aromos,
        version: 0,
        codigo: 'RF-1',
        nombre: 'Residencia Familiar Los Aromos Norte',
      }),
    );
    datos(
      await definir(accionesDeUnidades.crearUnidad)({
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: 'RF-2',
        nombre: 'Residencia Familiar Las Lilas',
        padreId: r08.id,
      }),
    );
    const { id: centro } = datos(
      await definir(accionesDeUnidades.crearCentro)({
        codigo: 'CR-1',
        nombre: 'Centro de responsabilidad uno',
        unidadId: r08.id,
      }),
    );
    datos(
      await definir(accionesDeUnidades.editarCentro)({
        id: centro,
        version: 0,
        codigo: 'CR-1',
        nombre: 'Centro de responsabilidad del Biobío',
      }),
    );

    const visor = contexto(ana, ['admin.unidades'], { 'admin.unidades': BIOBIO });
    const historial = await historialDeUnidad(visor, aromos, HISTORIAL);
    expect(historial?.registro.nombre).toBe('Residencia Familiar Los Aromos Norte');
    expect(historial?.total).toBe(2);
    expect(historial?.filas.map(({ accion }) => accion)).toEqual(['EDITAR', 'CREAR']);
    expect(historial?.filas[0]).toMatchObject({
      usuario: { nombre: administracion.nombre },
      registro: { tipo: 'UnidadOrganizacional', id: aromos, folio: 'RF-1' },
      resultado: 'OK',
    });
    expect(
      (await historialDeCentro(visor, centro, HISTORIAL))?.filas.map(({ accion }) => accion),
    ).toEqual(['EDITAR', 'CREAR']);

    // Quien administra otra región no ve la ficha ni su historial.
    const otraRegion = contexto(ana, ['admin.unidades'], { 'admin.unidades': ['/nac/r05/'] });
    expect(await historialDeUnidad(otraRegion, aromos, HISTORIAL)).toBeNull();
    expect(await historialDeCentro(otraRegion, centro, HISTORIAL)).toBeNull();
    expect(await historialDeUnidad(visor, 'no-existe', HISTORIAL)).toBeNull();
  });

  test('B.4 el historial de un usuario suma sus roles, y el de un rol, solo las asignaciones en las unidades que administra quien mira', async () => {
    const definir = clienteComo(contexto(administracion, PERMISOS_DE_ADMINISTRACION));
    const r08 = await unidad('R08');
    const r05 = await unidad('R05');
    const { id: rol } = datos(
      await definir(accionesDeRoles.crearRol)({
        nombre: 'Consulta de tarjetas',
        descripcion: '',
        permisos: ['tarjetas.ver'],
      }),
    );
    const { id: camila } = datos(
      await definir(accionesDeUsuarios.crearUsuario)({
        nombre: 'Camila Rojas Díaz',
        correo: 'camila.rojas@ejemplo.cl',
        cargo: 'Encargada de residencia',
        unidadPrincipalId: r08.id,
        clave: 'temporal-de-prueba-12',
      }),
    );
    datos(
      await definir(accionesDeRoles.asignarRol)({
        rolId: rol,
        correo: 'camila.rojas@ejemplo.cl',
        unidadId: r08.id,
      }),
    );
    const enValparaiso = await crearPersona('Persona de Valparaíso', 'valpo@ejemplo.cl', 'R05');
    datos(
      await definir(accionesDeRoles.asignarRol)({
        rolId: rol,
        correo: enValparaiso.correo,
        unidadId: r05.id,
      }),
    );
    datos(
      await definir(accionesDeUsuarios.editarUsuario)({
        id: camila,
        version: 0,
        nombre: 'Camila Rojas Díaz',
        correo: 'camila.rojas@ejemplo.cl',
        cargo: 'Directora de residencia',
        unidadPrincipalId: r08.id,
      }),
    );

    const deUsuario = await historialDeUsuario(
      contexto(ana, ['admin.usuarios'], { 'admin.usuarios': BIOBIO }),
      camila,
      HISTORIAL,
    );
    expect(deUsuario?.filas.map(({ accion }) => accion)).toEqual([
      'EDITAR',
      'ASIGNAR_ROL',
      'CREAR',
    ]);
    expect(
      await historialDeUsuario(
        contexto(ana, ['admin.usuarios'], { 'admin.usuarios': ['/nac/r05/'] }),
        camila,
        HISTORIAL,
      ),
    ).toBeNull();

    // El rol: sus cambios y la asignación del Biobío, no la de Valparaíso.
    const delBiobio = contexto(administracion, ['admin.roles', 'admin.usuarios'], {
      'admin.usuarios': BIOBIO,
    });
    const deRol = await historialDeRol(delBiobio, rol, HISTORIAL);
    expect(deRol?.filas.map(({ accion, descripcion }) => [accion, descripcion])).toEqual([
      ['ASIGNAR_ROL', expect.stringContaining('Camila Rojas Díaz')],
      ['CREAR', expect.stringContaining('Consulta de tarjetas')],
    ]);
    expect(
      (await historialDeRol(contexto(administracion, ['admin.roles']), rol, HISTORIAL))?.total,
    ).toBe(1);
    expect(
      (await historialDeRol(contexto(administracion, PERMISOS_DE_ADMINISTRACION), rol, HISTORIAL))
        ?.total,
    ).toBe(3);
  });
});

/** Filas de un archivo de Excel exportado, leídas como las leería una planilla. */
async function leerExcel(archivo: Uint8Array) {
  return readSheet(Buffer.from(archivo));
}

describe('B.3 B.4 exportación a Excel', () => {
  test('B.4 RN-127 exportar la bitácora entrega las filas de los filtros con su encabezado y deja el evento EXPORTAR', async () => {
    const [, segundo] = await escribirEventosDePrueba();
    const exportador = contexto(administracion, PERMISOS_DE_AUDITORIA);

    const { encabezado, filas } = datos(
      await clienteComo(exportador)(accionesDeAuditoria.exportarBitacora)({
        modulo: 'unidades',
        desde: '2026-11-30',
        pagina: '3',
      }),
    );

    expect(encabezado).toEqual({
      filtros: ['Módulo: Unidades organizacionales', 'Desde: 30-11-2026'],
      emitidoEn: T0,
      emitidoPor: administracion.nombre,
    });
    // Todas las filas de los filtros, sin paginar, de la más reciente a la más antigua.
    expect(filas.map(({ id }) => id)).toEqual([segundo?.id, expect.any(BigInt)]);
    const exportacion = await db.eventoAuditoria.findFirstOrThrow({
      where: { modulo: 'auditoria' },
    });
    expect(exportacion).toMatchObject({
      accion: 'EXPORTAR',
      usuarioId: administracion.id,
      descripcion: 'Exportó la bitácora de auditoría a Excel: 2 eventos',
      datosDespues: {
        formato: 'Excel',
        filas: 2,
        filtros: 'Módulo: Unidades organizacionales; Desde: 30-11-2026',
      },
      resultado: 'OK',
      ip: IP,
    });

    // El archivo: título, filtros, emisión y cantidad arriba; luego la tabla, en hora de Chile.
    const hoja = await leerExcel(
      await armarExcel('Bitácora de auditoría', encabezado, COLUMNAS_DE_LA_BITACORA, filas),
    );
    const textos = hoja.map((fila) => fila[0]);
    expect(textos.slice(0, 4)).toEqual([
      'Bitácora de auditoría',
      'Filtros: Módulo: Unidades organizacionales; Desde: 30-11-2026',
      'Emitido el 02-12-2026 10:00 por Administración de prueba',
      '2 filas',
    ]);
    const titulos = hoja.findIndex((fila) => fila[0] === 'N.° de evento');
    expect(hoja[titulos]).toEqual([
      'N.° de evento',
      'Fecha y hora',
      'Usuario',
      'Rol',
      'Módulo',
      'Acción',
      'Registro',
      'Descripción',
      'Resultado',
      'Valores anteriores',
      'Valores nuevos',
      'IP',
      'Navegador',
    ]);
    expect(hoja[titulos + 1]).toEqual([
      String(segundo?.id),
      // 00:00 del 1 de diciembre en Chile, como la ve la planilla.
      new Date('2026-12-01T00:00:00.000Z'),
      ana.nombre,
      ROL,
      'Unidades organizacionales',
      'Editar',
      'Unidad organizacional RF-10',
      'Editó la unidad «Residencia Familiar Los Aromos» (RF-10)',
      'Correcto',
      'Nombre: Residencia Familiar Los Aromos',
      'Nombre: Residencia Familiar Los Aromos Norte',
      IP,
      NAVEGADOR,
    ]);
  });

  test('B.4 RN-127 el archivo guarda los textos como texto: una fórmula lleva un apóstrofo delante y no se ejecuta, y los caracteres de control se quitan', async () => {
    await escribirEventosDePrueba();
    const exportador = contexto(administracion, PERMISOS_DE_AUDITORIA);
    const { encabezado, filas } = datos(
      await clienteComo(exportador)(accionesDeAuditoria.exportarBitacora)({ resultado: 'ERROR' }),
    );

    const hoja = await leerExcel(
      await armarExcel('Bitácora de auditoría', encabezado, COLUMNAS_DE_LA_BITACORA, filas),
    );
    const fila = hoja.at(-1);
    expect(fila?.[2]).toBe('Sistema');
    expect(fila?.[7]).toBe(`'=HYPERLINK("https://ejemplo.cl") con uncontrol`);
    expect(fila?.[8]).toBe('Error');
  });

  test('B.3 RN-127 exportar el registro de accesos entrega sus filas y deja el evento EXPORTAR', async () => {
    await escribirAccesosDePrueba();
    const exportador = contexto(administracion, PERMISOS_DE_AUDITORIA);

    const { encabezado, filas } = datos(
      await clienteComo(exportador)(accionesDeAuditoria.exportarAccesos)({ q: 'nadie' }),
    );

    expect(encabezado.filtros).toEqual(['Usuario: nadie']);
    expect(
      await db.eventoAuditoria.findFirstOrThrow({ where: { modulo: 'auditoria' } }),
    ).toMatchObject({
      accion: 'EXPORTAR',
      descripcion: 'Exportó el registro de accesos a Excel: 1 acceso',
      datosDespues: { formato: 'Excel', filas: 1, filtros: 'Usuario: nadie' },
    });
    const hoja = await leerExcel(
      await armarExcel('Registro de accesos', encabezado, COLUMNAS_DE_ACCESOS, filas),
    );
    expect(hoja.at(-1)).toEqual([
      // 23:59:59 del 1 de diciembre en Chile.
      new Date('2026-12-01T23:59:59.999Z'),
      null,
      'nadie@ejemplo.cl',
      'Intento fallido',
      'Contraseña',
      'correo o contraseña incorrectos',
      IP,
      'Chrome en Windows',
    ]);
  });

  test('B.4 sin auditoria.exportar, o sin el permiso para consultar lo que exporta, la exportación se rechaza y queda como denegada', async () => {
    await escribirEventosDePrueba();
    await escribirAccesosDePrueba();

    const sinExportar = await clienteComo(
      contexto(administracion, ['auditoria.ver_bitacora', 'auditoria.ver_accesos']),
    )(accionesDeAuditoria.exportarBitacora)({});
    const sinConsultar = await clienteComo(
      contexto(administracion, ['auditoria.ver_bitacora', 'auditoria.exportar']),
    )(accionesDeAuditoria.exportarAccesos)({});

    expect(sinExportar).toMatchObject({ ok: false, error: { tipo: 'SIN_PERMISO' } });
    expect(sinConsultar).toMatchObject({ ok: false, error: { tipo: 'SIN_PERMISO' } });
    expect(
      await db.eventoAuditoria.findMany({
        where: { modulo: 'auditoria' },
        select: { accion: true, resultado: true },
      }),
    ).toEqual([
      { accion: 'EXPORTAR', resultado: 'DENEGADO' },
      { accion: 'EXPORTAR', resultado: 'DENEGADO' },
    ]);
  });

  test('B.4 RN-127 la exportación admite hasta 30.000 filas: con más, pide acotar los filtros y no lee ni anota nada', async () => {
    const findMany = vi.fn();
    const anotarEvento = vi.fn();
    const tx = {
      eventoAuditoria: { count: () => Promise.resolve(MAXIMO_DE_FILAS_EXPORTADAS + 1), findMany },
    } as unknown as ClienteDeTransaccion;

    await expect(
      exportarBitacora(bitacora({}), {
        usuario: contexto(administracion, PERMISOS_DE_AUDITORIA),
        tx,
        anotarEvento,
      }),
    ).rejects.toThrow(
      'La exportación admite hasta 30.000 filas y los filtros dan 30.001. Acote las fechas u otro filtro.',
    );
    expect(findMany).not.toHaveBeenCalled();
    expect(anotarEvento).not.toHaveBeenCalled();

    expect(motivoParaNoExportar(0)).toBe('No hay filas que exportar con estos filtros.');
    expect(motivoParaNoExportar(1)).toBeNull();
    expect(motivoParaNoExportar(MAXIMO_DE_FILAS_EXPORTADAS)).toBeNull();
    expect(motivoParaNoExportar(MAXIMO_DE_FILAS_EXPORTADAS + 1)).toMatch(/^La exportación admite/);
  });
});

describe('L.5 B.4 J.13 volumen de la bitácora', () => {
  // Más plazo que el de las demás pruebas: revisa y carga 5.000 filas.
  test(
    'L.5 B.4 J.13 una carga masiva de 5.000 usuarios deja sus eventos encadenados dentro del plazo de la transacción',
    { timeout: 60_000 },
    async () => {
      const definir = clienteComo(contexto(administracion, PERMISOS_DE_ADMINISTRACION));
      const filas = Array.from(
        { length: 5000 },
        (_, indice) => `Persona ${indice},persona.${indice}@ejemplo.cl,,R05,Auditor`,
      );
      const archivo = new File(
        [['nombre,correo,cargo,codigo de unidad,rol', ...filas].join('\n')],
        'usuarios.csv',
        { type: 'text/csv' },
      );

      expect(datos(await definir(accionesDeUsuarios.cargarUsuarios)({ archivo }))).toEqual({
        creados: 5000,
      });

      const eventos = await db.eventoAuditoria.count({ where: { modulo: 'usuarios' } });
      expect(eventos).toBeGreaterThanOrEqual(5000);
      const verificacion = await verificarCadena(db);
      expect(verificacion).toMatchObject({ integra: true, eventos });
    },
  );
});

describe('B.3 B.4 nombres visibles', () => {
  test('B.3 B.4 cada módulo, acción, resultado, evento de acceso y método que guarda la plataforma tiene su nombre en la pantalla', () => {
    const definiciones = [
      ...Object.values(accionesDeUnidades),
      ...Object.values(accionesDeRoles),
      ...Object.values(accionesDeUsuarios),
      ...Object.values(accionesDeAuditoria),
      ...Object.values(accionesDeConfiguracion),
      ...Object.values(accionesDeCatalogosDeAdquisicion),
      ...Object.values(accionesDeTarjetas),
      ...Object.values(accionesDeReportes),
    ];
    for (const { modulo, accion } of definiciones) {
      expect(MODULOS_DE_LA_BITACORA, modulo).toHaveProperty(modulo);
      expect(ACCIONES_DE_LA_BITACORA, accion).toHaveProperty(accion);
    }
    expect(Object.keys(RESULTADOS_DEL_EVENTO).sort()).toEqual(
      Object.values(ResultadoEvento).sort(),
    );
    expect(Object.keys(EVENTOS_DE_ACCESO).sort()).toEqual(Object.values(EventoAcceso).sort());
    expect(Object.keys(METODOS_DE_ACCESO).sort()).toEqual(Object.values(MetodoAcceso).sort());
  });
});
