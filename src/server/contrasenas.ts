import { isAPIError } from 'better-auth/api';

import { revisarClaveNueva } from '@/lib/validaciones';
import { origenDeLaPeticion, type SesionValida } from '@/server/acceso';
import { registrarAcceso } from '@/server/auditoria/registro-de-accesos';
import { auth } from '@/server/auth';
import { db } from '@/server/db';
import { ErrorDeNegocio, ErrorDeValidacion } from '@/server/errores';
import { exigirLimite } from '@/server/limites';
import { leerParametrosDeSeguridad } from '@/server/parametros';
import { registro } from '@/server/registro';

/**
 * Contraseñas y recuperación de acceso (B.7; docs/08-seguridad.md, sección 1). Como el ingreso,
 * trabaja con las cabeceras de la petición: Better Auth lee de ellas la cookie de la sesión.
 *
 * - La recuperación responde siempre lo mismo, exista o no la cuenta, con un límite por IP.
 * - El enlace vence en 30 minutos y sirve una sola vez: Better Auth lo borra al usarlo.
 * - Restablecer la contraseña cierra todas las sesiones del usuario; cambiarla, las demás.
 * - La contraseña nueva cumple la política: largo mínimo y distinta del correo y del nombre.
 *
 * Cada solicitud y cada cambio quedan en el registro de accesos. Las sesiones cerradas las registra
 * el gancho de src/server/auth.ts.
 */

const ENLACE_INVALIDO =
  'El enlace no es válido o ya venció. Pida uno nuevo en «¿Olvidó su contraseña?».';

/** Las cuentas de demostración no cambian su contraseña (docs/08-seguridad.md, sección 12). */
export const CLAVE_DE_CUENTA_DEMO =
  'La contraseña de una cuenta de demostración no se cambia: así la DEMO sigue disponible para todos.';

function codigoDeError(error: unknown): string | null {
  if (!isAPIError(error)) return null;
  const cuerpo: unknown = error.body;
  return typeof cuerpo === 'object' && cuerpo !== null && 'code' in cuerpo
    ? String(cuerpo.code)
    : null;
}

async function exigirPolitica(clave: string, usuario: { correo: string; nombre: string }) {
  const { claveLargoMinimo } = await leerParametrosDeSeguridad();
  const problema = revisarClaveNueva(clave, {
    largoMinimo: claveLargoMinimo,
    correo: usuario.correo,
    nombre: usuario.nombre,
  });
  if (problema) throw new ErrorDeValidacion({ clave: [problema] });
}

const limiteDeRecuperacionPorIp = (ip: string) => exigirLimite('recuperacion', ip);

/**
 * Pide el enlace para crear una nueva contraseña. No dice si la cuenta existe: el resultado es el
 * mismo en todos los casos, salvo el límite por IP. Una cuenta inactiva o bloqueada no recibe
 * enlace.
 */
export async function solicitarRecuperacion(
  { correo }: { correo: string },
  {
    cabeceras,
    ahora,
    exigirLimiteDeRecuperacion = limiteDeRecuperacionPorIp,
  }: {
    cabeceras: Headers;
    ahora: Date;
    /** Límite de solicitudes por IP. Las pruebas pasan uno propio. */
    exigirLimiteDeRecuperacion?: (ip: string) => Promise<void>;
  },
): Promise<void> {
  const origen = origenDeLaPeticion(cabeceras);
  await exigirLimiteDeRecuperacion(origen.ip ?? 'sin-ip');

  const correoIntentado = correo.trim().toLowerCase();
  const usuario = await db.user.findUnique({
    where: { email: correoIntentado },
    select: { id: true, estado: true, esCuentaDemo: true },
  });
  // Una cuenta de demostración tampoco recibe enlace: su contraseña no se cambia.
  const impedimento = !usuario
    ? null
    : usuario.estado !== 'ACTIVO'
      ? `CUENTA_${usuario.estado}`
      : usuario.esCuentaDemo
        ? 'CUENTA_DEMO'
        : null;
  await registrarAcceso(db, {
    evento: 'RECUPERACION_SOLICITADA',
    usuarioId: usuario?.id ?? null,
    correoIntentado,
    ...origen,
    ...(impedimento ? { detalle: { motivo: impedimento } } : {}),
    fecha: ahora,
  });
  if (impedimento) return;

  try {
    // Con un correo sin cuenta, Better Auth simula el trabajo para tardar lo mismo.
    await auth().api.requestPasswordReset({
      body: { email: correoIntentado },
      headers: cabeceras,
    });
  } catch (error) {
    // La respuesta no cambia: solo queda en el registro del servidor.
    registro.error({ err: error }, 'No se pudo preparar el enlace de recuperación');
  }
}

/**
 * Envía el enlace para restablecer la contraseña a pedido del administrador (B.7), después de que
 * src/server/servicios/usuarios.ts comprobó el permiso, el alcance y que la cuenta lo pueda recibir.
 * El envío no es parte de esa transacción: si falla, el error sube a quien lo pidió.
 */
export async function enviarEnlaceDeRestablecimiento(correo: string): Promise<void> {
  await auth().api.requestPasswordReset({ body: { email: correo } });
}

/**
 * Crea la contraseña nueva con el enlace del correo. Si el enlace no existe, ya se usó o venció,
 * responde lo mismo. Al lograrlo, cierra todas las sesiones del usuario y levanta el bloqueo
 * temporal por intentos fallidos: quien recibió el correo demostró ser el dueño de la cuenta.
 */
export async function restablecerClave(
  { token, clave }: { token: string; clave: string },
  { cabeceras, ahora }: { cabeceras: Headers; ahora: Date },
): Promise<void> {
  // El enlace guarda el usuario en `verification`, donde lo dejó Better Auth al crearlo.
  const enlace = await db.verification.findFirst({
    where: { identifier: `reset-password:${token}` },
    select: { value: true },
  });
  const usuario =
    enlace &&
    (await db.user.findUnique({
      where: { id: enlace.value },
      select: { id: true, name: true, email: true, esCuentaDemo: true },
    }));
  if (!usuario || usuario.esCuentaDemo) throw new ErrorDeNegocio(ENLACE_INVALIDO);
  await exigirPolitica(clave, { correo: usuario.email, nombre: usuario.name });

  try {
    await auth().api.resetPassword({ body: { newPassword: clave, token }, headers: cabeceras });
  } catch (error) {
    if (codigoDeError(error) === 'INVALID_TOKEN') throw new ErrorDeNegocio(ENLACE_INVALIDO);
    throw error;
  }

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: usuario.id },
      data: { debeCambiarClave: false, intentosFallidos: 0, bloqueadoHasta: null },
    });
    await registrarAcceso(tx, {
      evento: 'CLAVE_CAMBIADA',
      usuarioId: usuario.id,
      ...origenDeLaPeticion(cabeceras),
      detalle: { medio: 'RECUPERACION' },
      fecha: ahora,
    });
  });
}

/**
 * Cambia la contraseña del usuario de la sesión, que confirma la actual. Cierra sus demás sesiones:
 * la de esta petición sigue, con una cookie nueva. También sirve para el cambio obligatorio.
 */
export async function cambiarClave(
  { actual, clave }: { actual: string; clave: string },
  { cabeceras, ahora, sesion }: { cabeceras: Headers; ahora: Date; sesion: SesionValida },
): Promise<{ cookies: string[] }> {
  const cuenta = await db.user.findUniqueOrThrow({
    where: { id: sesion.usuario.id },
    select: { esCuentaDemo: true },
  });
  if (cuenta.esCuentaDemo) throw new ErrorDeNegocio(CLAVE_DE_CUENTA_DEMO);
  await exigirPolitica(clave, sesion.usuario);
  if (clave === actual) {
    throw new ErrorDeValidacion({ clave: ['La contraseña nueva debe ser distinta de la actual.'] });
  }

  let cookies: string[];
  try {
    const { headers } = await auth().api.changePassword({
      body: { currentPassword: actual, newPassword: clave, revokeOtherSessions: true },
      headers: cabeceras,
      returnHeaders: true,
    });
    cookies = headers.getSetCookie();
  } catch (error) {
    if (codigoDeError(error) === 'INVALID_PASSWORD') {
      throw new ErrorDeValidacion({ actual: ['La contraseña actual no es correcta.'] });
    }
    throw error;
  }

  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: sesion.usuario.id }, data: { debeCambiarClave: false } });
    await registrarAcceso(tx, {
      evento: 'CLAVE_CAMBIADA',
      usuarioId: sesion.usuario.id,
      ...origenDeLaPeticion(cabeceras),
      detalle: { medio: sesion.debeCambiarClave ? 'CAMBIO_OBLIGATORIO' : 'CAMBIO' },
      fecha: ahora,
    });
  });
  return { cookies };
}
