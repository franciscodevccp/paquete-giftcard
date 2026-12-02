import type { Prisma } from '@/generated/prisma/client';
import { db } from '@/server/db';
import { crearUsuarioConClave, type DatosDeUsuarioNuevo } from '@/server/servicios/usuarios';

/**
 * Usuarios de las pruebas de integración. Todo usuario pertenece a una unidad principal (T1.5): sin
 * otra, queda en la Dirección Nacional.
 */

/** La Dirección Nacional, como la crea la estructura base. Si ya existe, la devuelve. */
export async function direccionNacional(tx: Prisma.TransactionClient): Promise<{ id: string }> {
  const existente = await tx.unidadOrganizacional.findFirst({
    where: { tipo: 'NACIONAL' },
    select: { id: true },
  });
  return (
    existente ??
    tx.unidadOrganizacional.create({
      data: { tipo: 'NACIONAL', codigo: 'NAC', nombre: 'Dirección Nacional', ruta: '/nac/' },
      select: { id: true },
    })
  );
}

/** Crea un usuario activo con contraseña. Sin unidad principal, queda en la Dirección Nacional. */
export function crearUsuarioDePrueba(
  datos: Omit<DatosDeUsuarioNuevo, 'unidadPrincipalId'> & { unidadPrincipalId?: string },
): Promise<{ id: string }> {
  return db.$transaction(async (tx) =>
    crearUsuarioConClave(tx, {
      ...datos,
      unidadPrincipalId: datos.unidadPrincipalId ?? (await direccionNacional(tx)).id,
    }),
  );
}
