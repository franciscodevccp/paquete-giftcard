import type { Metadata } from 'next';
import Link from 'next/link';

import { NavegacionDeAsignaciones } from '@/components/asignaciones/navegacion-de-asignaciones';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import {
  formatearEntero,
  formatearFechaCalendario,
  formatearFechaHora,
  formatearMonto,
} from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_ASIGNACIONES,
  listarAsignaciones,
  OPCIONES_DE_RESPONSABLE,
  opcionesDelListadoDeAsignaciones,
  type FilaDeAsignacion,
  type OrdenDeAsignaciones,
} from '@/server/consultas/asignaciones';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Asignaciones' };

const RUTA = '/asignaciones';

const COLUMNAS: ColumnaDeTabla<FilaDeAsignacion, OrdenDeAsignaciones>[] = [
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
    titulo: 'Fecha de asignación',
    orden: 'fecha',
    celda: (fila) => formatearFechaHora(fila.fecha),
  },
  {
    clave: 'centro',
    titulo: 'Centro de responsabilidad',
    celda: (fila) => (
      <span className="block max-w-56 min-w-36 whitespace-normal">{fila.centro}</span>
    ),
  },
  {
    clave: 'responsable',
    titulo: 'Responsable',
    celda: (fila) => (
      <span className="block max-w-48 min-w-32 whitespace-normal">{fila.responsable}</span>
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
    clave: 'monto',
    titulo: 'Monto asignado',
    alineacion: 'derecha',
    celda: (fila) => formatearMonto(fila.montoTotal),
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (fila) => <EtiquetaEstado etiqueta={fila.estado.etiqueta} tono={fila.estado.tono} />,
  },
  {
    clave: 'fechaEntrega',
    titulo: 'Fecha de entrega',
    celda: (fila) =>
      fila.fechaEntrega ? (
        formatearFechaCalendario(fila.fechaEntrega)
      ) : (
        <span className="text-muted-foreground">Sin entregar</span>
      ),
  },
];

/**
 * Asignaciones (D.1 a D.4): las que salen de las unidades a su cargo o llegan a ellas, con su fecha
 * de entrega, búsqueda por folio, filtros en la URL, orden y paginación en el servidor. El filtro
 * «Responsable: A mi cargo» deja las del usuario, que confirma en ellas la recepción (T3.3).
 */
export default async function Asignaciones({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('asignaciones.ver');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_ASIGNACIONES);
  const [{ filas, total }, opciones] = await Promise.all([
    listarAsignaciones(usuario, parametros),
    opcionesDelListadoDeAsignaciones(usuario),
  ]);
  const puedeAsignar = tienePermiso(usuario, 'asignaciones.crear');
  const filtrado = Boolean(parametros.busqueda) || Object.keys(parametros.filtros).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Asignaciones</h1>
          <p className="max-w-2xl text-muted-foreground">
            Las tarjetas asignadas a cada centro de responsabilidad, con su responsable y su
            finalidad. Abra una asignación para ver su detalle.
          </p>
        </div>
        {puedeAsignar && (
          <Button asChild>
            <Link href={`${RUTA}/nueva`}>Nueva asignación</Link>
          </Button>
        )}
      </div>

      <NavegacionDeAsignaciones actual={RUTA} />

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por folio"
        filtros={[
          { clave: 'estado', etiqueta: 'Estado', opciones: opciones.estados },
          { clave: 'unidad', etiqueta: 'Unidad de origen o destino', opciones: opciones.unidades },
          { clave: 'responsable', etiqueta: 'Responsable', opciones: OPCIONES_DE_RESPONSABLE },
          { clave: 'desde', etiqueta: 'Desde', tipo: 'dia' },
          { clave: 'hasta', etiqueta: 'Hasta', tipo: 'dia' },
        ]}
      />

      <TablaPaginada
        titulo="Asignaciones"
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
                titulo: 'No hay asignaciones con estos filtros',
                descripcion: 'Revise la búsqueda o quite algún filtro.',
              }
            : {
                titulo: 'No hay asignaciones',
                descripcion: puedeAsignar
                  ? 'Las unidades a su cargo todavía no asignan tarjetas. Registre una con «Nueva asignación».'
                  : 'Las unidades a su cargo todavía no asignan tarjetas.',
              }
        }
      />
    </div>
  );
}
