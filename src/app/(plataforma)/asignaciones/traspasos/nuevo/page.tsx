import type { Metadata } from 'next';

import { FormularioDeTraspaso } from '@/components/asignaciones/formulario-de-traspaso';
import {
  CasillaDeTarjeta,
  SeleccionarPagina,
} from '@/components/asignaciones/seleccion-de-tarjetas';
import { SelectorDeOrigen } from '@/components/asignaciones/selector-de-origen';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { formatearFechaCalendario, formatearMonto } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_TARJETAS_PARA_TRASPASAR,
  opcionesParaTraspasar,
  tarjetasParaTraspasar,
  type TarjetaParaTraspasar,
} from '@/server/consultas/traspasos';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nuevo traspaso' };

const RUTA = '/asignaciones/traspasos/nuevo';

const SIN_DATO = <span className="text-muted-foreground">—</span>;

function columnas(origenId: string): ColumnaDeTabla<TarjetaParaTraspasar, 'identificador'>[] {
  return [
    {
      clave: 'identificador',
      titulo: 'Identificador',
      orden: 'identificador',
      celda: ({ id, identificador, montoInicial }) => (
        <CasillaDeTarjeta origenId={origenId} tarjeta={{ id, identificador, montoInicial }} />
      ),
    },
    {
      clave: 'monto',
      titulo: 'Monto asignado',
      alineacion: 'derecha',
      celda: (fila) => formatearMonto(fila.montoInicial),
    },
    {
      clave: 'vencimiento',
      titulo: 'Vencimiento',
      celda: (fila) =>
        fila.fechaVencimiento ? formatearFechaCalendario(fila.fechaVencimiento) : SIN_DATO,
    },
    {
      clave: 'lote',
      titulo: 'Lote de carga',
      celda: (fila) =>
        fila.lote ? (
          <span className="block max-w-56 min-w-32 break-words whitespace-normal">{fila.lote}</span>
        ) : (
          SIN_DATO
        ),
    },
  ];
}

/**
 * Nuevo traspaso de custodia (D.6, RN-26): la unidad de origen, sus tarjetas Disponibles, la unidad
 * de destino, quién entrega y quién recibe. La lista de tarjetas pagina en el servidor, y lo elegido
 * se conserva al cambiar de página (layout.tsx).
 */
export default async function NuevoTraspaso({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('asignaciones.traspasar');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_TARJETAS_PARA_TRASPASAR);
  const opciones = await opcionesParaTraspasar(usuario);
  const datos = await tarjetasParaTraspasar(usuario, parametros, opciones.personas);
  const filtrado = Boolean(parametros.busqueda) || Boolean(parametros.filtros.lote);

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <EnlaceDeRegreso href="/asignaciones/traspasos">
          Volver a Traspasos de custodia
        </EnlaceDeRegreso>
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Nuevo traspaso</h1>
          <p className="max-w-2xl text-muted-foreground">
            Mueve tarjetas disponibles de una unidad a otra. Las tarjetas siguen disponibles: cambia
            la unidad que las custodia, y queda el comprobante del traspaso.
          </p>
        </div>
      </div>

      {opciones.origenes.length === 0 ? (
        <EstadoVacio
          titulo="No hay tarjetas disponibles para traspasar"
          descripcion="Las unidades a su cargo no custodian tarjetas disponibles."
        />
      ) : (
        <>
          <section aria-labelledby="paso-origen" className="space-y-4">
            <h2 id="paso-origen" className="text-lg font-semibold">
              1. Unidad de origen
            </h2>
            <SelectorDeOrigen opciones={opciones.origenes} />
            {parametros.filtros.origen && !datos && (
              <p role="alert" className="text-sm text-destructive">
                No encontramos esa unidad entre las suyas. Elija una unidad de la lista.
              </p>
            )}
          </section>

          {datos && (
            <>
              <section aria-labelledby="paso-tarjetas" className="space-y-4">
                <div className="space-y-1">
                  <h2 id="paso-tarjetas" className="text-lg font-semibold">
                    2. Tarjetas
                  </h2>
                  <p className="max-w-2xl text-sm text-muted-foreground">
                    Marque las tarjetas disponibles que se traspasan. Lo marcado se conserva al
                    cambiar de página, de búsqueda o de lote.
                  </p>
                </div>
                <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                  <FiltrosDeListado
                    etiquetaDeBusqueda="Buscar por identificador"
                    filtros={[{ clave: 'lote', etiqueta: 'Lote de carga', opciones: datos.lotes }]}
                  />
                  <SeleccionarPagina
                    origenId={datos.origen.valor}
                    tarjetas={datos.filas.map(({ id, identificador, montoInicial }) => ({
                      id,
                      identificador,
                      montoInicial,
                    }))}
                  />
                </div>
                <TablaPaginada
                  titulo="Tarjetas disponibles"
                  ruta={RUTA}
                  columnas={columnas(datos.origen.valor)}
                  filas={datos.filas}
                  claveDeFila={(fila) => fila.id}
                  total={datos.total}
                  parametros={parametros}
                  busqueda={busqueda}
                  vacio={
                    filtrado
                      ? {
                          titulo: 'No hay tarjetas disponibles con estos filtros',
                          descripcion: 'Revise la búsqueda o quite el lote.',
                        }
                      : {
                          titulo: 'No hay tarjetas disponibles',
                          descripcion: 'La unidad de origen no custodia tarjetas disponibles.',
                        }
                  }
                />
              </section>

              <section aria-labelledby="paso-datos" className="space-y-4">
                <h2 id="paso-datos" className="text-lg font-semibold">
                  3. Datos del traspaso
                </h2>
                <FormularioDeTraspaso
                  origen={datos.origen}
                  destinos={opciones.destinos}
                  entregan={datos.entregan}
                  personas={opciones.personas}
                />
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
