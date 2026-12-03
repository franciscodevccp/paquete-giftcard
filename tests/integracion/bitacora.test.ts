import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  crearClienteDeAcciones,
  transaccionDeLaAplicacion,
  type ContextoDeUsuario,
  type EventoDeBitacora,
} from '@/server/acciones/cliente';
import { accionesDeRoles } from '@/server/acciones/definiciones/roles';
import { accionesDeUnidades } from '@/server/acciones/definiciones/unidades';
import { accionesDeUsuarios } from '@/server/acciones/definiciones/usuarios';
import { bitacoraDeLaAplicacion, registrarEnBitacora } from '@/server/auditoria/bitacora';
import { verificarCadena } from '@/server/auditoria/cadena';
import { calcularHuella } from '@/server/auditoria/huella';
import { db } from '@/server/db';
import type { ResultadoDeAccion } from '@/server/errores';
import type { ClaveDePermiso } from '@/server/permisos/catalogo';
import { crearRegistro } from '@/server/registro';
import { crearRolesDeSistema } from '@/server/servicios/roles';
import { crearEstructuraBase } from '@/server/servicios/unidades';
import { ejecutarTarea } from '@/server/trabajos/ejecutar';
import { verificacionDeLaCadena } from '@/server/trabajos/verificar-cadena';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

/**
 * Bitácora de auditoría (T1.6: B.4, J.13, K.22). Las acciones corren con el cliente de acciones y
 * la bitácora real, que escribe en `evento_auditoria`. La hora de la plataforma se fija en T0.
 */

const T0 = new Date('2026-12-02T13:00:00.000Z');
const CLAVE = 'clave-de-prueba-larga';
const IP = '203.0.113.7';
const NAVEGADOR = 'Navegador de prueba';
const MOTIVO = 'Dejó de trabajar en la residencia.';
const ROL = 'Administrador de plataforma';
const TODO_EL_PAIS = ['/nac/'];

type Persona = { id: string; nombre: string; correo: string };

let administracion: Persona;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await limpiarBase();
  await db.$transaction(async (tx) => {
    await crearEstructuraBase(tx);
    await crearRolesDeSistema(tx);
  });
  administracion = await crearPersona('Administración de prueba', 'administracion@ejemplo.cl');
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

function contexto(
  persona: Persona,
  permisos: readonly ClaveDePermiso[] = ['admin.unidades', 'admin.usuarios', 'admin.roles'],
): ContextoDeUsuario {
  return {
    id: persona.id,
    nombre: persona.nombre,
    rol: ROL,
    permisos: new Set(permisos),
    alcances: new Map(permisos.map((permiso) => [permiso, TODO_EL_PAIS])),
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

/** Archivo CSV como lo guarda Excel en UTF-8, con marca de orden de bytes y fin de línea CRLF. */
function archivoCsv(lineas: readonly string[], nombre = 'carga.csv'): File {
  return new File([`${String.fromCharCode(0xfeff)}${lineas.join('\r\n')}\r\n`], nombre, {
    type: 'text/csv',
  });
}

/** Una sesión abierta de `usuarioId`, como la que deja el ingreso. */
async function abrirSesion(usuarioId: string): Promise<string> {
  const { id } = await db.session.create({
    data: { userId: usuarioId, token: randomUUID(), expiresAt: new Date(T0.getTime() + 3_600_000) },
  });
  return id;
}

/** Evento de bitácora de prueba, número `n`, de la persona de administración. */
function evento(n: number, cambios: Partial<EventoDeBitacora> = {}): EventoDeBitacora {
  return {
    fecha: new Date(T0.getTime() + n * 1000),
    usuario: { id: administracion.id, nombre: administracion.nombre, rol: ROL },
    modulo: 'unidades',
    accion: 'EDITAR',
    descripcion: `Editó la unidad número ${n}`,
    entidadTipo: 'UnidadOrganizacional',
    entidadId: `unidad-${n}`,
    entidadFolio: `RF-${n}`,
    datosAntes: { nombre: `Residencia ${n}` },
    datosDespues: { nombre: `Residencia ${n} editada`, fecha: new Date(T0.getTime() + n) },
    resultado: 'OK',
    ip: IP,
    agenteUsuario: NAVEGADOR,
    ...cambios,
  };
}

async function escribir(eventos: readonly EventoDeBitacora[]): Promise<void> {
  await db.$transaction((tx) => registrarEnBitacora(tx, eventos));
}

function eventosEnOrden() {
  return db.eventoAuditoria.findMany({ orderBy: { id: 'asc' } });
}

/**
 * Cambia la bitácora a mano con el dueño de la tabla, que primero desactiva el disparador: es lo que
 * haría alguien con acceso total a la base. Si algo falla, la transacción deja todo como estaba.
 */
async function alterarComoDueno(sql: string): Promise<void> {
  const dueno = clienteDueno();
  await dueno.$transaction([
    dueno.$executeRawUnsafe(
      'ALTER TABLE evento_auditoria DISABLE TRIGGER evento_auditoria_solo_insercion',
    ),
    dueno.$executeRawUnsafe(sql),
    dueno.$executeRawUnsafe(
      'ALTER TABLE evento_auditoria ENABLE TRIGGER evento_auditoria_solo_insercion',
    ),
  ]);
}

describe('J.13 B.4 bitácora inalterable', () => {
  test('J.13 B.4 el usuario de la aplicación no puede modificar, borrar ni vaciar la bitácora, y el dueño de la tabla tampoco', async () => {
    await escribir([evento(1)]);
    const antes = await eventosEnOrden();
    const id = antes[0]?.id ?? 0n;

    const negado = /permission denied for table evento_auditoria/;
    await expect(
      db.$executeRawUnsafe(`UPDATE evento_auditoria SET descripcion = 'Otra' WHERE id = ${id}`),
    ).rejects.toThrow(negado);
    await expect(
      db.$executeRawUnsafe(`DELETE FROM evento_auditoria WHERE id = ${id}`),
    ).rejects.toThrow(negado);
    await expect(db.$executeRawUnsafe('TRUNCATE evento_auditoria')).rejects.toThrow(negado);
    await expect(db.eventoAuditoria.updateMany({ data: { descripcion: 'Otra' } })).rejects.toThrow(
      /denied|permiso|insufficient/i,
    );
    await expect(db.eventoAuditoria.deleteMany()).rejects.toThrow(/denied|permiso|insufficient/i);

    // El dueño de la tabla tiene los permisos, pero el disparador lo rechaza igual.
    const soloInsercion = /La tabla evento_auditoria solo admite inserciones/;
    await expect(
      clienteDueno().$executeRawUnsafe(
        `UPDATE evento_auditoria SET descripcion = 'Otra' WHERE id = ${id}`,
      ),
    ).rejects.toThrow(soloInsercion);
    await expect(
      clienteDueno().$executeRawUnsafe(`DELETE FROM evento_auditoria WHERE id = ${id}`),
    ).rejects.toThrow(soloInsercion);

    expect(await eventosEnOrden()).toEqual(antes);
  });
});

describe('B.4 cada acción queda en la bitácora', () => {
  test('B.4 cada acción de unidades, centros, roles y usuarios queda en la bitácora con usuario, rol, registro, valores anterior y nuevo, IP y resultado', async () => {
    const definir = clienteComo(contexto(administracion));
    const r08 = await unidad('R08');
    const r05 = await unidad('R05');

    // Unidades organizacionales y centros de responsabilidad (T1.3).
    const { id: residencia } = datos(
      await definir(accionesDeUnidades.crearUnidad)({
        tipo: 'RESIDENCIA_FAMILIAR',
        codigo: 'RF-1',
        nombre: 'Residencia Familiar Los Aromos',
        padreId: r08.id,
      }),
    );
    datos(
      await definir(accionesDeUnidades.editarUnidad)({
        id: residencia,
        version: 0,
        codigo: 'RF-1',
        nombre: 'Residencia Familiar Los Aromos Norte',
      }),
    );
    datos(
      await definir(accionesDeUnidades.cambiarEstadoDeUnidad)({
        id: residencia,
        version: 1,
        activa: false,
      }),
    );
    const unidades = archivoCsv([
      'codigo,nombre,tipo,codigo superior',
      'RF-2,Residencia Familiar Las Lilas,Residencia Familiar,R08',
    ]);
    datos(await definir(accionesDeUnidades.revisarCargaDeUnidades)({ archivo: unidades }));
    datos(await definir(accionesDeUnidades.cargarUnidades)({ archivo: unidades }));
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
    datos(
      await definir(accionesDeUnidades.cambiarEstadoDeCentro)({
        id: centro,
        version: 1,
        activa: false,
      }),
    );

    // Roles y su asignación (T1.4).
    const { id: rol } = datos(
      await definir(accionesDeRoles.crearRol)({
        nombre: 'Consulta de tarjetas',
        descripcion: '',
        permisos: ['tarjetas.ver'],
      }),
    );
    datos(
      await definir(accionesDeRoles.editarRol)({
        id: rol,
        version: 0,
        nombre: 'Consulta de tarjetas',
        descripcion: 'Solo consulta',
        permisos: ['tarjetas.ver', 'reportes.ver'],
      }),
    );
    datos(
      await definir(accionesDeRoles.cambiarEstadoDeRol)({ id: rol, version: 1, activo: false }),
    );
    const auditor = await db.rol.findFirstOrThrow({ where: { nombre: 'Auditor' } });
    const persona = await crearPersona('Persona de prueba', 'persona@ejemplo.cl', 'R05');
    const { id: asignacion } = datos(
      await definir(accionesDeRoles.asignarRol)({
        rolId: auditor.id,
        correo: persona.correo,
        unidadId: r05.id,
      }),
    );
    datos(await definir(accionesDeRoles.quitarRol)({ id: asignacion }));

    // Usuarios (T1.5).
    const { id: camila } = datos(
      await definir(accionesDeUsuarios.crearUsuario)({
        nombre: 'Camila Rojas Díaz',
        correo: 'camila.rojas@ejemplo.cl',
        cargo: 'Encargada de residencia',
        unidadPrincipalId: r05.id,
        clave: 'temporal-de-prueba-12',
      }),
    );
    datos(
      await definir(accionesDeUsuarios.editarUsuario)({
        id: camila,
        version: 0,
        nombre: 'Camila Rojas Díaz',
        correo: 'camila.rojas@ejemplo.cl',
        cargo: 'Directora de residencia',
        unidadPrincipalId: r05.id,
      }),
    );
    datos(
      await definir(accionesDeUsuarios.bloquearUsuario)({ id: camila, version: 1, motivo: MOTIVO }),
    );
    datos(await definir(accionesDeUsuarios.desbloquearUsuario)({ id: camila, version: 2 }));
    datos(
      await definir(accionesDeUsuarios.desactivarUsuario)({
        id: camila,
        version: 3,
        motivo: MOTIVO,
      }),
    );
    datos(await definir(accionesDeUsuarios.reactivarUsuario)({ id: camila, version: 4 }));
    datos(await definir(accionesDeUsuarios.forzarCambioDeClave)({ id: persona.id }));
    datos(await definir(accionesDeUsuarios.restablecerClave)({ id: persona.id }));
    await abrirSesion(persona.id);
    datos(await definir(accionesDeUsuarios.cerrarSesionesDeUsuario)({ id: persona.id }));
    const propia = await abrirSesion(administracion.id);
    datos(await definir(accionesDeUsuarios.cerrarSesionPropia)({ id: propia }));
    const usuarios = archivoCsv([
      'nombre,correo,codigo de unidad',
      'Otra persona,otra.persona@ejemplo.cl,R05',
    ]);
    datos(await definir(accionesDeUsuarios.revisarCargaDeUsuarios)({ archivo: usuarios }));
    datos(await definir(accionesDeUsuarios.cargarUsuarios)({ archivo: usuarios }));

    const eventos = await eventosEnOrden();
    const definiciones = [
      ...Object.values(accionesDeUnidades),
      ...Object.values(accionesDeRoles),
      ...Object.values(accionesDeUsuarios),
    ];
    // Cada acción de las tareas anteriores aparece, y no hay otra.
    expect(new Set(eventos.map((fila) => `${fila.modulo} ${fila.accion}`))).toEqual(
      new Set(definiciones.map((definicion) => `${definicion.modulo} ${definicion.accion}`)),
    );
    for (const fila of eventos) {
      expect(fila).toMatchObject({
        fecha: T0,
        usuarioId: administracion.id,
        usuarioNombre: administracion.nombre,
        rolNombre: ROL,
        resultado: 'OK',
        ip: IP,
        agenteUsuario: NAVEGADOR,
      });
    }

    const de = (modulo: string, accion: string) =>
      eventos.filter((fila) => fila.modulo === modulo && fila.accion === accion);
    expect(de('unidades', 'EDITAR')).toEqual([
      expect.objectContaining({
        entidadTipo: 'UnidadOrganizacional',
        entidadId: residencia,
        entidadFolio: 'RF-1',
        datosAntes: { nombre: 'Residencia Familiar Los Aromos' },
        datosDespues: { nombre: 'Residencia Familiar Los Aromos Norte' },
      }),
    ]);
    expect(de('centros_responsabilidad', 'CAMBIO_ESTADO')).toEqual([
      expect.objectContaining({ entidadTipo: 'CentroResponsabilidad', entidadId: centro }),
    ]);
    expect(de('roles', 'EDITAR')).toEqual([
      expect.objectContaining({
        entidadTipo: 'Rol',
        entidadId: rol,
        datosAntes: expect.objectContaining({ permisos: ['tarjetas.ver'] }) as unknown,
        datosDespues: expect.objectContaining({
          permisos: expect.arrayContaining(['reportes.ver', 'tarjetas.ver']) as unknown,
        }) as unknown,
      }),
    ]);
    expect(de('usuarios', 'QUITAR_ROL')).toEqual([
      expect.objectContaining({ entidadTipo: 'UsuarioRol', entidadId: asignacion }),
    ]);
    expect(de('usuarios', 'EDITAR')).toEqual([
      expect.objectContaining({
        entidadTipo: 'Usuario',
        entidadId: camila,
        datosAntes: { cargo: 'Encargada de residencia' },
        datosDespues: { cargo: 'Directora de residencia' },
      }),
    ]);
    // La carga masiva anota un evento por usuario creado.
    expect(de('usuarios', 'CARGA_MASIVA')).toEqual([
      expect.objectContaining({ entidadTipo: 'Usuario', entidadFolio: 'otra.persona@ejemplo.cl' }),
    ]);
    // Ningún evento guarda una contraseña.
    expect(
      JSON.stringify(eventos, (_, valor: unknown) => (typeof valor === 'bigint' ? 0 : valor)),
    ).not.toMatch(/temporal-de-prueba-12|clave-de-prueba-larga/);

    expect(await verificarCadena(db)).toEqual({
      eventos: eventos.length,
      integra: true,
      motivo: null,
      primerEventoAlterado: null,
      huellaFinal: eventos.at(-1)?.hash,
    });
  });

  test('B.4 un intento sin permiso queda como denegado, y un error inesperado como error, aunque la operación no se confirme', async () => {
    const sinPermiso = clienteComo(contexto(administracion, ['admin.usuarios']));
    const r08 = await unidad('R08');

    const denegado = await sinPermiso(accionesDeUnidades.crearUnidad)({
      tipo: 'RESIDENCIA_FAMILIAR',
      codigo: 'RF-1',
      nombre: 'Residencia Familiar Los Aromos',
      padreId: r08.id,
    });
    expect(denegado.ok).toBe(false);

    const conError = crearClienteDeAcciones({
      obtenerSesion: () => Promise.resolve(contexto(administracion)),
      obtenerOrigen: () => Promise.resolve({ ip: IP, agenteUsuario: NAVEGADOR }),
      bitacora: bitacoraDeLaAplicacion,
      enTransaccion: transaccionDeLaAplicacion,
      registro: crearRegistro({ nivel: 'silent' }),
      exigirLimite: () => Promise.resolve(),
    })({
      ...accionesDeUnidades.crearUnidad,
      servicio: async (entrada, ctx) => {
        await accionesDeUnidades.crearUnidad.servicio(entrada, ctx);
        throw new Error('Falla inesperada después de crear la unidad');
      },
    });
    expect(
      (
        await conError({
          tipo: 'RESIDENCIA_FAMILIAR',
          codigo: 'RF-2',
          nombre: 'Residencia Familiar Las Lilas',
          padreId: r08.id,
        })
      ).ok,
    ).toBe(false);

    // La unidad no quedó, pero los dos intentos sí, con quién, cuándo y desde dónde.
    expect(await db.unidadOrganizacional.count({ where: { tipo: 'RESIDENCIA_FAMILIAR' } })).toBe(0);
    expect(await eventosEnOrden()).toEqual([
      expect.objectContaining({
        modulo: 'unidades',
        accion: 'CREAR',
        resultado: 'DENEGADO',
        usuarioId: administracion.id,
        rolNombre: ROL,
        ip: IP,
        descripcion: expect.stringMatching(/rechazada \(SIN_PERMISO, código /) as unknown,
      }),
      expect.objectContaining({
        modulo: 'unidades',
        accion: 'CREAR',
        resultado: 'ERROR',
        usuarioId: administracion.id,
        entidadId: null,
        descripcion: expect.stringMatching(/rechazada \(ERROR_INTERNO, código /) as unknown,
      }),
    ]);
    expect((await verificarCadena(db)).integra).toBe(true);
  });
});

describe('J.13 K.22 cadena de huellas', () => {
  test('J.13 K.22 cada evento lleva la huella del anterior, y la tarea diaria deja registrado que la cadena está íntegra', async () => {
    await escribir([evento(1), evento(2)]);
    await escribir([evento(3)]);

    const eventos = await eventosEnOrden();
    expect(eventos.map((fila) => fila.hashAnterior)).toEqual([
      null,
      eventos[0]?.hash,
      eventos[1]?.hash,
    ]);
    expect(await db.cadenaAuditoria.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({
      ultimoHash: eventos[2]?.hash,
      eventos: 3n,
    });

    // 01:30 del 3 de diciembre en Chile (horario de verano, UTC−3).
    expect(await ejecutarTarea(verificacionDeLaCadena, new Date('2026-12-03T04:30:00Z'), db)).toBe(
      'ejecutada',
    );
    // Un reintento el mismo día no vuelve a correr.
    expect(await ejecutarTarea(verificacionDeLaCadena, new Date('2026-12-03T05:10:00Z'), db)).toBe(
      'ya-ejecutada',
    );
    expect(
      await db.ejecucionTarea.findMany({ where: { tarea: 'auditoria.verificar_cadena' } }),
    ).toEqual([
      expect.objectContaining({
        franja: new Date('2026-12-03T03:00:00Z'),
        detalle: {
          eventos: 3,
          integra: true,
          motivo: null,
          primerEventoAlterado: null,
          huellaFinal: eventos[2]?.hash,
        },
      }),
    ]);
  });

  test('J.13 K.22 alterar un evento a mano hace fallar la verificación de la cadena', async () => {
    await escribir([evento(1), evento(2), evento(3)]);
    const [primero, segundo] = await eventosEnOrden();

    await alterarComoDueno(
      `UPDATE evento_auditoria SET datos_despues = '{"nombre": "Otro nombre"}' WHERE id = ${segundo?.id}`,
    );

    expect(await verificarCadena(db)).toEqual({
      eventos: 1,
      integra: false,
      motivo: 'HUELLA_ALTERADA',
      primerEventoAlterado: String(segundo?.id),
      huellaFinal: primero?.hash,
    });
    // La tarea diaria deja la alteración registrada.
    await ejecutarTarea(verificacionDeLaCadena, new Date('2026-12-03T04:30:00Z'), db);
    expect(
      await db.ejecucionTarea.findFirstOrThrow({ where: { tarea: 'auditoria.verificar_cadena' } }),
    ).toMatchObject({
      detalle: {
        integra: false,
        motivo: 'HUELLA_ALTERADA',
        primerEventoAlterado: String(segundo?.id),
      },
    });
  });

  test('J.13 K.22 recalcular la huella del evento alterado no basta: la cadena se rompe en el siguiente', async () => {
    await escribir([evento(1), evento(2), evento(3)]);
    const [, segundo, tercero] = await eventosEnOrden();
    if (!segundo) throw new Error('Falta el segundo evento');
    const alterado = { ...segundo, descripcion: 'Editó otra unidad' };
    const huella = calcularHuella(alterado, alterado.hashAnterior);

    await alterarComoDueno(
      `UPDATE evento_auditoria SET descripcion = 'Editó otra unidad', hash = '${huella}' WHERE id = ${segundo.id}`,
    );

    expect(await verificarCadena(db)).toMatchObject({
      integra: false,
      motivo: 'ENLACE_ROTO',
      primerEventoAlterado: String(tercero?.id),
    });
  });

  test('J.13 K.22 borrar un evento del medio, o el último, hace fallar la verificación', async () => {
    await escribir([evento(1), evento(2), evento(3)]);
    const [, segundo, tercero] = await eventosEnOrden();

    await alterarComoDueno(`DELETE FROM evento_auditoria WHERE id = ${tercero?.id}`);
    expect(await verificarCadena(db)).toMatchObject({
      eventos: 2,
      integra: false,
      motivo: 'FINAL_DISTINTO',
      primerEventoAlterado: null,
    });

    await alterarComoDueno(`DELETE FROM evento_auditoria WHERE id = ${segundo?.id}`);
    await escribir([evento(4)]);
    expect(await verificarCadena(db)).toMatchObject({
      eventos: 1,
      integra: false,
      motivo: 'ENLACE_ROTO',
    });
  });

  test('B.4 J.13 escrituras simultáneas en la bitácora encadenan sus eventos en fila, sin bifurcar la cadena', async () => {
    // Desde una bitácora vacía, sin punta todavía: el primer upsert la crea.
    await Promise.all(
      Array.from({ length: 10 }, (_, i) => escribir([evento(2 * i), evento(2 * i + 1)])),
    );

    const eventos = await eventosEnOrden();
    expect(eventos).toHaveLength(20);
    expect(new Set(eventos.map((fila) => fila.hashAnterior)).size).toBe(20);
    // Los dos eventos de cada transacción quedan juntos.
    for (let i = 0; i < 20; i += 2) {
      expect(Number(eventos[i]?.entidadId?.split('-')[1]) % 2).toBe(0);
      expect(eventos[i + 1]?.entidadId).toBe(
        `unidad-${Number(eventos[i]?.entidadId?.split('-')[1]) + 1}`,
      );
    }
    expect(await verificarCadena(db)).toMatchObject({ eventos: 20, integra: true });
  });
});
