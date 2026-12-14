import { afterAll, beforeEach, describe, expect, test } from 'vitest';

import { cerrarSesion, ingresar, validarSesion } from '@/server/acceso';
import { db } from '@/server/db';
import { ErrorDeIngresoRechazado, ErrorDeValidacion, ErrorLimiteExcedido } from '@/server/errores';
import { crearLimitadorDeFallos, LIMITES } from '@/server/limites';
import { cerrarSesionesVencidas } from '@/server/servicios/sesiones';
import { marcarComoCuentaDemo } from '@/server/servicios/usuarios';

import { clienteDueno, desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

const CORREO = 'rendidora@ejemplo.cl';
const CLAVE = 'clave-de-prueba-larga';
const IP = '10.0.0.1';
const NAVEGADOR = 'Navegador de prueba';

/** Instante fijo de las pruebas (docs: las fechas se fijan en la prueba). */
const T0 = new Date('2026-12-02T13:00:00.000Z');
const minutos = (cantidad: number) => new Date(T0.getTime() + cantidad * 60_000);

function cabeceras(cookies: string[] = []): Headers {
  const resultado = new Headers({ 'x-real-ip': IP, 'user-agent': NAVEGADOR });
  if (cookies.length > 0) {
    resultado.set('cookie', cookies.map((cookie) => cookie.split(';')[0]).join('; '));
  }
  return resultado;
}

/** Límite por IP propio de cada prueba, para que no se acumule entre pruebas. */
function contextoDeIngreso(ahora = T0) {
  const limite = crearLimitadorDeFallos(LIMITES.ingreso, `prueba-${Math.random()}`);
  return { cabeceras: cabeceras(), ahora, limite };
}

function registros() {
  return db.registroAcceso.findMany({ orderBy: [{ fecha: 'asc' }, { id: 'asc' }] });
}

/**
 * Eventos registrados, en orden alfabético. Better Auth anota el cierre y la expiración que él
 * procesa con la hora real de la base, no con la hora fija de la prueba: entre esas filas el orden
 * por fecha no dice nada.
 */
async function eventos(): Promise<string[]> {
  return (await registros()).map((fila) => fila.evento).sort();
}

/**
 * Ingresa con la contraseña correcta. Better Auth crea la sesión con la hora real: su última
 * actividad se lleva a `ahora`, la hora fija de la prueba.
 */
async function ingresarConSesion(ahora = T0) {
  const resultado = await ingresar({ correo: CORREO, clave: CLAVE }, contextoDeIngreso(ahora));
  await db.session.updateMany({ data: { updatedAt: ahora } });
  return resultado;
}

let usuarioId: string;

beforeEach(async () => {
  await limpiarBase();
  ({ id: usuarioId } = await crearUsuarioDePrueba({
    nombre: 'Rendidora de prueba',
    correo: CORREO,
    clave: CLAVE,
  }));
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

describe('B.5 ingreso con correo y contraseña', () => {
  test('B.5 un usuario ingresa con su correo y contraseña, y sale', async () => {
    const { usuarioId: ingresado, cookies } = await ingresarConSesion();
    expect(ingresado).toBe(usuarioId);

    const sesion = await validarSesion(cabeceras(cookies), T0);
    expect(sesion?.usuario).toEqual({
      id: usuarioId,
      nombre: 'Rendidora de prueba',
      correo: CORREO,
    });

    await cerrarSesion(cabeceras(cookies));
    expect(await validarSesion(cabeceras(cookies), T0)).toBeNull();
    expect(await db.session.count()).toBe(0);
    expect(await eventos()).toEqual(['CIERRE_SESION', 'INGRESO_OK']);
  });

  test('B.5 el correo se reconoce sin importar mayúsculas ni espacios', async () => {
    const { usuarioId: ingresado } = await ingresar(
      { correo: '  Rendidora@Ejemplo.CL ', clave: CLAVE },
      contextoDeIngreso(),
    );
    expect(ingresado).toBe(usuarioId);
  });

  test('B.5 la contraseña se guarda con hash Argon2id y nunca en claro', async () => {
    const cuenta = await db.account.findFirstOrThrow({ where: { userId: usuarioId } });
    expect(cuenta.providerId).toBe('credential');
    expect(cuenta.password).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);

    await expect(
      ingresar({ correo: CORREO, clave: 'otra-clave-equivocada' }, contextoDeIngreso()),
    ).rejects.toThrow(ErrorDeIngresoRechazado);
    await ingresar({ correo: CORREO, clave: CLAVE }, contextoDeIngreso());
    const todo = JSON.stringify([await registros(), await db.user.findMany()]);
    expect(todo).not.toContain(CLAVE);
    expect(todo).not.toContain('otra-clave-equivocada');
  });

  test('B.5 no se crea una cuenta con una contraseña que no cumple la política', async () => {
    const crear = (clave: string) =>
      crearUsuarioDePrueba({ nombre: 'Otra persona', correo: 'otra@ejemplo.cl', clave });

    await expect(crear('corta-11ca')).rejects.toThrow(ErrorDeValidacion);
    await expect(crear('otra@ejemplo.cl')).rejects.toThrow(ErrorDeValidacion);
    expect(await db.user.count({ where: { email: 'otra@ejemplo.cl' } })).toBe(0);
  });

  test('B.5 un correo o una contraseña incorrectos responden lo mismo, sin decir cuál falló', async () => {
    const claveIncorrecta = await ingresar(
      { correo: CORREO, clave: 'clave-incorrecta-larga' },
      contextoDeIngreso(),
    ).catch((error: unknown) => error);
    const correoInexistente = await ingresar(
      { correo: 'nadie@ejemplo.cl', clave: CLAVE },
      contextoDeIngreso(),
    ).catch((error: unknown) => error);

    for (const error of [claveIncorrecta, correoInexistente]) {
      expect(error).toBeInstanceOf(ErrorDeIngresoRechazado);
      expect((error as ErrorDeIngresoRechazado).mensajeParaUsuario).toBe(
        'Correo o contraseña incorrectos.',
      );
    }
  });

  test('B.5 una cuenta inactiva o bloqueada no puede ingresar, aunque la contraseña sea correcta', async () => {
    for (const estado of ['INACTIVO', 'BLOQUEADO']) {
      await db.user.update({ where: { id: usuarioId }, data: { estado } });
      await expect(ingresar({ correo: CORREO, clave: CLAVE }, contextoDeIngreso())).rejects.toThrow(
        ErrorDeIngresoRechazado,
      );
    }
    expect(await db.session.count()).toBe(0);
    expect((await registros()).map((r) => r.detalle)).toEqual([
      { motivo: 'CUENTA_INACTIVO' },
      { motivo: 'CUENTA_BLOQUEADO' },
    ]);
  });
});

describe('B.3 registro y control de accesos', () => {
  async function fallar(ahora: Date, veces = 1) {
    for (let i = 0; i < veces; i++) {
      await expect(
        ingresar({ correo: CORREO, clave: 'clave-incorrecta-larga' }, contextoDeIngreso(ahora)),
      ).rejects.toThrow(ErrorDeIngresoRechazado);
    }
  }

  test('B.3 RN-112 cinco fallos seguidos bloquean la cuenta por 15 minutos', async () => {
    await fallar(T0, 5);

    const bloqueado = await db.user.findUniqueOrThrow({ where: { id: usuarioId } });
    expect(bloqueado.bloqueadoHasta).toEqual(minutos(15));
    expect(await eventos()).toEqual([
      'BLOQUEO_AUTOMATICO',
      ...Array<string>(5).fill('INGRESO_FALLIDO'),
    ]);
    expect((await registros()).find((fila) => fila.evento === 'BLOQUEO_AUTOMATICO')).toMatchObject({
      usuarioId,
      detalle: { minutos: 15, hasta: minutos(15).toISOString() },
    });

    // Durante el bloqueo, ni la contraseña correcta sirve.
    await expect(
      ingresar(
        { correo: CORREO, clave: CLAVE },
        contextoDeIngreso(new Date(minutos(15).getTime() - 1)),
      ),
    ).rejects.toThrow(ErrorDeIngresoRechazado);
    expect(await db.session.count()).toBe(0);

    // Cumplido el tiempo configurado, vuelve a entrar.
    await ingresar({ correo: CORREO, clave: CLAVE }, contextoDeIngreso(minutos(15)));
    const desbloqueado = await db.user.findUniqueOrThrow({ where: { id: usuarioId } });
    expect(desbloqueado).toMatchObject({ intentosFallidos: 0, bloqueadoHasta: null });
    expect(desbloqueado.ultimoAccesoEn).toEqual(minutos(15));
  });

  test('B.3 B.8 una cuenta de demostración no se bloquea por intentos fallidos, pero sus fallos quedan registrados y cuentan para el límite por IP', async () => {
    await db.$transaction((tx) => marcarComoCuentaDemo(tx, usuarioId));
    // Un mismo límite por IP para todos los intentos de la prueba.
    const contexto = contextoDeIngreso();
    const fallarConLaIp = async (veces: number) => {
      for (let i = 0; i < veces; i++) {
        await expect(
          ingresar({ correo: CORREO, clave: 'clave-incorrecta-larga' }, contexto),
        ).rejects.toThrow(ErrorDeIngresoRechazado);
      }
    };

    await fallarConLaIp(6);
    expect(await db.user.findUniqueOrThrow({ where: { id: usuarioId } })).toMatchObject({
      intentosFallidos: 0,
      bloqueadoHasta: null,
    });
    expect((await registros()).map((fila) => [fila.evento, fila.usuarioId, fila.detalle])).toEqual(
      Array.from({ length: 6 }, () => ['INGRESO_FALLIDO', usuarioId, { motivo: 'CREDENCIALES' }]),
    );
    // Con la contraseña correcta entra en el acto: nadie la dejó bloqueada.
    await expect(ingresar({ correo: CORREO, clave: CLAVE }, contexto)).resolves.toMatchObject({
      usuarioId,
    });

    // Al décimo fallo desde la misma IP, la IP queda limitada, aunque la contraseña sea correcta.
    await fallarConLaIp(4);
    await expect(ingresar({ correo: CORREO, clave: CLAVE }, contexto)).rejects.toThrow(
      ErrorLimiteExcedido,
    );
  });

  test('B.3 RN-112 un ingreso correcto vuelve a cero los intentos fallidos', async () => {
    await fallar(T0, 4);
    await ingresar({ correo: CORREO, clave: CLAVE }, contextoDeIngreso());
    await fallar(T0, 4);

    const usuario = await db.user.findUniqueOrThrow({ where: { id: usuarioId } });
    expect(usuario).toMatchObject({ intentosFallidos: 4, bloqueadoHasta: null });
  });

  test('B.3 una IP con 10 intentos fallidos en 15 minutos queda limitada', async () => {
    const limite = crearLimitadorDeFallos(LIMITES.ingreso, 'prueba-ip');
    const contexto = { cabeceras: cabeceras(), ahora: T0, limite };

    // Los ingresos correctos no cuentan: una oficina entera puede salir por la misma IP.
    for (let i = 0; i < 11; i++) await ingresar({ correo: CORREO, clave: CLAVE }, contexto);

    for (let i = 0; i < 10; i++) {
      await expect(
        ingresar({ correo: `persona${i}@ejemplo.cl`, clave: CLAVE }, contexto),
      ).rejects.toThrow(ErrorDeIngresoRechazado);
    }
    const rechazo = await ingresar({ correo: CORREO, clave: CLAVE }, contexto).catch(
      (error: unknown) => error,
    );

    expect(rechazo).toBeInstanceOf(ErrorLimiteExcedido);
    expect((rechazo as ErrorLimiteExcedido).mensajeParaUsuario).toBe(
      'Hizo demasiadas solicitudes. Espere 15 minutos e intente de nuevo.',
    );
    expect(await db.session.count()).toBe(11);
    expect(await registros()).toContainEqual(
      expect.objectContaining({
        evento: 'INGRESO_FALLIDO',
        usuarioId: null,
        correoIntentado: CORREO,
        detalle: { motivo: 'LIMITE_POR_IP' },
      }),
    );
  });

  test('B.3 cada ingreso, fallo, bloqueo y cierre queda registrado con usuario, fecha, IP y resultado', async () => {
    await fallar(T0, 5);
    const { cookies } = await ingresar(
      { correo: CORREO, clave: CLAVE },
      contextoDeIngreso(minutos(20)),
    );
    await cerrarSesion(cabeceras(cookies));
    await expect(
      ingresar({ correo: 'nadie@ejemplo.cl', clave: CLAVE }, contextoDeIngreso(minutos(30))),
    ).rejects.toThrow(ErrorDeIngresoRechazado);

    expect(await eventos()).toEqual([
      'BLOQUEO_AUTOMATICO',
      'CIERRE_SESION',
      ...Array<string>(6).fill('INGRESO_FALLIDO'),
      'INGRESO_OK',
    ]);
    const filas = await registros();
    for (const fila of filas) {
      expect(fila).toMatchObject({ ip: IP, agenteUsuario: NAVEGADOR });
      expect(fila.fecha).toBeInstanceOf(Date);
    }
    expect(filas.filter((fila) => fila.usuarioId === usuarioId)).toHaveLength(8);
    expect(filas.filter((fila) => fila.usuarioId === null)).toEqual([
      expect.objectContaining({
        evento: 'INGRESO_FALLIDO',
        correoIntentado: 'nadie@ejemplo.cl',
        fecha: minutos(30),
        detalle: { motivo: 'CREDENCIALES' },
      }),
    ]);
    expect(filas.find((fila) => fila.evento === 'INGRESO_OK')).toMatchObject({
      metodo: 'CLAVE',
      correoIntentado: CORREO,
      fecha: minutos(20),
    });
  });

  test('B.3 RN-113 la sesión expira tras 30 minutos de inactividad', async () => {
    const { cookies } = await ingresarConSesion();

    // Con actividad antes de los 30 minutos sigue abierta, y el plazo corre desde esa actividad.
    expect(await validarSesion(cabeceras(cookies), minutos(29))).not.toBeNull();
    expect(await validarSesion(cabeceras(cookies), minutos(58))).not.toBeNull();
    expect(await validarSesion(cabeceras(cookies), minutos(88))).toBeNull();

    expect(await db.session.count()).toBe(0);
    expect((await registros()).at(-1)).toMatchObject({
      evento: 'SESION_EXPIRADA',
      usuarioId,
      detalle: { motivo: 'INACTIVIDAD' },
      fecha: minutos(88),
    });
  });

  test('B.3 la sesión vence a las 12 horas aunque haya actividad', async () => {
    const { cookies } = await ingresar({ correo: CORREO, clave: CLAVE }, contextoDeIngreso());
    const sesion = await db.session.findFirstOrThrow();
    // Better Auth toma la hora dos veces al crearla: puede haber un milisegundo de diferencia.
    const vida = sesion.expiresAt.getTime() - sesion.createdAt.getTime();
    expect(Math.abs(vida - 12 * 60 * 60 * 1000)).toBeLessThan(1000);

    // Vida máxima cumplida: Better Auth la rechaza y la borra, y queda registrada.
    await db.session.updateMany({ data: { expiresAt: new Date('2026-01-01T00:00:00.000Z') } });
    expect(await validarSesion(cabeceras(cookies), T0)).toBeNull();
    expect(await db.session.count()).toBe(0);
    expect(await eventos()).toEqual(['INGRESO_OK', 'SESION_EXPIRADA']);
    expect((await registros()).find((fila) => fila.evento === 'SESION_EXPIRADA')).toMatchObject({
      usuarioId,
      ip: IP,
    });
  });

  test('B.3 la sesión de una cuenta que deja de estar activa se cierra en su siguiente petición', async () => {
    const { cookies } = await ingresarConSesion();
    await db.user.update({ where: { id: usuarioId }, data: { estado: 'BLOQUEADO' } });

    expect(await validarSesion(cabeceras(cookies), T0)).toBeNull();
    expect(await db.session.count()).toBe(0);
    expect(await eventos()).toEqual(['INGRESO_OK', 'SESIONES_REVOCADAS']);
    expect((await registros()).find((fila) => fila.evento === 'SESIONES_REVOCADAS')).toMatchObject({
      usuarioId,
      detalle: { motivo: 'CUENTA_BLOQUEADO' },
    });
  });

  test('B.3 la tarea programada cierra y registra las sesiones vencidas que nadie volvió a usar', async () => {
    const sesion = (token: string, updatedAt: Date, expiresAt = minutos(600)) => ({
      userId: usuarioId,
      token,
      updatedAt,
      expiresAt,
      ipAddress: IP,
      userAgent: NAVEGADOR,
    });
    await db.session.createMany({
      data: [
        sesion('activa', minutos(-10)),
        sesion('inactiva', minutos(-31)),
        sesion('sin-vida', minutos(-1), minutos(-5)),
      ],
    });

    expect(await db.$transaction((tx) => cerrarSesionesVencidas(tx, T0))).toBe(2);
    // Correrla de nuevo no cierra ni registra nada más.
    expect(await db.$transaction((tx) => cerrarSesionesVencidas(tx, T0))).toBe(0);

    expect((await db.session.findMany()).map((s) => s.token)).toEqual(['activa']);
    const filas = await registros();
    expect(filas.map((fila) => [fila.evento, fila.detalle])).toEqual(
      expect.arrayContaining([
        ['SESION_EXPIRADA', { motivo: 'INACTIVIDAD' }],
        ['SESION_EXPIRADA', { motivo: 'VIDA_MAXIMA' }],
      ]),
    );
    expect(filas).toHaveLength(2);
  });
});

describe('BASE registro de accesos inalterable', () => {
  test('BASE el registro de accesos no admite cambios ni borrados', async () => {
    await expect(
      ingresar({ correo: 'nadie@ejemplo.cl', clave: CLAVE }, contextoDeIngreso()),
    ).rejects.toThrow(ErrorDeIngresoRechazado);

    // La aplicación no tiene permiso para modificarlo.
    await expect(db.$executeRawUnsafe(`UPDATE registro_acceso SET ip = '1.1.1.1'`)).rejects.toThrow(
      /permission denied for table registro_acceso/,
    );
    await expect(db.$executeRawUnsafe('DELETE FROM registro_acceso')).rejects.toThrow(
      /permission denied for table registro_acceso/,
    );
    // Ni siquiera el dueño de la tabla.
    await expect(
      clienteDueno().$executeRawUnsafe(`UPDATE registro_acceso SET ip = '1.1.1.1'`),
    ).rejects.toThrow(/solo admite inserciones/);
    await expect(clienteDueno().$executeRawUnsafe('DELETE FROM registro_acceso')).rejects.toThrow(
      /solo admite inserciones/,
    );
    expect(await db.registroAcceso.count()).toBe(1);
  });
});
