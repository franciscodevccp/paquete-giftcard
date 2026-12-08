import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AnularAsignacion } from '@/components/asignaciones/anular-asignacion';
import { EncabezadoDeAsignacion } from '@/components/asignaciones/encabezado-de-asignacion';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cantidadDeTarjetas } from '@/lib/asignaciones';
import { formatearFechaHora, formatearMonto } from '@/lib/formato';
import { obtenerDetalleDeAsignacion } from '@/server/consultas/asignaciones';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Asignación' };

/**
 * Detalle de una asignación (D.1, D.2, D.4; RN-27 a RN-29): folio, estado, fecha y hora, centro de
 * responsabilidad, unidades, responsable, finalidad y las tarjetas con su beneficiario y su monto
 * asignado. Se puede imprimir, y se anula con motivo (RN-08, RN-33). El comprobante en PDF llega con
 * T3.4, y la entrega y la recepción con T3.3. Lo ve quien tiene `asignaciones.ver` sobre la unidad de
 * origen o la de destino.
 */
export default async function DetalleDeAsignacion({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoEnPagina('asignaciones.ver');
  const { id } = await params;
  const asignacion = await obtenerDetalleDeAsignacion(usuario, id);
  if (!asignacion) notFound();
  const ruta = `/asignaciones/${asignacion.id}`;

  return (
    <div className="space-y-6">
      <EncabezadoDeAsignacion
        asignacion={asignacion}
        actual={ruta}
        acciones={
          asignacion.anular && (
            // La versión en la clave rehace el diálogo después de cada cambio, con la versión nueva.
            <AnularAsignacion
              key={asignacion.version}
              asignacion={{
                id: asignacion.id,
                folio: asignacion.folio,
                version: asignacion.version,
                tarjetas: asignacion.tarjetas.length,
              }}
              motivos={asignacion.anular.motivos}
            />
          )
        }
      />

      <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Fecha y hora</dt>
        <dd>{formatearFechaHora(asignacion.fecha)}</dd>
        <dt className="text-muted-foreground">Centro de responsabilidad</dt>
        <dd className="break-words">{asignacion.centro}</dd>
        <dt className="text-muted-foreground">Unidad de origen</dt>
        <dd className="break-words">{asignacion.unidadOrigen}</dd>
        <dt className="text-muted-foreground">Unidad de destino</dt>
        <dd className="break-words">{asignacion.unidadDestino}</dd>
        <dt className="text-muted-foreground">Responsable</dt>
        <dd className="break-words">
          {asignacion.responsable.nombre}
          {asignacion.responsable.cargo && (
            <span className="text-muted-foreground"> · {asignacion.responsable.cargo}</span>
          )}
        </dd>
        <dt className="text-muted-foreground">Finalidad</dt>
        <dd className="break-words">{asignacion.finalidad}</dd>
        <dt className="text-muted-foreground">Detalle de la finalidad</dt>
        <dd className="break-words whitespace-pre-line">{asignacion.finalidadDetalle ?? '—'}</dd>
        <dt className="text-muted-foreground">Registrada por</dt>
        <dd>{asignacion.registradoPor ?? 'Sistema'}</dd>
      </dl>

      {asignacion.anulacion && (
        <section
          aria-labelledby="anulacion"
          className="max-w-3xl space-y-2 rounded-lg border border-dashed p-4"
        >
          <h2 id="anulacion" className="font-semibold">
            Anulación
          </h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">Fecha y hora</dt>
            <dd>{formatearFechaHora(asignacion.anulacion.fecha)}</dd>
            <dt className="text-muted-foreground">Motivo</dt>
            <dd className="break-words">{asignacion.anulacion.motivo}</dd>
            <dt className="text-muted-foreground">Detalle</dt>
            <dd className="break-words whitespace-pre-line">
              {asignacion.anulacion.detalle ?? '—'}
            </dd>
            <dt className="text-muted-foreground">Anulada por</dt>
            <dd>{asignacion.anulacion.por ?? 'Sistema'}</dd>
          </dl>
        </section>
      )}

      <section aria-labelledby="tarjetas-de-la-asignacion" className="space-y-3">
        <h2 id="tarjetas-de-la-asignacion" className="text-lg font-semibold">
          Tarjetas asignadas
        </h2>
        <p className="text-sm text-muted-foreground">
          {cantidadDeTarjetas(asignacion.tarjetas.length)}, con su beneficiario y el monto asignado
          al momento de la asignación.
        </p>
        <div className="max-w-3xl rounded-lg border">
          <Table aria-label="Tarjetas asignadas">
            <TableHeader>
              <TableRow>
                <TableHead className="sticky left-0 z-10 bg-background">Identificador</TableHead>
                <TableHead>Beneficiario</TableHead>
                <TableHead className="text-right">Monto asignado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {asignacion.tarjetas.map((tarjeta) => (
                <TableRow key={tarjeta.id}>
                  <TableCell className="sticky left-0 max-w-40 bg-background font-medium whitespace-normal sm:max-w-none">
                    {asignacion.enlazarTarjetas ? (
                      <Link href={`/tarjetas/${tarjeta.id}`} className="break-all hover:underline">
                        {tarjeta.identificador}
                      </Link>
                    ) : (
                      <span className="break-all">{tarjeta.identificador}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {tarjeta.beneficiario ?? (
                      <span className="text-muted-foreground">No corresponde</span>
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
                <TableCell />
                <TableCell className="text-right font-medium tabular-nums">
                  {formatearMonto(asignacion.montoTotal)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </section>
    </div>
  );
}
