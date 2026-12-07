import type { Metadata } from 'next';
import Link from 'next/link';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { NOMBRES_DE_TIPO_DE_ORIGEN, TIPOS_DE_ORIGEN } from '@/lib/catalogos-de-adquisicion';
import { formatearFechaCalendario, formatearMonto } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_ORIGENES,
  listarOrigenes,
  type FilaDeOrigen,
  type OrdenDeOrigenes,
} from '@/server/consultas/catalogos-de-adquisicion';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Orígenes de adquisición' };

const RUTA = '/administracion/catalogos/origenes';

/**
 * Orígenes de adquisición (C.3): las órdenes de compra, convenios y proyectos con que se adquieren
 * las tarjetas. Valen para toda la institución.
 */
export default async function Origenes({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_ORIGENES);
  const { filas, total } = await listarOrigenes(usuario, parametros);

  const columnas: ColumnaDeTabla<FilaDeOrigen, OrdenDeOrigenes>[] = [
    {
      clave: 'tipo',
      titulo: 'Tipo',
      orden: 'tipo',
      celda: (fila) => (
        <span className="whitespace-nowrap">{NOMBRES_DE_TIPO_DE_ORIGEN[fila.tipo]}</span>
      ),
    },
    {
      clave: 'numero',
      titulo: 'Número',
      orden: 'numero',
      celda: (fila) => (
        <Link href={`${RUTA}/${fila.id}`} className="whitespace-nowrap hover:underline">
          {fila.numero}
        </Link>
      ),
    },
    {
      clave: 'proveedor',
      titulo: 'Proveedor',
      celda: (fila) => fila.proveedor?.razonSocial ?? '—',
    },
    {
      clave: 'fecha',
      titulo: 'Fecha',
      orden: 'fecha',
      celda: (fila) => (fila.fecha ? formatearFechaCalendario(fila.fecha) : '—'),
    },
    {
      clave: 'montoTotal',
      titulo: 'Monto total',
      alineacion: 'derecha',
      celda: (fila) => (fila.montoTotal === null ? '—' : formatearMonto(fila.montoTotal)),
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
          <h1 className="text-2xl font-semibold">Orígenes de adquisición</h1>
          <p className="text-muted-foreground">
            Órdenes de compra, convenios y proyectos con que se adquieren las tarjetas.
          </p>
        </div>
        <Button asChild>
          <Link href={`${RUTA}/nuevo`}>Nuevo origen</Link>
        </Button>
      </div>

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por número, descripción o proveedor"
        filtros={[
          {
            clave: 'tipo',
            etiqueta: 'Tipo',
            opciones: TIPOS_DE_ORIGEN.map((tipo) => ({
              valor: tipo,
              etiqueta: NOMBRES_DE_TIPO_DE_ORIGEN[tipo],
            })),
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
        titulo="Orígenes de adquisición"
        ruta={RUTA}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay orígenes de adquisición',
          descripcion:
            'No hay orígenes que coincidan con la búsqueda o los filtros. Para crear uno, use «Nuevo origen».',
        }}
      />
    </div>
  );
}
