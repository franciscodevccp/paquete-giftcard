import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_CENTROS,
  listarCentros,
  type FilaDeCentro,
  type OrdenDeCentros,
} from '@/server/consultas/unidades';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Centros de responsabilidad' };

const RUTA = '/administracion/centros-responsabilidad';

/**
 * Centros de responsabilidad (D.1): catálogo ligado a las unidades organizacionales. Al asignar
 * tarjetas (T3.2), el centro se elige de aquí.
 */
export default async function CentrosDeResponsabilidad({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('admin.unidades');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_CENTROS);
  const { filas, total } = await listarCentros(usuario, parametros);

  const columnas: ColumnaDeTabla<FilaDeCentro, OrdenDeCentros>[] = [
    {
      clave: 'codigo',
      titulo: 'Código',
      orden: 'codigo',
      celda: (fila) => (
        <Link href={`${RUTA}/${fila.id}`} className="hover:underline">
          {fila.codigo}
        </Link>
      ),
    },
    { clave: 'nombre', titulo: 'Nombre', orden: 'nombre', celda: (fila) => fila.nombre },
    { clave: 'unidad', titulo: 'Unidad', orden: 'unidad', celda: (fila) => fila.unidad.nombre },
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

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion">Administración</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Centros de responsabilidad</h1>
          <p className="text-muted-foreground">
            Catálogo de centros de responsabilidad, ligado a las unidades organizacionales.
          </p>
        </div>
        <Button asChild>
          <Link href={`${RUTA}/nuevo`}>Nuevo centro de responsabilidad</Link>
        </Button>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por código, nombre o unidad"
        filtros={[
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
        titulo="Centros de responsabilidad"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay centros de responsabilidad',
          descripcion:
            'No hay centros que coincidan con la búsqueda o el filtro. Para crear uno, use «Nuevo centro de responsabilidad».',
        }}
      />
    </div>
  );
}
