import { formatearFechaHora } from '@/lib/formato';
import type { EventoDeTicket } from '@/server/consultas/tickets';

/**
 * Historial de atención y cierre de un ticket (K.7; RN-121): cada acción, del registro al cierre,
 * con quién la hizo, cuándo, lo que cambió y el texto del comentario, la respuesta, la solución o el
 * motivo. Es distinto de la pestaña «Historial», que muestra los eventos de la bitácora.
 */
export function HistorialDeAtencion({ eventos }: { eventos: readonly EventoDeTicket[] }) {
  return (
    <section aria-labelledby="historial-de-atencion" className="space-y-3">
      <h2 id="historial-de-atencion" className="text-lg font-semibold">
        Historial de atención y cierre
      </h2>
      <ol className="space-y-3">
        {eventos.map((evento) => (
          <li key={evento.id} className="rounded-lg border p-4" data-tipo={evento.tipo}>
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h3 className="font-medium">{evento.titulo}</h3>
              <p className="text-sm text-muted-foreground">
                <time dateTime={evento.fecha.toISOString()}>
                  {formatearFechaHora(evento.fecha)}
                </time>
              </p>
            </div>
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{evento.autor}</p>
            {evento.cambios.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm">
                {evento.cambios.map((cambio) => (
                  <li key={cambio} className="[overflow-wrap:anywhere]">
                    {cambio}
                  </li>
                ))}
              </ul>
            )}
            {evento.contenido && (
              <div className="mt-2 space-y-1">
                {evento.etiquetaDelContenido && (
                  <p className="text-sm font-medium">{evento.etiquetaDelContenido}</p>
                )}
                <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {evento.contenido}
                </p>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
