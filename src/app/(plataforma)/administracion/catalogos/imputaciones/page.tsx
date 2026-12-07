import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_IMPUTACIONES,
  listarImputaciones,
  type FilaDeImputacion,
  type OrdenDeImputaciones,
} from '@/server/consultas/catalogos-de-adquisicion';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Imputaciones presupuestarias' };

const RUTA = '/administracion/catalogos/imputaciones';

/** Imputaciones presupuestarias (C.6), según el clasificador presupuestario. */
export default async function Imputaciones({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_IMPUTACIONES);
  const { filas, total } = await listarImputaciones(usuario, parametros);

  const columnas: ColumnaDeTabla<FilaDeImputacion, OrdenDeImputaciones>[] = [
    {
      clave: 'codigo',
      titulo: 'Código',
      orden: 'codigo',
      celda: (fila) => (
        <Link href={`${RUTA}/${fila.id}`} className="whitespace-nowrap hover:underline">
          {fila.codigo}
        </Link>
      ),
    },
    { clave: 'subtitulo', titulo: 'Subtítulo', celda: (fila) => fila.subtitulo },
    { clave: 'item', titulo: 'Ítem', celda: (fila) => fila.item },
    { clave: 'asignacion', titulo: 'Asignación', celda: (fila) => fila.asignacion },
    {
      clave: 'denominacion',
      titulo: 'Denominación',
      orden: 'denominacion',
      celda: (fila) => fila.denominacion,
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (fila) =>
        fila.activa ? (
          <EtiquetaEstado etiqueta="Activa" tono="exito" />
        ) : (
          <EtiquetaEstado etiqueta="Desactivada" tono="neutro" />
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/catalogos">Catálogos</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Imputaciones presupuestarias</h1>
          <p className="text-muted-foreground">
            Subtítulo, ítem y asignación del clasificador presupuestario con que se registran las
            tarjetas.
          </p>
        </div>
        <Button asChild>
          <Link href={`${RUTA}/nuevo`}>Nueva imputación</Link>
        </Button>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por código o denominación"
        filtros={[
          {
            clave: 'estado',
            etiqueta: 'Estado',
            opciones: [
              { valor: 'activas', etiqueta: 'Activas' },
              { valor: 'desactivadas', etiqueta: 'Desactivadas' },
            ],
          },
        ]}
      />

      <TablaPaginada
        titulo="Imputaciones presupuestarias"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay imputaciones presupuestarias',
          descripcion:
            'No hay imputaciones que coincidan con la búsqueda o el filtro. Para crear una, use «Nueva imputación».',
        }}
      />
    </div>
  );
}
