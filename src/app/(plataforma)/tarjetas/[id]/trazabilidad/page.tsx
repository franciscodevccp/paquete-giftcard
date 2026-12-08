import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import {
  ContadorDeResultados,
  enlaceDePaginaDe,
  PaginadorDeListado,
} from '@/components/comunes/tabla-paginada';
import { EncabezadoDeTarjeta } from '@/components/tarjetas/encabezado-de-tarjeta';
import { formatearFechaHora } from '@/lib/formato';
import {
  calcularPaginacion,
  leerParametrosDeListado,
  type ParametrosDeBusqueda,
} from '@/lib/listados';
import {
  LISTADO_DE_MOVIMIENTOS,
  lineaDeTrazabilidad,
  obtenerFichaDeTarjeta,
} from '@/server/consultas/tarjetas';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Trazabilidad de la tarjeta' };

/**
 * «Trazabilidad» de la ficha de la tarjeta (A.2): el ciclo de vida completo en una sola línea de
 * tiempo, de la adquisición al cierre, cada paso con su usuario, fecha y hora. Lo ve quien tiene
 * `tarjetas.ver` sobre la unidad que custodia la tarjeta.
 */
export default async function TrazabilidadDeLaTarjeta({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('tarjetas.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_MOVIMIENTOS);
  const [ficha, linea] = await Promise.all([
    obtenerFichaDeTarjeta(usuario, id),
    lineaDeTrazabilidad(usuario, id, parametros),
  ]);
  if (!ficha || !linea) notFound();
  const ruta = `/tarjetas/${ficha.id}/trazabilidad`;
  const paginacion = calcularPaginacion(linea.total, parametros.pagina, parametros.tamano);

  return (
    <div className="space-y-6">
      <EncabezadoDeTarjeta ficha={ficha} actual={ruta} />
      <p className="max-w-3xl text-muted-foreground">
        La vida de la tarjeta en una sola línea de tiempo, del paso más antiguo al más reciente:
        adquisición, custodia, asignación, entrega, gastos, rendición, revisión, movimientos de
        saldo y cierre. Cada paso con su usuario, su fecha y su hora.
      </p>
      {linea.total === 0 ? (
        <EstadoVacio titulo="Sin pasos" descripcion="Esta tarjeta todavía no tiene movimientos." />
      ) : (
        <div className="space-y-4">
          <ContadorDeResultados paginacion={paginacion} />
          <ol
            aria-label={`Línea de tiempo de la tarjeta ${ficha.identificador}`}
            className="ml-2 space-y-6 border-l pl-6"
          >
            {linea.pasos.map((paso) => (
              <li key={paso.id} className="relative space-y-1">
                <span
                  aria-hidden
                  className="absolute top-1.5 -left-[31px] size-3 rounded-full border-2 border-primary bg-background"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {paso.etapa}
                  </span>
                  {paso.estado && (
                    <EtiquetaEstado etiqueta={paso.estado.etiqueta} tono={paso.estado.tono} />
                  )}
                </div>
                <h2 className="font-medium">{paso.titulo}</h2>
                <p className="text-sm text-muted-foreground">
                  <time dateTime={paso.fecha.toISOString()}>{formatearFechaHora(paso.fecha)}</time>{' '}
                  · {paso.usuario ?? 'Sistema'}
                </p>
                {paso.descripcion.length > 0 && (
                  <ul className="space-y-0.5 text-sm">
                    {paso.descripcion.map((frase) => (
                      <li key={frase}>{frase}</li>
                    ))}
                  </ul>
                )}
                {paso.motivo && (
                  <p className="text-sm">
                    <span className="text-muted-foreground">Motivo:</span> {paso.motivo}
                  </p>
                )}
              </li>
            ))}
          </ol>
          <PaginadorDeListado
            paginacion={paginacion}
            enlaceDePagina={enlaceDePaginaDe(ruta, busqueda)}
          />
        </div>
      )}
    </div>
  );
}
