import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest';

import { MENSAJE_DE_RECUPERACION } from '@/lib/acceso';
import { ingresar, validarSesion } from '@/server/acceso';
import { cambiarClave, restablecerClave, solicitarRecuperacion } from '@/server/contrasenas';
import { reemplazarCorreo } from '@/server/correo';
import { crearCorreoEnMemoria } from '@/server/correo/memoria';
import { db } from '@/server/db';
import { terminarSegundoPlano } from '@/server/segundo-plano';
import {
  ErrorDeIngresoRechazado,
  ErrorDeNegocio,
  ErrorDeValidacion,
  ErrorLimiteExcedido,
} from '@/server/errores';
import { crearLimitador, crearLimitadorDeFallos, LIMITES } from '@/server/limites';

import { desconectarDueno, limpiarBase } from './utilidades/base';
import { crearUsuarioDePrueba } from './utilidades/usuarios';

const CORREO = 'rendidora@ejemplo.cl';
const NOMBRE = 'Rendidora de prueba';
const CLAVE = 'clave-de-prueba-larga';
const CLAVE_NUEVA = 'otra-clave-bastante-larga';
const IP = '10.0.0.2';

/** Instante fijo de las pruebas. */
const T0 = new Date('2026-12-02T13:00:00.000Z');

function cabeceras(cookies: string[] = []): Headers {
  const resultado = new Headers({ 'x-real-ip': IP, 'user-agent': 'Navegador de prueba' });
  if (cookies.length > 0) {
    resultado.set('cookie', cookies.map((cookie) => cookie.split(';')[0]).join('; '));
  }
  return resultado;
}

const contexto = (ahora = T0) => ({
  cabeceras: cabeceras(),
  ahora,
  limite: crearLimitadorDeFallos(LIMITES.ingreso, `prueba-${Math.random()}`),
});

const contextoDeRecuperacion = () => ({
  cabeceras: cabeceras(),
  ahora: T0,
  exigirLimiteDeRecuperacion: crearLimitador(LIMITES.recuperacion, `prueba-${Math.random()}`),
});

/** Ingresa, y lleva la última actividad de la sesión a la hora fija de la prueba. */
async function ingresarConSesion(clave = CLAVE) {
  const { cookies } = await ingresar({ correo: CORREO, clave }, contexto());
  await db.session.updateMany({ data: { updatedAt: T0 } });
  const sesion = await validarSesion(cabeceras(cookies), T0);
  if (!sesion) throw new Error('La sesión de prueba no es válida');
  return { cookies, sesion };
}

const correo = crearCorreoEnMemoria();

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

function registros() {
  return db.registroAcceso.findMany({ orderBy: [{ fecha: 'asc' }, { id: 'asc' }] });
}

let usuarioId: string;

beforeEach(async () => {
  await limpiarBase();
  correo.enviados.length = 0;
  reemplazarCorreo(correo);
  ({ id: usuarioId } = await crearUsuarioDePrueba({
    nombre: NOMBRE,
    correo: CORREO,
    clave: CLAVE,
  }));
});

afterEach(async () => {
  // Ningún correo en segundo plano queda corriendo para la prueba siguiente.
  await terminarSegundoPlano();
  reemplazarCorreo(undefined);
});

afterAll(async () => {
  await desconectarDueno();
  await db.$disconnect();
});

describe('B.7 recuperación de acceso', () => {
  test('B.7 la respuesta de recuperación es idéntica exista o no el correo', async () => {
    const inactiva = await crearUsuarioDePrueba({
      nombre: 'Persona inactiva',
      correo: 'inactiva@ejemplo.cl',
      clave: CLAVE,
    });
    await db.user.update({ where: { id: inactiva.id }, data: { estado: 'INACTIVO' } });

    const resultados = await Promise.all(
      [CORREO, 'nadie@ejemplo.cl', 'inactiva@ejemplo.cl'].map((correoPedido) =>
        solicitarRecuperacion({ correo: correoPedido }, contextoDeRecuperacion()),
      ),
    );

    // El servicio no devuelve nada que distinga los casos, y la acción responde siempre este texto.
    expect(resultados).toEqual([undefined, undefined, undefined]);
    expect(MENSAJE_DE_RECUPERACION).toBe(
      'Si el correo corresponde a una cuenta, le enviamos un enlace para crear una nueva contraseña. El enlace vence en 30 minutos y sirve una sola vez.',
    );
    // Solo la cuenta activa recibe el enlace, y cada solicitud queda registrada.
    await terminarSegundoPlano();
    expect(correo.enviados.map((mensaje) => mensaje.para)).toEqual([CORREO]);
    const solicitudes = await db.registroAcceso.findMany({
      where: { evento: 'RECUPERACION_SOLICITADA' },
    });
    expect(solicitudes.map((fila) => [fila.correoIntentado, fila.usuarioId]).sort()).toEqual(
      [
        [CORREO, usuarioId],
        ['inactiva@ejemplo.cl', inactiva.id],
        ['nadie@ejemplo.cl', null],
      ].sort(),
    );
  });

  test('B.7 el enlace llega al correo de la cuenta y vence a los 30 minutos', async () => {
    await solicitarRecuperacion({ correo: CORREO }, contextoDeRecuperacion());

    await terminarSegundoPlano();
    const [mensaje] = correo.enviados;
    expect(mensaje?.para).toBe(CORREO);
    expect(mensaje?.asunto).toMatch(/^Recuperación de acceso · /);
    expect(mensaje?.texto).toContain(`http://localhost:3000/restablecer-clave#token=`);
    expect(mensaje?.texto).toContain('dentro de los próximos 30 minutos');
    // Pasa por la bandeja de salida sin guardar su contenido: el enlace vale como una contraseña.
    expect(
      await db.correoEnviado.findMany({
        select: { plantilla: true, usuarioId: true, texto: true, html: true, estado: true },
      }),
    ).toEqual([
      {
        plantilla: 'RECUPERACION_DE_ACCESO',
        usuarioId,
        texto: null,
        html: null,
        estado: 'ENVIADO',
      },
    ]);

    const enlace = await db.verification.findFirstOrThrow();
    expect(enlace.identifier).toBe(`reset-password:${await codigoDelUltimoCorreo()}`);
    const vigencia = enlace.expiresAt.getTime() - enlace.createdAt.getTime();
    expect(Math.abs(vigencia - 30 * 60 * 1000)).toBeLessThan(1000);
  });

  test('B.7 el enlace sirve una sola vez', async () => {
    await solicitarRecuperacion({ correo: CORREO }, contextoDeRecuperacion());
    const token = await codigoDelUltimoCorreo();

    await restablecerClave({ token, clave: CLAVE_NUEVA }, { cabeceras: cabeceras(), ahora: T0 });
    expect(await db.verification.count()).toBe(0);

    await expect(
      restablecerClave(
        { token, clave: 'una-tercera-clave-larga' },
        { cabeceras: cabeceras(), ahora: T0 },
      ),
    ).rejects.toThrow(ErrorDeNegocio);
    // Vale la contraseña del primer uso, no la del segundo intento ni la anterior.
    await expect(ingresar({ correo: CORREO, clave: CLAVE }, contexto())).rejects.toThrow(
      ErrorDeIngresoRechazado,
    );
    await expect(
      ingresar({ correo: CORREO, clave: CLAVE_NUEVA }, contexto()),
    ).resolves.toMatchObject({ usuarioId });
    expect((await registros()).find((fila) => fila.evento === 'CLAVE_CAMBIADA')).toMatchObject({
      usuarioId,
      detalle: { medio: 'RECUPERACION' },
      ip: IP,
    });
  });

  test('B.7 un enlace vencido no sirve', async () => {
    await solicitarRecuperacion({ correo: CORREO }, contextoDeRecuperacion());
    await db.verification.updateMany({ data: { expiresAt: new Date('2026-01-01T00:00:00.000Z') } });

    const error = await restablecerClave(
      { token: await codigoDelUltimoCorreo(), clave: CLAVE_NUEVA },
      { cabeceras: cabeceras(), ahora: T0 },
    ).catch((rechazo: unknown) => rechazo);

    expect(error).toBeInstanceOf(ErrorDeNegocio);
    expect((error as ErrorDeNegocio).mensajeParaUsuario).toBe(
      'El enlace no es válido o ya venció. Pida uno nuevo en «¿Olvidó su contraseña?».',
    );
    await expect(ingresar({ correo: CORREO, clave: CLAVE }, contexto())).resolves.toMatchObject({
      usuarioId,
    });
  });

  test('B.7 restablecer la contraseña cierra todas las sesiones y levanta el bloqueo temporal', async () => {
    await ingresar({ correo: CORREO, clave: CLAVE }, contexto());
    await ingresar({ correo: CORREO, clave: CLAVE }, contexto());
    await db.user.update({
      where: { id: usuarioId },
      data: { bloqueadoHasta: new Date('2026-12-02T13:10:00.000Z') },
    });
    await solicitarRecuperacion({ correo: CORREO }, contextoDeRecuperacion());

    await restablecerClave(
      { token: await codigoDelUltimoCorreo(), clave: CLAVE_NUEVA },
      { cabeceras: cabeceras(), ahora: T0 },
    );

    expect(await db.session.count()).toBe(0);
    const eventos = (await registros()).map((fila) => fila.evento);
    expect(eventos.filter((evento) => evento === 'SESIONES_REVOCADAS')).toHaveLength(2);
    // Dentro del plazo del bloqueo, ya puede entrar con la contraseña nueva.
    await expect(
      ingresar({ correo: CORREO, clave: CLAVE_NUEVA }, contexto()),
    ).resolves.toMatchObject({ usuarioId });
  });

  test('B.7 la contraseña nueva cumple la política, y el enlace sigue sirviendo si no la cumple', async () => {
    await solicitarRecuperacion({ correo: CORREO }, contextoDeRecuperacion());
    const token = await codigoDelUltimoCorreo();
    const restablecer = (clave: string) =>
      restablecerClave({ token, clave }, { cabeceras: cabeceras(), ahora: T0 });

    for (const clave of ['corta-11ca', CORREO, NOMBRE]) {
      await expect(restablecer(clave)).rejects.toThrow(ErrorDeValidacion);
    }
    await restablecer(CLAVE_NUEVA);
    await expect(
      ingresar({ correo: CORREO, clave: CLAVE_NUEVA }, contexto()),
    ).resolves.toBeTruthy();
  });

  test('BASE la recuperación limita las solicitudes por IP', async () => {
    const limitado = contextoDeRecuperacion();
    for (let i = 0; i < 5; i++) {
      await solicitarRecuperacion({ correo: `persona${i}@ejemplo.cl` }, limitado);
    }
    await expect(solicitarRecuperacion({ correo: CORREO }, limitado)).rejects.toThrow(
      ErrorLimiteExcedido,
    );
    await terminarSegundoPlano();
    expect(correo.enviados).toHaveLength(0);
  });
});

describe('B.7 cambio de contraseña', () => {
  test('B.7 el usuario cambia su contraseña y se cierran sus demás sesiones', async () => {
    const otraSesion = await ingresar({ correo: CORREO, clave: CLAVE }, contexto());
    const { cookies, sesion } = await ingresarConSesion();

    const { cookies: nuevas } = await cambiarClave(
      { actual: CLAVE, clave: CLAVE_NUEVA },
      { cabeceras: cabeceras(cookies), ahora: T0, sesion },
    );

    // Esta petición sigue con una sesión nueva; la otra se cerró.
    expect(await db.session.count()).toBe(1);
    await db.session.updateMany({ data: { updatedAt: T0 } });
    expect(await validarSesion(cabeceras(nuevas), T0)).not.toBeNull();
    expect(await validarSesion(cabeceras(otraSesion.cookies), T0)).toBeNull();

    await expect(ingresar({ correo: CORREO, clave: CLAVE }, contexto())).rejects.toThrow(
      ErrorDeIngresoRechazado,
    );
    await expect(
      ingresar({ correo: CORREO, clave: CLAVE_NUEVA }, contexto()),
    ).resolves.toBeTruthy();
    expect((await registros()).find((fila) => fila.evento === 'CLAVE_CAMBIADA')).toMatchObject({
      usuarioId,
      detalle: { medio: 'CAMBIO' },
    });
  });

  test('B.7 cambiar la contraseña exige la actual y una nueva que cumpla la política', async () => {
    const { cookies, sesion } = await ingresarConSesion();
    const cambiar = (actual: string, clave: string) =>
      cambiarClave({ actual, clave }, { cabeceras: cabeceras(cookies), ahora: T0, sesion });

    const actualIncorrecta = await cambiar('otra-clave-incorrecta', CLAVE_NUEVA).catch(
      (error: unknown) => error,
    );
    expect(actualIncorrecta).toBeInstanceOf(ErrorDeValidacion);
    expect((actualIncorrecta as ErrorDeValidacion).campos).toEqual({
      actual: ['La contraseña actual no es correcta.'],
    });
    await expect(cambiar(CLAVE, 'corta-11ca')).rejects.toThrow(ErrorDeValidacion);
    await expect(cambiar(CLAVE, CLAVE)).rejects.toThrow(ErrorDeValidacion);

    await expect(ingresar({ correo: CORREO, clave: CLAVE }, contexto())).resolves.toBeTruthy();
  });

  test('B.7 quien debe cambiar su contraseña lo hace en su próximo ingreso', async () => {
    await db.user.update({ where: { id: usuarioId }, data: { debeCambiarClave: true } });

    const ingreso = await ingresar({ correo: CORREO, clave: CLAVE }, contexto());
    expect(ingreso.debeCambiarClave).toBe(true);
    const { cookies, sesion } = await ingresarConSesion();
    expect(sesion.debeCambiarClave).toBe(true);

    await cambiarClave(
      { actual: CLAVE, clave: CLAVE_NUEVA },
      { cabeceras: cabeceras(cookies), ahora: T0, sesion },
    );

    const usuario = await db.user.findUniqueOrThrow({ where: { id: usuarioId } });
    expect(usuario.debeCambiarClave).toBe(false);
    expect((await registros()).find((fila) => fila.evento === 'CLAVE_CAMBIADA')).toMatchObject({
      detalle: { medio: 'CAMBIO_OBLIGATORIO' },
    });
    const despues = await ingresar({ correo: CORREO, clave: CLAVE_NUEVA }, contexto());
    expect(despues.debeCambiarClave).toBe(false);
  });
});
