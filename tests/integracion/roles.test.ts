import { afterAll, beforeEach, describe, expect, test } from 'vitest';

import { rutasVisibles } from '@/components/estructura/menu-principal';
import { leerParametrosDeListado } from '@/lib/listados';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
  type EventoDeBitacora,
} from '@/server/acciones/cliente';
import { accionesDeRoles } from '@/server/acciones/definiciones/roles';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import {
  LISTADO_DE_ASIGNACIONES,
  LISTADO_DE_ROLES,
  listarAsignacionesDeRol,
  listarRoles,
  obtenerRol,
} from '@/server/consultas/roles';
import {
  LISTADO_DE_CENTROS,
  LISTADO_DE_UNIDADES,
  listarCentros,
  listarUnidades,
  obtenerCentro,
  obtenerUnidad,
} from '@/server/consultas/unidades';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import { CLAVES_DE_PERMISO, PERMISOS, type ClaveDePermiso } from '@/server/permisos/catalogo';
import { cargarContexto } from '@/server/permisos/contexto';
import { ROL_DEL_ADMINISTRADOR, ROLES_INICIALES } from '@/server/permisos/roles-iniciales';
import { NO_CAMBIA_SUS_ROLES, NO_CAMBIA_UN_ROL_QUE_TIENE } from '@/server/permisos/segregacion';
import { tieneAlcanceNacional } from '@/server/permisos/verificar';
import { crearRegistro } from '@/server/registro';
import {
  asignarRolDeSistema,
  crearRolesDeSistema,
  sincronizarPermisos,
} from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';
import { CUENTA_DEMO_PROTEGIDA, marcarComoCuentaDemo } from '@/server/servicios/usuarios';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Roles, permisos y alcance (T1.4: B.1, B.2, L.2, J.9). Cada acción arma el contexto del usuario con
 * sus roles vigentes en la base, como lo hace la sesión en cada petición: un cambio en la matriz o en
 * las asignaciones rige desde la acción siguiente.
 */

type Persona = { id: string; nombre: string; correo: string };

const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };

let administrador: Persona;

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

function rolPorNombre(nombre: string) {
  return db.rol.findUniqueOrThrow({ where: { nombre } });
}

/** Copia el catálogo de permisos como al iniciar el servidor: en una transacción. */
function sincronizar() {
  return db.$transaction((tx) => sincronizarPermisos(tx));
}

/** Claves de la matriz de un rol, en orden alfabético. */
async function clavesDe(rolId: string): Promise<string[]> {
  const filas = await db.rolPermiso.findMany({
    where: { rolId },
    select: { permiso: { select: { clave: true } } },
  });
  return filas.map(({ permiso }) => permiso.clave).sort();
}

/** Contexto del usuario como lo arma la sesión: con sus roles vigentes en la base. */
function contextoDe(persona: Persona): Promise<ContextoDeUsuario> {
  return cargarContexto(db, persona, new Date());
}

/** Las acciones ejecutadas como `persona`, con la bitácora en memoria. */
function accionesComo(persona: Persona) {
  const eventos: EventoDeBitacora[] = [];
  const definirAccion = crearClienteDeAcciones({
    obtenerSesion: () => contextoDe(persona),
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
  return {
    eventos,
    crearRol: definirAccion(accionesDeRoles.crearRol),
    editarRol: definirAccion(accionesDeRoles.editarRol),
    cambiarEstadoDeRol: definirAccion(accionesDeRoles.cambiarEstadoDeRol),
    asignarRol: definirAccion(accionesDeRoles.asignarRol),
    quitarRol: definirAccion(accionesDeRoles.quitarRol),
    crearUnidad: definirAccion(accionesDeUnidades.crearUnidad),
    cambiarEstadoDeUnidad: definirAccion(accionesDeUnidades.cambiarEstadoDeUnidad),
    crearCentro: definirAccion(accionesDeUnidades.crearCentro),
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

/** `quien` crea un rol con esas claves y entrega su identificador. */
async function crearRolComo(
  quien: Persona,
  nombre: string,
  permisos: readonly ClaveDePermiso[],
): Promise<string> {
  return datos(await accionesComo(quien).crearRol({ nombre, descripcion: '', permisos })).id;
}

/** `quien` asigna el rol al usuario de `correo` con alcance en la unidad `codigo`. */
async function asignarComo(
  quien: Persona,
  rolId: string,
  correo: string,
  codigo: string,
): Promise<string> {
  const { id: unidadId } = await unidad(codigo);
  return datos(await accionesComo(quien).asignarRol({ rolId, correo, unidadId })).id;
}

function residencia(codigo: string, padreId: string) {
  return {
    tipo: 'RESIDENCIA_FAMILIAR' as const,
    codigo,
    nombre: `Residencia Familiar ${codigo}`,
    padreId,
  };
}

const parametrosDeRoles = () => leerParametrosDeListado({}, LISTADO_DE_ROLES);
const parametrosDeAsignaciones = () => leerParametrosDeListado({}, LISTADO_DE_ASIGNACIONES);

describe('L.2 B.2 roles y matriz de permisos', () => {
  test('L.2 J.9 B.1 el administrador crea un rol nuevo con su matriz y lo asigna a un usuario con alcance en una unidad', async () => {
    const persona = await crearPersona('Encargada de prueba', 'encargada@ejemplo.cl');
    const acciones = accionesComo(administrador);
    const r08 = await unidad('R08');

    const { id } = datos(
      await acciones.crearRol({
        nombre: '  Apoyo de unidades  ',
        descripcion: 'Mantiene las unidades de su región.',
        permisos: ['tarjetas.ver', 'admin.unidades', 'tarjetas.ver'],
      }),
    );
    const { id: asignacionId } = datos(
      await acciones.asignarRol({ rolId: id, correo: ' ENCARGADA@ejemplo.cl ', unidadId: r08.id }),
    );

    expect(await db.rol.findUniqueOrThrow({ where: { id } })).toMatchObject({
      nombre: 'Apoyo de unidades',
      descripcion: 'Mantiene las unidades de su región.',
      esSistema: false,
      activo: true,
      version: 0,
      creadoPorId: administrador.id,
    });
    expect(await clavesDe(id)).toEqual(['admin.unidades', 'tarjetas.ver']);
    expect(await db.usuarioRol.findUniqueOrThrow({ where: { id: asignacionId } })).toMatchObject({
      usuarioId: persona.id,
      rolId: id,
      unidadId: r08.id,
      vigenteHasta: null,
      creadoPorId: administrador.id,
    });

    const contexto = await contextoDe(persona);
    expect(contexto.rol).toBe('Apoyo de unidades');
    expect([...contexto.permisos].sort()).toEqual(['admin.unidades', 'tarjetas.ver']);
    expect(contexto.alcances.get('admin.unidades')).toEqual(['/nac/r08/']);

    const delAdministrador = await contextoDe(administrador);
    const listado = await listarRoles(
      delAdministrador,
      leerParametrosDeListado({ q: 'apoyo' }, LISTADO_DE_ROLES),
    );
    expect(listado).toEqual({
      total: 1,
      filas: [
        {
          id,
          nombre: 'Apoyo de unidades',
          descripcion: 'Mantiene las unidades de su región.',
          esSistema: false,
          activo: true,
          permisos: 2,
          usuarios: 1,
        },
      ],
    });
    const asignaciones = await listarAsignacionesDeRol(
      delAdministrador,
      id,
      parametrosDeAsignaciones(),
    );
    expect(asignaciones.filas).toEqual([
      expect.objectContaining({
        id: asignacionId,
        usuario: { id: persona.id, nombre: 'Encargada de prueba', correo: 'encargada@ejemplo.cl' },
        unidad: { codigo: 'R08', nombre: 'Dirección Regional del Biobío' },
      }),
    ]);

    expect(acciones.eventos).toEqual([
      expect.objectContaining({
        resultado: 'OK',
        modulo: 'roles',
        accion: 'CREAR',
        entidadTipo: 'Rol',
        entidadId: id,
        entidadFolio: 'Apoyo de unidades',
        descripcion: 'Creó el rol «Apoyo de unidades»',
        datosDespues: {
          nombre: 'Apoyo de unidades',
          descripcion: 'Mantiene las unidades de su región.',
          permisos: CLAVES_DE_PERMISO.filter(
            (clave) => clave === 'tarjetas.ver' || clave === 'admin.unidades',
          ),
        },
      }),
      expect.objectContaining({
        resultado: 'OK',
        modulo: 'usuarios',
        accion: 'ASIGNAR_ROL',
        entidadTipo: 'UsuarioRol',
        entidadId: asignacionId,
        entidadFolio: 'encargada@ejemplo.cl',
        descripcion:
          'Asignó el rol «Apoyo de unidades» a Encargada de prueba con alcance en Dirección Regional del Biobío',
      }),
    ]);
  });

  test('B.2 quitar un permiso a un rol oculta la opción del menú y hace fallar la acción', async () => {
    const persona = await crearPersona('Encargada de prueba', 'encargada@ejemplo.cl');
    const rolId = await crearRolComo(administrador, 'Apoyo de unidades', [
      'admin.unidades',
      'tarjetas.ver',
    ]);
    await asignarComo(administrador, rolId, persona.correo, 'R08');
    const r08 = await unidad('R08');
    const deLaPersona = accionesComo(persona);

    datos(await deLaPersona.crearUnidad(residencia('RF-801', r08.id)));
    expect(rutasVisibles((await contextoDe(persona)).permisos)).toContain('/administracion');

    const administracion = accionesComo(administrador);
    datos(
      await administracion.editarRol({
        id: rolId,
        version: 0,
        nombre: 'Apoyo de unidades',
        descripcion: '',
        permisos: ['tarjetas.ver'],
      }),
    );

    expect(await clavesDe(rolId)).toEqual(['tarjetas.ver']);
    const visibles = rutasVisibles((await contextoDe(persona)).permisos);
    expect(visibles).not.toContain('/administracion');
    expect(visibles).toContain('/tarjetas');
    expect(rechazo(await deLaPersona.crearUnidad(residencia('RF-802', r08.id)))).toMatchObject(
      SIN_PERMISO,
    );
    expect(await db.unidadOrganizacional.count({ where: { codigo: 'RF-802' } })).toBe(0);
    expect(administracion.eventos).toEqual([
      expect.objectContaining({
        resultado: 'OK',
        modulo: 'roles',
        accion: 'EDITAR',
        descripcion: 'Editó el rol «Apoyo de unidades»',
        datosAntes: {
          permisos: CLAVES_DE_PERMISO.filter(
            (clave) => clave === 'tarjetas.ver' || clave === 'admin.unidades',
          ),
        },
        datosDespues: { permisos: ['tarjetas.ver'] },
      }),
    ]);
  });

  test('L.2 rechaza un nombre de rol repetido, sin distinguir mayúsculas, y un permiso que no está en el catálogo', async () => {
    const acciones = accionesComo(administrador);

    const repetido = rechazo(
      await acciones.crearRol({ nombre: 'revisor', descripcion: '', permisos: [] }),
    );
    expect(repetido).toMatchObject({
      tipo: 'VALIDACION',
      campos: { nombre: ['Ya existe un rol con este nombre.'] },
    });
    const inventado = rechazo(
      await acciones.crearRol({
        nombre: 'Rol con un permiso inventado',
        descripcion: '',
        permisos: ['tarjetas.ver', 'tarjetas.borrar'],
      }),
    );
    expect(inventado.campos?.permisos).toEqual([
      'Hay permisos que no existen. Recargue la página e intente de nuevo.',
    ]);
    const corto = rechazo(
      await acciones.crearRol({ nombre: ' ab ', descripcion: '', permisos: [] }),
    );
    expect(corto.campos?.nombre).toEqual(['Ingrese un nombre de al menos 3 caracteres.']);

    // Al editar, tampoco toma el nombre de otro rol.
    const rolId = await crearRolComo(administrador, 'Apoyo de unidades', ['tarjetas.ver']);
    const editado = rechazo(
      await acciones.editarRol({
        id: rolId,
        version: 0,
        nombre: 'AUDITOR',
        descripcion: '',
        permisos: ['tarjetas.ver'],
      }),
    );
    expect(editado.campos?.nombre).toEqual(['Ya existe un rol con este nombre.']);
    expect(await db.rol.count()).toBe(ROLES_INICIALES.length + 1);
  });

  test('L.2 un rol de sistema conserva su nombre y no se desactiva, pero su matriz se edita', async () => {
    const acciones = accionesComo(administrador);
    const revisor = await rolPorNombre('Revisor');
    const claves = await clavesDe(revisor.id);
    const edicion = {
      id: revisor.id,
      version: revisor.version,
      nombre: revisor.nombre,
      descripcion: revisor.descripcion,
    };

    const renombrar = rechazo(
      await acciones.editarRol({ ...edicion, nombre: 'Revisor regional', permisos: claves }),
    );
    expect(renombrar).toMatchObject({
      tipo: 'VALIDACION',
      campos: { nombre: ['El nombre de un rol de sistema no se cambia.'] },
    });
    const desactivar = rechazo(
      await acciones.cambiarEstadoDeRol({
        id: revisor.id,
        version: revisor.version,
        activo: false,
      }),
    );
    expect(desactivar).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'Un rol de sistema no se desactiva.',
    });

    const sinExportar = claves.filter((clave) => clave !== 'reportes.exportar');
    datos(await acciones.editarRol({ ...edicion, permisos: sinExportar }));

    expect(await clavesDe(revisor.id)).toEqual(sinExportar);
    expect(await rolPorNombre('Revisor')).toMatchObject({
      esSistema: true,
      activo: true,
      version: revisor.version + 1,
    });
  });

  test('L.2 un rol creado en la plataforma se desactiva solo si nadie lo tiene vigente, y desactivado no se asigna ni da permisos', async () => {
    const persona = await crearPersona('Encargada de prueba', 'encargada@ejemplo.cl');
    const acciones = accionesComo(administrador);
    const rolId = await crearRolComo(administrador, 'Apoyo de unidades', ['admin.unidades']);
    const asignacionId = await asignarComo(administrador, rolId, persona.correo, 'R08');
    const r08 = await unidad('R08');

    expect(
      rechazo(await acciones.cambiarEstadoDeRol({ id: rolId, version: 0, activo: false })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: '1 usuario tiene este rol vigente. Quíteselo antes de desactivar el rol.',
    });

    datos(await acciones.quitarRol({ id: asignacionId }));
    datos(await acciones.cambiarEstadoDeRol({ id: rolId, version: 0, activo: false }));
    expect(await db.rol.findUniqueOrThrow({ where: { id: rolId } })).toMatchObject({
      activo: false,
      version: 1,
    });
    expect(
      rechazo(await acciones.asignarRol({ rolId, correo: persona.correo, unidadId: r08.id })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El rol está desactivado. Reactívelo antes de asignarlo.',
    });

    // Si dos administradores se cruzan, puede quedar vigente la asignación de un rol desactivado:
    // no da permisos mientras el rol siga desactivado.
    await db.usuarioRol.create({ data: { usuarioId: persona.id, rolId, unidadId: r08.id } });
    expect((await contextoDe(persona)).permisos.size).toBe(0);

    datos(await acciones.cambiarEstadoDeRol({ id: rolId, version: 1, activo: true }));
    expect((await contextoDe(persona)).permisos).toEqual(new Set(['admin.unidades']));
    expect(
      acciones.eventos
        .filter((evento) => evento.accion === 'CAMBIO_ESTADO' && evento.resultado === 'OK')
        .map((evento) => evento.descripcion),
    ).toEqual(['Desactivó el rol «Apoyo de unidades»', 'Reactivó el rol «Apoyo de unidades»']);
  });

  test('L.2 rechaza editar un rol con una versión que ya cambió', async () => {
    const acciones = accionesComo(administrador);
    const rolId = await crearRolComo(administrador, 'Apoyo de unidades', ['tarjetas.ver']);
    const edicion = { id: rolId, version: 0, nombre: 'Apoyo de unidades', descripcion: '' };

    datos(await acciones.editarRol({ ...edicion, permisos: ['tarjetas.ver', 'saldos.ver'] }));
    const conflicto = rechazo(await acciones.editarRol({ ...edicion, permisos: ['tarjetas.ver'] }));

    expect(conflicto).toMatchObject({
      tipo: 'CONFLICTO',
      mensaje:
        'Otra persona modificó este registro mientras usted trabajaba. Recargue la página e intente de nuevo.',
    });
    expect(await clavesDe(rolId)).toEqual(['saldos.ver', 'tarjetas.ver']);
  });
});

describe('B.1 asignación de roles', () => {
  test('B.1 quitar un rol cierra su vigencia, conserva la asignación como historia y el usuario pierde sus permisos', async () => {
    const persona = await crearPersona('Encargada de prueba', 'encargada@ejemplo.cl');
    const acciones = accionesComo(administrador);
    const rolId = await crearRolComo(administrador, 'Apoyo de unidades', ['admin.unidades']);
    const asignacionId = await asignarComo(administrador, rolId, persona.correo, 'R08');

    datos(await acciones.quitarRol({ id: asignacionId }));

    const asignacion = await db.usuarioRol.findUniqueOrThrow({ where: { id: asignacionId } });
    expect(asignacion.vigenteHasta).toBeInstanceOf(Date);
    expect(asignacion.vigenteHasta?.getTime()).toBeGreaterThanOrEqual(
      asignacion.vigenteDesde.getTime(),
    );
    const contexto = await contextoDe(persona);
    expect(contexto.rol).toBeNull();
    expect(contexto.permisos.size).toBe(0);
    const delAdministrador = await contextoDe(administrador);
    expect(
      (await listarAsignacionesDeRol(delAdministrador, rolId, parametrosDeAsignaciones())).total,
    ).toBe(0);
    expect((await listarRoles(delAdministrador, parametrosDeRoles())).filas).toContainEqual(
      expect.objectContaining({ id: rolId, usuarios: 0 }),
    );
    expect(rechazo(await acciones.quitarRol({ id: asignacionId }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El usuario ya no tiene este rol. Recargue la página.',
    });

    // Se le puede volver a asignar: la asignación anterior sigue como historia.
    await asignarComo(administrador, rolId, persona.correo, 'R08');
    expect(await db.usuarioRol.count({ where: { usuarioId: persona.id } })).toBe(2);
    expect(acciones.eventos[0]).toMatchObject({
      resultado: 'OK',
      modulo: 'usuarios',
      accion: 'QUITAR_ROL',
      entidadTipo: 'UsuarioRol',
      entidadId: asignacionId,
      entidadFolio: 'encargada@ejemplo.cl',
      descripcion:
        'Quitó el rol «Apoyo de unidades» a Encargada de prueba con alcance en Dirección Regional del Biobío',
      datosAntes: { vigenteHasta: null },
    });
  });

  test('B.1 rechaza un rol repetido en la misma unidad, una unidad desactivada, un correo sin usuario y un usuario desactivado', async () => {
    const persona = await crearPersona('Encargada de prueba', 'encargada@ejemplo.cl');
    const otra = await crearPersona('Revisora de prueba', 'revisora@ejemplo.cl');
    const acciones = accionesComo(administrador);
    const rolId = await crearRolComo(administrador, 'Apoyo de unidades', ['admin.unidades']);
    await asignarComo(administrador, rolId, persona.correo, 'R08');
    const r08 = await unidad('R08');

    expect(
      rechazo(await acciones.asignarRol({ rolId, correo: persona.correo, unidadId: r08.id })),
    ).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El usuario ya tiene este rol con alcance en esa unidad.',
    });
    // El mismo rol sí puede tenerlo en otra unidad.
    await asignarComo(administrador, rolId, persona.correo, 'R05');

    const sinUsuario = rechazo(
      await acciones.asignarRol({ rolId, correo: 'nadie@ejemplo.cl', unidadId: r08.id }),
    );
    expect(sinUsuario.campos?.correo).toEqual(['No hay un usuario con ese correo.']);
    const malEscrito = rechazo(
      await acciones.asignarRol({ rolId, correo: 'no es un correo', unidadId: r08.id }),
    );
    expect(malEscrito.campos?.correo).toEqual(['Ingrese un correo válido.']);

    const { id: residenciaId } = datos(await acciones.crearUnidad(residencia('RF-801', r08.id)));
    datos(await acciones.cambiarEstadoDeUnidad({ id: residenciaId, version: 0, activa: false }));
    const enDesactivada = rechazo(
      await acciones.asignarRol({ rolId, correo: otra.correo, unidadId: residenciaId }),
    );
    expect(enDesactivada.campos?.unidadId).toEqual([
      'La unidad está desactivada. Elija una unidad activa.',
    ]);

    await db.user.update({ where: { id: otra.id }, data: { estado: 'INACTIVO' } });
    const desactivado = rechazo(
      await acciones.asignarRol({ rolId, correo: otra.correo, unidadId: r08.id }),
    );
    expect(desactivado.campos?.correo).toEqual(['El usuario está desactivado.']);

    expect(await db.usuarioRol.count({ where: { rolId } })).toBe(2);
  });

  test('B.1 un usuario con varios roles suma sus permisos, cada uno con el alcance de su asignación', async () => {
    const persona = await crearPersona('Encargada de prueba', 'encargada@ejemplo.cl');
    const deUnidades = await crearRolComo(administrador, 'Apoyo de unidades', [
      'admin.unidades',
      'tarjetas.ver',
    ]);
    const deSaldos = await crearRolComo(administrador, 'Consulta de saldos', [
      'saldos.ver',
      'tarjetas.ver',
    ]);
    await asignarComo(administrador, deUnidades, persona.correo, 'R08');
    await asignarComo(administrador, deSaldos, persona.correo, 'R05');

    const contexto = await contextoDe(persona);
    expect(contexto.rol).toBe('Apoyo de unidades, Consulta de saldos');
    expect(contexto.alcances).toEqual(
      new Map([
        ['tarjetas.ver', ['/nac/r05/', '/nac/r08/']],
        ['saldos.ver', ['/nac/r05/']],
        ['admin.unidades', ['/nac/r08/']],
      ]),
    );

    // Con alcance en la Dirección Nacional, la asignación cubre todo el país.
    await asignarComo(administrador, deSaldos, persona.correo, 'NAC');
    const ampliado = await contextoDe(persona);
    expect(ampliado.alcances.get('tarjetas.ver')).toEqual(['/nac/']);
    expect(ampliado.alcances.get('admin.unidades')).toEqual(['/nac/r08/']);
  });

  test('B.1 dos usuarios de regiones distintas no ven los datos del otro', async () => {
    const biobio = await crearPersona('Encargada del Biobío', 'biobio@ejemplo.cl');
    const valparaiso = await crearPersona('Encargado de Valparaíso', 'valparaiso@ejemplo.cl');
    const rolId = await crearRolComo(administrador, 'Apoyo de unidades', ['admin.unidades']);
    await asignarComo(administrador, rolId, biobio.correo, 'R08');
    await asignarComo(administrador, rolId, valparaiso.correo, 'R05');
    const r08 = await unidad('R08');
    const r05 = await unidad('R05');
    const delBiobio = accionesComo(biobio);
    const deValparaiso = accionesComo(valparaiso);

    const residenciaDelBiobio = datos(await delBiobio.crearUnidad(residencia('RF-801', r08.id))).id;
    const centroDelBiobio = datos(
      await delBiobio.crearCentro({
        codigo: 'CR-801',
        nombre: 'Centro Los Aromos',
        unidadId: residenciaDelBiobio,
      }),
    ).id;
    const residenciaDeValparaiso = datos(
      await deValparaiso.crearUnidad(residencia('RF-501', r05.id)),
    ).id;
    const centroDeValparaiso = datos(
      await deValparaiso.crearCentro({
        codigo: 'CR-501',
        nombre: 'Centro Las Gaviotas',
        unidadId: residenciaDeValparaiso,
      }),
    ).id;

    const contextoDelBiobio = await contextoDe(biobio);
    const contextoDeValparaiso = await contextoDe(valparaiso);
    const codigosDeUnidades = async (contexto: ContextoDeUsuario) =>
      (await listarUnidades(contexto, leerParametrosDeListado({}, LISTADO_DE_UNIDADES))).filas.map(
        (fila) => fila.codigo,
      );
    const codigosDeCentros = async (contexto: ContextoDeUsuario) =>
      (await listarCentros(contexto, leerParametrosDeListado({}, LISTADO_DE_CENTROS))).filas.map(
        (fila) => fila.codigo,
      );

    expect(await codigosDeUnidades(contextoDelBiobio)).toEqual(['R08', 'RF-801']);
    expect(await codigosDeUnidades(contextoDeValparaiso)).toEqual(['R05', 'RF-501']);
    expect(await codigosDeCentros(contextoDelBiobio)).toEqual(['CR-801']);
    expect(await codigosDeCentros(contextoDeValparaiso)).toEqual(['CR-501']);
    expect(await obtenerUnidad(contextoDelBiobio, residenciaDeValparaiso)).toBeNull();
    expect(await obtenerUnidad(contextoDeValparaiso, residenciaDelBiobio)).toBeNull();
    expect(await obtenerCentro(contextoDelBiobio, centroDeValparaiso)).toBeNull();
    expect(await obtenerCentro(contextoDeValparaiso, centroDelBiobio)).toBeNull();
    expect(rechazo(await delBiobio.crearUnidad(residencia('RF-502', r05.id)))).toMatchObject(
      NO_ENCONTRADO,
    );
  });

  test('B.1 a una cuenta de demostración no se le asignan ni se le quitan roles', async () => {
    const demo = await crearPersona('Cuenta de demostración', 'demo@ejemplo.cl');
    const auditor = await rolPorNombre('Auditor');
    const revisor = await rolPorNombre('Revisor');
    const asignacion = await asignarComo(administrador, auditor.id, demo.correo, 'NAC');
    await db.$transaction((tx) => marcarComoCuentaDemo(tx, demo.id));
    const acciones = accionesComo(administrador);
    const nacional = await unidad('NAC');

    const errores = [
      rechazo(
        await acciones.asignarRol({
          rolId: revisor.id,
          correo: demo.correo,
          unidadId: nacional.id,
        }),
      ),
      rechazo(await acciones.quitarRol({ id: asignacion })),
    ];

    for (const error of errores) {
      expect(error).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO', mensaje: CUENTA_DEMO_PROTEGIDA });
    }
    expect(
      await db.usuarioRol.findMany({
        where: { usuarioId: demo.id },
        select: { rolId: true, vigenteHasta: true },
      }),
    ).toEqual([{ rolId: auditor.id, vigenteHasta: null }]);
  });
});

describe('B.1 B.2 segregación de funciones', () => {
  test('B.1 B.2 nadie se asigna ni se quita roles a sí mismo, ni cambia un rol que tiene vigente', async () => {
    const acciones = accionesComo(administrador);
    const delAdministrador = await rolPorNombre(ROL_DEL_ADMINISTRADOR);
    const auditor = await rolPorNombre('Auditor');
    const nacional = await unidad('NAC');
    const propia = await db.usuarioRol.findFirstOrThrow({
      where: { usuarioId: administrador.id },
    });
    const claves = await clavesDe(delAdministrador.id);

    const errores = [
      rechazo(
        await acciones.asignarRol({
          rolId: auditor.id,
          correo: administrador.correo,
          unidadId: nacional.id,
        }),
      ),
      rechazo(await acciones.quitarRol({ id: propia.id })),
    ];
    for (const error of errores) {
      expect(error).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO', mensaje: NO_CAMBIA_SUS_ROLES });
    }
    const edicion = rechazo(
      await acciones.editarRol({
        id: delAdministrador.id,
        version: delAdministrador.version,
        nombre: delAdministrador.nombre,
        descripcion: delAdministrador.descripcion,
        permisos: [...claves, 'revision.aprobar'],
      }),
    );
    expect(edicion).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: NO_CAMBIA_UN_ROL_QUE_TIENE,
    });
    expect(await clavesDe(delAdministrador.id)).toEqual(claves);
    expect(await db.usuarioRol.count()).toBe(1);

    const contexto = await contextoDe(administrador);
    expect((await obtenerRol(contexto, delAdministrador.id))?.loTieneUsted).toBe(true);
    expect((await obtenerRol(contexto, auditor.id))?.loTieneUsted).toBe(false);

    // Otra persona que administra los roles con otro rol sí puede cambiarlo.
    const otra = await crearPersona('Gestión de roles', 'gestion@ejemplo.cl');
    const deRoles = await crearRolComo(administrador, 'Gestión de roles', ['admin.roles']);
    await asignarComo(administrador, deRoles, otra.correo, 'NAC');
    datos(
      await accionesComo(otra).editarRol({
        id: delAdministrador.id,
        version: delAdministrador.version,
        nombre: delAdministrador.nombre,
        descripcion: 'Administra la plataforma.',
        permisos: claves,
      }),
    );
    expect(await rolPorNombre(ROL_DEL_ADMINISTRADOR)).toMatchObject({
      descripcion: 'Administra la plataforma.',
    });
  });
});

describe('B.1 B.2 L.2 permisos y alcance de las acciones de roles', () => {
  test('B.2 L.2 sin admin.roles, o con admin.roles solo en una región, no se crean, editan ni desactivan roles', async () => {
    const regional = await crearPersona('Administración regional', 'regional@ejemplo.cl');
    const sinRoles = await crearPersona('Persona sin roles', 'sin-roles@ejemplo.cl');
    const deRoles = await crearRolComo(administrador, 'Roles de la región', ['admin.roles']);
    await asignarComo(administrador, deRoles, regional.correo, 'R08');
    const auditor = await rolPorNombre('Auditor');

    for (const persona of [regional, sinRoles]) {
      const acciones = accionesComo(persona);
      const resultados: ResultadoDeAccion<unknown>[] = [
        await acciones.crearRol({ nombre: 'Rol nuevo', descripcion: '', permisos: [] }),
        await acciones.editarRol({
          id: auditor.id,
          version: auditor.version,
          nombre: auditor.nombre,
          descripcion: 'Otra descripción',
          permisos: [],
        }),
        await acciones.cambiarEstadoDeRol({
          id: auditor.id,
          version: auditor.version,
          activo: false,
        }),
      ];
      for (const resultado of resultados) expect(rechazo(resultado)).toMatchObject(SIN_PERMISO);
      expect(acciones.eventos.map((evento) => evento.resultado)).toEqual([
        'DENEGADO',
        'DENEGADO',
        'DENEGADO',
      ]);

      const contexto = await contextoDe(persona);
      expect((await listarRoles(contexto, parametrosDeRoles())).total).toBe(0);
      expect(await obtenerRol(contexto, auditor.id)).toBeNull();
    }
    expect(await rolPorNombre('Auditor')).toEqual(auditor);
    expect(await db.rol.count()).toBe(ROLES_INICIALES.length + 1);
  });

  test('B.1 sin admin.usuarios no se asignan ni se quitan roles', async () => {
    const persona = await crearPersona('Encargada de prueba', 'encargada@ejemplo.cl');
    const gestion = await crearPersona('Gestión de roles', 'gestion@ejemplo.cl');
    const deRoles = await crearRolComo(administrador, 'Gestión de roles', ['admin.roles']);
    await asignarComo(administrador, deRoles, gestion.correo, 'NAC');
    const auditor = await rolPorNombre('Auditor');
    const asignacionId = await asignarComo(administrador, auditor.id, persona.correo, 'R08');
    const acciones = accionesComo(gestion);
    const r05 = await unidad('R05');

    expect(
      rechazo(
        await acciones.asignarRol({ rolId: auditor.id, correo: persona.correo, unidadId: r05.id }),
      ),
    ).toMatchObject(SIN_PERMISO);
    expect(rechazo(await acciones.quitarRol({ id: asignacionId }))).toMatchObject(SIN_PERMISO);
    expect(await db.usuarioRol.findMany({ where: { usuarioId: persona.id } })).toEqual([
      expect.objectContaining({ id: asignacionId, vigenteHasta: null }),
    ]);
  });

  test('B.1 fuera de su alcance, un administrador regional no asigna ni quita roles en otra región, ni ve esas asignaciones', async () => {
    const regional = await crearPersona('Administración de Valparaíso', 'regional@ejemplo.cl');
    const delBiobio = await crearPersona('Encargada del Biobío', 'biobio@ejemplo.cl');
    const deValparaiso = await crearPersona('Encargado de Valparaíso', 'valparaiso@ejemplo.cl');
    const deUsuarios = await crearRolComo(administrador, 'Usuarios de la región', [
      'admin.usuarios',
    ]);
    await asignarComo(administrador, deUsuarios, regional.correo, 'R05');
    const auditor = await rolPorNombre('Auditor');
    const enElBiobio = await asignarComo(administrador, auditor.id, delBiobio.correo, 'R08');
    const acciones = accionesComo(regional);
    const r08 = await unidad('R08');
    const r05 = await unidad('R05');

    const errores = [
      rechazo(
        await acciones.asignarRol({
          rolId: auditor.id,
          correo: deValparaiso.correo,
          unidadId: r08.id,
        }),
      ),
      rechazo(await acciones.quitarRol({ id: enElBiobio })),
    ];
    for (const error of errores) expect(error).toMatchObject(NO_ENCONTRADO);
    expect(await db.usuarioRol.findUniqueOrThrow({ where: { id: enElBiobio } })).toMatchObject({
      vigenteHasta: null,
    });

    // En su región, sí.
    const { id: enValparaiso } = datos(
      await acciones.asignarRol({
        rolId: auditor.id,
        correo: deValparaiso.correo,
        unidadId: r05.id,
      }),
    );
    const visibles = await listarAsignacionesDeRol(
      await contextoDe(regional),
      auditor.id,
      parametrosDeAsignaciones(),
    );
    expect(visibles.filas.map((fila) => fila.id)).toEqual([enValparaiso]);
    datos(await acciones.quitarRol({ id: enValparaiso }));
  });

  test('B.1 solo quien administra los roles de toda la institución asigna o quita un rol que da permisos de administración', async () => {
    const regional = await crearPersona('Administración de Valparaíso', 'regional@ejemplo.cl');
    const deValparaiso = await crearPersona('Encargado de Valparaíso', 'valparaiso@ejemplo.cl');
    const deUsuarios = await crearRolComo(administrador, 'Usuarios de la región', [
      'admin.usuarios',
    ]);
    await asignarComo(administrador, deUsuarios, regional.correo, 'R05');
    const deUnidades = await crearRolComo(administrador, 'Unidades de la región', [
      'admin.unidades',
    ]);
    const delAdministrador = await rolPorNombre(ROL_DEL_ADMINISTRADOR);
    const acciones = accionesComo(regional);
    const r05 = await unidad('R05');

    // Con admin.usuarios en su región no da permisos de administración, ni siquiera en ella.
    for (const rolId of [deUnidades, deUsuarios, delAdministrador.id]) {
      expect(
        rechazo(
          await acciones.asignarRol({ rolId, correo: deValparaiso.correo, unidadId: r05.id }),
        ),
      ).toMatchObject(SIN_PERMISO);
    }
    const enValparaiso = await asignarComo(administrador, deUnidades, deValparaiso.correo, 'R05');
    expect(rechazo(await acciones.quitarRol({ id: enValparaiso }))).toMatchObject(SIN_PERMISO);
    expect(
      await db.usuarioRol.count({ where: { usuarioId: deValparaiso.id, vigenteHasta: null } }),
    ).toBe(1);

    // Un rol sin permisos de administración, sí.
    const auditor = await rolPorNombre('Auditor');
    datos(
      await acciones.asignarRol({
        rolId: auditor.id,
        correo: deValparaiso.correo,
        unidadId: r05.id,
      }),
    );
    // Quien administra los roles de toda la institución quita también los de administración.
    datos(await accionesComo(administrador).quitarRol({ id: enValparaiso }));
  });
});

describe('B.2 catálogo de permisos y roles de sistema', () => {
  test('B.2 el catálogo de permisos se copia a la base sin duplicarse y se actualiza si cambia', async () => {
    expect(await db.permiso.count()).toBe(CLAVES_DE_PERMISO.length);
    expect(await sincronizar()).toEqual({ creados: 0, actualizados: 0 });

    await db.permiso.update({
      where: { clave: 'tarjetas.ver' },
      data: { modulo: 'Otro módulo', descripcion: 'Descripción antigua' },
    });
    expect(await sincronizar()).toEqual({ creados: 0, actualizados: 1 });
    expect(await db.permiso.findUniqueOrThrow({ where: { clave: 'tarjetas.ver' } })).toMatchObject({
      modulo: 'Tarjetas',
      descripcion: PERMISOS['tarjetas.ver'],
    });

    await limpiarBase();
    expect(await sincronizar()).toEqual({
      creados: CLAVES_DE_PERMISO.length,
      actualizados: 0,
    });
  });

  test('B.2 un permiso que se separa de otro se da una sola vez a los roles que tienen el de origen, con su evento en la bitácora', async () => {
    // La base de antes de T2.4: sin «tarjetas.ajustar_monto», que se separó de «tarjetas.editar».
    const clave = 'tarjetas.ajustar_monto';
    const dueno = clienteDueno();
    await dueno.rolPermiso.deleteMany({ where: { permiso: { clave } } });
    await dueno.permiso.delete({ where: { clave } });
    const conEditar = await db.rol.findMany({
      where: { permisos: { some: { permiso: { clave: 'tarjetas.editar' } } } },
      select: { id: true, nombre: true, version: true },
      orderBy: { nombre: 'asc' },
    });
    expect(conEditar.map((rol) => rol.nombre)).toEqual(['Encargado regional', 'Gestión nacional']);

    expect(await sincronizar()).toEqual({ creados: 1, actualizados: 0 });
    for (const rol of conEditar) {
      expect(await clavesDe(rol.id)).toContain(clave);
      expect((await db.rol.findUniqueOrThrow({ where: { id: rol.id } })).version).toBe(
        rol.version + 1,
      );
    }
    const eventos = await db.eventoAuditoria.findMany({
      where: { modulo: 'roles', accion: 'EDITAR', usuarioId: null },
      orderBy: { id: 'asc' },
    });
    expect(eventos.map((evento) => evento.entidadFolio).sort()).toEqual([
      'Encargado regional',
      'Gestión nacional',
    ]);
    expect(eventos[0]).toMatchObject({
      entidadTipo: 'Rol',
      resultado: 'OK',
      usuarioNombre: null,
      descripcion: `Agregó al rol «${eventos[0]?.entidadFolio}» el permiso nuevo «${PERMISOS[clave]}», porque tiene «${PERMISOS['tarjetas.editar']}»`,
    });
    expect((eventos[0]?.datosDespues as { permisos: string[] }).permisos).toContain(clave);
    expect((eventos[0]?.datosAntes as { permisos: string[] }).permisos).not.toContain(clave);

    // Si después el administrador se lo quita a un rol, no vuelve.
    const [primero] = conEditar;
    if (!primero) throw new Error('Faltan roles con «tarjetas.editar»');
    await db.rolPermiso.deleteMany({ where: { rolId: primero.id, permiso: { clave } } });
    expect(await sincronizar()).toEqual({ creados: 0, actualizados: 0 });
    expect(await clavesDe(primero.id)).not.toContain(clave);
    expect(await db.eventoAuditoria.count({ where: { usuarioId: null, modulo: 'roles' } })).toBe(2);
  });

  test('B.1 L.2 los ocho roles de sistema traen la matriz inicial, y crearlos de nuevo no los duplica ni toca su matriz', async () => {
    const revisor = await rolPorNombre('Revisor');
    datos(
      await accionesComo(administrador).editarRol({
        id: revisor.id,
        version: revisor.version,
        nombre: revisor.nombre,
        descripcion: revisor.descripcion,
        permisos: ['revision.ver'],
      }),
    );

    expect(await db.$transaction((tx) => crearRolesDeSistema(tx))).toEqual({ creados: 0 });

    const roles = await db.rol.findMany({ select: { id: true, nombre: true, esSistema: true } });
    expect(roles).toHaveLength(ROLES_INICIALES.length);
    for (const inicial of ROLES_INICIALES) {
      const rol = roles.find((fila) => fila.nombre === inicial.nombre);
      expect(rol?.esSistema).toBe(true);
      if (!rol || inicial.nombre === 'Revisor') continue;
      expect(await clavesDe(rol.id)).toEqual([...new Set(inicial.permisos)].sort());
    }
    expect(await clavesDe(revisor.id)).toEqual(['revision.ver']);

    const contexto = await contextoDe(administrador);
    const deAdministracion = CLAVES_DE_PERMISO.filter((clave) => clave.startsWith('admin.'));
    for (const clave of deAdministracion) {
      expect(tieneAlcanceNacional(contexto, clave)).toBe(true);
    }
  });
});
