import { BotonExportar } from '@/components/comunes/boton-exportar';
import { formatearFechaHora } from '@/lib/formato';
import { formatearTamanoDeArchivo } from '@/lib/repositorio-de-documentos';
import type { AdjuntoDelTicket } from '@/server/consultas/tickets';

import { AdjuntarArchivos } from './adjuntar-archivos';
import { VistaPreviaDeAdjunto } from './vista-previa-de-adjunto';

/**
 * «Adjuntos» del detalle del ticket (K.4): cada archivo con su formato, su tamaño, quién lo adjuntó
 * y cuándo, y su vista previa y su descarga para quien puede abrirlos. «Adjuntar archivos» aparece
 * para quien registró el ticket y para soporte, mientras el ticket no está cerrado.
 */
export function AdjuntosDelTicket({
  ticketId,
  adjuntos,
  puedeAdjuntar,
  puedeAbrirAdjuntos,
  tamanoMaximoMb,
}: {
  ticketId: string;
  adjuntos: readonly AdjuntoDelTicket[];
  puedeAdjuntar: boolean;
  puedeAbrirAdjuntos: boolean;
  tamanoMaximoMb: number;
}) {
  return (
    <section aria-labelledby="adjuntos-del-ticket" className="max-w-4xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="adjuntos-del-ticket" className="text-lg font-semibold">
          Adjuntos
        </h2>
        {puedeAdjuntar && <AdjuntarArchivos ticketId={ticketId} tamanoMaximoMb={tamanoMaximoMb} />}
      </div>
      {puedeAdjuntar && (
        <p className="text-sm text-muted-foreground">
          Imágenes JPEG, PNG o WebP, o PDF, de hasta {tamanoMaximoMb} MB cada uno. No adjunte
          documentos con datos de niños, niñas o adolescentes.
        </p>
      )}
      {adjuntos.length === 0 ? (
        <p className="text-sm text-muted-foreground">El ticket no tiene adjuntos.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {adjuntos.map((adjunto) => (
            <li
              key={adjunto.id}
              aria-label={adjunto.nombre}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-3 text-sm"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="font-medium [overflow-wrap:anywhere]">{adjunto.nombre}</p>
                <p className="text-muted-foreground">
                  {adjunto.formato} · {formatearTamanoDeArchivo(adjunto.tamanoBytes)} ·{' '}
                  {adjunto.subidoPor}, {formatearFechaHora(adjunto.subidoEn)}
                </p>
              </div>
              {puedeAbrirAdjuntos && (
                <div className="flex flex-wrap items-start gap-2">
                  {adjunto.vista && (
                    <VistaPreviaDeAdjunto
                      adjunto={{ id: adjunto.id, nombre: adjunto.nombre, vista: adjunto.vista }}
                    />
                  )}
                  <BotonExportar
                    href={`/api/documentos/${adjunto.id}?adjunto`}
                    motivoDeshabilitado={null}
                    texto="Descargar"
                    textoEnCurso="Descargando…"
                    mensajeDeExito={`Se descargó el adjunto «${adjunto.nombre}».`}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
