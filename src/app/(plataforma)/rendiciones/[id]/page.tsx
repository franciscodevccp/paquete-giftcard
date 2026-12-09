import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import {
  AgregarGasto,
  AnularRendicion,
  EditarGasto,
  QuitarGasto,
} from '@/components/rendiciones/dialogos-de-rendicion';
import { EncabezadoDeRendicion } from '@/components/rendiciones/encabezado-de-rendicion';
import { Button } from '@/components/ui/button';
import { formatearFechaCalendario, formatearFechaHora, formatearMonto } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { cantidadDeGastos, cantidadDeRespaldos, TIPOS_DE_DOCUMENTO } from '@/lib/rendiciones';
import {
  LISTADO_DE_GASTOS,
  obtenerDetalleDeRendicion,
  type DetalleDeRendicion,
  type GastoDeLaRendicion,
  type OrdenDeGastos,
} from '@/server/consultas/rendiciones';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Rendición' };

/* Un dato largo sin espacios, como un nombre o un código, se parte antes de desbordar la página. */
const DATO = 'min-w-0 [overflow-wrap:anywhere]';

function columnasDeGastos(
  rendicion: DetalleDeRendicion,
): ColumnaDeTabla<GastoDeLaRendicion, OrdenDeGastos>[] {
  const columnas: ColumnaDeTabla<GastoDeLaRendicion, OrdenDeGastos>[] = [
    {
      clave: 'fecha',
      titulo: 'Fecha de utilización',
      orden: 'fecha',
      celda: (gasto) => formatearFechaCalendario(gasto.fechaUtilizacion),
    },
    {
      clave: 'descripcion',
      titulo: 'Descripción',
      celda: (gasto) => (
        <span className="block max-w-72 min-w-40 whitespace-pre-line [overflow-wrap:anywhere]">
          {/* La página del gasto muestra sus respaldos y, en borrador, los adjunta (E.4). */}
          <Link
            href={`/rendiciones/${rendicion.id}/gastos/${gasto.id}`}
            className="hover:underline"
          >
            {gasto.descripcion}
          </Link>
          {gasto.respaldos !== null && (
            <span className="mt-1 block text-xs text-muted-foreground">
              {cantidadDeRespaldos(gasto.respaldos)}
            </span>
          )}
          {gasto.anulacion && (
            <span className="mt-1 block text-xs text-muted-foreground">
              {gasto.anulacion.conLaRendicion
                ? 'Anulado con la rendición.'
                : `Quitado: ${gasto.anulacion.motivo}`}
            </span>
          )}
        </span>
      ),
    },
    {
      clave: 'categoria',
      titulo: 'Categoría',
      celda: (gasto) => (
        <span className="block max-w-40 min-w-24 whitespace-normal">{gasto.categoria.nombre}</span>
      ),
    },
    {
      clave: 'documento',
      titulo: 'Documento',
      celda: (gasto) => (
        <span className="block max-w-40 min-w-24 whitespace-normal [overflow-wrap:anywhere]">
          {TIPOS_DE_DOCUMENTO[gasto.tipoDocumento]}
          {gasto.numeroDocumento && ` N.º ${gasto.numeroDocumento}`}
        </span>
      ),
    },
    {
      clave: 'monto',
      titulo: 'Monto',
      orden: 'monto',
      alineacion: 'derecha',
      celda: (gasto) => formatearMonto(gasto.monto),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (gasto) => (
        <EtiquetaEstado etiqueta={gasto.estado.etiqueta} tono={gasto.estado.tono} />
      ),
    },
  ];
  const limites = rendicion.limitesDeLaFecha;
  if (!rendicion.puedeRegistrarGastos || !limites) return columnas;
  return [
    ...columnas,
    {
      clave: 'acciones',
      titulo: 'Acciones',
      celda: (gasto) =>
        gasto.registrado ? (
          // La versión en la clave rehace los diálogos después de cada cambio, con la versión nueva.
          <span className="flex flex-wrap gap-2">
            <EditarGasto
              key={`editar-${gasto.version}`}
              gasto={{
                id: gasto.id,
                version: gasto.version,
                fechaUtilizacion: gasto.fechaUtilizacion,
                descripcion: gasto.descripcion,
                categoria: gasto.categoria,
                monto: gasto.monto,
                tipoDocumento: gasto.tipoDocumento,
                numeroDocumento: gasto.numeroDocumento,
              }}
              categorias={rendicion.categorias}
              limites={limites}
            />
            <QuitarGasto
              key={`quitar-${gasto.version}`}
              gasto={{
                id: gasto.id,
                version: gasto.version,
                monto: gasto.monto,
                fechaUtilizacion: gasto.fechaUtilizacion,
              }}
              folio={rendicion.folio}
            />
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/rendiciones/${rendicion.id}/gastos/${gasto.id}`}
                aria-label={`Respaldos del gasto ${gasto.descripcion}`}
              >
                Respaldos
              </Link>
            </Button>
          </span>
        ) : null,
    },
  ];
}

/**
 * Detalle de una rendición (E.1 a E.3; RN-35, RN-36, RN-40): la tarjeta, su asignación, el
 * responsable, el monto de la tarjeta y el total de los gastos, y sus gastos con fecha de utilización,
 * descripción, categoría, documento, monto y estado. En borrador, quien rinde agrega, edita y quita
 * gastos, y quien tiene `rendiciones.anular` anula la rendición con motivo. Lo ve quien tiene
 * `rendiciones.ver` sobre la unidad de la rendición.
 */
export default async function DetalleDeLaRendicion({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('rendiciones.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_GASTOS);
  const rendicion = await obtenerDetalleDeRendicion(usuario, id, parametros);
  if (!rendicion) notFound();
  const ruta = `/rendiciones/${rendicion.id}`;
  const limites = rendicion.limitesDeLaFecha;

  return (
    <div className="space-y-6">
      <EncabezadoDeRendicion
        rendicion={rendicion}
        actual={ruta}
        conDocumentos={tienePermiso(usuario, 'documentos.ver')}
        acciones={
          // La versión en la clave rehace los diálogos después de cada cambio, con la versión nueva.
          (rendicion.puedeRegistrarGastos || rendicion.puedeAnular) && (
            <>
              {rendicion.puedeRegistrarGastos && limites && (
                <AgregarGasto
                  key={`agregar-${rendicion.version}`}
                  rendicion={{ id: rendicion.id, folio: rendicion.folio }}
                  categorias={rendicion.categorias}
                  limites={limites}
                />
              )}
              {rendicion.puedeAnular && (
                <AnularRendicion
                  key={`anular-${rendicion.version}`}
                  rendicion={{
                    id: rendicion.id,
                    folio: rendicion.folio,
                    version: rendicion.version,
                    gastos: rendicion.cantidadDeGastos,
                  }}
                />
              )}
            </>
          )
        }
      />

      <section aria-label="Resumen de la rendición" className="grid max-w-3xl gap-3 sm:grid-cols-2">
        <div className="rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">Monto de la tarjeta</p>
          <p className="text-2xl font-semibold tabular-nums">
            {formatearMonto(rendicion.tarjeta.montoInicial)}
          </p>
        </div>
        <div className="rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">Total de gastos</p>
          <p className="text-2xl font-semibold tabular-nums">
            {formatearMonto(rendicion.totalDeGastos)}
          </p>
          <p className="text-sm text-muted-foreground">
            {cantidadDeGastos(rendicion.cantidadDeGastos)}
          </p>
        </div>
      </section>

      <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Tarjeta</dt>
        <dd className={DATO}>
          {rendicion.enlaces.tarjeta ? (
            <Link href={`/tarjetas/${rendicion.tarjeta.id}`} className="hover:underline">
              {rendicion.tarjeta.identificador}
            </Link>
          ) : (
            rendicion.tarjeta.identificador
          )}
        </dd>
        <dt className="text-muted-foreground">Asignación</dt>
        <dd className={DATO}>
          {rendicion.enlaces.asignacion ? (
            <Link href={`/asignaciones/${rendicion.asignacion.id}`} className="hover:underline">
              {rendicion.asignacion.folio}
            </Link>
          ) : (
            rendicion.asignacion.folio
          )}
        </dd>
        <dt className="text-muted-foreground">Responsable</dt>
        <dd className={DATO}>{rendicion.responsable}</dd>
        <dt className="text-muted-foreground">Unidad</dt>
        <dd className={DATO}>{rendicion.unidad}</dd>
        <dt className="text-muted-foreground">Creada el</dt>
        <dd>{formatearFechaHora(rendicion.creadoEn)}</dd>
      </dl>

      {rendicion.anulacion && (
        <section
          aria-labelledby="anulacion"
          className="max-w-3xl space-y-2 rounded-lg border border-dashed p-4"
        >
          <h2 id="anulacion" className="font-semibold">
            Anulación
          </h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">Fecha y hora</dt>
            <dd>{formatearFechaHora(rendicion.anulacion.fecha)}</dd>
            <dt className="text-muted-foreground">Motivo</dt>
            <dd className={`${DATO} whitespace-pre-line`}>{rendicion.anulacion.motivo}</dd>
            <dt className="text-muted-foreground">Anulada por</dt>
            <dd className={DATO}>{rendicion.anulacion.por || 'Sistema'}</dd>
          </dl>
        </section>
      )}

      <section aria-labelledby="gastos-de-la-rendicion" className="space-y-3">
        <h2 id="gastos-de-la-rendicion" className="text-lg font-semibold">
          Gastos
        </h2>
        <TablaPaginada
          titulo="Gastos de la rendición"
          ruta={ruta}
          columnas={columnasDeGastos(rendicion)}
          filas={rendicion.gastos.filas}
          claveDeFila={(gasto) => gasto.id}
          total={rendicion.gastos.total}
          parametros={parametros}
          busqueda={busqueda}
          pie={{
            // Un gasto quitado (RN-40) sigue en la lista, anulado, y no suma.
            titulo:
              rendicion.gastos.total > rendicion.cantidadDeGastos
                ? 'Total, sin los gastos quitados'
                : 'Total',
            celdas: { monto: formatearMonto(rendicion.totalDeGastos) },
          }}
          vacio={{
            titulo: 'La rendición no tiene gastos',
            descripcion: rendicion.puedeRegistrarGastos
              ? 'Registre cada compra hecha con la tarjeta con «Agregar gasto».'
              : 'Quien rinde la tarjeta todavía no registra gastos.',
          }}
        />
      </section>
    </div>
  );
}
