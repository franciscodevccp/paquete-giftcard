import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { formatearRut } from '@/lib/rut';
import {
  LISTADO_DE_PROVEEDORES,
  listarProveedores,
  type FilaDeProveedor,
  type OrdenDeProveedores,
} from '@/server/consultas/catalogos-de-adquisicion';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Proveedores' };

const RUTA = '/administracion/catalogos/proveedores';

/** Proveedores de las tarjetas (C.4), con su RUT. Valen para toda la institución. */
export default async function Proveedores({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_PROVEEDORES);
  const { filas, total } = await listarProveedores(usuario, parametros);

  const columnas: ColumnaDeTabla<FilaDeProveedor, OrdenDeProveedores>[] = [
    {
      clave: 'rut',
      titulo: 'RUT',
      orden: 'rut',
      celda: (fila) => (
        <Link href={`${RUTA}/${fila.id}`} className="whitespace-nowrap hover:underline">
          {formatearRut(fila.rut)}
        </Link>
      ),
    },
    {
      clave: 'razonSocial',
      titulo: 'Razón social',
      orden: 'razonSocial',
      celda: (fila) => fila.razonSocial,
    },
    {
      clave: 'nombreFantasia',
      titulo: 'Nombre de fantasía',
      celda: (fila) => fila.nombreFantasia || '—',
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

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/catalogos">Catálogos</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Proveedores</h1>
          <p className="text-muted-foreground">
            Emisores de las tarjetas. Un proveedor desactivado deja de ofrecerse al registrar
            tarjetas.
          </p>
        </div>
        <Button asChild>
          <Link href={`${RUTA}/nuevo`}>Nuevo proveedor</Link>
        </Button>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por RUT, razón social o nombre de fantasía"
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
        titulo="Proveedores"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay proveedores',
          descripcion:
            'No hay proveedores que coincidan con la búsqueda o el filtro. Para crear uno, use «Nuevo proveedor».',
        }}
      />
    </div>
  );
}
