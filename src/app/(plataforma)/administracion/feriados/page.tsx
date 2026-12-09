import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { formatearFechaCalendario } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  aniosDeLosFeriados,
  LISTADO_DE_FERIADOS,
  listarFeriados,
  type FilaDeFeriado,
  type OrdenDeFeriados,
} from '@/server/consultas/niveles-de-servicio';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Feriados' };

const RUTA = '/administracion/feriados';

/** El día de la semana de una fecha guardada como medianoche UTC: «viernes». */
const diaDeLaSemana = new Intl.DateTimeFormat('es-CL', { weekday: 'long', timeZone: 'UTC' });

const COLUMNAS: ColumnaDeTabla<FilaDeFeriado, OrdenDeFeriados>[] = [
  {
    clave: 'fecha',
    titulo: 'Fecha',
    orden: 'fecha',
    celda: (fila) => (
      <Link href={`${RUTA}/${fila.id}`} className="whitespace-nowrap hover:underline">
        {formatearFechaCalendario(fila.fecha)}
      </Link>
    ),
  },
  {
    clave: 'dia',
    titulo: 'Día',
    celda: (fila) => diaDeLaSemana.format(fila.fecha),
  },
  {
    clave: 'nombre',
    titulo: 'Nombre',
    orden: 'nombre',
    celda: (fila) => (
      <span className="block max-w-96 min-w-48 whitespace-normal">{fila.nombre}</span>
    ),
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    celda: (fila) =>
      fila.activo ? (
        <EtiquetaEstado etiqueta="Activo" tono="exito" />
      ) : (
        <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
      ),
  },
];

/**
 * Feriados (K.8; RN-117; supuesto S-08): los días que no cuentan en los plazos de soporte. La
 * plataforma trae los feriados nacionales iniciales, y el administrador agrega otros, cambia su
 * nombre, los desactiva y los reactiva.
 */
export default async function Feriados({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.parametros');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_FERIADOS);
  const [{ filas, total }, anios] = await Promise.all([
    listarFeriados(usuario, parametros),
    aniosDeLosFeriados(usuario),
  ]);

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Feriados</h1>
          <p className="max-w-3xl text-muted-foreground">
            Días que no cuentan en los plazos de respuesta y de solución de los tickets de soporte.
            Un cambio rige para los plazos que se calculen después.
          </p>
        </div>
        <Button asChild>
          <Link href={`${RUTA}/nuevo`}>Agregar feriado</Link>
        </Button>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por nombre"
        filtros={[
          {
            clave: 'anio',
            etiqueta: 'Año',
            opciones: anios.map((anio) => ({ valor: String(anio), etiqueta: String(anio) })),
          },
          {
            clave: 'estado',
            etiqueta: 'Estado',
            opciones: [
              { valor: 'activos', etiqueta: 'Activos' },
              { valor: 'desactivados', etiqueta: 'Desactivados' },
            ],
          },
        ]}
      />

      <TablaPaginada
        titulo="Feriados"
        ruta={RUTA}
        columnas={COLUMNAS}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay feriados',
          descripcion:
            'No hay feriados que coincidan con la búsqueda o los filtros. Para agregar uno, use «Agregar feriado».',
        }}
      />
    </div>
  );
}
