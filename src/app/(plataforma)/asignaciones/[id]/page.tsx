import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AnularAsignacion } from '@/components/asignaciones/anular-asignacion';
import { ConfirmarRecepcion } from '@/components/asignaciones/confirmar-recepcion';
import { EncabezadoDeAsignacion } from '@/components/asignaciones/encabezado-de-asignacion';
import { RegistrarEntrega } from '@/components/asignaciones/registrar-entrega';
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
import { cantidadDeTarjetas } from '@/lib/asignaciones';
import { formatearFechaCalendario, formatearFechaHora, formatearMonto } from '@/lib/formato';
import {
  obtenerDetalleDeAsignacion,
  type DetalleDeAsignacion as Detalle,
} from '@/server/consultas/asignaciones';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Asignación' };

/* Un dato largo sin espacios, como un nombre o un código, se parte antes de desbordar la página. */
const DATO = 'min-w-0 [overflow-wrap:anywhere]';

/**
 * Secciones «Entrega» y «Recepción» (D.3; RN-30, RN-31): lo registrado, lo que falta o por qué ya no
 * corresponde (una asignación anulada, o sin tarjetas vigentes).
 */
function EntregaYRecepcion({ asignacion }: { asignacion: Detalle }) {
  const { entrega, impedimentoDeEntrega } = asignacion;
  const anulada = asignacion.estado.codigo === 'ANULADA';
  const sinVigentes = !anulada && asignacion.tarjetas.every((tarjeta) => !tarjeta.vigente);
  const SIN_VIGENTES = 'No corresponde: la asignación no tiene tarjetas vigentes.';
  return (
    <div className="grid max-w-3xl gap-4 md:grid-cols-2">
      <section aria-labelledby="entrega" className="space-y-2 rounded-lg border p-4">
        <h2 id="entrega" className="font-semibold">
          Entrega
        </h2>
        {entrega ? (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">Fecha de entrega</dt>
            <dd>{formatearFechaCalendario(entrega.fecha)}</dd>
            <dt className="text-muted-foreground">Entregó</dt>
            <dd className={DATO}>{entrega.entregadoPor}</dd>
            <dt className="text-muted-foreground">Recibió</dt>
            <dd className={DATO}>{entrega.recibidoPor}</dd>
            <dt className="text-muted-foreground">Plazo de rendición</dt>
            <dd>Hasta el {formatearFechaCalendario(entrega.fechaLimiteRendicion)}</dd>
          </dl>
        ) : (
          <div className="space-y-1 text-sm text-muted-foreground">
            <p>
              {anulada
                ? 'La asignación se anuló sin entregarse.'
                : sinVigentes
                  ? SIN_VIGENTES
                  : `Pendiente: las tarjetas todavía no se entregan a ${asignacion.responsable.nombre}.`}
            </p>
            {impedimentoDeEntrega && <p className={DATO}>{impedimentoDeEntrega}</p>}
          </div>
        )}
      </section>
      <section aria-labelledby="recepcion" className="space-y-2 rounded-lg border p-4">
        <h2 id="recepcion" className="font-semibold">
          Recepción
        </h2>
        {entrega?.recepcionConfirmada ? (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">Confirmada el</dt>
            <dd>{formatearFechaHora(entrega.recepcionConfirmada)}</dd>
            <dt className="text-muted-foreground">Confirmó</dt>
            <dd className={DATO}>{entrega.recibidoPor}</dd>
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            {anulada
              ? 'No corresponde: la asignación se anuló.'
              : sinVigentes
                ? SIN_VIGENTES
                : entrega
                  ? `Pendiente: ${entrega.recibidoPor} todavía no confirma que recibió las tarjetas.`
                  : 'Pendiente: se confirma después de la entrega.'}
          </p>
        )}
      </section>
    </div>
  );
}

/**
 * Detalle de una asignación (D.1 a D.4; RN-27 a RN-31): folio, estado, fecha y hora, centro de
 * responsabilidad, unidades, responsable, finalidad, la entrega y la recepción, y las tarjetas con su
 * beneficiario y su monto asignado. Se puede imprimir; se entrega, se confirma su recepción y se anula
 * con motivo (RN-08, RN-33), según el estado y el permiso. Quien tiene `documentos.descargar`
 * descarga el comprobante de asignación y el acta de entrega en PDF (D.5, O.4). Lo ve quien tiene
 * `asignaciones.ver` sobre la unidad de origen o la de destino.
 */
export default async function DetalleDeAsignacion({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoEnPagina('asignaciones.ver');
  const { id } = await params;
  const asignacion = await obtenerDetalleDeAsignacion(usuario, id);
  if (!asignacion) notFound();
  const ruta = `/asignaciones/${asignacion.id}`;
  // Las acciones obran sobre las tarjetas vigentes: una tarjeta anulada ya salió de la asignación.
  const resumen = {
    id: asignacion.id,
    folio: asignacion.folio,
    version: asignacion.version,
    tarjetas: asignacion.tarjetas.filter((tarjeta) => tarjeta.vigente).length,
  };

  return (
    <div className="space-y-6">
      <EncabezadoDeAsignacion
        asignacion={asignacion}
        actual={ruta}
        acciones={
          // La versión en la clave rehace los diálogos después de cada cambio, con la versión nueva.
          <>
            {asignacion.registrarEntrega && (
              <RegistrarEntrega
                key={`entrega-${asignacion.version}`}
                asignacion={resumen}
                opciones={asignacion.registrarEntrega}
              />
            )}
            {asignacion.confirmarRecepcion && (
              <ConfirmarRecepcion key={`recepcion-${asignacion.version}`} asignacion={resumen} />
            )}
            {asignacion.anular && (
              <AnularAsignacion
                key={`anular-${asignacion.version}`}
                asignacion={resumen}
                vencidas={asignacion.vencidas}
                entregada={asignacion.entrega !== null}
                motivos={asignacion.anular.motivos}
              />
            )}
          </>
        }
      />

      <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Fecha y hora</dt>
        <dd>{formatearFechaHora(asignacion.fecha)}</dd>
        <dt className="text-muted-foreground">Centro de responsabilidad</dt>
        <dd className={DATO}>{asignacion.centro}</dd>
        <dt className="text-muted-foreground">Unidad de origen</dt>
        <dd className={DATO}>{asignacion.unidadOrigen}</dd>
        <dt className="text-muted-foreground">Unidad de destino</dt>
        <dd className={DATO}>{asignacion.unidadDestino}</dd>
        <dt className="text-muted-foreground">Responsable</dt>
        <dd className={DATO}>
          {asignacion.responsable.nombre}
          {asignacion.responsable.cargo && (
            <span className="text-muted-foreground"> · {asignacion.responsable.cargo}</span>
          )}
        </dd>
        <dt className="text-muted-foreground">Finalidad</dt>
        <dd className={DATO}>{asignacion.finalidad}</dd>
        <dt className="text-muted-foreground">Detalle de la finalidad</dt>
        <dd className={`${DATO} whitespace-pre-line`}>{asignacion.finalidadDetalle ?? '—'}</dd>
        <dt className="text-muted-foreground">Registrada por</dt>
        <dd className={DATO}>{asignacion.registradoPor ?? 'Sistema'}</dd>
      </dl>

      <EntregaYRecepcion asignacion={asignacion} />

      {asignacion.documentos && <DocumentosDelRegistro documentos={asignacion.documentos} />}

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
            <dd className={DATO}>{asignacion.anulacion.motivo}</dd>
            <dt className="text-muted-foreground">Detalle</dt>
            <dd className={`${DATO} whitespace-pre-line`}>{asignacion.anulacion.detalle ?? '—'}</dd>
            <dt className="text-muted-foreground">Anulada por</dt>
            <dd className={DATO}>{asignacion.anulacion.por ?? 'Sistema'}</dd>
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
                    {!tarjeta.vigente && asignacion.estado.codigo !== 'ANULADA' && (
                      <span className="block text-xs font-normal text-muted-foreground">
                        Anulada: salió de la asignación
                      </span>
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
