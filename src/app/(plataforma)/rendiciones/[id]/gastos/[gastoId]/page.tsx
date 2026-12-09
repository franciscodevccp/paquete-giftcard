import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { CargaDeRespaldos } from '@/components/rendiciones/carga-de-respaldos';
import { CodigoQr } from '@/components/rendiciones/codigo-qr';
import { TablaDeRespaldos } from '@/components/rendiciones/tabla-de-respaldos';
import { formatearFechaCalendario, formatearMonto } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { TIPOS_DE_DOCUMENTO } from '@/lib/rendiciones';
import { LISTADO_DE_RESPALDOS, obtenerRespaldosDelGasto } from '@/server/consultas/respaldos';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Respaldos del gasto' };

/* Un dato largo sin espacios, como un número de documento, se parte antes de desbordar la página. */
const DATO = 'min-w-0 [overflow-wrap:anywhere]';

/**
 * Respaldos de un gasto (E.4, E.5, E.6, O.5): los datos del gasto y sus respaldos con vista previa.
 * Mientras la rendición está en borrador, quien rinde adjunta fotos o PDF: «Tomar foto» en el
 * teléfono, «Adjuntar archivo» y, en un computador, «Continuar en el teléfono», cuyo código QR abre
 * esta misma pantalla. Se llega desde la lista de gastos de la rendición, y al agregar un gasto.
 */
export default async function RespaldosDelGasto({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; gastoId: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('rendiciones.ver');
  const { id, gastoId } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_RESPALDOS);
  const datos = await obtenerRespaldosDelGasto(usuario, id, gastoId, parametros);
  if (!datos) notFound();
  const { rendicion, gasto, respaldos, carga } = datos;
  const ruta = `/rendiciones/${rendicion.id}/gastos/${gasto.id}`;

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href={`/rendiciones/${rendicion.id}`}>
        {`Volver a la rendición ${rendicion.folio}`}
      </EnlaceDeRegreso>
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Rendición {rendicion.folio}</p>
        <h1 className="text-2xl font-semibold">Respaldos del gasto</h1>
        <EtiquetaEstado etiqueta={gasto.estado.etiqueta} tono={gasto.estado.tono} />
      </div>

      <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Fecha de utilización</dt>
        <dd>{formatearFechaCalendario(gasto.fechaUtilizacion)}</dd>
        <dt className="text-muted-foreground">Descripción</dt>
        <dd className={`${DATO} whitespace-pre-line`}>{gasto.descripcion}</dd>
        <dt className="text-muted-foreground">Categoría</dt>
        <dd className={DATO}>{gasto.categoria}</dd>
        <dt className="text-muted-foreground">Documento</dt>
        <dd className={DATO}>
          {TIPOS_DE_DOCUMENTO[gasto.tipoDocumento]}
          {gasto.numeroDocumento && ` N.º ${gasto.numeroDocumento}`}
        </dd>
        <dt className="text-muted-foreground">Monto</dt>
        <dd className="tabular-nums">{formatearMonto(gasto.monto)}</dd>
      </dl>

      {carga && (
        <section aria-labelledby="adjuntar-respaldos" className="max-w-3xl space-y-3">
          <h2 id="adjuntar-respaldos" className="text-lg font-semibold">
            Adjuntar respaldos
          </h2>
          <CargaDeRespaldos
            carga={carga}
            codigoQr={
              <CodigoQr
                texto={carga.direccionEnElTelefono}
                etiqueta="Código QR para abrir este gasto en el teléfono"
              />
            }
          />
        </section>
      )}

      {respaldos && (
        <section aria-labelledby="respaldos-del-gasto" className="space-y-3">
          <h2 id="respaldos-del-gasto" className="text-lg font-semibold">
            Respaldos
          </h2>
          <TablaDeRespaldos
            rendicionId={rendicion.id}
            ruta={ruta}
            respaldos={respaldos}
            parametros={parametros}
            busqueda={busqueda}
            vacio={{
              titulo: 'El gasto no tiene respaldos',
              descripcion: carga
                ? 'Adjunte la boleta, la factura o el comprobante del gasto.'
                : 'Quien rinde todavía no adjunta respaldos a este gasto.',
            }}
          />
        </section>
      )}
    </div>
  );
}
