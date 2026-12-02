import type { Prisma } from '@/generated/prisma/client';
import { revisarClaveNueva } from '@/lib/validaciones';
import { calcularHashDeClave } from '@/server/claves';
import { ErrorDeValidacion } from '@/server/errores';
import { leerParametrosDeSeguridad } from '@/server/parametros';

/**
 * Usuarios (B.5). Por ahora solo crea cuentas con contraseña, como lo hace la semilla; la
 * administración de usuarios (T1.5) suma la edición, los roles y los bloqueos.
 */

export type DatosDeUsuarioNuevo = {
  nombre: string;
  correo: string;
  /** Contraseña en claro: se revisa contra la política y se guarda solo su hash Argon2id. */
  clave: string;
};

/**
 * Crea un usuario activo con su cuenta de contraseña, como la espera Better Auth: proveedor
 * `credential` y el identificador del usuario como identificador de la cuenta. El correo se guarda
 * en minúsculas.
 */
export async function crearUsuarioConClave(
  tx: Prisma.TransactionClient,
  datos: DatosDeUsuarioNuevo,
): Promise<{ id: string }> {
  const nombre = datos.nombre.trim();
  const correo = datos.correo.trim().toLowerCase();
  const { claveLargoMinimo } = await leerParametrosDeSeguridad();
  const problema = revisarClaveNueva(datos.clave, {
    largoMinimo: claveLargoMinimo,
    correo,
    nombre,
  });
  if (problema) throw new ErrorDeValidacion({ clave: [problema] });

  const hashDeClave = await calcularHashDeClave(datos.clave);
  const usuario = await tx.user.create({
    data: { name: nombre, email: correo },
    select: { id: true },
  });
  await tx.account.create({
    data: {
      userId: usuario.id,
      providerId: 'credential',
      accountId: usuario.id,
      password: hashDeClave,
    },
  });
  return usuario;
}
