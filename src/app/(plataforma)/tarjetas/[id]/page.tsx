import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

import { EncabezadoDeTarjeta } from '@/components/tarjetas/encabezado-de-tarjeta';
import { formatearFechaCalendario, formatearFechaHora, formatearMonto } from '@/lib/formato';
import {
  obtenerFichaDeTarjeta,
  obtenerResumenDeTarjeta,
  type AsignacionVigente as DatosDeLaAsignacion,
} from '@/server/consultas/tarjetas';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Ficha de la tarjeta' };

/** Un grupo de datos de la ficha, con su título. */
function Grupo({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-lg font-semibold">
        {titulo}
      </h2>
      <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[14rem_1fr]">
        {children}
      </dl>
    </section>
  );
}

function Dato({ termino, children }: { termino: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{termino}</dt>
      {/* Un dato largo sin espacios se parte antes de desbordar la página a 360 píxeles. */}
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </>
  );
}

/**
 * La asignación vigente (D.1 a D.4): folio, centro, responsable, finalidad, beneficiario y fecha, y
 * desde la entrega (T3.3), quién entregó y quién recibió, la fecha de entrega, el plazo de rendición
 * y la recepción.
 */
function AsignacionVigente({ asignacion }: { asignacion: DatosDeLaAsignacion | null }) {
  if (!asignacion) {
    return (
      <section aria-labelledby="asignacion" className="space-y-3">
        <h2 id="asignacion" className="text-lg font-semibold">
          Asignación vigente
        </h2>
        <p className="text-sm text-muted-foreground">La tarjeta no tiene una asignación vigente.</p>
      </section>
    );
  }
  return (
    <Grupo id="asignacion" titulo="Asignación vigente">
      <Dato termino="Folio">
        {asignacion.enlazar ? (
          <Link
            href={`/asignaciones/${asignacion.id}`}
            className="inline-flex min-h-11 items-center font-medium underline md:min-h-0"
          >
            {asignacion.folio}
          </Link>
        ) : (
          asignacion.folio
        )}
      </Dato>
      <Dato termino="Fecha de asignación">{formatearFechaHora(asignacion.fecha)}</Dato>
      <Dato termino="Centro de responsabilidad">{asignacion.centro}</Dato>
      <Dato termino="Responsable">{asignacion.responsable}</Dato>
      <Dato termino="Finalidad">
        {asignacion.finalidad}
        {asignacion.finalidadDetalle && (
          <span className="block text-muted-foreground">{asignacion.finalidadDetalle}</span>
        )}
      </Dato>
      <Dato termino="Beneficiario">{asignacion.beneficiario ?? 'No corresponde'}</Dato>
      {asignacion.entrega ? (
        <>
          <Dato termino="Fecha de entrega">
            {formatearFechaCalendario(asignacion.entrega.fecha)}
          </Dato>
          <Dato termino="Entregó">{asignacion.entrega.entregadoPor}</Dato>
          <Dato termino="Recibió">{asignacion.entrega.recibidoPor}</Dato>
          <Dato termino="Plazo de rendición">
            Hasta el {formatearFechaCalendario(asignacion.entrega.fechaLimiteRendicion)}
          </Dato>
          <Dato termino="Recepción">
            {asignacion.entrega.recepcionConfirmada
              ? `Confirmada el ${formatearFechaHora(asignacion.entrega.recepcionConfirmada)}`
              : 'Pendiente de confirmar'}
          </Dato>
        </>
      ) : (
        <Dato termino="Entrega">Pendiente: la tarjeta todavía no se entrega al responsable.</Dato>
      )}
    </Grupo>
  );
}

/**
 * «Resumen» de la ficha de la tarjeta (C.1, C.3 a C.6, C.8, D.1): los datos de la adquisición, el
 * monto y el saldo, la custodia, la asignación vigente y el registro. Lo ve quien tiene
 * `tarjetas.ver` sobre la unidad que la custodia; fuera del alcance, la tarjeta no existe.
 */
export default async function ResumenDeLaTarjeta({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirPermisoEnPagina('tarjetas.ver');
  const { id } = await params;
  const [ficha, resumen] = await Promise.all([
    obtenerFichaDeTarjeta(usuario, id),
    obtenerResumenDeTarjeta(usuario, id),
  ]);
  if (!ficha || !resumen) notFound();

  return (
    <div className="space-y-8">
      <EncabezadoDeTarjeta ficha={ficha} actual={`/tarjetas/${ficha.id}`} />

      <Grupo id="adquisicion" titulo="Adquisición">
        <Dato termino="Proveedor">{resumen.proveedor}</Dato>
        <Dato termino="Origen de la adquisición">{resumen.origen}</Dato>
        <Dato termino="Fecha de adquisición">
          {formatearFechaCalendario(resumen.fechaAdquisicion)}
        </Dato>
        <Dato termino="Fecha de vencimiento">
          {resumen.fechaVencimiento ? formatearFechaCalendario(resumen.fechaVencimiento) : '—'}
        </Dato>
        <Dato termino="Imputación presupuestaria">{resumen.imputacion}</Dato>
        <Dato termino="Cuenta contable">{resumen.cuentaContable}</Dato>
      </Grupo>

      <Grupo id="monto-y-saldo" titulo="Monto y saldo">
        <Dato termino="Monto asignado">{formatearMonto(resumen.montoInicial)}</Dato>
        <Dato termino="Total de gastos">{formatearMonto(resumen.totalGastado)}</Dato>
        <Dato termino="Saldo disponible">
          {formatearMonto(resumen.saldoDisponible)}
          <span className="block text-xs text-muted-foreground">
            El monto asignado menos lo transferido, lo gastado y lo reintegrado.
          </span>
        </Dato>
      </Grupo>

      <Grupo id="custodia" titulo="Custodia">
        <Dato termino="Unidad que custodia">{resumen.unidad}</Dato>
        <Dato termino="Región">{resumen.region ?? '—'}</Dato>
      </Grupo>

      <AsignacionVigente asignacion={resumen.asignacionVigente} />

      <Grupo id="registro" titulo="Registro">
        <Dato termino="Registrada el">{formatearFechaHora(resumen.registradaEn)}</Dato>
        <Dato termino="Registrada por">{resumen.registradaPor ?? 'Sistema'}</Dato>
        <Dato termino="Forma de registro">
          {resumen.lote ? (
            <>
              Carga masiva, archivo «{resumen.lote.archivo}» del{' '}
              {formatearFechaHora(resumen.lote.fecha)}.{' '}
              <Link
                href={`/tarjetas?lote=${resumen.lote.id}`}
                className="inline-flex min-h-11 items-center font-medium underline md:min-h-0"
              >
                Ver las tarjetas del lote
              </Link>
            </>
          ) : (
            'Registro individual'
          )}
        </Dato>
      </Grupo>
    </div>
  );
}
