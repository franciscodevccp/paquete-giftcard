import type { Metadata } from 'next';
import Link from 'next/link';

import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { formatearFechaHora, formatearMonto } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_RENDICIONES,
  listarRendiciones,
  OPCIONES_DE_RESPONSABLE,
  opcionesDelListadoDeRendiciones,
  type FilaDeRendicion,
  type OrdenDeRendiciones,
} from '@/server/consultas/rendiciones';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Rendición de gastos' };

const RUTA = '/rendiciones';

const COLUMNAS: ColumnaDeTabla<FilaDeRendicion, OrdenDeRendiciones>[] = [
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
    clave: 'tarjeta',
    titulo: 'Tarjeta',
    celda: (fila) => <span className="block max-w-48 min-w-32 break-all">{fila.tarjeta}</span>,
  },
  {
    clave: 'responsable',
    titulo: 'Responsable',
    celda: (fila) => (
      <span className="block max-w-48 min-w-32 whitespace-normal">{fila.responsable}</span>
    ),
  },
  {
    clave: 'unidad',
    titulo: 'Unidad',
    celda: (fila) => (
      <span className="block max-w-56 min-w-36 whitespace-normal">{fila.unidad}</span>
    ),
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (fila) => <EtiquetaEstado etiqueta={fila.estado.etiqueta} tono={fila.estado.tono} />,
  },
  {
    clave: 'totalDeclarado',
    titulo: 'Total declarado',
    alineacion: 'derecha',
    celda: (fila) => formatearMonto(fila.totalDeclarado),
  },
  {
    clave: 'enviadaEn',
    titulo: 'Fecha de envío',
    orden: 'envio',
    celda: (fila) => (fila.enviadaEn ? formatearFechaHora(fila.enviadaEn) : 'Sin enviar'),
  },
  {
    clave: 'nivelActual',
    titulo: 'Nivel actual',
    celda: (fila) => (
      <span className="block max-w-48 min-w-28 whitespace-normal">
        {fila.nivelActual ?? 'Sin enviar'}
      </span>
    ),
  },
];

/**
 * Rendición de gastos (E.1 a E.3, E.9): las rendiciones de las unidades a su cargo, con su tarjeta,
 * su responsable, su estado, el total declarado (en borrador, la suma de sus gastos vigentes), la
 * fecha de envío y el nivel actual. Búsqueda por folio o tarjeta, filtros en la URL, orden por
 * creación o por envío y paginación en el servidor. El filtro «Responsable: A mi cargo» deja las
 * del usuario.
 */
export default async function Rendiciones({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('rendiciones.ver');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_RENDICIONES);
  const [{ filas, total }, opciones] = await Promise.all([
    listarRendiciones(usuario, parametros),
    opcionesDelListadoDeRendiciones(usuario),
  ]);
  const puedeCrear = tienePermiso(usuario, 'rendiciones.crear');
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Rendición de gastos</h1>
          <p className="max-w-2xl text-muted-foreground">
            Los gastos hechos con cada tarjeta entregada, agrupados en su rendición. Abra una
            rendición para ver sus gastos.
          </p>
        </div>
        {puedeCrear && (
          <Button asChild>
            <Link href={`${RUTA}/nueva`}>Nueva rendición</Link>
          </Button>
        )}
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por folio o tarjeta"
        filtros={[
          { clave: 'estado', etiqueta: 'Estado', opciones: opciones.estados },
          { clave: 'responsable', etiqueta: 'Responsable', opciones: OPCIONES_DE_RESPONSABLE },
        ]}
      />

      <TablaPaginada
        titulo="Rendiciones"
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
                titulo: 'No hay rendiciones con estos filtros',
                descripcion: 'Revise la búsqueda o quite algún filtro.',
              }
            : {
                titulo: 'No hay rendiciones',
                descripcion: puedeCrear
                  ? 'Todavía no hay rendiciones en las unidades a su cargo. Rinda una tarjeta entregada con «Nueva rendición».'
                  : 'Todavía no hay rendiciones en las unidades a su cargo.',
              }
        }
      />
    </div>
  );
}
