import { isAPIError } from 'better-auth/api';

import { registrarAcceso, type AccesoARegistrar } from '@/server/auditoria/registro-de-accesos';
import { auth } from '@/server/auth';
import { calcularHashDeClave } from '@/server/claves';
import { db } from '@/server/db';
import { ErrorDeIngresoRechazado, ErrorLimiteExcedido } from '@/server/errores';
import { limiteDeIngreso, type LimitadorDeFallos } from '@/server/limites';
import { leerParametrosDeSeguridad } from '@/server/parametros';

import { condicionDeSesionVencida } from './servicios/sesiones';

/**
 * Ingreso, cierre y validación de sesiones (B.5, B.3; docs/08-seguridad.md, secciones 1, 2 y 9).
 * Trabaja con las cabeceras de la petición, por eso no está en servicios/: Better Auth lee de ellas
 * la cookie de la sesión, la IP y el origen.
 * Cada ingreso, fallo, bloqueo, cierre y expiración queda en el registro de accesos.
 */

/** Cada cuánto, como mucho, se anota la actividad de una sesión. */
const MARGEN_DE_ACTIVIDAD_MS = 60_000;

/** IP y navegador de la petición. La IP sale solo de `X-Real-IP`, que fija el nginx del servidor. */
export function origenDeLaPeticion(cabeceras: Headers) {
  return { ip: cabeceras.get('x-real-ip'), agenteUsuario: cabeceras.get('user-agent') };
}

type ContextoDeIngreso = {
  /** Cabeceras de la petición: Better Auth lee de ellas la IP, el navegador y el origen. */
  cabeceras: Headers;
  ahora: Date;
  /** Límite de intentos fallidos por IP. Las pruebas pasan uno propio. */
  limite?: LimitadorDeFallos;
};

function esCredencialIncorrecta(error: unknown): boolean {
  if (!isAPIError(error)) return false;
  const cuerpo: unknown = error.body;
  return (
    typeof cuerpo === 'object' &&
    cuerpo !== null &&
    'code' in cuerpo &&
    cuerpo.code === 'INVALID_EMAIL_OR_PASSWORD'
  );
}

/**
 * Ingreso con correo y contraseña. Si es correcto, Better Auth crea la sesión y su cookie.
 *
 * 1. Límite de intentos fallidos por IP: los ingresos correctos no cuentan.
 * 2. Una cuenta inactiva, bloqueada o con bloqueo temporal vigente se rechaza sin revisar la
 *    contraseña, pero tardando lo mismo que con una contraseña incorrecta.
 * 3. Tras `seguridad.intentos_fallidos_max` fallos seguidos, la cuenta se bloquea por
 *    `seguridad.bloqueo_minutos`. Un ingreso correcto vuelve el contador a cero. Una cuenta de
 *    demostración no se bloquea (T14.2, docs/08-seguridad.md, sección 12): su contraseña se publica
 *    con la oferta, y el bloqueo solo serviría para que alguien la dejara inutilizable. Sus fallos
 *    cuentan para el límite por IP y quedan en el registro de accesos.
 *
 * Todo rechazo responde lo mismo («Correo o contraseña incorrectos»), salvo el límite por IP.
 */
export async function ingresar(
  { correo, clave }: { correo: string; clave: string },
  { cabeceras, ahora, limite = limiteDeIngreso }: ContextoDeIngreso,
): Promise<{ usuarioId: string; debeCambiarClave: boolean; cookies: string[] }> {
  const origen = origenDeLaPeticion(cabeceras);
  const correoIntentado = correo.trim().toLowerCase();
  const base = { correoIntentado, metodo: 'CLAVE', ...origen, fecha: ahora } as const;
  const registrar = (acceso: Omit<AccesoARegistrar, keyof typeof base>) =>
    registrarAcceso(db, { ...base, ...acceso });
  const claveDeLimite = origen.ip ?? 'sin-ip';

  // 1. Límite por IP
  try {
    await limite.comprobar(claveDeLimite);
  } catch (error) {
    if (error instanceof ErrorLimiteExcedido) {
      await registrar({ evento: 'INGRESO_FALLIDO', detalle: { motivo: 'LIMITE_POR_IP' } });
    }
    throw error;
  }

  // 2. Cuenta que no puede ingresar
  const usuario = await db.user.findUnique({
    where: { email: correoIntentado },
    select: { id: true, estado: true, bloqueadoHasta: true, esCuentaDemo: true },
  });
  const impedimento = !usuario
    ? null
    : usuario.estado !== 'ACTIVO'
      ? `CUENTA_${usuario.estado}`
      : usuario.bloqueadoHasta && usuario.bloqueadoHasta > ahora
        ? 'BLOQUEO_TEMPORAL'
        : null;
  if (usuario && impedimento) {
    await calcularHashDeClave(clave);
    await limite.contarFallo(claveDeLimite);
    await registrar({
      evento: 'INGRESO_FALLIDO',
      usuarioId: usuario.id,
      detalle: { motivo: impedimento },
    });
    throw new ErrorDeIngresoRechazado(impedimento);
  }

  // 3. Contraseña. En una acción de servidor, el plugin nextCookies deja las cookies en la respuesta;
  // también se devuelven, para quien llame desde otro lugar.
  try {
    const { headers: cabecerasDeRespuesta, response } = await auth().api.signInEmail({
      body: { email: correoIntentado, password: clave },
      headers: cabeceras,
      returnHeaders: true,
    });
    const usuarioId = response.user.id;
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: usuarioId },
        data: { intentosFallidos: 0, bloqueadoHasta: null, ultimoAccesoEn: ahora },
      });
      await registrarAcceso(tx, { ...base, evento: 'INGRESO_OK', usuarioId });
    });
    return {
      usuarioId,
      debeCambiarClave: response.user.debeCambiarClave,
      cookies: cabecerasDeRespuesta.getSetCookie(),
    };
  } catch (error) {
    if (!esCredencialIncorrecta(error)) throw error;
  }

  // 4. Contraseña incorrecta, o correo sin cuenta
  await limite.contarFallo(claveDeLimite);
  const { intentosFallidosMax, bloqueoMinutos } = await leerParametrosDeSeguridad();
  await db.$transaction(async (tx) => {
    if (!usuario || usuario.esCuentaDemo) {
      await registrarAcceso(tx, {
        ...base,
        evento: 'INGRESO_FALLIDO',
        ...(usuario ? { usuarioId: usuario.id } : {}),
        detalle: { motivo: 'CREDENCIALES' },
      });
      return;
    }
    const { intentosFallidos } = await tx.user.update({
      where: { id: usuario.id },
      data: { intentosFallidos: { increment: 1 } },
      select: { intentosFallidos: true },
    });
    await registrarAcceso(tx, {
      ...base,
      evento: 'INGRESO_FALLIDO',
      usuarioId: usuario.id,
      detalle: { motivo: 'CREDENCIALES', intento: intentosFallidos },
    });
    if (intentosFallidos >= intentosFallidosMax) {
      const bloqueadoHasta = new Date(ahora.getTime() + bloqueoMinutos * 60_000);
      await tx.user.update({
        where: { id: usuario.id },
        data: { intentosFallidos: 0, bloqueadoHasta },
      });
      await registrarAcceso(tx, {
        ...base,
        evento: 'BLOQUEO_AUTOMATICO',
        usuarioId: usuario.id,
        detalle: { minutos: bloqueoMinutos, hasta: bloqueadoHasta.toISOString() },
      });
    }
  });
  throw new ErrorDeIngresoRechazado('CREDENCIALES');
}

/** Cierra la sesión de la petición. El registro lo escribe el gancho de src/server/auth.ts. */
export async function cerrarSesion(cabeceras: Headers): Promise<void> {
  await auth().api.signOut({ headers: cabeceras });
}

export type SesionValida = {
  sesionId: string;
  usuario: { id: string; nombre: string; correo: string };
  /** Debe cambiar su contraseña antes de usar la plataforma (T1.2). */
  debeCambiarClave: boolean;
};

/**
 * Valida la sesión de la petición: Better Auth comprueba la cookie y la vida máxima, y aquí se
 * comprueba la inactividad y que la cuenta siga activa. Una sesión que no cumple se cierra y se
 * registra. Si es válida, se anota su actividad.
 */
export async function validarSesion(cabeceras: Headers, ahora: Date): Promise<SesionValida | null> {
  const resultado = await auth().api.getSession({ headers: cabeceras });
  if (!resultado) return null;
  const { session: sesion, user: usuario } = resultado;

  const { sesionInactividadMinutos } = await leerParametrosDeSeguridad();
  const cierre =
    usuario.estado !== 'ACTIVO'
      ? { evento: 'SESIONES_REVOCADAS' as const, motivo: `CUENTA_${usuario.estado}` }
      : sesion.updatedAt.getTime() <= ahora.getTime() - sesionInactividadMinutos * 60_000
        ? { evento: 'SESION_EXPIRADA' as const, motivo: 'INACTIVIDAD' }
        : null;

  if (cierre) {
    await db.$transaction(async (tx) => {
      const { count } = await tx.session.deleteMany({
        where: {
          id: sesion.id,
          ...(cierre.evento === 'SESION_EXPIRADA'
            ? condicionDeSesionVencida(ahora, sesionInactividadMinutos)
            : {}),
        },
      });
      // Otra petición pudo cerrarla antes.
      if (count === 0) return;
      await registrarAcceso(tx, {
        evento: cierre.evento,
        usuarioId: usuario.id,
        ...origenDeLaPeticion(cabeceras),
        detalle: { motivo: cierre.motivo },
        fecha: ahora,
      });
    });
    return null;
  }

  if (ahora.getTime() - sesion.updatedAt.getTime() >= MARGEN_DE_ACTIVIDAD_MS) {
    await db.session.updateMany({ where: { id: sesion.id }, data: { updatedAt: ahora } });
  }
  return {
    sesionId: sesion.id,
    usuario: { id: usuario.id, nombre: usuario.name, correo: usuario.email },
    debeCambiarClave: usuario.debeCambiarClave,
  };
}
