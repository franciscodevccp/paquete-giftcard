import type { Metadata } from 'next';
import Link from 'next/link';

import { NavegacionDeAsignaciones } from '@/components/asignaciones/navegacion-de-asignaciones';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { formatearEntero, formatearFechaHora } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_TRASPASOS,
  listarTraspasos,
  opcionesDelListadoDeTraspasos,
  type FilaDeTraspaso,
  type OrdenDeTraspasos,
} from '@/server/consultas/traspasos';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Traspasos de custodia' };

const RUTA = '/asignaciones/traspasos';

const COLUMNAS: ColumnaDeTabla<FilaDeTraspaso, OrdenDeTraspasos>[] = [
  {
    clave: 'folio',
    titulo: 'Folio',
    celda: (fila) => (
      <Link href={`${RUTA}/${fila.id}`} className="whitespace-nowrap hover:underline">
        {fila.folio}
      </Link>
    ),
  },
  {
    clave: 'fecha',
    titulo: 'Fecha',
    orden: 'fecha',
    celda: (fila) => formatearFechaHora(fila.fecha),
  },
  {
    clave: 'origen',
    titulo: 'Unidad de origen',
    celda: (fila) => (
      <span className="block max-w-56 min-w-36 whitespace-normal">{fila.unidadOrigen}</span>
    ),
  },
  {
    clave: 'destino',
    titulo: 'Unidad de destino',
    celda: (fila) => (
      <span className="block max-w-56 min-w-36 whitespace-normal">{fila.unidadDestino}</span>
    ),
  },
  {
    clave: 'entrega',
    titulo: 'Entrega',
    celda: (fila) => (
      <span className="block max-w-48 min-w-32 whitespace-normal">{fila.entrega}</span>
    ),
  },
  {
    clave: 'recibe',
    titulo: 'Recibe',
    celda: (fila) => (
      <span className="block max-w-48 min-w-32 whitespace-normal">{fila.recibe}</span>
    ),
  },
  {
    clave: 'tarjetas',
    titulo: 'Tarjetas',
    orden: 'tarjetas',
    alineacion: 'derecha',
    celda: (fila) => formatearEntero(fila.tarjetas),
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (fila) => <EtiquetaEstado etiqueta={fila.estado.etiqueta} tono={fila.estado.tono} />,
  },
];

/**
 * Traspasos de custodia (D.6): los que salen de las unidades a su cargo o llegan a ellas, con
 * búsqueda por folio, filtros en la URL, orden y paginación en el servidor.
 */
export default async function TraspasosDeCustodia({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('asignaciones.ver');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_TRASPASOS);
  const [{ filas, total }, opciones] = await Promise.all([
    listarTraspasos(usuario, parametros),
    opcionesDelListadoDeTraspasos(usuario),
  ]);
  const puedeTraspasar = tienePermiso(usuario, 'asignaciones.traspasar');
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Traspasos de custodia</h1>
          <p className="max-w-2xl text-muted-foreground">
            Los traspasos de tarjetas disponibles entre unidades, con quién entrega y quién recibe.
            Abra un traspaso para ver su comprobante.
          </p>
        </div>
        {puedeTraspasar && (
          <Button asChild>
            <Link href={`${RUTA}/nuevo`}>Nuevo traspaso</Link>
          </Button>
        )}
      </div>

      <NavegacionDeAsignaciones actual={RUTA} />

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por folio"
        filtros={[
          { clave: 'unidad', etiqueta: 'Unidad de origen o destino', opciones: opciones.unidades },
          { clave: 'desde', etiqueta: 'Desde', tipo: 'dia' },
          { clave: 'hasta', etiqueta: 'Hasta', tipo: 'dia' },
        ]}
      />

      <TablaPaginada
        titulo="Traspasos de custodia"
        ruta={RUTA}
        columnas={COLUMNAS}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={
          filtrado
            ? {
                titulo: 'No hay traspasos con estos filtros',
                descripcion: 'Revise la búsqueda o quite algún filtro.',
              }
            : {
                titulo: 'No hay traspasos de custodia',
                descripcion: puedeTraspasar
                  ? 'Las unidades a su cargo todavía no traspasan tarjetas. Registre uno con «Nuevo traspaso».'
                  : 'Las unidades a su cargo todavía no traspasan tarjetas.',
              }
        }
      />
    </div>
  );
}
