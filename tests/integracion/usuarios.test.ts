import { readFileSync } from 'node:fs';

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { ingresar, validarSesion } from '@/server/acceso';
import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
  type EventoDeBitacora,
} from '@/server/acciones/cliente';
import { accionesDeUsuarios } from '@/server/acciones/definiciones/usuarios';
import {
  LISTADO_DE_USUARIOS,
  listarUsuarios,
  misSesiones,
  obtenerUsuario,
  rolesAsignables,
} from '@/server/consultas/usuarios';
import {
  CLAVE_DE_CUENTA_DEMO,
  cambiarClave,
  enviarEnlaceDeRestablecimiento,
  restablecerClave,
  solicitarRecuperacion,
} from '@/server/contrasenas';
import { reemplazarCorreo } from '@/server/correo';
import { crearCorreoEnMemoria } from '@/server/correo/memoria';
import { db } from '@/server/db';
import { terminarSegundoPlano } from '@/server/segundo-plano';
import { ErrorDeIngresoRechazado, type ResultadoDeAccion } from '@/server/errores';
import { crearLimitador, crearLimitadorDeFallos, LIMITES } from '@/server/limites';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import {
  NO_SE_BLOQUEA_A_SI_MISMO,
  NO_SE_DESACTIVA_A_SI_MISMO,
  NO_SE_DESBLOQUEA_A_SI_MISMO,
} from '@/server/permisos/segregacion';
import { crearRegistro } from '@/server/registro';
import { ROL_DE_ADMINISTRACION, UNIDAD_NO_DISPONIBLE } from '@/server/servicios/carga-de-usuarios';
import { asignarRolDeSistema, crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';
import { CUENTA_DEMO_PROTEGIDA, marcarComoCuentaDemo } from '@/server/servicios/usuarios';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Administración de usuarios (T1.5: B.1, B.3, B.7, B.8, J.9, L.5). Las acciones corren con el
 * cliente de acciones real y el contexto de un usuario de prueba. La hora de la plataforma se fija
 * en T0: los servicios la toman de `new Date()`.
 */

const T0 = new Date('2026-12-02T13:00:00.000Z');
const CLAVE = 'clave-de-prueba-larga';
const CLAVE_NUEVA = 'otra-clave-bastante-larga';
const IP = '10.0.0.3';
const MOTIVO = 'Dejó de trabajar en la residencia.';
const TODO_EL_PAIS = ['/nac/'];
const SOLO_VALPARAISO = ['/nac/r05/'];
const EN_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const EN_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const SIN_PERMISO = { tipo: 'SIN_PERMISO', mensaje: 'No tiene permiso para esta acción.' };
const NO_ENCONTRADO = { tipo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que busca.' };
const DEMO_PROTEGIDA = { tipo: 'REGLA_DE_NEGOCIO', mensaje: CUENTA_DEMO_PROTEGIDA };

type Persona = { id: string; nombre: string; correo: string };

const correo = crearCorreoEnMemoria();
let administracion: Persona;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  correo.enviados.length = 0;
  reemplazarCorreo(correo);
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await crearRolesDeSistema(tx);
  });
  administracion = await crearPersona('Administración de prueba', 'administracion@ejemplo.cl');
});

afterEach(async () => {
  // Ningún correo en segundo plano queda corriendo para la prueba siguiente.
  await terminarSegundoPlano();
  reemplazarCorreo(undefined);
  vi.useRealTimers();
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

function unidad(codigo: string) {
  return db.unidadOrganizacional.findUniqueOrThrow({ where: { codigo } });
}

/** Usuario activo con la contraseña de prueba, en la unidad principal de código `codigo`. */
async function crearPersona(nombre: string, correoDePersona: string, codigo = 'NAC') {
  const { id: unidadPrincipalId } = await unidad(codigo);
  const { id } = await crearUsuarioDePrueba({
    nombre,
    correo: correoDePersona,
    clave: CLAVE,
    unidadPrincipalId,
  });
  return { id, nombre, correo: correoDePersona };
}

/** Contexto de quien usa la plataforma: sus permisos, todos con el mismo alcance. */
function contexto(
  persona: Persona,
  permisos: readonly ClaveDePermiso[] = ['admin.usuarios', 'admin.roles'],
  alcance: readonly string[] = TODO_EL_PAIS,
): ContextoDeUsuario {
  return {
    id: persona.id,
    nombre: persona.nombre,
    rol: 'Administrador de plataforma',
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, alcance])),
  };
}

/** Las acciones de usuarios, ejecutadas como `usuario`, con la bitácora en memoria. */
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
  const definiciones = accionesDeUsuarios;
  return {
    eventos,
    crearUsuario: definirAccion(definiciones.crearUsuario),
    editarUsuario: definirAccion(definiciones.editarUsuario),
    bloquearUsuario: definirAccion(definiciones.bloquearUsuario),
    desbloquearUsuario: definirAccion(definiciones.desbloquearUsuario),
    desactivarUsuario: definirAccion(definiciones.desactivarUsuario),
    reactivarUsuario: definirAccion(definiciones.reactivarUsuario),
    forzarCambioDeClave: definirAccion(definiciones.forzarCambioDeClave),
    restablecerClave: definirAccion(definiciones.restablecerClave),
    cerrarSesionesDeUsuario: definirAccion(definiciones.cerrarSesionesDeUsuario),
    cerrarSesionPropia: definirAccion(definiciones.cerrarSesionPropia),
    revisarCarga: definirAccion(definiciones.revisarCargaDeUsuarios),
    cargarUsuarios: definirAccion(definiciones.cargarUsuarios),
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

function cabeceras(cookies: string[] = [], agente = EN_WINDOWS): Headers {
  const resultado = new Headers({ 'x-real-ip': IP, 'user-agent': agente });
  if (cookies.length > 0) {
    resultado.set('cookie', cookies.map((cookie) => cookie.split(';')[0]).join('; '));
  }
  return resultado;
}

function contextoDeIngreso(agente = EN_WINDOWS) {
  return {
    cabeceras: cabeceras([], agente),
    ahora: T0,
    limite: crearLimitadorDeFallos(LIMITES.ingreso, `prueba-${Math.random()}`),
  };
}

const contextoDeRecuperacion = () => ({
  cabeceras: cabeceras(),
  ahora: T0,
  exigirLimiteDeRecuperacion: crearLimitador(LIMITES.recuperacion, `prueba-${Math.random()}`),
});

function ingresarComo(persona: Persona, agente = EN_WINDOWS, clave = CLAVE) {
  return ingresar({ correo: persona.correo, clave }, contextoDeIngreso(agente));
}

async function sesionDe(cookies: string[]) {
  const sesion = await validarSesion(cabeceras(cookies), T0);
  if (!sesion) throw new Error('La sesión de prueba no es válida');
  return sesion;
}

/** Eventos del registro de accesos de un usuario, con su detalle. */
async function accesosDe(usuarioId: string) {
  const filas = await db.registroAcceso.findMany({ where: { usuarioId } });
  return filas.map((fila) => ({ evento: fila.evento, detalle: fila.detalle }));
}

/**
 * Código del enlace del último correo: viaja después de `#token=`. El correo sale en segundo plano
 * (T7.3): antes espera que termine de enviarse.
 */
async function codigoDelUltimoCorreo(): Promise<string> {
  await terminarSegundoPlano();
  const texto = correo.enviados.at(-1)?.texto ?? '';
  const codigo = /#token=([^\s]+)/.exec(texto)?.[1];
  if (!codigo) throw new Error('El correo no trae el enlace');
  return decodeURIComponent(codigo);
}

function usuarioEnLaBase(id: string) {
  return db.user.findUniqueOrThrow({ where: { id } });
}

function parametros(busqueda: ParametrosDeBusqueda = {}) {
  return leerParametrosDeListado(busqueda, LISTADO_DE_USUARIOS);
}

/** Marca de orden de bytes que Excel pone al inicio de un CSV en UTF-8. */
const MARCA_UTF8 = String.fromCharCode(0xfeff);

/** Archivo CSV como lo guarda Excel en UTF-8: con marca de orden de bytes y fin de línea CRLF. */
function archivoCsv(lineas: readonly string[], nombre = 'usuarios.csv'): File {
  return new File([`${MARCA_UTF8}${lineas.join('\r\n')}\r\n`], nombre, { type: 'text/csv' });
}

describe('B.1 J.9 alta y edición de usuarios', () => {
  test('B.1 J.9 el administrador crea un usuario con una contraseña temporal que debe cambiar en su primer ingreso', async () => {
    const acciones = accionesComo(contexto(administracion));
    const r05 = await unidad('R05');

    const { id } = datos(
      await acciones.crearUsuario({
        nombre: '  Camila Rojas Díaz ',
        correo: ' Camila.Rojas@Ejemplo.CL ',
        cargo: 'Encargada de residencia',
        unidadPrincipalId: r05.id,
        clave: 'temporal-de-prueba-12',
      }),
    );

    expect(await usuarioEnLaBase(id)).toMatchObject({
      name: 'Camila Rojas Díaz',
      email: 'camila.rojas@ejemplo.cl',
      cargo: 'Encargada de residencia',
      unidadPrincipalId: r05.id,
      estado: 'ACTIVO',
      debeCambiarClave: true,
      esCuentaDemo: false,
      version: 0,
    });
    const ingreso = await ingresar(
      { correo: 'camila.rojas@ejemplo.cl', clave: 'temporal-de-prueba-12' },
      contextoDeIngreso(),
    );
    expect(ingreso).toMatchObject({ usuarioId: id, debeCambiarClave: true });
    expect(acciones.eventos).toEqual([
      expect.objectContaining({
        resultado: 'OK',
        modulo: 'usuarios',
        accion: 'CREAR',
        entidadTipo: 'Usuario',
        entidadId: id,
        entidadFolio: 'camila.rojas@ejemplo.cl',
        descripcion: `Creó el usuario Camila Rojas Díaz (camila.rojas@ejemplo.cl) en ${r05.nombre}`,
      }),
    ]);
    // La contraseña temporal nunca queda en claro.
    const todo = JSON.stringify([acciones.eventos, await db.user.findMany(), await accesosDe(id)]);
    expect(todo).not.toContain('temporal-de-prueba-12');
  });

  test('B.1 al crear, rechaza un correo repetido, una unidad desactivada y una contraseña que no cumple la política', async () => {
    const acciones = accionesComo(contexto(administracion));
    const r05 = await unidad('R05');
    const desactivada = await db.unidadOrganizacional.create({
      data: {
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: 'RF-501',
        nombre: 'Residencia Familiar Los Aromos',
        padreId: r05.id,
        regionCodigo: '05',
        ruta: '/nac/r05/rf-501/',
        activa: false,
      },
    });
    const nuevo = {
      nombre: 'Persona nueva',
      correo: 'nueva@ejemplo.cl',
      cargo: '',
      unidadPrincipalId: r05.id,
      clave: 'temporal-de-prueba-12',
    };

    expect(
      rechazo(await acciones.crearUsuario({ ...nuevo, correo: 'ADMINISTRACION@ejemplo.cl' })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { correo: ['Ya existe un usuario con este correo.'] },
    });
    expect(
      rechazo(await acciones.crearUsuario({ ...nuevo, unidadPrincipalId: desactivada.id })),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { unidadPrincipalId: ['La unidad está desactivada. Elija una unidad activa.'] },
    });
    expect(rechazo(await acciones.crearUsuario({ ...nuevo, clave: 'corta-11ca' }))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { clave: [expect.any(String) as string] },
    });
    expect(rechazo(await acciones.crearUsuario({ ...nuevo, nombre: 'Al' }))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { nombre: ['Ingrese un nombre de al menos 3 caracteres.'] },
    });
    expect(await db.user.count({ where: { email: 'nueva@ejemplo.cl' } })).toBe(0);
  });

  test('B.1 edita nombre, correo, cargo y unidad principal, y la bitácora guarda solo lo que cambió', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    const acciones = accionesComo(contexto(administracion));
    const r08 = await unidad('R08');
    const edicion = {
      id: persona.id,
      version: 0,
      nombre: 'Persona de prueba',
      correo: 'Persona.Nueva@ejemplo.cl',
      cargo: 'Revisora',
      unidadPrincipalId: r08.id,
    };

    datos(await acciones.editarUsuario(edicion));

    expect(await usuarioEnLaBase(persona.id)).toMatchObject({
      name: 'Persona de prueba',
      email: 'persona.nueva@ejemplo.cl',
      cargo: 'Revisora',
      unidadPrincipalId: r08.id,
      version: 1,
    });
    expect(acciones.eventos).toEqual([
      expect.objectContaining({
        resultado: 'OK',
        accion: 'EDITAR',
        entidadId: persona.id,
        datosAntes: { correo: 'persona@ejemplo.cl', cargo: null, unidad: 'R05' },
        datosDespues: { correo: 'persona.nueva@ejemplo.cl', cargo: 'Revisora', unidad: 'R08' },
      }),
    ]);
    // Con la versión anterior, otra edición se rechaza: alguien la cambió mientras tanto.
    expect(rechazo(await acciones.editarUsuario({ ...edicion, cargo: 'Otro' })).tipo).toBe(
      'CONFLICTO',
    );
    expect(
      rechazo(
        await acciones.editarUsuario({ ...edicion, version: 1, correo: administracion.correo }),
      ),
    ).toMatchObject({
      tipo: 'VALIDACION',
      campos: { correo: ['Ya existe un usuario con este correo.'] },
    });
  });

  test('B.1 desactivar le impide ingresar y cierra sus sesiones, conserva sus roles y su historia, y se puede reactivar', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    const r05 = await unidad('R05');
    await db.$transaction((tx) =>
      asignarRolDeSistema(tx, { usuarioId: persona.id, nombreDeRol: 'Auditor', unidadId: r05.id }),
    );
    const { cookies } = await ingresarComo(persona);
    const acciones = accionesComo(contexto(administracion));

    datos(
      await acciones.desactivarUsuario({
        id: persona.id,
        version: 0,
        motivo: 'Terminó su contrato con el Servicio.',
      }),
    );

    expect(await usuarioEnLaBase(persona.id)).toMatchObject({ estado: 'INACTIVO', version: 1 });
    expect(await validarSesion(cabeceras(cookies), T0)).toBeNull();
    await expect(ingresarComo(persona)).rejects.toThrow(ErrorDeIngresoRechazado);
    expect(
      await db.usuarioRol.count({ where: { usuarioId: persona.id, vigenteHasta: null } }),
    ).toBe(1);
    expect(await accesosDe(persona.id)).toContainEqual({
      evento: 'SESIONES_REVOCADAS',
      detalle: { motivo: 'DESACTIVACION', sesiones: 1 },
    });
    expect(acciones.eventos.at(-1)).toMatchObject({
      accion: 'DESACTIVAR',
      datosAntes: { estado: 'ACTIVO' },
      datosDespues: { estado: 'INACTIVO', motivo: 'Terminó su contrato con el Servicio.' },
    });
    expect(
      rechazo(await acciones.desactivarUsuario({ id: persona.id, version: 1, motivo: MOTIVO })),
    ).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO', mensaje: 'El usuario ya está desactivado.' });

    datos(await acciones.reactivarUsuario({ id: persona.id, version: 1 }));
    await expect(ingresarComo(persona)).resolves.toMatchObject({ usuarioId: persona.id });
  });

  test('B.1 el listado muestra estado, roles y último acceso, con búsqueda y filtro por estado', async () => {
    const r05 = await unidad('R05');
    const ana = await crearPersona('Ana Activa', 'ana@ejemplo.cl', 'R05');
    await db.$transaction((tx) =>
      asignarRolDeSistema(tx, { usuarioId: ana.id, nombreDeRol: 'Auditor', unidadId: r05.id }),
    );
    await ingresarComo(ana);
    const berta = await crearPersona('Berta Bloqueada', 'berta@ejemplo.cl', 'R05');
    const carla = await crearPersona('Carla Desactivada', 'carla@ejemplo.cl', 'R08');
    const acciones = accionesComo(contexto(administracion));
    datos(await acciones.bloquearUsuario({ id: berta.id, version: 0, motivo: MOTIVO }));
    datos(await acciones.desactivarUsuario({ id: carla.id, version: 0, motivo: MOTIVO }));
    const visor = contexto(administracion);
    const correos = async (busqueda: ParametrosDeBusqueda) =>
      (await listarUsuarios(visor, parametros(busqueda))).filas.map((fila) => fila.correo);

    const { filas, total } = await listarUsuarios(visor, parametros());

    expect(total).toBe(4);
    expect(filas.find((fila) => fila.id === ana.id)).toMatchObject({
      estado: 'ACTIVO',
      bloqueado: false,
      roles: ['Auditor'],
      unidad: { codigo: 'R05' },
      ultimoAccesoEn: T0,
    });
    expect(filas.find((fila) => fila.id === berta.id)).toMatchObject({
      estado: 'BLOQUEADO',
      bloqueado: true,
      roles: [],
      ultimoAccesoEn: null,
    });
    expect(await correos({ estado: 'bloqueados' })).toEqual(['berta@ejemplo.cl']);
    expect(await correos({ estado: 'desactivados' })).toEqual(['carla@ejemplo.cl']);
    expect(await correos({ estado: 'activos' })).toEqual([
      'administracion@ejemplo.cl',
      'ana@ejemplo.cl',
    ]);
    expect(await correos({ q: 'BERTA' })).toEqual(['berta@ejemplo.cl']);
  });
});

describe('B.8 bloqueo y desbloqueo', () => {
  test('B.8 un usuario bloqueado pierde su sesión en el acto y no puede volver a entrar', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    const { cookies } = await ingresarComo(persona);
    await sesionDe(cookies);
    const acciones = accionesComo(contexto(administracion));

    datos(await acciones.bloquearUsuario({ id: persona.id, version: 0, motivo: MOTIVO }));

    expect(await db.session.count({ where: { userId: persona.id } })).toBe(0);
    expect(await validarSesion(cabeceras(cookies), T0)).toBeNull();
    await expect(ingresarComo(persona)).rejects.toThrow(ErrorDeIngresoRechazado);
    expect(await usuarioEnLaBase(persona.id)).toMatchObject({ estado: 'BLOQUEADO', version: 1 });
    expect(await accesosDe(persona.id)).toEqual(
      expect.arrayContaining([
        { evento: 'BLOQUEO_MANUAL', detalle: { porUsuarioId: administracion.id } },
        { evento: 'SESIONES_REVOCADAS', detalle: { motivo: 'BLOQUEO_MANUAL', sesiones: 1 } },
        { evento: 'INGRESO_FALLIDO', detalle: { motivo: 'CUENTA_BLOQUEADO' } },
      ]),
    );
    expect(acciones.eventos).toEqual([
      expect.objectContaining({
        resultado: 'OK',
        modulo: 'usuarios',
        accion: 'BLOQUEAR',
        entidadId: persona.id,
        datosAntes: { estado: 'ACTIVO' },
        datosDespues: { estado: 'BLOQUEADO', motivo: MOTIVO },
      }),
    ]);
  });

  test('B.8 al desbloquearlo, entra de nuevo', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    const acciones = accionesComo(contexto(administracion));
    datos(await acciones.bloquearUsuario({ id: persona.id, version: 0, motivo: MOTIVO }));
    await expect(ingresarComo(persona)).rejects.toThrow(ErrorDeIngresoRechazado);

    datos(await acciones.desbloquearUsuario({ id: persona.id, version: 1 }));

    expect(await usuarioEnLaBase(persona.id)).toMatchObject({ estado: 'ACTIVO', version: 2 });
    const { cookies } = await ingresarComo(persona);
    expect((await sesionDe(cookies)).usuario.id).toBe(persona.id);
    expect(await accesosDe(persona.id)).toContainEqual({
      evento: 'DESBLOQUEO',
      detalle: { porUsuarioId: administracion.id },
    });
  });

  test('B.8 desbloquear también levanta el bloqueo automático por intentos fallidos', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    await db.user.update({
      where: { id: persona.id },
      data: { bloqueadoHasta: new Date(T0.getTime() + 15 * 60_000), intentosFallidos: 5 },
    });
    const visor = contexto(administracion);
    expect(await obtenerUsuario(visor, persona.id)).toMatchObject({
      estado: 'ACTIVO',
      bloqueado: true,
    });
    await expect(ingresarComo(persona)).rejects.toThrow(ErrorDeIngresoRechazado);
    const acciones = accionesComo(visor);

    datos(await acciones.desbloquearUsuario({ id: persona.id, version: 0 }));

    expect(await usuarioEnLaBase(persona.id)).toMatchObject({
      estado: 'ACTIVO',
      bloqueadoHasta: null,
      intentosFallidos: 0,
    });
    await expect(ingresarComo(persona)).resolves.toMatchObject({ usuarioId: persona.id });
    expect(
      rechazo(await acciones.desbloquearUsuario({ id: persona.id, version: 1 })),
    ).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO', mensaje: 'El usuario no está bloqueado.' });
  });

  test('B.8 bloquear y desactivar piden motivo, y nadie se bloquea, se desbloquea ni se desactiva a sí mismo', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    const acciones = accionesComo(contexto(administracion));

    expect(
      rechazo(await acciones.bloquearUsuario({ id: persona.id, version: 0, motivo: '  ' })),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { motivo: [expect.any(String) as string] } });
    expect(
      rechazo(await acciones.desactivarUsuario({ id: persona.id, version: 0, motivo: 'Corto' })),
    ).toMatchObject({ tipo: 'VALIDACION', campos: { motivo: [expect.any(String) as string] } });

    const propia = { id: administracion.id, version: 0 };
    expect(rechazo(await acciones.bloquearUsuario({ ...propia, motivo: MOTIVO }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: NO_SE_BLOQUEA_A_SI_MISMO,
    });
    expect(rechazo(await acciones.desactivarUsuario({ ...propia, motivo: MOTIVO }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: NO_SE_DESACTIVA_A_SI_MISMO,
    });
    await db.user.update({
      where: { id: administracion.id },
      data: { bloqueadoHasta: new Date(T0.getTime() + 15 * 60_000) },
    });
    expect(rechazo(await acciones.desbloquearUsuario(propia))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: NO_SE_DESBLOQUEA_A_SI_MISMO,
    });
    expect(await usuarioEnLaBase(persona.id)).toMatchObject({ estado: 'ACTIVO', version: 0 });
  });
});

describe('B.3 B.7 sesiones y contraseñas desde la administración', () => {
  test('B.3 el administrador ve las sesiones abiertas de un usuario y las cierra en el acto', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    const enElComputador = await ingresarComo(persona);
    const enElTelefono = await ingresarComo(persona, EN_ANDROID);
    const visor = contexto(administracion);

    const ficha = await obtenerUsuario(visor, persona.id);
    expect(ficha?.sesiones.map((sesion) => [sesion.navegador, sesion.ip]).sort()).toEqual([
      ['Chrome en Android', IP],
      ['Chrome en Windows', IP],
    ]);

    const acciones = accionesComo(visor);
    expect(datos(await acciones.cerrarSesionesDeUsuario({ id: persona.id }))).toEqual({
      cerradas: 2,
    });

    expect(await validarSesion(cabeceras(enElComputador.cookies), T0)).toBeNull();
    expect(await validarSesion(cabeceras(enElTelefono.cookies), T0)).toBeNull();
    expect((await obtenerUsuario(visor, persona.id))?.sesiones).toEqual([]);
    expect(await accesosDe(persona.id)).toContainEqual({
      evento: 'SESIONES_REVOCADAS',
      detalle: { motivo: 'ADMINISTRADOR', sesiones: 2 },
    });
    expect(rechazo(await acciones.cerrarSesionesDeUsuario({ id: persona.id }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El usuario no tiene sesiones abiertas.',
    });
    // Puede volver a ingresar.
    await expect(ingresarComo(persona)).resolves.toMatchObject({ usuarioId: persona.id });
  });

  test('B.3 en Mi cuenta, cualquier usuario, aun sin roles, cierra sus otras sesiones, y nunca las de otro', async () => {
    const persona = await crearPersona('Persona sin roles', 'persona@ejemplo.cl', 'R05');
    const enElComputador = await ingresarComo(persona);
    const enElTelefono = await ingresarComo(persona, EN_ANDROID);
    const actual = await sesionDe(enElComputador.cookies);
    const ajena = await ingresarComo(administracion);
    const sesionAjena = await sesionDe(ajena.cookies);

    const sesiones = await misSesiones(actual);
    expect(sesiones.map((sesion) => [sesion.navegador, sesion.esLaActual]).sort()).toEqual([
      ['Chrome en Android', false],
      ['Chrome en Windows', true],
    ]);
    const otra = sesiones.find((sesion) => !sesion.esLaActual);
    if (!otra) throw new Error('Falta la otra sesión');

    // La acción es sobre su propia cuenta: no pide ningún permiso.
    const acciones = accionesComo(contexto(persona, []));
    expect(rechazo(await acciones.cerrarSesionPropia({ id: sesionAjena.sesionId }))).toMatchObject(
      NO_ENCONTRADO,
    );
    expect(await validarSesion(cabeceras(ajena.cookies), T0)).not.toBeNull();

    datos(await acciones.cerrarSesionPropia({ id: otra.id }));

    expect(await validarSesion(cabeceras(enElTelefono.cookies), T0)).toBeNull();
    expect(await validarSesion(cabeceras(enElComputador.cookies), T0)).not.toBeNull();
    expect(await accesosDe(persona.id)).toContainEqual({
      evento: 'SESIONES_REVOCADAS',
      detalle: { motivo: 'MI_CUENTA', sesiones: 1 },
    });
  });

  test('B.7 el administrador obliga a cambiar la contraseña en el próximo ingreso, y rige también en la sesión abierta', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    const { cookies } = await ingresarComo(persona);
    const acciones = accionesComo(contexto(administracion));

    datos(await acciones.forzarCambioDeClave({ id: persona.id }));

    expect((await sesionDe(cookies)).debeCambiarClave).toBe(true);
    expect((await ingresarComo(persona)).debeCambiarClave).toBe(true);
    expect(acciones.eventos).toEqual([
      expect.objectContaining({
        accion: 'FORZAR_CAMBIO_CLAVE',
        datosAntes: { debeCambiarClave: false },
        datosDespues: { debeCambiarClave: true },
      }),
    ]);
    expect(rechazo(await acciones.forzarCambioDeClave({ id: persona.id }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'El usuario ya debe cambiar su contraseña en el próximo ingreso.',
    });
  });

  test('B.7 el administrador envía el enlace para restablecer la contraseña, pero no a un usuario bloqueado', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    const acciones = accionesComo(contexto(administracion));

    const preparado = datos(await acciones.restablecerClave({ id: persona.id }));
    await enviarEnlaceDeRestablecimiento(preparado.correo);

    await terminarSegundoPlano();
    expect(correo.enviados.map((mensaje) => mensaje.para)).toEqual([persona.correo]);
    await restablecerClave(
      { token: await codigoDelUltimoCorreo(), clave: CLAVE_NUEVA },
      { cabeceras: cabeceras(), ahora: T0 },
    );
    await expect(ingresarComo(persona, EN_WINDOWS, CLAVE_NUEVA)).resolves.toMatchObject({
      usuarioId: persona.id,
    });
    expect(await accesosDe(persona.id)).toContainEqual({
      evento: 'RECUPERACION_SOLICITADA',
      detalle: { porUsuarioId: administracion.id },
    });

    datos(await acciones.bloquearUsuario({ id: persona.id, version: 0, motivo: MOTIVO }));
    expect(rechazo(await acciones.restablecerClave({ id: persona.id }))).toMatchObject({
      tipo: 'REGLA_DE_NEGOCIO',
      mensaje: 'Un usuario bloqueado o desactivado no recibe el enlace.',
    });
  });
});

describe('B.1 B.8 cuentas de demostración', () => {
  test('B.1 B.8 una cuenta de demostración no se puede editar ni bloquear', async () => {
    const demo = await crearPersona('Cuenta de demostración', 'demo@ejemplo.cl');
    await db.$transaction((tx) => marcarComoCuentaDemo(tx, demo.id));
    const { cookies } = await ingresarComo(demo);
    const acciones = accionesComo(contexto(administracion));
    const nacional = await unidad('NAC');
    const id = demo.id;

    const errores = [
      rechazo(
        await acciones.editarUsuario({
          id,
          version: 0,
          nombre: 'Otro nombre',
          correo: demo.correo,
          cargo: '',
          unidadPrincipalId: nacional.id,
        }),
      ),
      rechazo(await acciones.bloquearUsuario({ id, version: 0, motivo: MOTIVO })),
      rechazo(await acciones.desactivarUsuario({ id, version: 0, motivo: MOTIVO })),
      rechazo(await acciones.forzarCambioDeClave({ id })),
      rechazo(await acciones.restablecerClave({ id })),
      rechazo(await acciones.cerrarSesionesDeUsuario({ id })),
    ];

    for (const error of errores) expect(error).toMatchObject(DEMO_PROTEGIDA);
    expect(await usuarioEnLaBase(id)).toMatchObject({
      name: 'Cuenta de demostración',
      estado: 'ACTIVO',
      debeCambiarClave: false,
      version: 0,
    });
    expect(await validarSesion(cabeceras(cookies), T0)).not.toBeNull();
    await terminarSegundoPlano();
    expect(correo.enviados).toEqual([]);
  });

  test('B.7 B.3 una cuenta de demostración no cambia su contraseña, no recibe el enlace ni cierra sesiones', async () => {
    const demo = await crearPersona('Cuenta de demostración', 'demo@ejemplo.cl');
    await db.$transaction((tx) => marcarComoCuentaDemo(tx, demo.id));
    const { cookies } = await ingresarComo(demo);
    const sesion = await sesionDe(cookies);
    const otra = await sesionDe((await ingresarComo(demo, EN_ANDROID)).cookies);

    await expect(
      cambiarClave(
        { actual: CLAVE, clave: CLAVE_NUEVA },
        { cabeceras: cabeceras(cookies), ahora: T0, sesion },
      ),
    ).rejects.toThrow(CLAVE_DE_CUENTA_DEMO);
    await solicitarRecuperacion({ correo: demo.correo }, contextoDeRecuperacion());
    await terminarSegundoPlano();
    expect(correo.enviados).toEqual([]);
    expect(await accesosDe(demo.id)).toContainEqual({
      evento: 'RECUPERACION_SOLICITADA',
      detalle: { motivo: 'CUENTA_DEMO' },
    });
    expect(
      rechazo(await accionesComo(contexto(demo, [])).cerrarSesionPropia({ id: otra.sesionId })),
    ).toMatchObject({ tipo: 'REGLA_DE_NEGOCIO' });
    expect(await db.session.count({ where: { userId: demo.id } })).toBe(2);
    await expect(ingresarComo(demo)).resolves.toMatchObject({ usuarioId: demo.id });
  });

  test('B.8 una cuenta de demostración bloqueada por intentos fallidos se puede desbloquear', async () => {
    const demo = await crearPersona('Cuenta de demostración', 'demo@ejemplo.cl');
    await db.$transaction((tx) => marcarComoCuentaDemo(tx, demo.id));
    await db.user.update({
      where: { id: demo.id },
      data: { bloqueadoHasta: new Date(T0.getTime() + 15 * 60_000), intentosFallidos: 5 },
    });

    datos(
      await accionesComo(contexto(administracion)).desbloquearUsuario({ id: demo.id, version: 0 }),
    );

    await expect(ingresarComo(demo)).resolves.toMatchObject({ usuarioId: demo.id });
  });
});

describe('B.1 J.9 permisos y alcance de las acciones de usuarios', () => {
  test('B.1 J.9 sin admin.usuarios, ninguna acción de administración de usuarios se ejecuta', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    await ingresarComo(persona);
    const acciones = accionesComo(contexto(administracion, ['admin.unidades', 'admin.roles']));
    const r05 = await unidad('R05');
    const id = persona.id;
    const archivo = archivoCsv([
      'nombre,correo,codigo de unidad',
      'Otra persona,otra@ejemplo.cl,R05',
    ]);

    const errores = [
      rechazo(
        await acciones.crearUsuario({
          nombre: 'Persona nueva',
          correo: 'nueva@ejemplo.cl',
          cargo: '',
          unidadPrincipalId: r05.id,
          clave: 'temporal-de-prueba-12',
        }),
      ),
      rechazo(
        await acciones.editarUsuario({
          id,
          version: 0,
          nombre: 'Otro nombre',
          correo: persona.correo,
          cargo: '',
          unidadPrincipalId: r05.id,
        }),
      ),
      rechazo(await acciones.bloquearUsuario({ id, version: 0, motivo: MOTIVO })),
      rechazo(await acciones.desbloquearUsuario({ id, version: 0 })),
      rechazo(await acciones.desactivarUsuario({ id, version: 0, motivo: MOTIVO })),
      rechazo(await acciones.reactivarUsuario({ id, version: 0 })),
      rechazo(await acciones.forzarCambioDeClave({ id })),
      rechazo(await acciones.restablecerClave({ id })),
      rechazo(await acciones.cerrarSesionesDeUsuario({ id })),
      rechazo(await acciones.revisarCarga({ archivo })),
      rechazo(await acciones.cargarUsuarios({ archivo })),
    ];

    for (const error of errores) expect(error).toMatchObject(SIN_PERMISO);
    expect(acciones.eventos.map((evento) => evento.resultado)).toEqual(
      errores.map(() => 'DENEGADO'),
    );
    expect(await usuarioEnLaBase(id)).toMatchObject({
      name: 'Persona de prueba',
      estado: 'ACTIVO',
      debeCambiarClave: false,
      version: 0,
    });
    expect(await db.session.count({ where: { userId: id } })).toBe(1);
    expect(await db.user.count()).toBe(2);
  });

  test('B.1 J.9 fuera de su alcance, un administrador regional no ve ni cambia usuarios de otra región', async () => {
    const delBiobio = await crearPersona('Encargada del Biobío', 'biobio@ejemplo.cl', 'R08');
    const regional = await crearPersona(
      'Administración de Valparaíso',
      'regional@ejemplo.cl',
      'R05',
    );
    const deValparaiso = await crearPersona(
      'Encargado de Valparaíso',
      'valparaiso@ejemplo.cl',
      'R05',
    );
    await ingresarComo(delBiobio);
    const visor = contexto(regional, ['admin.usuarios'], SOLO_VALPARAISO);
    const acciones = accionesComo(visor);
    const r08 = await unidad('R08');
    const id = delBiobio.id;

    const errores = [
      rechazo(
        await acciones.crearUsuario({
          nombre: 'Persona nueva',
          correo: 'nueva@ejemplo.cl',
          cargo: '',
          unidadPrincipalId: r08.id,
          clave: 'temporal-de-prueba-12',
        }),
      ),
      rechazo(
        await acciones.editarUsuario({
          id,
          version: 0,
          nombre: 'Otro nombre',
          correo: delBiobio.correo,
          cargo: '',
          unidadPrincipalId: r08.id,
        }),
      ),
      // Tampoco lleva a un usuario de su región a otra.
      rechazo(
        await acciones.editarUsuario({
          id: deValparaiso.id,
          version: 0,
          nombre: deValparaiso.nombre,
          correo: deValparaiso.correo,
          cargo: '',
          unidadPrincipalId: r08.id,
        }),
      ),
      rechazo(await acciones.bloquearUsuario({ id, version: 0, motivo: MOTIVO })),
      rechazo(await acciones.desbloquearUsuario({ id, version: 0 })),
      rechazo(await acciones.desactivarUsuario({ id, version: 0, motivo: MOTIVO })),
      rechazo(await acciones.reactivarUsuario({ id, version: 0 })),
      rechazo(await acciones.forzarCambioDeClave({ id })),
      rechazo(await acciones.restablecerClave({ id })),
      rechazo(await acciones.cerrarSesionesDeUsuario({ id })),
    ];

    for (const error of errores) expect(error).toMatchObject(NO_ENCONTRADO);
    expect(await obtenerUsuario(visor, id)).toBeNull();
    expect(await usuarioEnLaBase(id)).toMatchObject({ estado: 'ACTIVO', version: 0 });
    expect(await usuarioEnLaBase(deValparaiso.id)).toMatchObject({ version: 0 });
    expect(await db.session.count({ where: { userId: id } })).toBe(1);
    expect(await db.user.count({ where: { email: 'nueva@ejemplo.cl' } })).toBe(0);

    // En su región, sí.
    datos(await acciones.forzarCambioDeClave({ id: deValparaiso.id }));
    const { filas } = await listarUsuarios(visor, parametros());
    expect(filas.map((fila) => fila.correo)).toEqual([
      'regional@ejemplo.cl',
      'valparaiso@ejemplo.cl',
    ]);
  });

  test('B.1 sin admin.roles de alcance nacional, los roles de administración no se ofrecen ni se pueden quitar', async () => {
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    const r05 = await unidad('R05');
    for (const nombreDeRol of ['Administrador de plataforma', 'Auditor']) {
      await db.$transaction((tx) =>
        asignarRolDeSistema(tx, { usuarioId: persona.id, nombreDeRol, unidadId: r05.id }),
      );
    }
    const regional = contexto(administracion, ['admin.usuarios'], SOLO_VALPARAISO);
    const nacional = contexto(administracion);

    const ofrecidos = (await rolesAsignables(regional)).map((rol) => rol.nombre);
    expect(ofrecidos).toContain('Auditor');
    expect(ofrecidos).not.toContain('Administrador de plataforma');
    expect((await rolesAsignables(nacional)).map((rol) => rol.nombre)).toContain(
      'Administrador de plataforma',
    );
    // Los dos roles se asignaron en el mismo instante: se ordenan por nombre para compararlos.
    const quitables = async (visor: ContextoDeUsuario) =>
      (await obtenerUsuario(visor, persona.id))?.roles
        .map((rol) => [rol.rol, rol.puedeQuitar])
        .sort();
    expect(await quitables(regional)).toEqual([
      ['Administrador de plataforma', false],
      ['Auditor', true],
    ]);
    expect(await quitables(nacional)).toEqual([
      ['Administrador de plataforma', true],
      ['Auditor', true],
    ]);
  });
});

describe('L.5 J.9 carga masiva de usuarios', () => {
  test('L.5 J.9 la carga crea los usuarios con su unidad y su rol, todos a la vez y sin contraseña', async () => {
    const acciones = accionesComo(contexto(administracion));
    const r05 = await unidad('R05');
    const r08 = await unidad('R08');
    const archivo = archivoCsv([
      'Nombre,Correo,Cargo,Código de unidad,Rol',
      'Daniela Muñoz Pérez,Daniela.Munoz@ejemplo.cl,Encargada,r05,responsable de rendicion',
      'Esteban Lagos Soto,esteban.lagos@ejemplo.cl,,R08,',
    ]);

    const revision = datos(await acciones.revisarCarga({ archivo }));
    expect(revision).toMatchObject({ validas: 2, conErrores: 0 });
    expect(revision.filas.map((fila) => [fila.fila, fila.correo, fila.unidad, fila.rol])).toEqual([
      [2, 'daniela.munoz@ejemplo.cl', r05.nombre, 'Responsable de rendición'],
      [3, 'esteban.lagos@ejemplo.cl', r08.nombre, ''],
    ]);

    expect(datos(await acciones.cargarUsuarios({ archivo }))).toEqual({ creados: 2 });

    const daniela = await db.user.findUniqueOrThrow({
      where: { email: 'daniela.munoz@ejemplo.cl' },
      include: { roles: { include: { rol: true } }, accounts: true },
    });
    expect(daniela).toMatchObject({
      name: 'Daniela Muñoz Pérez',
      cargo: 'Encargada',
      unidadPrincipalId: r05.id,
      estado: 'ACTIVO',
      debeCambiarClave: false,
      esCuentaDemo: false,
    });
    expect(
      daniela.roles.map((asignacion) => [
        asignacion.rol.nombre,
        asignacion.unidadId,
        asignacion.creadoPorId,
        asignacion.vigenteDesde,
      ]),
    ).toEqual([['Responsable de rendición', r05.id, administracion.id, T0]]);
    expect(daniela.accounts).toEqual([]);
    expect(
      await db.user.findUniqueOrThrow({ where: { email: 'esteban.lagos@ejemplo.cl' } }),
    ).toMatchObject({ cargo: null, unidadPrincipalId: r08.id });
    const cargas = acciones.eventos.filter((evento) => evento.accion === 'CARGA_MASIVA');
    expect(cargas.map((evento) => evento.descripcion)).toEqual([
      `Creó el usuario Daniela Muñoz Pérez (daniela.munoz@ejemplo.cl) en ${r05.nombre} por carga masiva`,
      `Creó el usuario Esteban Lagos Soto (esteban.lagos@ejemplo.cl) en ${r08.nombre} por carga masiva`,
    ]);
  });

  test('L.5 la carga lee un Excel con los encabezados con o sin tildes', async () => {
    const acciones = accionesComo(contexto(administracion));
    const archivo = new File([readFileSync('tests/datos/cargas/usuarios.xlsx')], 'usuarios.xlsx');

    const revision = datos(await acciones.revisarCarga({ archivo }));

    expect(
      revision.filas.map((fila) => [
        fila.nombre,
        fila.correo,
        fila.cargo,
        fila.codigoUnidad,
        fila.rol,
        fila.errores,
      ]),
    ).toEqual([
      [
        'Ana Tapia Rojas',
        'ana.tapia@ejemplo.cl',
        'Encargada regional',
        'R09',
        'Encargado regional',
        [],
      ],
      ['Pedro Soto Vera', 'pedro.soto@ejemplo.cl', '', 'R09', '', []],
    ]);
    expect(datos(await acciones.cargarUsuarios({ archivo }))).toEqual({ creados: 2 });
  });

  test('L.5 la vista previa muestra los errores de cada fila y, si hay uno, no se carga ninguno', async () => {
    const r05 = await unidad('R05');
    await db.unidadOrganizacional.create({
      data: {
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: 'RF-501',
        nombre: 'Residencia Familiar Los Aromos',
        padreId: r05.id,
        regionCodigo: '05',
        ruta: '/nac/r05/rf-501/',
        activa: false,
      },
    });
    const regional = await crearPersona(
      'Administración de Valparaíso',
      'regional@ejemplo.cl',
      'R05',
    );
    const acciones = accionesComo(contexto(regional, ['admin.usuarios'], SOLO_VALPARAISO));
    const archivo = archivoCsv([
      'nombre,correo,cargo,codigo de unidad,rol',
      'Fila correcta,correcta@ejemplo.cl,,R05,',
      'Correo inválido,correo-sin-arroba,,R05,',
      'Repetida uno,repetida@ejemplo.cl,,R05,',
      'Repetida dos,REPETIDA@ejemplo.cl,,R05,',
      'Ya registrada,administracion@ejemplo.cl,,R05,',
      'De otra región,otra.region@ejemplo.cl,,R08,',
      'Unidad inexistente,inexistente@ejemplo.cl,,R99,',
      'Unidad desactivada,desactivada@ejemplo.cl,,RF-501,',
      'Rol inexistente,sin.rol@ejemplo.cl,,R05,Rol que no existe',
      'Rol de administración,admin.rol@ejemplo.cl,,R05,Administrador de plataforma',
      'Al,nombre.corto@ejemplo.cl,,R05,',
    ]);

    const revision = datos(await acciones.revisarCarga({ archivo }));

    expect(revision.filas.map((fila) => [fila.fila, fila.errores])).toEqual([
      [2, []],
      [3, ['Correo: Ingrese un correo válido.']],
      [4, ['Correo: se repite en las filas 4, 5.']],
      [5, ['Correo: se repite en las filas 4, 5.']],
      [6, ['Correo: ya existe un usuario con este correo.']],
      // Una unidad de otra región y una que no existe reciben el mismo mensaje.
      [7, [UNIDAD_NO_DISPONIBLE]],
      [8, [UNIDAD_NO_DISPONIBLE]],
      [9, ['Código de unidad: la unidad está desactivada.']],
      [10, ['Rol: no hay un rol activo con ese nombre.']],
      [11, [ROL_DE_ADMINISTRACION]],
      [12, ['Nombre: Ingrese un nombre de al menos 3 caracteres.']],
    ]);
    expect(revision).toMatchObject({ validas: 1, conErrores: 10 });
    expect(rechazo(await acciones.cargarUsuarios({ archivo })).tipo).toBe('REGLA_DE_NEGOCIO');
    expect(await db.user.count()).toBe(2);
  });

  test('L.5 rechaza un archivo sin las columnas obligatorias', async () => {
    const acciones = accionesComo(contexto(administracion));
    const archivo = archivoCsv(['nombre,cargo', 'Persona de prueba,Encargada']);

    expect(rechazo(await acciones.revisarCarga({ archivo }))).toMatchObject({
      tipo: 'VALIDACION',
      campos: { archivo: ['Faltan columnas en la primera fila: correo, código de unidad.'] },
    });
  });

  test('L.5 B.7 un usuario cargado define su contraseña con el enlace de recuperación y entra', async () => {
    const acciones = accionesComo(contexto(administracion));
    const archivo = archivoCsv([
      'nombre,correo,codigo de unidad',
      'Felipe Araya Núñez,felipe.araya@ejemplo.cl,R05',
    ]);
    datos(await acciones.cargarUsuarios({ archivo }));
    const felipe = { id: '', nombre: 'Felipe Araya Núñez', correo: 'felipe.araya@ejemplo.cl' };

    // Sin contraseña todavía, no entra.
    await expect(ingresarComo(felipe)).rejects.toThrow(ErrorDeIngresoRechazado);
    await solicitarRecuperacion({ correo: felipe.correo }, contextoDeRecuperacion());
    await restablecerClave(
      { token: await codigoDelUltimoCorreo(), clave: CLAVE_NUEVA },
      { cabeceras: cabeceras(), ahora: T0 },
    );

    await expect(ingresarComo(felipe, EN_WINDOWS, CLAVE_NUEVA)).resolves.toMatchObject({
      debeCambiarClave: false,
    });
  });

  // Más plazo que el de las demás pruebas: revisa y carga 5.000 filas.
  test(
    'L.5 carga el máximo de filas de un archivo en una sola operación',
    { timeout: 60_000 },
    async () => {
      const acciones = accionesComo(contexto(administracion));
      const filas = Array.from(
        { length: 5000 },
        (_, indice) => `Persona ${indice},persona.${indice}@ejemplo.cl,,R05,Auditor`,
      );
      const archivo = archivoCsv(['nombre,correo,cargo,codigo de unidad,rol', ...filas]);

      expect(datos(await acciones.cargarUsuarios({ archivo }))).toEqual({ creados: 5000 });

      expect(await db.user.count()).toBe(5001);
      expect(await db.usuarioRol.count()).toBe(5000);
    },
  );
});
