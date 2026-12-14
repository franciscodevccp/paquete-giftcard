import { nombreDelNivel } from '@/lib/tickets';
import type { ClienteDeTransaccion } from '@/server/acciones/cliente';
import { encolarCorreos, enviarCorreoDeLaBandeja } from '@/server/correo/bandeja';
import { correoDeCambioDeTicket } from '@/server/correo/plantillas-de-soporte';
import { entorno } from '@/server/entorno';

import { etiquetaDelEstadoDeTicket, type CambioDeTicket } from './tickets';

/** El cambio de un ticket, con los correos que dejó en cola para enviarlos al confirmar. */
export type CambioNotificado = CambioDeTicket & { correos: string[] };

/**
 * Correo de cada cambio de un ticket (K.2; docs/05-reglas-de-negocio.md, sección 9): a quien lo
 * registró y a su responsable, uno por persona y sin repetir, también a quien hizo el cambio. Una
 * cuenta desactivada no recibe correos. Los deja en la bandeja de salida (O.14, T7.3) dentro de la
 * transacción del cambio, con los límites de la DEMO: lo que los excede queda «Bloqueado en la DEMO»
 * y el cambio sigue. Devuelve el cambio con los correos que quedaron en cola.
 */
export async function encolarCorreosDelCambio(
  cambio: CambioDeTicket,
  { tx }: { tx: ClienteDeTransaccion },
): Promise<CambioNotificado> {
  const ticket = await tx.ticket.findUniqueOrThrow({
    where: { id: cambio.id },
    select: {
      id: true,
      folio: true,
      titulo: true,
      estado: true,
      nivel: true,
      creadoPorId: true,
      responsableId: true,
    },
  });
  // Cada relación aparte, dentro de la transacción (docs/07, trampas de Prisma 7).
  const personas = await tx.user.findMany({
    where: {
      id: { in: [ticket.creadoPorId, ticket.responsableId].filter((id) => id !== null) },
    },
    select: { id: true, name: true, email: true, estado: true },
  });
  const persona = (id: string | null) => personas.find((fila) => fila.id === id);
  const { APP_URL, CORREO_SOPORTE, NEXT_PUBLIC_NOMBRE_PLATAFORMA } = entorno();
  const estado = await etiquetaDelEstadoDeTicket(tx, ticket.estado);

  // Primero quien registró el ticket, después su responsable, sin repetir la casilla.
  const destinatarios = new Map<string, { usuarioId: string; nombre: string }>();
  for (const fila of [persona(ticket.creadoPorId), persona(ticket.responsableId)]) {
    if (fila && fila.estado !== 'INACTIVO' && !destinatarios.has(fila.email)) {
      destinatarios.set(fila.email, { usuarioId: fila.id, nombre: fila.name });
    }
  }
  const encolados = await encolarCorreos(
    tx,
    [...destinatarios].map(([para, { usuarioId, nombre }]) => ({
      plantilla: 'CAMBIO_DE_TICKET' as const,
      usuarioId,
      mensaje: correoDeCambioDeTicket({
        para,
        nombre,
        folio: ticket.folio,
        titulo: ticket.titulo,
        cambio: cambio.cambio,
        estado,
        nivel: nombreDelNivel(ticket.nivel),
        responsable: persona(ticket.responsableId)?.name ?? null,
        enlace: `${APP_URL}/soporte/${ticket.id}`,
        correoDeSoporte: CORREO_SOPORTE,
        plataforma: NEXT_PUBLIC_NOMBRE_PLATAFORMA,
      }),
    })),
  );
  return {
    ...cambio,
    correos: encolados.filter((correo) => correo.estado === 'EN_COLA').map(({ id }) => id),
  };
}

/**
 * Envía, ya confirmado el cambio, los correos que dejó en cola, uno tras otro. Si uno falla, el
 * cambio queda igual: la bandeja guarda el error y la tarea `correo.enviar` lo reintenta.
 */
export async function enviarCorreosDelCambio({ correos }: CambioNotificado): Promise<void> {
  for (const id of correos) await enviarCorreoDeLaBandeja(id);
}
