import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { EncabezadoDeTraspaso } from '@/components/asignaciones/encabezado-de-traspaso';
import { DocumentosDelRegistro } from '@/components/documentos/documentos-del-registro';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatearEntero, formatearFechaHora, formatearMonto } from '@/lib/formato';
import { obtenerComprobanteDeTraspaso } from '@/server/consultas/traspasos';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Comprobante de traspaso' };

function Persona({ nombre, cargo }: { nombre: string; cargo: string | null }) {
  return (
    <>
      {nombre}
      {cargo && <span className="text-muted-foreground"> · {cargo}</span>}
    </>
  );
}

/**
 * Comprobante de traspaso de custodia (D.6, RN-26): folio, fecha y hora, unidades, quién entrega,
 * quién recibe, observación y las tarjetas con su monto asignado al momento del traspaso. Se puede
 * imprimir, y quien tiene `documentos.descargar` descarga su comprobante en PDF, con código de
 * verificación (O.4). Lo ve quien tiene `asignaciones.ver` sobre la unidad de origen o la de destino.
 */
export default async function ComprobanteDeTraspaso({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const usuario = await exigirPermisoEnPagina('asignaciones.ver');
  const { id } = await params;
  const traspaso = await obtenerComprobanteDeTraspaso(usuario, id);
  if (!traspaso) notFound();
  const ruta = `/asignaciones/traspasos/${traspaso.id}`;

  return (
    <div className="space-y-6">
      <EncabezadoDeTraspaso traspaso={traspaso} actual={ruta} />

      <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Fecha y hora</dt>
        <dd>{formatearFechaHora(traspaso.fecha)}</dd>
        <dt className="text-muted-foreground">Unidad de origen</dt>
        <dd className="break-words">{traspaso.unidadOrigen}</dd>
        <dt className="text-muted-foreground">Unidad de destino</dt>
        <dd className="break-words">{traspaso.unidadDestino}</dd>
        <dt className="text-muted-foreground">Entrega</dt>
        <dd className="break-words">
          <Persona {...traspaso.entrega} />
        </dd>
        <dt className="text-muted-foreground">Recibe</dt>
        <dd className="break-words">
          <Persona {...traspaso.recibe} />
        </dd>
        <dt className="text-muted-foreground">Observación</dt>
        <dd className="break-words whitespace-pre-line">{traspaso.observacion ?? '—'}</dd>
        <dt className="text-muted-foreground">Registrado por</dt>
        <dd>{traspaso.registradoPor ?? 'Sistema'}</dd>
      </dl>

      {traspaso.documentos && <DocumentosDelRegistro documentos={traspaso.documentos} />}

      <section aria-labelledby="tarjetas-del-traspaso" className="space-y-3">
        <h2 id="tarjetas-del-traspaso" className="text-lg font-semibold">
          Tarjetas traspasadas
        </h2>
        <p className="text-sm text-muted-foreground">
          {traspaso.tarjetas.length === 1
            ? '1 tarjeta'
            : `${formatearEntero(traspaso.tarjetas.length)} tarjetas`}
          , con el monto asignado al momento del traspaso.
        </p>
        <div className="max-w-2xl rounded-lg border">
          <Table aria-label="Tarjetas traspasadas">
            <TableHeader>
              <TableRow>
                <TableHead className="sticky left-0 z-10 bg-background">Identificador</TableHead>
                <TableHead className="text-right">Monto asignado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {traspaso.tarjetas.map((tarjeta) => (
                <TableRow key={tarjeta.id}>
                  <TableCell className="sticky left-0 bg-background font-medium">
                    {traspaso.enlazarTarjetas ? (
                      <Link href={`/tarjetas/${tarjeta.id}`} className="break-all hover:underline">
                        {tarjeta.identificador}
                      </Link>
                    ) : (
                      <span className="break-all">{tarjeta.identificador}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearMonto(tarjeta.monto)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="sticky left-0 bg-muted font-medium">Total</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatearMonto(traspaso.montoTotal)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </section>
    </div>
  );
}
