import type { ReactNode } from 'react';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  NavegacionDeSecciones,
  seccionesDeFicha,
} from '@/components/comunes/navegacion-de-secciones';
import type { TonoDeEstado } from '@/lib/estados';

type Etiqueta = { etiqueta: string; tono: TonoDeEstado };

/**
 * Encabezado del detalle de un ticket (K.5, K.6): folio, título, estado y nivel, las acciones que
 * correspondan y las pestañas «Detalle» e «Historial». Vuelve a «Gestión de tickets» si quien lo mira
 * es soporte y no lo registró; si no, a «Mis tickets».
 */
export function EncabezadoDeTicket({
  ticket,
  deSoporte,
  actual,
  acciones,
}: {
  ticket: {
    id: string;
    folio: string;
    titulo: string;
    propio: boolean;
    estado?: Etiqueta;
    nivel?: Etiqueta;
  };
  /** El usuario ve la gestión de tickets. */
  deSoporte: boolean;
  /** Ruta de la pestaña que se está viendo. */
  actual: string;
  /** Botones de la pestaña «Detalle», como «Responder». */
  acciones?: ReactNode;
}) {
  const ruta = `/soporte/${ticket.id}`;
  return (
    <div className="space-y-6">
      {deSoporte && !ticket.propio ? (
        <EnlaceDeRegreso href="/soporte/gestion">Volver a Gestión de tickets</EnlaceDeRegreso>
      ) : (
        <EnlaceDeRegreso href="/soporte">Volver a Mis tickets</EnlaceDeRegreso>
      )}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <p className="text-sm text-muted-foreground">Ticket {ticket.folio}</p>
          <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{ticket.titulo}</h1>
          {(ticket.estado || ticket.nivel) && (
            <div className="flex flex-wrap gap-2">
              {ticket.estado && (
                <EtiquetaEstado etiqueta={ticket.estado.etiqueta} tono={ticket.estado.tono} />
              )}
              {ticket.nivel && (
                <EtiquetaEstado
                  etiqueta={`Nivel ${ticket.nivel.etiqueta}`}
                  tono={ticket.nivel.tono}
                />
              )}
            </div>
          )}
        </div>
        {actual === ruta && acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
      </div>
      <NavegacionDeSecciones
        etiqueta="Secciones del ticket"
        secciones={seccionesDeFicha(ruta, 'Detalle')}
        actual={actual}
      />
    </div>
  );
}
