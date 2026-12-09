import { nombreDelNivel } from '@/lib/tickets';
import { correo } from '@/server/correo';
import { correoDeCambioDeTicket } from '@/server/correo/plantillas-de-soporte';
import { db } from '@/server/db';
import { entorno } from '@/server/entorno';

import { etiquetaDelEstadoDeTicket, type CambioDeTicket } from './tickets';

/**
 * Correo de cada cambio de un ticket (K.2; T10.1): a quien lo registró y a su responsable, uno por
 * persona y sin repetir, también a quien hizo el cambio. Sale después de confirmar la acción, fuera
 * de su transacción: si el correo falla, el cambio queda igual, y el cliente de acciones registra el
 * error. Una cuenta desactivada no recibe correos.
 */
export async function notificarCambioDeTicket(cambio: CambioDeTicket): Promise<void> {
  const ticket = await db.ticket.findUniqueOrThrow({
    where: { id: cambio.id },
    select: {
      id: true,
      folio: true,
      titulo: true,
      estado: true,
      nivel: true,
      creadoPor: { select: { name: true, email: true, estado: true } },
      responsable: { select: { name: true, email: true, estado: true } },
    },
  });
  const { APP_URL, CORREO_SOPORTE, NEXT_PUBLIC_NOMBRE_PLATAFORMA } = entorno();
  const estado = await etiquetaDelEstadoDeTicket(db, ticket.estado);

  const destinatarios = new Map<string, string>();
  for (const persona of [ticket.creadoPor, ticket.responsable]) {
    if (persona && persona.estado !== 'INACTIVO') destinatarios.set(persona.email, persona.name);
  }
  for (const [para, nombre] of destinatarios) {
    await correo().enviar(
      correoDeCambioDeTicket({
        para,
        nombre,
        folio: ticket.folio,
        titulo: ticket.titulo,
        cambio: cambio.cambio,
        estado,
        nivel: nombreDelNivel(ticket.nivel),
        responsable: ticket.responsable?.name ?? null,
        enlace: `${APP_URL}/soporte/${ticket.id}`,
        correoDeSoporte: CORREO_SOPORTE,
        plataforma: NEXT_PUBLIC_NOMBRE_PLATAFORMA,
      }),
    );
  }
}
