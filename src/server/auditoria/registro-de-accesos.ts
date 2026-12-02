import type { EventoAcceso, MetodoAcceso, Prisma } from '@/generated/prisma/client';

/**
 * Registro y control de accesos (B.3; docs/04-modelo-de-datos.md, «RegistroAcceso»). Cada ingreso,
 * fallo, bloqueo, cierre y expiración de sesión deja aquí una fila. La tabla solo admite
 * inserciones: ni la aplicación ni el dueño pueden modificarla o borrarla.
 *
 * Nunca se guarda la contraseña. El navegador se recorta, para que una cabecera enorme no llene la
 * tabla.
 */

const LARGO_MAXIMO_DEL_NAVEGADOR = 500;

export type AccesoARegistrar = {
  evento: EventoAcceso;
  usuarioId?: string | null;
  correoIntentado?: string | null;
  metodo?: MetodoAcceso | null;
  ip?: string | null;
  agenteUsuario?: string | null;
  detalle?: Prisma.InputJsonObject;
  /** Por defecto, la hora de la base. */
  fecha?: Date;
};

/** Cliente de Prisma o transacción donde se escribe la fila. */
type ClienteConRegistro = Pick<Prisma.TransactionClient, 'registroAcceso'>;

export async function registrarAcceso(
  cliente: ClienteConRegistro,
  acceso: AccesoARegistrar,
): Promise<void> {
  await cliente.registroAcceso.create({
    data: {
      evento: acceso.evento,
      usuarioId: acceso.usuarioId ?? null,
      correoIntentado: acceso.correoIntentado ?? null,
      metodo: acceso.metodo ?? null,
      ip: acceso.ip ?? null,
      agenteUsuario: acceso.agenteUsuario?.slice(0, LARGO_MAXIMO_DEL_NAVEGADOR) ?? null,
      detalle: acceso.detalle,
      fecha: acceso.fecha,
    },
  });
}
