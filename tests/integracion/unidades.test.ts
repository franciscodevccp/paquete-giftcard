import { readFileSync } from 'node:fs';

import { afterAll, beforeEach, describe, expect, test } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { CODIGOS_DE_REGION } from '@/lib/regiones';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
  type EventoDeBitacora,
} from '@/server/acciones/cliente';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import {
  LISTADO_DE_CENTROS,
  LISTADO_DE_UNIDADES,
  listarCentros,
  listarUnidades,
  obtenerCentro,
  obtenerUnidad,
  unidadesAsignables,
} from '@/server/consultas/unidades';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { asignarRolDeSistema, crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Unidades organizacionales, centros de responsabilidad y carga masiva de unidades (T1.3: J.9, D.1,
 * L.5). Las acciones corren con el cliente de acciones real y un usuario de prueba: hasta T1.4
 * nadie tiene roles en la base.
 */

const TODO_EL_PAIS = ['/nac/'];
const SOLO_VALPARAISO = ['/nac/r05/'];
const SUPERIOR_NO_DISPONIBLE =
  'Código superior: no hay una unidad con ese código a su alcance ni en el archivo.';

let administradorId: string;

beforeEach(async () => {
  await limpiarBase();
  // Su unidad principal es la Dirección Nacional: la única unidad antes de cada prueba.
  const { id } = await crearUsuarioDePrueba({
    nombre: 'Administración de prueba',
    correo: 'administracion@ejemplo.cl',
    clave: 'clave-de-prueba-larga',
  });
  administradorId = id;
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

async function crearEstructura(): Promise<void> {
  await db.$transaction((tx) => crearEstructuraBase(tx));
}

/** Usuario con los permisos dados, todos con el mismo alcance. */
function administrador(
  alcance: readonly string[] = TODO_EL_PAIS,
  permisos: readonly ClaveDePermiso[] = ['admin.unidades', 'admin.usuarios'],
): ContextoDeUsuario {
  return {
    id: administradorId,
    nombre: 'Administración de prueba',
    rol: 'Administrador',
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, alcance])),
  };
}

/** Las acciones de unidades, ejecutadas como `usuario`, con la bitácora en memoria. */
function accionesComo(usuario: ContextoDeUsuario) {
  const eventos: EventoDeBitacora[] = [];
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => Promise.resolve(usuario),
    obtenerOrigen: () =>
      Promise.resolve({ ip: '203.0.113.7', agenteUsuario: 'Navegador de prueba' }),
    bitacora: {
      registrar(nuevos) {
        eventos.push(...nuevos);
        return Promise.resolve();
      },
    },
    enTransaccion: transaccionDeLaAplicacion,
    registro: crearRegistro({ nivel: 'silent' }),
    exigirLimite: () => Promise.resolve(),
  });
  const definiciones = accionesDeUnidades;
  return {
    eventos,
    crearUnidad: definirAccion(definiciones.crearUnidad),
    editarUnidad: definirAccion(definiciones.editarUnidad),
    cambiarEstadoDeUnidad: definirAccion(definiciones.cambiarEstadoDeUnidad),
    revisarCarga: definirAccion(definiciones.revisarCargaDeUnidades),
    cargarUnidades: definirAccion(definiciones.cargarUnidades),
    crearCentro: definirAccion(definiciones.crearCentro),
    editarCentro: definirAccion(definiciones.editarCentro),
    cambiarEstadoDeCentro: definirAccion(definiciones.cambiarEstadoDeCentro),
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

function unidad(codigo: string) {
  return db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo } });
}

function centroPorCodigo(codigo: string) {
  return db.centroResponsabilidad.findUniqueOrThrow({ where: { codigo } });
}

/** Marca de orden de bytes que Excel pone al inicio de un CSV en UTF-8. */
const MARCA_UTF8 = String.fromCharCode(0xfeff);

/** Archivo CSV como lo guarda Excel en UTF-8: con marca de orden de bytes y fin de línea CRLF. */
function archivoCsv(lineas: readonly string[], nombre = 'unidades.csv'): File {
  return new File([`${MARCA_UTF8}${lineas.join('\r\n')}\r\n`], nombre, { type: 'text/csv' });
}

function parametrosDeUnidades(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DE_UNIDADES);
}

async function crearResidencia(
  acciones: ReturnType<typeof accionesComo>,
  codigo = 'RF-041',
  superior = 'R08',
): Promise<string> {
  const padre = await unidad(superior);
  return datos(
    await acciones.crearUnidad({
      tipo: 'RESIDENCIA_FAMILIAR',
      codigo,
      nombre: `Residencia Familiar Los Aromos ${codigo}`,
      padreId: padre.id,
    }),
  ).id;
}

describe('J.9 unidades organizacionales', () => {
  beforeEach(crearEstructura);

  test('J.9 el administrador agrega una residencia nueva y queda disponible para asignarle usuarios', async () => {
    const usuario = administrador();
    const acciones = accionesComo(usuario);
    const r08 = await unidad('R08');

    const { id } = datos(
      await acciones.crearUnidad({
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: ' rf-041 ',
        nombre: 'Residencia Familiar Los Aromos',
        padreId: r08.id,
      }),
    );

    expect(await db.unidadOrganizacional.findUniqueOrThrow({ where: { id } })).toMatchObject({
      tipo: 'RESIDENCIA_FAMILIAR',
      codigo: 'RF-041',
      nombre: 'Residencia Familiar Los Aromos',
      padreId: r08.id,
      regionCodigo: '08',
      ruta: '/nac/r08/rf-041/',
      activa: true,
      creadoPorId: administradorId,
    });
    const paraUsuarios = await unidadesAsignables(usuario, 'admin.usuarios');
    expect(paraUsuarios).toContainEqual({
      id,
      tipo: 'RESIDENCIA_FAMILIAR',
      codigo: 'RF-041',
      nombre: 'Residencia Familiar Los Aromos',
      nivel: 2,
    });
    expect(acciones.eventos).toEqual([
      expect.objectContaining({
        resultado: 'OK',
        modulo: 'unidades',
        accion: 'CREAR',
        entidadTipo: 'UnidadOrganizacional',
        entidadId: id,
        entidadFolio: 'RF-041',
        descripcion: 'Creó la unidad «Residencia Familiar Los Aromos» (RF-041)',
      }),
    ]);
  });

  test('J.9 la estructura base trae la Dirección Nacional y las 16 direcciones regionales, sin duplicarse', async () => {
    expect(await db.$transaction((tx) => crearEstructuraBase(tx))).toEqual({ creadas: 0 });

    const unidades = await db.unidadOrganizacional.findMany({ orderBy: { ruta: 'asc' } });
    expect(unidades).toHaveLength(17);
    expect(unidades[0]).toMatchObject({ tipo: 'NACIONAL', codigo: 'NAC', ruta: '/nac/' });
    const regionales = unidades.filter((fila) => fila.tipo === 'DIRECCION_REGIONAL');
    expect(regionales.map((fila) => fila.regionCodigo).sort()).toEqual(
      [...CODIGOS_DE_REGION].sort(),
    );
    for (const regional of regionales) {
      expect(regional.ruta).toBe(`/nac/${regional.codigo.toLowerCase()}/`);
    }
    expect(regionales.map((fila) => fila.nombre)).toEqual(
      expect.arrayContaining([
        'Dirección Regional del Biobío',
        'Dirección Regional Metropolitana',
        'Dirección Regional de Ñuble',
      ]),
    );
  });

  test('J.9 cada tipo de unidad depende del tipo que corresponde', async () => {
    const acciones = accionesComo(administrador());
    const nacional = await unidad('NAC');

    const bajoLaNacional = rechazo(
      await acciones.crearUnidad({
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: 'RF-1',
        nombre: 'Residencia sin dirección regional',
        padreId: nacional.id,
      }),
    );
    expect(bajoLaNacional.tipo).toBe('VALIDACION');
    expect(bajoLaNacional.campos?.padreId).toEqual([
      'Una unidad de tipo Residencia Familiar debe depender de Dirección Regional.',
    ]);

    const sinRegion = rechazo(
      await acciones.crearUnidad({
        tipo: 'DIRECCION_REGIONAL',
        codigo: 'DR-1',
        nombre: 'Dirección sin región',
        padreId: nacional.id,
      }),
    );
    expect(sinRegion.campos?.regionCodigo).toEqual(['Elija la región de la dirección regional.']);

    datos(
      await acciones.crearUnidad({
        tipo: 'OTRA',
        codigo: 'OT-1',
        nombre: 'Unidad de apoyo nacional',
        padreId: nacional.id,
      }),
    );
    expect(await unidad('OT-1')).toMatchObject({ ruta: '/nac/ot-1/', regionCodigo: null });
  });

  test('J.9 rechaza un código repetido y una segunda dirección regional en la misma región', async () => {
    const acciones = accionesComo(administrador());
    const nacional = await unidad('NAC');
    const r05 = await unidad('R05');

    const repetido = rechazo(
      await acciones.crearUnidad({
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: 'r08',
        nombre: 'Residencia con código repetido',
        padreId: r05.id,
      }),
    );
    expect(repetido.campos?.codigo).toEqual(['Ya existe una unidad con este código.']);

    const segunda = rechazo(
      await acciones.crearUnidad({
        tipo: 'DIRECCION_REGIONAL',
        codigo: 'DR-08',
        nombre: 'Otra dirección del Biobío',
        padreId: nacional.id,
        regionCodigo: '08',
      }),
    );
    expect(segunda.campos?.regionCodigo).toEqual([
      'La región ya tiene su dirección regional: Dirección Regional del Biobío.',
    ]);
    expect(await db.unidadOrganizacional.count()).toBe(17);
  });

  test('J.9 cambiar el código de una unidad actualiza la ruta de las que dependen de ella', async () => {
    const acciones = accionesComo(administrador());
    const residencia = await crearResidencia(acciones);
    const r08 = await unidad('R08');

    datos(
      await acciones.editarUnidad({
        id: r08.id,
        version: r08.version,
        codigo: 'R08-BIO',
        nombre: 'Dirección Regional del Biobío',
      }),
    );

    expect(await unidad('R08-BIO')).toMatchObject({
      id: r08.id,
      ruta: '/nac/r08-bio/',
      version: r08.version + 1,
    });
    expect(
      (await db.unidadOrganizacional.findUniqueOrThrow({ where: { id: residencia } })).ruta,
    ).toBe('/nac/r08-bio/rf-041/');
    expect(acciones.eventos.at(-1)).toMatchObject({
      accion: 'EDITAR',
      entidadId: r08.id,
      datosAntes: { codigo: 'R08' },
      datosDespues: { codigo: 'R08-BIO' },
    });
  });

  test('J.9 rechaza editar una unidad con una versión que ya cambió', async () => {
    const acciones = accionesComo(administrador());
    const r08 = await unidad('R08');
    datos(
      await acciones.editarUnidad({
        id: r08.id,
        version: r08.version,
        codigo: 'R08',
        nombre: 'Dirección Regional del Bío Bío',
      }),
    );

    const conflicto = rechazo(
      await acciones.editarUnidad({
        id: r08.id,
        version: r08.version,
        codigo: 'R08',
        nombre: 'Un nombre que no se guarda',
      }),
    );

    expect(conflicto.tipo).toBe('CONFLICTO');
    expect((await unidad('R08')).nombre).toBe('Dirección Regional del Bío Bío');
  });

  test('J.9 para desactivar una unidad se desactiva antes lo que depende de ella, y la Dirección Nacional no se desactiva', async () => {
    const acciones = accionesComo(administrador());
    const residencia = await crearResidencia(acciones);
    datos(
      await acciones.crearCentro({
        codigo: 'CR-041',
        nombre: 'Centro Los Aromos',
        unidadId: residencia,
      }),
    );
    const nacional = await unidad('NAC');
    const r08 = await unidad('R08');
    const aromos = await unidad('RF-041');

    const desactivar = (fila: { id: string; version: number }) =>
      acciones.cambiarEstadoDeUnidad({ id: fila.id, version: fila.version, activa: false });

    expect(rechazo(await desactivar(nacional)).mensaje).toBe(
      'La Dirección Nacional no se puede desactivar.',
    );
    expect(rechazo(await desactivar(r08)).mensaje).toBe(
      'Tiene 1 unidad activa que depende de ella. Desactívela primero.',
    );
    expect(rechazo(await desactivar(aromos)).mensaje).toBe(
      'Tiene 1 centro de responsabilidad activo. Desactívelo primero.',
    );

    const centro = await centroPorCodigo('CR-041');
    datos(
      await acciones.cambiarEstadoDeCentro({
        id: centro.id,
        version: centro.version,
        activa: false,
      }),
    );
    datos(await desactivar(aromos));

    // No se borra: queda desactivada, con su historia.
    expect(await unidad('RF-041')).toMatchObject({ activa: false, version: aromos.version + 1 });
    expect(acciones.eventos.at(-1)).toMatchObject({
      accion: 'CAMBIO_ESTADO',
      descripcion: 'Desactivó la unidad «Residencia Familiar Los Aromos RF-041» (RF-041)',
      datosAntes: { activa: true },
      datosDespues: { activa: false },
    });
  });

  test('J.9 una unidad con usuarios activos o con roles vigentes no se desactiva', async () => {
    const acciones = accionesComo(administrador());
    await crearResidencia(acciones);
    const aromos = await unidad('RF-041');
    const desactivar = async () => {
      const fila = await unidad('RF-041');
      return acciones.cambiarEstadoDeUnidad({ id: fila.id, version: fila.version, activa: false });
    };
    const { id: personaId } = await crearUsuarioDePrueba({
      nombre: 'Encargada de prueba',
      correo: 'encargada@ejemplo.cl',
      clave: 'clave-de-prueba-larga',
      unidadPrincipalId: aromos.id,
    });
    const usuarioActivo =
      'Tiene 1 usuario activo. Cámbiele la unidad principal o desactívelo primero.';

    expect(rechazo(await desactivar()).mensaje).toBe(usuarioActivo);
    // Un usuario bloqueado también cuenta: al desbloquearlo vuelve a ingresar.
    await db.user.update({ where: { id: personaId }, data: { estado: 'BLOQUEADO' } });
    expect(rechazo(await desactivar()).mensaje).toBe(usuarioActivo);

    // Desactivado, ya no cuenta; un rol vigente con alcance en ella, sí.
    await db.user.update({ where: { id: personaId }, data: { estado: 'INACTIVO' } });
    await db.$transaction(async (tx) => {
      await crearRolesDeSistema(tx);
      await asignarRolDeSistema(tx, {
        usuarioId: administradorId,
        nombreDeRol: 'Auditor',
        unidadId: aromos.id,
      });
    });
    expect(rechazo(await desactivar()).mensaje).toBe(
      'Hay 1 rol vigente con alcance en ella. Quítelo primero.',
    );

    // Un rol quitado termina su vigencia y deja de contar.
    const asignacion = await db.usuarioRol.findFirstOrThrow({ where: { unidadId: aromos.id } });
    await db.usuarioRol.update({
      where: { id: asignacion.id },
      data: { vigenteHasta: asignacion.vigenteDesde },
    });
    datos(await desactivar());
    expect(await unidad('RF-041')).toMatchObject({ activa: false });
  });

  test('J.9 una unidad desactivada no se ofrece para asignar ni recibe unidades nuevas, y se reactiva desde arriba', async () => {
    const usuario = administrador();
    const acciones = accionesComo(usuario);
    const residencia = await crearResidencia(acciones);
    const aromos = await unidad('RF-041');
    datos(
      await acciones.cambiarEstadoDeUnidad({
        id: residencia,
        version: aromos.version,
        activa: false,
      }),
    );
    const r08 = await unidad('R08');
    datos(
      await acciones.cambiarEstadoDeUnidad({ id: r08.id, version: r08.version, activa: false }),
    );

    const asignables = (await unidadesAsignables(usuario)).map((fila) => fila.codigo);
    expect(asignables).not.toContain('R08');
    expect(asignables).not.toContain('RF-041');

    const bajoDesactivada = rechazo(
      await acciones.crearUnidad({
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: 'RF-042',
        nombre: 'Residencia bajo una dirección desactivada',
        padreId: r08.id,
      }),
    );
    expect(bajoDesactivada.campos?.padreId).toEqual([
      'La unidad superior está desactivada. Elija una unidad activa.',
    ]);

    const reactivarAntes = rechazo(
      await acciones.cambiarEstadoDeUnidad({
        id: residencia,
        version: aromos.version + 1,
        activa: true,
      }),
    );
    expect(reactivarAntes.mensaje).toBe('La unidad superior está desactivada. Reactívela primero.');

    datos(
      await acciones.cambiarEstadoDeUnidad({
        id: r08.id,
        version: r08.version + 1,
        activa: true,
      }),
    );
    datos(
      await acciones.cambiarEstadoDeUnidad({
        id: residencia,
        version: aromos.version + 1,
        activa: true,
      }),
    );
    expect((await unidadesAsignables(usuario)).map((fila) => fila.codigo)).toContain('RF-041');
  });

  test('J.9 el listado de unidades sigue el árbol, con búsqueda, filtros, orden y paginación', async () => {
    const usuario = administrador();
    const acciones = accionesComo(usuario);
    const residencia = await crearResidencia(acciones);
    datos(
      await acciones.crearCentro({
        codigo: 'CR-041',
        nombre: 'Centro Los Aromos',
        unidadId: residencia,
      }),
    );

    const arbol = await listarUnidades(usuario, parametrosDeUnidades());
    expect(arbol.total).toBe(18);
    expect(arbol.filas.slice(0, 2).map((fila) => [fila.codigo, fila.nivel])).toEqual([
      ['NAC', 0],
      ['R01', 1],
    ]);

    const biobio = await listarUnidades(usuario, parametrosDeUnidades({ region: '08' }));
    expect(biobio.filas).toEqual([
      expect.objectContaining({ codigo: 'R08', nivel: 1, centrosActivos: 0 }),
      expect.objectContaining({
        codigo: 'RF-041',
        nivel: 2,
        superior: { codigo: 'R08', nombre: 'Dirección Regional del Biobío' },
        centrosActivos: 1,
        activa: true,
      }),
    ]);

    const busqueda = await listarUnidades(usuario, parametrosDeUnidades({ q: 'aromos' }));
    expect(busqueda.filas.map((fila) => fila.codigo)).toEqual(['RF-041']);
    const porTipo = await listarUnidades(
      usuario,
      parametrosDeUnidades({ tipo: 'RESIDENCIA_FAMILIAR' }),
    );
    expect(porTipo.filas.map((fila) => fila.codigo)).toEqual(['RF-041']);
    expect(
      (await listarUnidades(usuario, parametrosDeUnidades({ estado: 'desactivadas' }))).total,
    ).toBe(0);

    const porNombre = await listarUnidades(
      usuario,
      parametrosDeUnidades({ orden: 'nombre', dir: 'desc' }),
    );
    expect(porNombre.filas[0]?.nombre).toBe('Residencia Familiar Los Aromos RF-041');

    const segundaPagina = await listarUnidades(
      usuario,
      parametrosDeUnidades({ tamano: '10', pagina: '2' }),
    );
    expect(segundaPagina).toMatchObject({ total: 18 });
    expect(segundaPagina.filas).toHaveLength(8);
  });

  test('J.9 fuera de su alcance, un administrador regional no ve ni cambia unidades de otra región', async () => {
    const regional = administrador(SOLO_VALPARAISO);
    const acciones = accionesComo(regional);
    const r08 = await unidad('R08');

    const crear = rechazo(
      await acciones.crearUnidad({
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: 'RF-9',
        nombre: 'Residencia de otra región',
        padreId: r08.id,
      }),
    );
    const editar = rechazo(
      await acciones.editarUnidad({
        id: r08.id,
        version: r08.version,
        codigo: 'R08',
        nombre: 'Cambio desde otra región',
      }),
    );
    const desactivar = rechazo(
      await acciones.cambiarEstadoDeUnidad({ id: r08.id, version: r08.version, activa: false }),
    );
    for (const error of [crear, editar, desactivar]) {
      expect(error).toMatchObject({
        tipo: 'NO_ENCONTRADO',
        mensaje: 'No encontramos lo que busca.',
      });
    }
    expect(await unidad('R08')).toEqual(r08);
    expect(await db.unidadOrganizacional.count()).toBe(17);

    // Dentro de su región, sí.
    await crearResidencia(acciones, 'RF-501', 'R05');
    expect(
      (await listarUnidades(regional, parametrosDeUnidades())).filas.map((fila) => fila.codigo),
    ).toEqual(['R05', 'RF-501']);
    expect((await unidadesAsignables(regional)).map((fila) => fila.codigo)).toEqual([
      'R05',
      'RF-501',
    ]);
    expect(await obtenerUnidad(regional, r08.id)).toBeNull();
    expect(await obtenerUnidad(regional, 'no-es-un-identificador')).toBeNull();
  });
});

describe('D.1 centros de responsabilidad', () => {
  beforeEach(crearEstructura);

  test('D.1 crea un centro de responsabilidad ligado a una unidad activa y lo muestra en el catálogo', async () => {
    const usuario = administrador();
    const acciones = accionesComo(usuario);
    const residencia = await crearResidencia(acciones);

    const { id } = datos(
      await acciones.crearCentro({
        codigo: ' cr-041 ',
        nombre: 'Centro Los Aromos',
        unidadId: residencia,
      }),
    );

    expect(await centroPorCodigo('CR-041')).toMatchObject({
      id,
      nombre: 'Centro Los Aromos',
      unidadId: residencia,
      activo: true,
      creadoPorId: administradorId,
    });
    const catalogo = await listarCentros(
      usuario,
      leerParametrosDeListado({ q: 'aromos' }, LISTADO_DE_CENTROS),
    );
    expect(catalogo).toEqual({
      total: 1,
      filas: [
        {
          id,
          codigo: 'CR-041',
          nombre: 'Centro Los Aromos',
          activo: true,
          version: 0,
          unidad: {
            id: residencia,
            codigo: 'RF-041',
            nombre: 'Residencia Familiar Los Aromos RF-041',
            activa: true,
          },
        },
      ],
    });
    expect(await obtenerCentro(usuario, id)).toEqual(catalogo.filas[0]);
    expect(acciones.eventos.at(-1)).toMatchObject({
      modulo: 'centros_responsabilidad',
      accion: 'CREAR',
      entidadTipo: 'CentroResponsabilidad',
      entidadFolio: 'CR-041',
    });
  });

  test('D.1 rechaza un centro con código repetido o en una unidad desactivada', async () => {
    const acciones = accionesComo(administrador());
    const residencia = await crearResidencia(acciones);
    datos(
      await acciones.crearCentro({ codigo: 'CR-1', nombre: 'Centro uno', unidadId: residencia }),
    );

    const repetido = rechazo(
      await acciones.crearCentro({
        codigo: 'cr-1',
        nombre: 'Centro repetido',
        unidadId: residencia,
      }),
    );
    expect(repetido.campos?.codigo).toEqual([
      'Ya existe un centro de responsabilidad con este código.',
    ]);

    const r05 = await unidad('R05');
    datos(
      await acciones.cambiarEstadoDeUnidad({ id: r05.id, version: r05.version, activa: false }),
    );
    const enDesactivada = rechazo(
      await acciones.crearCentro({
        codigo: 'CR-2',
        nombre: 'Centro de Valparaíso',
        unidadId: r05.id,
      }),
    );
    expect(enDesactivada.campos?.unidadId).toEqual([
      'La unidad está desactivada. Elija una unidad activa.',
    ]);
    expect(await db.centroResponsabilidad.count()).toBe(1);
  });

  test('D.1 un centro de una unidad desactivada se reactiva después de reactivar la unidad', async () => {
    const acciones = accionesComo(administrador());
    const residencia = await crearResidencia(acciones);
    const { id } = datos(
      await acciones.crearCentro({ codigo: 'CR-1', nombre: 'Centro uno', unidadId: residencia }),
    );
    datos(await acciones.cambiarEstadoDeCentro({ id, version: 0, activa: false }));
    const aromos = await unidad('RF-041');
    datos(
      await acciones.cambiarEstadoDeUnidad({
        id: residencia,
        version: aromos.version,
        activa: false,
      }),
    );

    const antes = rechazo(await acciones.cambiarEstadoDeCentro({ id, version: 1, activa: true }));
    expect(antes).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'La unidad «Residencia Familiar Los Aromos RF-041» está desactivada. Reactívela primero.',
    });

    datos(
      await acciones.cambiarEstadoDeUnidad({
        id: residencia,
        version: aromos.version + 1,
        activa: true,
      }),
    );
    datos(await acciones.cambiarEstadoDeCentro({ id, version: 1, activa: true }));
    expect(await centroPorCodigo('CR-1')).toMatchObject({ activo: true, version: 2 });
  });

  test('D.1 edita el código y el nombre de un centro, con control de versión', async () => {
    const acciones = accionesComo(administrador());
    const residencia = await crearResidencia(acciones);
    const { id } = datos(
      await acciones.crearCentro({ codigo: 'CR-1', nombre: 'Centro uno', unidadId: residencia }),
    );

    datos(
      await acciones.editarCentro({
        id,
        version: 0,
        codigo: 'CR-100',
        nombre: 'Centro Los Aromos',
      }),
    );
    expect(await db.centroResponsabilidad.findUniqueOrThrow({ where: { id } })).toMatchObject({
      codigo: 'CR-100',
      nombre: 'Centro Los Aromos',
      version: 1,
    });
    expect(acciones.eventos.at(-1)).toMatchObject({
      accion: 'EDITAR',
      datosAntes: { codigo: 'CR-1', nombre: 'Centro uno' },
      datosDespues: { codigo: 'CR-100', nombre: 'Centro Los Aromos' },
    });

    const conflicto = rechazo(
      await acciones.editarCentro({ id, version: 0, codigo: 'CR-100', nombre: 'Otro nombre' }),
    );
    expect(conflicto.tipo).toBe('CONFLICTO');
  });

  test('D.1 fuera de su alcance, un administrador regional no ve ni cambia centros de otra región', async () => {
    const nacional = accionesComo(administrador());
    const r08 = await unidad('R08');
    const { id } = datos(
      await nacional.crearCentro({
        codigo: 'CR-08',
        nombre: 'Centro regional del Biobío',
        unidadId: r08.id,
      }),
    );
    const regional = administrador(SOLO_VALPARAISO);
    const acciones = accionesComo(regional);

    const errores = [
      rechazo(
        await acciones.crearCentro({ codigo: 'CR-9', nombre: 'Centro ajeno', unidadId: r08.id }),
      ),
      rechazo(
        await acciones.editarCentro({ id, version: 0, codigo: 'CR-08', nombre: 'Cambio ajeno' }),
      ),
      rechazo(await acciones.cambiarEstadoDeCentro({ id, version: 0, activa: false })),
    ];

    for (const error of errores) expect(error.tipo).toBe('NO_ENCONTRADO');
    expect(await centroPorCodigo('CR-08')).toMatchObject({
      nombre: 'Centro regional del Biobío',
      activo: true,
      version: 0,
    });
    expect(await db.centroResponsabilidad.count()).toBe(1);
    expect(await obtenerCentro(regional, id)).toBeNull();
    expect(
      (await listarCentros(regional, leerParametrosDeListado({}, LISTADO_DE_CENTROS))).total,
    ).toBe(0);
  });
});

describe('L.5 carga masiva de unidades', () => {
  test('L.5 revisa un CSV sin guardar nada, muestra el resultado de cada fila y luego carga todas', async () => {
    await crearEstructura();
    const acciones = accionesComo(administrador());
    // Excel en español guarda el CSV con punto y coma.
    const archivo = archivoCsv([
      'Código;Nombre;Tipo;Código superior;Región',
      'RF-100;Residencia Familiar Concepción;Residencia Familiar;R08;',
      'FAE-200;Programa FAE Talcahuano;Programa FAE;r08;',
      'OT-300;Unidad de Apoyo Regional;Otra unidad;R08;Biobío',
    ]);

    const revision = datos(await acciones.revisarCarga({ archivo }));
    expect(revision).toMatchObject({ validas: 3, conErrores: 0 });
    expect(
      revision.filas.map((fila) => [fila.fila, fila.codigo, fila.tipoDeUnidad, fila.errores]),
    ).toEqual([
      [2, 'RF-100', 'RESIDENCIA_FAMILIAR', []],
      [3, 'FAE-200', 'PROGRAMA_FAE', []],
      [4, 'OT-300', 'OTRA', []],
    ]);
    expect(await db.unidadOrganizacional.count()).toBe(17);

    expect(datos(await acciones.cargarUnidades({ archivo }))).toEqual({ creadas: 3 });
    const creadas = await db.unidadOrganizacional.findMany({
      where: { codigo: { in: ['RF-100', 'FAE-200', 'OT-300'] } },
      orderBy: { codigo: 'asc' },
    });
    expect(
      creadas.map((fila) => [fila.codigo, fila.ruta, fila.regionCodigo, fila.creadoPorId]),
    ).toEqual([
      ['FAE-200', '/nac/r08/fae-200/', '08', administradorId],
      ['OT-300', '/nac/r08/ot-300/', '08', administradorId],
      ['RF-100', '/nac/r08/rf-100/', '08', administradorId],
    ]);
    expect(acciones.eventos.filter((evento) => evento.accion === 'CARGA_MASIVA')).toHaveLength(3);
  });

  test('L.5 una unidad del archivo puede depender de otra del mismo archivo, aunque venga más abajo', async () => {
    // Solo existe la Dirección Nacional, que crea la preparación de cada prueba.
    const acciones = accionesComo(administrador());
    const archivo = archivoCsv([
      'codigo,nombre,tipo,codigo_superior,region',
      'RF-1,Residencia Familiar Chillán,Residencia Familiar,R16,',
      'R16,Dirección Regional de Ñuble,Dirección Regional,NAC,Región de Ñuble',
    ]);

    expect(datos(await acciones.cargarUnidades({ archivo }))).toEqual({ creadas: 2 });
    expect(await unidad('R16')).toMatchObject({ ruta: '/nac/r16/', regionCodigo: '16' });
    expect(await unidad('RF-1')).toMatchObject({ ruta: '/nac/r16/rf-1/', regionCodigo: '16' });
  });

  test('L.5 la vista previa muestra el error de cada fila y, si hay uno, no se carga ninguna', async () => {
    await crearEstructura();
    const acciones = accionesComo(administrador());
    const archivo = archivoCsv([
      'codigo,nombre,tipo,codigo superior,region',
      'RF 1,Residencia con espacio,Residencia Familiar,R08,',
      'RF-2,Re,Residencia Familiar,R08,',
      'RF-3,Residencia de tipo desconocido,Hogar,R98,',
      'RF-4,Residencia sin superior,Residencia Familiar,,',
      'R08,Residencia con código existente,Residencia Familiar,R05,',
      'DR-9,Otra dirección del Biobío,Dirección Regional,NAC,8',
      'RF-9,Residencia bajo una fila con errores,Residencia Familiar,DR-9,',
      'RF-5,Residencia bajo la nacional,Residencia Familiar,NAC,',
      'RF-6,Residencia repetida,Residencia Familiar,R08,',
      'RF-6,Residencia repetida otra vez,Residencia Familiar,R08,',
      'RF-7,Residencia bajo un código inexistente,Residencia Familiar,R99,',
      'RF-8,Residencia sin errores,Residencia Familiar,R08,',
    ]);

    const revision = datos(await acciones.revisarCarga({ archivo }));

    expect(Object.fromEntries(revision.filas.map((fila) => [fila.fila, fila.errores]))).toEqual({
      2: ['Código: Use hasta 20 letras, números o guiones, sin espacios.'],
      3: ['Nombre: debe tener entre 3 y 150 caracteres.'],
      // Todos los errores de la fila a la vez: el tipo y el superior.
      4: [
        'Tipo: use Dirección Regional, Residencia Familiar, Programa de Familias de Acogida u Otra.',
        SUPERIOR_NO_DISPONIBLE,
      ],
      5: ['Código superior: indique la unidad de la que depende.'],
      6: ['Código: ya existe una unidad con este código.'],
      7: ['Región: ya tiene su dirección regional (Dirección Regional del Biobío).'],
      8: ['Código superior: la fila 7 tiene errores.'],
      9: [
        'Código superior: Una unidad de tipo Residencia Familiar debe depender de Dirección Regional.',
      ],
      10: ['Código: se repite en las filas 10, 11.'],
      11: ['Código: se repite en las filas 10, 11.'],
      12: [SUPERIOR_NO_DISPONIBLE],
      13: [],
    });
    expect(revision).toMatchObject({ validas: 1, conErrores: 11 });

    const carga = rechazo(await acciones.cargarUnidades({ archivo }));
    expect(carga).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje:
        'El archivo tiene filas con errores. Corríjalas, revise el archivo de nuevo y vuelva a cargarlo.',
    });
    expect(await db.unidadOrganizacional.count()).toBe(17);
  });

  test('L.5 carga unidades desde un archivo Excel (.xlsx)', async () => {
    await crearEstructura();
    const acciones = accionesComo(administrador());
    const archivo = new File([readFileSync('tests/datos/cargas/unidades.xlsx')], 'unidades.xlsx');

    const revision = datos(await acciones.revisarCarga({ archivo }));
    expect(
      revision.filas.map((fila) => [fila.codigo, fila.tipoDeUnidad, fila.codigoSuperior]),
    ).toEqual([
      ['RF-500', 'RESIDENCIA_FAMILIAR', 'R09'],
      ['FAE-501', 'PROGRAMA_FAE', 'R09'],
      ['7001', 'OTRA', 'R09'],
    ]);
    expect(revision.conErrores).toBe(0);

    expect(datos(await acciones.cargarUnidades({ archivo }))).toEqual({ creadas: 3 });
    expect(await unidad('7001')).toMatchObject({ ruta: '/nac/r09/7001/', regionCodigo: '09' });
  });

  test('L.5 explica por qué no puede leer un archivo', async () => {
    const acciones = accionesComo(administrador());
    const motivo = async (archivo: unknown) =>
      rechazo(await acciones.revisarCarga({ archivo })).campos?.archivo;
    const filasDeMas = Array.from(
      { length: 5001 },
      (_, indice) => `RF-${indice},Residencia,Residencia Familiar,R08`,
    );
    // «Peñalolén» guardado en Latin-1: la «ñ» es el byte 0xF1, que no es UTF-8 válido.
    const latin1 = new Uint8Array([
      ...new TextEncoder().encode(
        ['codigo,nombre,tipo,codigo superior', 'RF-1,Residencia Pe'].join(String.fromCharCode(10)),
      ),
      0xf1,
      ...new TextEncoder().encode('alolen,Residencia Familiar,R13'),
    ]);

    expect(await motivo('unidades.csv')).toEqual(['Elija un archivo Excel (.xlsx) o CSV (.csv).']);
    expect(await motivo(new File(['codigo'], 'unidades.txt'))).toEqual([
      'Suba un archivo Excel (.xlsx) o CSV (.csv).',
    ]);
    expect(await motivo(new File(['codigo,nombre'], 'unidades.xlsx'))).toEqual([
      'El archivo no es un Excel válido (.xlsx).',
    ]);
    expect(await motivo(new File([latin1], 'unidades.csv'))).toEqual([
      'El archivo CSV debe estar guardado en UTF-8.',
    ]);
    expect(await motivo(archivoCsv(['codigo,nombre', 'RF-1,Residencia']))).toEqual([
      'Faltan columnas en la primera fila: tipo, código superior.',
    ]);
    expect(await motivo(archivoCsv(['codigo,nombre,tipo,codigo superior']))).toEqual([
      'El archivo no tiene filas para cargar.',
    ]);
    expect(await motivo(archivoCsv(['codigo,nombre,tipo,codigo superior', ...filasDeMas]))).toEqual(
      ['El archivo tiene 5001 filas: el máximo es 5000.'],
    );
    expect(await motivo(new File([new Uint8Array(1024 * 1024 + 1)], 'unidades.csv'))).toEqual([
      'El archivo puede pesar hasta 1 MB.',
    ]);
  });

  test('L.5 fuera de su alcance, la carga no acepta unidades bajo una unidad de otra región', async () => {
    await crearEstructura();
    const acciones = accionesComo(administrador(SOLO_VALPARAISO));
    const archivo = archivoCsv([
      'codigo,nombre,tipo,codigo superior',
      'RF-9,Residencia de otra región,Residencia Familiar,R08',
      'RF-10,Residencia bajo un código inexistente,Residencia Familiar,R99',
    ]);

    const revision = datos(await acciones.revisarCarga({ archivo }));

    // Una unidad de otra región y una que no existe reciben el mismo mensaje.
    expect(revision.filas.map((fila) => fila.errores)).toEqual([
      [SUPERIOR_NO_DISPONIBLE],
      [SUPERIOR_NO_DISPONIBLE],
    ]);
    expect(rechazo(await acciones.cargarUnidades({ archivo })).tipo).toBe('REGLA_DE_NEGOCIO');
    expect(await db.unidadOrganizacional.count()).toBe(17);
  });
});

describe('J.9 D.1 L.5 permisos', () => {
  test('J.9 D.1 L.5 sin el permiso admin.unidades no se ejecuta ninguna acción de unidades, centros ni carga masiva', async () => {
    await crearEstructura();
    const r08 = await unidad('R08');
    const acciones = accionesComo(administrador(TODO_EL_PAIS, ['admin.usuarios']));
    const archivo = archivoCsv([
      'codigo,nombre,tipo,codigo superior',
      'RF-1,Residencia Familiar Los Aromos,Residencia Familiar,R08',
    ]);
    const estado = { id: r08.id, version: r08.version, activa: false };
    const edicion = { id: r08.id, version: r08.version, codigo: 'R08', nombre: 'Otro nombre' };

    const resultados: ResultadoDeAccion<unknown>[] = [
      await acciones.crearUnidad({
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: 'RF-1',
        nombre: 'Residencia Familiar Los Aromos',
        padreId: r08.id,
      }),
      await acciones.editarUnidad(edicion),
      await acciones.cambiarEstadoDeUnidad(estado),
      await acciones.revisarCarga({ archivo }),
      await acciones.cargarUnidades({ archivo }),
      await acciones.crearCentro({ codigo: 'CR-1', nombre: 'Centro uno', unidadId: r08.id }),
      await acciones.editarCentro(edicion),
      await acciones.cambiarEstadoDeCentro(estado),
    ];

    for (const resultado of resultados) {
      expect(rechazo(resultado)).toMatchObject({
        tipo: 'SIN_PERMISO',
        mensaje: 'No tiene permiso para esta acción.',
      });
    }
    expect(acciones.eventos).toHaveLength(8);
    expect(acciones.eventos.every((evento) => evento.resultado === 'DENEGADO')).toBe(true);
    expect(await unidad('R08')).toEqual(r08);
    expect(await db.unidadOrganizacional.count()).toBe(17);
    expect(await db.centroResponsabilidad.count()).toBe(0);
  });
});
