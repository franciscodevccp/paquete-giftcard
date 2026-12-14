import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { AccionesDelTicket } from '@/components/soporte/acciones-del-ticket';
import { AdjuntosDelTicket } from '@/components/soporte/adjuntos-del-ticket';
import { EncabezadoDeTicket } from '@/components/soporte/encabezado-de-ticket';
import { HistorialDeAtencion } from '@/components/soporte/historial-de-atencion';
import { PlazosDelTicket } from '@/components/soporte/plazos-del-ticket';
import { formatearFechaHora } from '@/lib/formato';
import { datosDeLaMesaDeAyuda, esDeSoporte, obtenerTicket } from '@/server/consultas/tickets';
import { exigirAlgunPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Ticket' };

/* Un dato largo sin espacios, como un correo, se parte antes de desbordar la página. */
const DATO = 'min-w-0 [overflow-wrap:anywhere]';

/**
 * Detalle de un ticket (K.3 a K.13; RN-115 a RN-121): título, estado, nivel, categoría, quién lo
 * registró y desde qué unidad, su responsable, los vencimientos de respuesta y de solución con su
 * cumplimiento, la descripción, los adjuntos (K.4) y el historial de atención y cierre.
 * Quien lo registró lo comenta y lo reabre; soporte lo responde, lo asigna, lo reclasifica, lo
 * resuelve y lo cierra. Lo ve quien lo registró y soporte con su alcance; para los demás no existe.
 */
export default async function DetalleDelTicket({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirAlgunPermisoEnPagina([
    'soporte.crear_ticket',
    'soporte.ver_todos',
    'soporte.gestionar',
  ]);
  const { id } = await params;
  const ticket = await obtenerTicket(usuario, id);
  if (!ticket) notFound();
  const horario = await datosDeLaMesaDeAyuda();
  const ruta = `/soporte/${ticket.id}`;

  return (
    <div className="space-y-6">
      <EncabezadoDeTicket
        ticket={{
          id: ticket.id,
          folio: ticket.folio,
          titulo: ticket.titulo,
          propio: ticket.propio,
          estado: ticket.estado,
          nivel: { etiqueta: ticket.nivel.nombre, tono: ticket.nivel.tono },
        }}
        deSoporte={esDeSoporte(usuario)}
        actual={ruta}
        acciones={
          ticket.acciones.length > 0 && (
            // La versión en la clave rehace los diálogos después de cada cambio, con la versión nueva.
            <AccionesDelTicket
              key={ticket.version}
              ticket={{
                id: ticket.id,
                folio: ticket.folio,
                version: ticket.version,
                estado: ticket.estado.codigo,
                nivel: ticket.nivel.codigo,
                responsable: ticket.responsable,
              }}
              acciones={ticket.acciones}
              responsables={ticket.responsables}
              estadosAlResponder={ticket.estadosAlResponder}
            />
          )
        }
      />

      <section
        aria-labelledby="datos-del-ticket"
        className="grid max-w-4xl gap-x-8 gap-y-3 rounded-lg border p-4 text-sm sm:grid-cols-2"
      >
        <h2 id="datos-del-ticket" className="sr-only">
          Datos del ticket
        </h2>
        <dl className="grid content-start gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Folio</dt>
          <dd>{ticket.folio}</dd>
          <dt className="text-muted-foreground">Categoría</dt>
          <dd className={DATO}>{ticket.categoria}</dd>
          <dt className="text-muted-foreground">Registrado por</dt>
          <dd className={DATO}>
            {ticket.registradoPor.nombre}
            {ticket.registradoPor.cargo && (
              <span className="block text-muted-foreground">{ticket.registradoPor.cargo}</span>
            )}
            <span className="block text-muted-foreground">{ticket.registradoPor.correo}</span>
          </dd>
          <dt className="text-muted-foreground">Unidad</dt>
          <dd className={DATO}>{ticket.unidad}</dd>
          <dt className="text-muted-foreground">Responsable</dt>
          <dd className={DATO}>
            {ticket.responsable ?? <span className="text-muted-foreground">Sin asignar</span>}
          </dd>
        </dl>
        <dl className="grid content-start gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Registrado el</dt>
          <dd>{formatearFechaHora(ticket.creadoEn)}</dd>
          <dt className="text-muted-foreground">Primera respuesta</dt>
          <dd>
            {ticket.primeraRespuestaEn ? (
              formatearFechaHora(ticket.primeraRespuestaEn)
            ) : (
              <span className="text-muted-foreground">Pendiente</span>
            )}
          </dd>
          {ticket.resueltoEn && (
            <>
              <dt className="text-muted-foreground">Resuelto el</dt>
              <dd>{formatearFechaHora(ticket.resueltoEn)}</dd>
            </>
          )}
          {ticket.cerradoEn && (
            <>
              <dt className="text-muted-foreground">Cerrado el</dt>
              <dd>{formatearFechaHora(ticket.cerradoEn)}</dd>
            </>
          )}
        </dl>
      </section>

      <PlazosDelTicket plazos={ticket.plazos} horario={horario} />

      <section aria-labelledby="descripcion" className="max-w-4xl space-y-2">
        <h2 id="descripcion" className="text-lg font-semibold">
          Descripción
        </h2>
        <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{ticket.descripcion}</p>
      </section>

      <AdjuntosDelTicket
        // La versión en la clave rehace la sección después de cada adjunto.
        key={ticket.version}
        ticketId={ticket.id}
        adjuntos={ticket.adjuntos}
        puedeAdjuntar={ticket.puedeAdjuntar}
        puedeAbrirAdjuntos={ticket.puedeAbrirAdjuntos}
        tamanoMaximoMb={ticket.tamanoMaximoMb}
      />

      <div className="max-w-4xl">
        <HistorialDeAtencion eventos={ticket.historial} />
      </div>
    </div>
  );
}
