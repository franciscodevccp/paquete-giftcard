import { afterAll, beforeEach, describe, expect, test } from 'vitest';

import type { AlcanceDeNivel } from '@/lib/flujos';
import { leerParametrosDeListado } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
} from '@/server/acciones/cliente';
import { accionesDeFlujos } from '@/server/acciones/definiciones/flujos';
import { accionesDeRoles } from '@/server/acciones/definiciones/roles';
import { bitacoraDeLaAplicacion } from '@/server/auditoria/bitacora';
import { historialDeFlujo, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import {
  LISTADO_DE_FLUJOS,
  listarFlujos,
  obtenerFlujo,
  rolesParaLosNiveles,
} from '@/server/consultas/flujos';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import { cargarContexto } from '@/server/permisos/contexto';
import { ROL_DEL_ADMINISTRADOR } from '@/server/permisos/roles-iniciales';
import { crearRegistro } from '@/server/registro';
import {
  crearFlujosIniciales,
  EL_UNICO_FLUJO_GENERAL,
  FALTA_EL_FLUJO_GENERAL,
  flujoParaRendicion,
  SIN_FLUJO_PARA_LA_RENDICION,
} from '@/server/servicios/flujos';
import { asignarRolDeSistema, crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Flujos de aprobación (T5.1: G.1, L.3, J.12), por ahora su configuración: crear, editar, desactivar
 * y reactivar flujos con sus condiciones y sus niveles, la regla que elige el flujo de una rendición
 * (RN-50) y los flujos de la semilla. La copia de los niveles a la rendición al enviarla (RN-51) y
 * las pruebas de los dos criterios de T5.1 llegan con T4.4.
 */

type Persona = { id: string; nombre: string; correo: string };

const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const HISTORIAL = leerParametrosDeListado({}, LISTADO_DEL_HISTORIAL);
const LISTADO = leerParametrosDeListado({}, LISTADO_DE_FLUJOS);

let administrador: Persona;
let revisor: { id: string };
let aprobador: { id: string };

beforeEach(async () => {
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await crearRolesDeSistema(tx);
  });
  administrador = await crearPersona('Administración de prueba', 'administracion@ejemplo.cl');
  const nacional = await unidad('NAC');
  await db.$transaction((tx) =>
    asignarRolDeSistema(tx, {
      usuarioId: administrador.id,
      nombreDeRol: ROL_DEL_ADMINISTRADOR,
      unidadId: nacional.id,
    }),
  );
  revisor = await db.rol.findUniqueOrThrow({ where: { nombre: 'Revisor' } });
  aprobador = await db.rol.findUniqueOrThrow({ where: { nombre: 'Aprobador' } });
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

async function crearPersona(nombre: string, correo: string): Promise<Persona> {
  const { id } = await crearUsuarioDePrueba({ nombre, correo, clave: 'clave-de-prueba-larga' });
  return { id, nombre, correo };
}

function unidad(codigo: string) {
  return db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo } });
}

/** Contexto del usuario como lo arma la sesión: con sus roles vigentes en la base. */
function contextoDe(persona: Persona): Promise<ContextoDeUsuario> {
  return cargarContexto(db, persona, new Date());
}

/** Las acciones ejecutadas como `persona`, con la bitácora real: el historial las ve. */
function accionesComo(persona: Persona) {
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => contextoDe(persona),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: bitacoraDeLaAplicacion,
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
  return {
    crearFlujo: definirAccion(accionesDeFlujos.crearFlujo),
    editarFlujo: definirAccion(accionesDeFlujos.editarFlujo),
    cambiarEstadoDeFlujo: definirAccion(accionesDeFlujos.cambiarEstadoDeFlujo),
    crearRol: definirAccion(accionesDeRoles.crearRol),
    cambiarEstadoDeRol: definirAccion(accionesDeRoles.cambiarEstadoDeRol),
    asignarRol: definirAccion(accionesDeRoles.asignarRol),
  };
}

function datos<T>(resultado: ResultadoDeAccion<T>): T {
  if (!resultado.ok) {
    throw new Error(`Acción rechazada: ${resultado.error.tipo} ${JSON.stringify(resultado.error)}`);
  }
  return resultado.datos;
}

function rechazo<T>(resultado: ResultadoDeAccion<T>) {
  if (resultado.ok) throw new Error('Se esperaba que la acción se rechazara.');
  return resultado.error;
}

function nivel(
  nombre: string,
  rolId: string,
  alcance: AlcanceDeNivel = 'DIRECCION_REGIONAL',
  plazoDiasHabiles = 5,
  requiereFirma = false,
) {
  return { nombre, rolId, alcance, plazoDiasHabiles, requiereFirma };
}

/** El flujo general de dos niveles, como el de la semilla. */
function general(nombre = 'General', prioridad = 1) {
  return {
    nombre,
    prioridad,
    niveles: [
      nivel('Revisión regional', revisor.id),
      nivel('Aprobación regional', aprobador.id, 'DIRECCION_REGIONAL', 5, true),
    ],
  };
}

function montoAlto(nombre = 'Monto alto', prioridad = 10) {
  return {
    nombre,
    prioridad,
    montoDesde: 500_000,
    niveles: [
      nivel('Revisión regional', revisor.id),
      nivel('Aprobación regional', aprobador.id),
      nivel('Aprobación nacional', aprobador.id, 'NACIONAL', 5, true),
    ],
  };
}

async function crearComoAdministrador(entrada: Record<string, unknown>): Promise<string> {
  return datos(await accionesComo(administrador).crearFlujo(entrada)).id;
}

function leerFlujo(id: string) {
  return db.flujoAprobacion.findUniqueOrThrow({
    where: { id },
    include: { niveles: { orderBy: { orden: 'asc' } } },
  });
}

function eventosDe(id: string) {
  return db.eventoAuditoria.findMany({
    where: { entidadTipo: 'FlujoAprobacion', entidadId: id },
    orderBy: { id: 'asc' },
  });
}

describe('configuración de flujos', () => {
  test('G.1 L.3 crea un flujo con sus condiciones y sus niveles en orden, y deja su evento', async () => {
    await crearComoAdministrador(general());
    const id = await crearComoAdministrador({
      nombre: 'Residencias del Biobío',
      prioridad: '20',
      tipoUnidad: 'RESIDENCIA_FAMILIAR',
      regionCodigo: '08',
      montoDesde: '200.000',
      montoHasta: '',
      niveles: [
        nivel('Revisión de la residencia', revisor.id, 'MISMA_UNIDAD', 3),
        nivel('Aprobación regional', aprobador.id, 'DIRECCION_REGIONAL', 5),
        nivel('Aprobación nacional', aprobador.id, 'NACIONAL', 10, true),
      ],
    });

    const guardado = await leerFlujo(id);
    expect(guardado).toMatchObject({
      nombre: 'Residencias del Biobío',
      prioridad: 20,
      activo: true,
      tipoUnidad: 'RESIDENCIA_FAMILIAR',
      regionCodigo: '08',
      montoDesde: 200_000,
      montoHasta: null,
      creadoPorId: administrador.id,
      version: 0,
    });
    expect(
      guardado.niveles.map(({ orden, nombre, rolId, alcance, plazoDiasHabiles, requiereFirma }) => [
        orden,
        nombre,
        rolId,
        alcance,
        plazoDiasHabiles,
        requiereFirma,
      ]),
    ).toEqual([
      [1, 'Revisión de la residencia', revisor.id, 'MISMA_UNIDAD', 3, false],
      [2, 'Aprobación regional', aprobador.id, 'DIRECCION_REGIONAL', 5, false],
      [3, 'Aprobación nacional', aprobador.id, 'NACIONAL', 10, true],
    ]);

    const detalle = await obtenerFlujo(await contextoDe(administrador), id);
    expect(detalle?.descripcionDeCondiciones).toEqual([
      'Residencia Familiar',
      'Región del Biobío',
      'Monto desde $200.000',
    ]);
    expect(detalle?.esGeneral).toBe(false);
    expect(detalle?.creadoPor).toBe('Administración de prueba');

    const [evento] = await eventosDe(id);
    expect(evento).toMatchObject({
      modulo: 'flujos',
      accion: 'CREAR',
      resultado: 'OK',
      usuarioId: administrador.id,
      entidadFolio: 'Residencias del Biobío',
      descripcion: 'Creó el flujo de aprobación «Residencias del Biobío»',
      datosDespues: {
        nombre: 'Residencias del Biobío',
        prioridad: 20,
        condiciones: ['Residencia Familiar', 'Región del Biobío', 'Monto desde $200.000'],
        niveles: [
          '1. Revisión de la residencia: Revisor · Misma unidad · 3 días hábiles · sin firma',
          '2. Aprobación regional: Aprobador · Dirección Regional · 5 días hábiles · sin firma',
          '3. Aprobación nacional: Aprobador · Nacional · 10 días hábiles · con firma',
        ],
      },
    });
  });

  test('L.3 el primer flujo es general, y siempre queda un flujo general activo (RN-50)', async () => {
    const acciones = accionesComo(administrador);
    expect(rechazo(await acciones.crearFlujo(montoAlto()))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: FALTA_EL_FLUJO_GENERAL,
    });

    const id = await crearComoAdministrador(general());
    expect(
      rechazo(await acciones.editarFlujo({ ...general(), id, version: 0, regionCodigo: '08' })),
    ).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO', mensaje: EL_UNICO_FLUJO_GENERAL });
    expect(
      rechazo(await acciones.cambiarEstadoDeFlujo({ id, version: 0, activo: false })),
    ).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO', mensaje: EL_UNICO_FLUJO_GENERAL });

    // Con otro flujo general activo, el primero se desactiva, recibe condiciones y se reactiva.
    await crearComoAdministrador(general('General de respaldo', 2));
    datos(await acciones.cambiarEstadoDeFlujo({ id, version: 0, activo: false }));
    datos(await acciones.editarFlujo({ ...general(), id, version: 1, regionCodigo: '08' }));
    datos(await acciones.cambiarEstadoDeFlujo({ id, version: 2, activo: true }));
    expect(await leerFlujo(id)).toMatchObject({ activo: true, regionCodigo: '08', version: 3 });
  });

  test('L.3 dos flujos activos no comparten la prioridad, y ningún flujo repite el nombre', async () => {
    const acciones = accionesComo(administrador);
    await crearComoAdministrador(general());
    expect(rechazo(await acciones.crearFlujo(montoAlto('Monto alto', 1)))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { prioridad: ['El flujo activo «General» ya tiene la prioridad 1. Elija otra.'] },
    });
    expect(rechazo(await acciones.crearFlujo(montoAlto('GENERAL', 5)))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { nombre: ['Ya existe un flujo con este nombre.'] },
    });

    // La prioridad de un flujo desactivado queda libre, y para reactivarlo debe estar libre.
    const id = await crearComoAdministrador(montoAlto());
    datos(await acciones.cambiarEstadoDeFlujo({ id, version: 0, activo: false }));
    await crearComoAdministrador(montoAlto('Monto alto nuevo', 10));
    expect(
      rechazo(await acciones.cambiarEstadoDeFlujo({ id, version: 1, activo: true })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'El flujo activo «Monto alto nuevo» tiene la misma prioridad (10). Cambie la prioridad de este flujo antes de reactivarlo.',
    });
    datos(await acciones.editarFlujo({ ...montoAlto(), id, version: 1, prioridad: 11 }));
    datos(await acciones.cambiarEstadoDeFlujo({ id, version: 2, activo: true }));
  });

  test('G.1 un nivel exige un rol activo, y el flujo conserva el que tenía aunque se desactive', async () => {
    const acciones = accionesComo(administrador);
    await crearComoAdministrador(general());
    const { id: rolId } = datos(
      await acciones.crearRol({
        nombre: 'Revisión especial',
        descripcion: '',
        permisos: ['reportes.ver'],
      }),
    );
    const especial = {
      ...montoAlto('Revisión especial', 30),
      niveles: [nivel('Revisión regional', revisor.id), nivel('Revisión especial', rolId)],
    };
    const id = await crearComoAdministrador(especial);
    datos(await acciones.cambiarEstadoDeRol({ id: rolId, version: 0, activo: false }));

    expect(
      rechazo(await acciones.crearFlujo({ ...especial, nombre: 'Otro especial', prioridad: 31 })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: {
        'niveles.1.rolId': ['El rol «Revisión especial» está desactivado. Elija un rol activo.'],
      },
    });
    datos(await acciones.editarFlujo({ ...especial, id, version: 0, nombre: 'Especial' }));

    const contexto = await contextoDe(administrador);
    expect((await obtenerFlujo(contexto, id))?.avisos).toEqual([
      'El rol «Revisión especial» del nivel 2 está desactivado: nadie puede resolver ese nivel.',
    ]);
    const opciones = await rolesParaLosNiveles(contexto, [rolId]);
    expect(opciones).toContainEqual({ valor: rolId, etiqueta: 'Revisión especial (desactivado)' });
    expect((await rolesParaLosNiveles(contexto)).map(({ valor }) => valor)).not.toContain(rolId);

    datos(await acciones.cambiarEstadoDeFlujo({ id, version: 1, activo: false }));
    expect(
      rechazo(await acciones.cambiarEstadoDeFlujo({ id, version: 2, activo: true })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'El rol «Revisión especial» del nivel 2 está desactivado. Cambie el rol de ese nivel antes de reactivar el flujo.',
    });
  });

  test('G.1 L.3 editar reemplaza los niveles y la bitácora registra solo lo que cambió', async () => {
    const acciones = accionesComo(administrador);
    const id = await crearComoAdministrador(general());
    const tresNiveles = {
      ...general(),
      niveles: [
        nivel('Revisión regional', revisor.id),
        nivel('Aprobación regional', aprobador.id, 'DIRECCION_REGIONAL', 7, false),
        nivel('Aprobación nacional', aprobador.id, 'NACIONAL', 5, true),
      ],
    };
    datos(await acciones.editarFlujo({ ...tresNiveles, id, version: 0 }));

    const editado = await leerFlujo(id);
    expect(editado.version).toBe(1);
    expect(editado.niveles.map(({ orden, plazoDiasHabiles }) => [orden, plazoDiasHabiles])).toEqual(
      [
        [1, 5],
        [2, 7],
        [3, 5],
      ],
    );
    const [, edicion] = await eventosDe(id);
    expect(edicion).toMatchObject({
      accion: 'EDITAR',
      descripcion: 'Editó el flujo de aprobación «General»',
      datosAntes: {
        niveles: [
          '1. Revisión regional: Revisor · Dirección Regional · 5 días hábiles · sin firma',
          '2. Aprobación regional: Aprobador · Dirección Regional · 5 días hábiles · con firma',
        ],
      },
    });
    expect(Object.keys(edicion?.datosDespues ?? {})).toEqual(['niveles']);

    // Sin cambios no se guarda nada; con una versión vieja, se pide recargar.
    datos(await acciones.editarFlujo({ ...tresNiveles, id, version: 1 }));
    expect((await leerFlujo(id)).version).toBe(1);
    expect(await eventosDe(id)).toHaveLength(2);
    expect(
      rechazo(await acciones.editarFlujo({ ...tresNiveles, id, version: 0, nombre: 'Otro' })),
    ).toMatchObject({ tipo: 'CONFLICTO' });
    expect((await leerFlujo(id)).nombre).toBe('General');
  });

  test('L.3 sin admin.flujos con alcance nacional, las acciones y las consultas responden sin permiso', async () => {
    const acciones = accionesComo(administrador);
    const id = await crearComoAdministrador(general());
    const sinRoles = await crearPersona('Persona sin roles', 'sin-roles@ejemplo.cl');
    const regional = await crearPersona('Flujos del Biobío', 'flujos-biobio@ejemplo.cl');
    const { id: rolId } = datos(
      await acciones.crearRol({
        nombre: 'Flujos regionales',
        descripcion: '',
        permisos: ['admin.flujos'],
      }),
    );
    datos(
      await acciones.asignarRol({
        rolId,
        correo: regional.correo,
        unidadId: (await unidad('R08')).id,
      }),
    );

    for (const persona of [sinRoles, regional]) {
      const suyas = accionesComo(persona);
      // El rechazo trae además el código con que quedó en la bitácora.
      expect(rechazo(await suyas.crearFlujo(general('Otro general', 2)))).toMatchObject(
        SIN_PERMISO,
      );
      expect(rechazo(await suyas.editarFlujo({ ...general(), id, version: 0 }))).toMatchObject(
        SIN_PERMISO,
      );
      expect(
        rechazo(await suyas.cambiarEstadoDeFlujo({ id, version: 0, activo: false })),
      ).toMatchObject(SIN_PERMISO);

      const contexto = await contextoDe(persona);
      expect(await listarFlujos(contexto, LISTADO)).toEqual({ filas: [], total: 0 });
      expect(await obtenerFlujo(contexto, id)).toBeNull();
      expect(await historialDeFlujo(contexto, id, HISTORIAL)).toBeNull();
      expect(await rolesParaLosNiveles(contexto)).toEqual([]);
    }
    expect(await leerFlujo(id)).toMatchObject({ nombre: 'General', activo: true, version: 0 });
  });

  test('L.3 el listado ordena por prioridad y avisa los flujos que nunca se aplican', async () => {
    const acciones = accionesComo(administrador);
    await crearComoAdministrador(general());
    const monto = await crearComoAdministrador(montoAlto());
    await crearComoAdministrador(general('General de mayor prioridad', 20));

    const contexto = await contextoDe(administrador);
    const { filas, total } = await listarFlujos(contexto, LISTADO);
    expect(total).toBe(3);
    expect(filas.map(({ nombre, prioridad }) => [nombre, prioridad])).toEqual([
      ['General de mayor prioridad', 20],
      ['Monto alto', 10],
      ['General', 1],
    ]);
    const aviso =
      'Nunca se aplica: el flujo general «General de mayor prioridad» tiene mayor prioridad y vale para toda rendición.';
    expect(filas.map(({ avisos }) => avisos)).toEqual([[], [aviso], [aviso]]);
    expect(filas[1]?.condiciones).toEqual(['Monto desde $500.000']);

    datos(await acciones.cambiarEstadoDeFlujo({ id: monto, version: 0, activo: false }));
    const desactivados = await listarFlujos(
      contexto,
      leerParametrosDeListado({ estado: 'desactivados', q: 'monto' }, LISTADO_DE_FLUJOS),
    );
    expect(
      desactivados.filas.map(({ nombre, activo, avisos }) => [nombre, activo, avisos]),
    ).toEqual([['Monto alto', false, []]]);
  });

  test('L.3 el historial del flujo muestra su creación y cada cambio, del más reciente al más antiguo', async () => {
    const acciones = accionesComo(administrador);
    await crearComoAdministrador(general());
    const id = await crearComoAdministrador(montoAlto());
    datos(await acciones.editarFlujo({ ...montoAlto(), id, version: 0, prioridad: 12 }));
    datos(await acciones.cambiarEstadoDeFlujo({ id, version: 1, activo: false }));
    datos(await acciones.cambiarEstadoDeFlujo({ id, version: 2, activo: true }));

    const historial = await historialDeFlujo(await contextoDe(administrador), id, HISTORIAL);
    expect(historial?.registro.nombre).toBe('Monto alto');
    expect(historial?.total).toBe(4);
    expect(historial?.filas.map(({ accion, descripcion }) => [accion, descripcion])).toEqual([
      ['CAMBIO_ESTADO', 'Reactivó el flujo de aprobación «Monto alto»'],
      ['CAMBIO_ESTADO', 'Desactivó el flujo de aprobación «Monto alto»'],
      ['EDITAR', 'Editó el flujo de aprobación «Monto alto»'],
      ['CREAR', 'Creó el flujo de aprobación «Monto alto»'],
    ]);
    const edicion = (await eventosDe(id)).find(({ accion }) => accion === 'EDITAR');
    expect(edicion).toMatchObject({
      datosAntes: { prioridad: 10 },
      datosDespues: { prioridad: 12 },
    });
  });
});

describe('elección del flujo y semilla', () => {
  test('G.1 los flujos de la semilla: el general de dos niveles y el de monto alto de tres, sin duplicarse', async () => {
    expect(await db.$transaction((tx) => crearFlujosIniciales(tx))).toEqual({ creados: 2 });
    expect(await db.$transaction((tx) => crearFlujosIniciales(tx))).toEqual({ creados: 0 });

    const flujos = await db.flujoAprobacion.findMany({
      orderBy: { prioridad: 'asc' },
      include: { niveles: { orderBy: { orden: 'asc' }, include: { rol: true } } },
    });
    expect(
      flujos.map((flujo) => ({
        nombre: flujo.nombre,
        prioridad: flujo.prioridad,
        montoDesde: flujo.montoDesde,
        creadoPorId: flujo.creadoPorId,
        niveles: flujo.niveles.map(
          (nivel) =>
            `${nivel.orden} ${nivel.rol.nombre} ${nivel.alcance} ${nivel.plazoDiasHabiles} ${nivel.requiereFirma}`,
        ),
      })),
    ).toEqual([
      {
        nombre: 'General',
        prioridad: 1,
        montoDesde: null,
        creadoPorId: null,
        niveles: ['1 Revisor DIRECCION_REGIONAL 5 false', '2 Aprobador DIRECCION_REGIONAL 5 true'],
      },
      {
        nombre: 'Monto alto',
        prioridad: 10,
        montoDesde: 500_000,
        creadoPorId: null,
        niveles: [
          '1 Revisor DIRECCION_REGIONAL 5 false',
          '2 Aprobador DIRECCION_REGIONAL 5 false',
          '3 Aprobador NACIONAL 5 true',
        ],
      },
    ]);
    const eventos = await db.eventoAuditoria.findMany({
      where: { entidadTipo: 'FlujoAprobacion' },
    });
    expect(
      eventos.map(({ accion, usuarioId, resultado }) => [accion, usuarioId, resultado]),
    ).toEqual([
      ['CREAR', null, 'OK'],
      ['CREAR', null, 'OK'],
    ]);
  });

  test('L.3 la rendición toma el flujo según el tipo y la región de su unidad y su total declarado', async () => {
    await db.$transaction((tx) => crearFlujosIniciales(tx));
    await crearComoAdministrador({
      nombre: 'Dirección Regional del Biobío',
      prioridad: 20,
      tipoUnidad: 'DIRECCION_REGIONAL',
      regionCodigo: '08',
      montoHasta: 1_000_000,
      niveles: [
        nivel('Revisión regional', revisor.id),
        nivel('Aprobación nacional', aprobador.id, 'NACIONAL', 3, true),
      ],
    });
    const biobio = await unidad('R08');
    const nuble = await unidad('R16');
    const nacional = await unidad('NAC');
    const elegido = (unidadId: string, totalDeclarado: number) =>
      db.$transaction((tx) => flujoParaRendicion(tx, { unidadId, totalDeclarado }));

    expect((await elegido(biobio.id, 1_000_000)).nombre).toBe('Dirección Regional del Biobío');
    expect((await elegido(biobio.id, 1_000_001)).nombre).toBe('Monto alto');
    expect((await elegido(nuble.id, 499_999)).nombre).toBe('General');
    expect((await elegido(nacional.id, 120_000)).nombre).toBe('General');

    const monto = await elegido(nuble.id, 500_000);
    expect(monto).toMatchObject({ nombre: 'Monto alto', version: 0 });
    expect(monto.niveles).toEqual([
      {
        orden: 1,
        nombre: 'Revisión regional',
        rolId: revisor.id,
        alcance: 'DIRECCION_REGIONAL',
        plazoDiasHabiles: 5,
        requiereFirma: false,
      },
      {
        orden: 2,
        nombre: 'Aprobación regional',
        rolId: aprobador.id,
        alcance: 'DIRECCION_REGIONAL',
        plazoDiasHabiles: 5,
        requiereFirma: false,
      },
      {
        orden: 3,
        nombre: 'Aprobación nacional',
        rolId: aprobador.id,
        alcance: 'NACIONAL',
        plazoDiasHabiles: 5,
        requiereFirma: true,
      },
    ]);
  });

  test('L.3 sin un flujo que corresponda, la rendición no se puede enviar', async () => {
    const { id } = await unidad('R08');
    await expect(
      db.$transaction((tx) => flujoParaRendicion(tx, { unidadId: id, totalDeclarado: 1 })),
    ).rejects.toThrow(SIN_FLUJO_PARA_LA_RENDICION);
  });
});

describe('restricciones de la base', () => {
  async function flujoConNiveles(ordenes: readonly number[], prioridad = 50) {
    await db.$transaction(async (tx) => {
      const { id } = await tx.flujoAprobacion.create({
        data: { nombre: `Flujo ${prioridad}`, prioridad },
      });
      for (const orden of ordenes) {
        await tx.nivelFlujo.create({
          data: {
            flujoId: id,
            orden,
            nombre: `Nivel ${orden}`,
            rolId: revisor.id,
            alcance: 'MISMA_UNIDAD',
            plazoDiasHabiles: 5,
          },
        });
      }
    });
  }

  test('G.1 la base rechaza un flujo con menos de dos niveles o con niveles salteados', async () => {
    await expect(flujoConNiveles([])).rejects.toThrow(/dos o más niveles/);
    await expect(flujoConNiveles([1])).rejects.toThrow(/dos o más niveles/);
    await expect(flujoConNiveles([1, 3])).rejects.toThrow(/dos o más niveles/);
    expect(await db.flujoAprobacion.count()).toBe(0);

    await flujoConNiveles([1, 2]);
    const flujo = await db.flujoAprobacion.findFirstOrThrow();
    await expect(
      db.$transaction((tx) => tx.nivelFlujo.deleteMany({ where: { flujoId: flujo.id, orden: 2 } })),
    ).rejects.toThrow(/dos o más niveles/);
    expect(await db.nivelFlujo.count()).toBe(2);
  });

  test('L.3 la base rechaza una prioridad fuera de rango o repetida entre los flujos activos', async () => {
    await expect(flujoConNiveles([1, 2], 0)).rejects.toThrow();
    await expect(flujoConNiveles([1, 2], 1000)).rejects.toThrow();
    await flujoConNiveles([1, 2], 7);
    await expect(
      db.flujoAprobacion.create({ data: { nombre: 'Otro con la 7', prioridad: 7 } }),
    ).rejects.toThrow();
    expect(await db.flujoAprobacion.count()).toBe(1);
  });
});
