import { CircleAlert, CircleCheck } from 'lucide-react';
import Link from 'next/link';

import { BotonExportar } from '@/components/comunes/boton-exportar';
import { formatearFechaHora } from '@/lib/formato';
import type { VacioDeLaCadena } from '@/lib/cadena-de-custodia';
import type {
  ComprobanteDelEslabon,
  EslabonDeLaCadena,
  ExtremoDelEslabon,
} from '@/server/consultas/cadena-de-custodia';

function textoDelExtremo(extremo: ExtremoDelEslabon): string {
  if (extremo.tipo === 'PROVEEDOR') return `Proveedor ${extremo.proveedor}`;
  return extremo.persona ? `${extremo.unidad}, a cargo de ${extremo.persona}` : extremo.unidad;
}

/** Si la cadena completa no tiene vacíos (RN-34), o cuáles tiene. */
export function EstadoDeLaCadena({ vacios }: { vacios: VacioDeLaCadena[] }) {
  if (vacios.length === 0) {
    return (
      <p
        role="status"
        className="flex max-w-3xl gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950"
      >
        <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
        Sin vacíos: cada eslabón empieza donde terminó el anterior, y el último llega a la custodia
        actual.
      </p>
    );
  }
  return (
    <div
      role="alert"
      className="flex max-w-3xl gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-950"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-1">
        <p className="font-medium">
          La cadena tiene vacíos. Escriba a soporte e indique el identificador de la tarjeta.
        </p>
        <ul className="list-disc space-y-0.5 pl-5">
          {vacios.map(({ posicion, descripcion }) => (
            <li key={`${posicion}-${descripcion}`}>
              {posicion > 0 ? `Eslabón ${posicion}: ` : ''}
              {descripcion}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** El comprobante del eslabón: el registro con su folio y, si corresponde, su PDF (O.4). */
function Comprobante({ comprobante }: { comprobante: ComprobanteDelEslabon }) {
  const { titulo, folio, enlace, documento } = comprobante;
  const vinculo = (texto: string) =>
    enlace ? (
      <Link href={enlace} className="font-medium underline underline-offset-4">
        {texto}
      </Link>
    ) : (
      texto
    );
  return (
    <div className="space-y-2">
      <p>
        {folio ? (
          <>
            {titulo} {vinculo(folio)}
          </>
        ) : (
          vinculo(titulo)
        )}
      </p>
      {documento?.emitido && (
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
          <BotonExportar
            href={`/api/documentos/${documento.id}`}
            motivoDeshabilitado={null}
            texto="Descargar PDF"
            textoEnCurso="Descargando…"
            mensajeDeExito={`Se descargó el ${titulo.toLowerCase()}.`}
          />
          <span className="text-muted-foreground">
            Código de verificación{' '}
            <span className="font-mono text-foreground">{documento.codigo}</span>
          </span>
        </div>
      )}
      {documento && !documento.emitido && (
        <p className="text-muted-foreground">
          El PDF está pendiente. La plataforma lo vuelve a intentar sola cada 10 minutos; si no
          aparece en una hora, escriba a soporte.
        </p>
      )}
    </div>
  );
}

/**
 * La cadena de custodia de una tarjeta (D.6): cada eslabón con su fecha, de quién a quién y su
 * comprobante, en el orden en que ocurrieron.
 */
export function ListaDeEslabones({
  identificador,
  eslabones,
}: {
  identificador: string;
  eslabones: EslabonDeLaCadena[];
}) {
  return (
    <ol aria-label={`Cadena de custodia de la tarjeta ${identificador}`} className="space-y-4">
      {eslabones.map((eslabon) => (
        <li key={eslabon.id} className="max-w-3xl space-y-3 rounded-lg border p-4">
          <div className="space-y-0.5">
            <h2 className="font-medium">
              {eslabon.posicion}. {eslabon.titulo}
            </h2>
            <p className="text-sm text-muted-foreground">
              <time dateTime={eslabon.fecha.toISOString()}>
                {formatearFechaHora(eslabon.fecha)}
              </time>{' '}
              · Registró {eslabon.registradoPor ?? 'Sistema'}
            </p>
          </div>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">Desde</dt>
            <dd className="mb-1 min-w-0 [overflow-wrap:anywhere] sm:mb-0">
              {textoDelExtremo(eslabon.desde)}
            </dd>
            <dt className="text-muted-foreground">Hacia</dt>
            <dd className="mb-1 min-w-0 [overflow-wrap:anywhere] sm:mb-0">
              {textoDelExtremo(eslabon.hacia)}
            </dd>
            {eslabon.detalles.map(({ etiqueta, valor }) => (
              <div key={etiqueta} className="contents">
                <dt className="text-muted-foreground">{etiqueta}</dt>
                <dd className="mb-1 min-w-0 [overflow-wrap:anywhere] sm:mb-0">{valor}</dd>
              </div>
            ))}
            <dt className="text-muted-foreground">Comprobante</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere]">
              <Comprobante comprobante={eslabon.comprobante} />
            </dd>
          </dl>
        </li>
      ))}
    </ol>
  );
}
