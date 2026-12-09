import { BotonExportar } from '@/components/comunes/boton-exportar';
import { formatearFechaHora } from '@/lib/formato';
import type { DocumentoParaDescargar } from '@/server/consultas/documentos';

/**
 * Sección «Documentos» del detalle de una asignación o de un traspaso (O.4, D.5): cada documento que
 * generó la plataforma, con su botón de descarga, que lleva su nombre («Comprobante de asignación»),
 * su fecha de emisión y su código de verificación. Si todavía no se genera, dice que está pendiente.
 */
export function DocumentosDelRegistro({ documentos }: { documentos: DocumentoParaDescargar[] }) {
  return (
    <section aria-labelledby="documentos" className="max-w-3xl space-y-2 rounded-lg border p-4">
      <h2 id="documentos" className="font-semibold">
        Documentos
      </h2>
      <ul className="divide-y">
        {documentos.map(({ plantilla, titulo, emitido }) => (
          <li
            key={plantilla}
            className="flex flex-col items-start gap-2 py-3 first:pt-1 last:pb-0 sm:flex-row sm:items-center sm:gap-4"
          >
            {emitido ? (
              <>
                <BotonExportar
                  href={`/api/documentos/${emitido.id}`}
                  motivoDeshabilitado={null}
                  texto={titulo}
                  textoEnCurso="Descargando…"
                  mensajeDeExito={`Se descargó el ${titulo.toLowerCase()}.`}
                />
                <p className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  Emitido el {formatearFechaHora(emitido.emitidoEn)} · Código de verificación{' '}
                  <span className="font-mono text-foreground">{emitido.codigo}</span>
                </p>
              </>
            ) : (
              <p className="text-sm">
                <span className="font-medium">{titulo}</span>
                <span className="text-muted-foreground">
                  : pendiente. La plataforma lo vuelve a intentar sola cada 10 minutos; si no
                  aparece en una hora, escriba a soporte.
                </span>
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
