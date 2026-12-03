import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EtiquetaEstado } from '@/components/comunes/etiqueta-estado';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaPaginada, type ColumnaDeTabla } from '@/components/comunes/tabla-paginada';
import { Button } from '@/components/ui/button';
import { formatearEntero } from '@/lib/formato';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_VALORES,
  listarValoresDeCatalogo,
  obtenerCatalogo,
  type FilaDeValor,
  type OrdenDeValores,
} from '@/server/consultas/catalogos';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Valores de un catálogo' };

/**
 * Valores de un catálogo (L.4, J.12): código, nombre, orden y estado, con búsqueda y filtro por
 * estado, y «Agregar valor». En los subestados, también el estado de la tarjeta.
 */
export default async function ValoresDelCatalogo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const { id } = await params;
  const catalogo = await obtenerCatalogo(usuario, id);
  if (!catalogo) notFound();
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_VALORES);
  const { filas, total } = await listarValoresDeCatalogo(usuario, catalogo.id, parametros);
  const ruta = `/administracion/catalogos/${catalogo.id}`;

  const columnas: ColumnaDeTabla<FilaDeValor, OrdenDeValores>[] = [
    {
      clave: 'codigo',
      titulo: 'Código',
      orden: 'codigo',
      celda: (fila) => (
        <Link href={`/administracion/catalogos/valores/${fila.id}`} className="hover:underline">
          {fila.codigo}
        </Link>
      ),
    },
    { clave: 'nombre', titulo: 'Nombre', orden: 'nombre', celda: (fila) => fila.nombre },
    ...(catalogo.porEstadoDeTarjeta
      ? [
          {
            clave: 'estadoDeLaTarjeta',
            titulo: 'Estado de la tarjeta',
            celda: (fila: FilaDeValor) => fila.estado ?? '—',
          },
        ]
      : []),
    {
      clave: 'orden',
      titulo: 'Orden',
      orden: 'orden',
      alineacion: 'derecha',
      celda: (fila) => formatearEntero(fila.orden),
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      celda: (fila) => (
        <span className="flex flex-wrap items-center gap-2">
          {fila.activo ? (
            <EtiquetaEstado etiqueta="Activo" tono="exito" />
          ) : (
            <EtiquetaEstado etiqueta="Desactivado" tono="neutro" />
          )}
          {fila.esSistema && (
            <span className="text-xs text-muted-foreground">Lo usa la plataforma</span>
          )}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/catalogos">Catálogos</EnlaceDeRegreso>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold break-words">{catalogo.nombre}</h1>
          <p className="max-w-3xl text-muted-foreground">{catalogo.descripcion}</p>
        </div>
        <Button asChild>
          <Link href={`${ruta}/nuevo`}>Agregar valor</Link>
        </Button>
      </div>
      {catalogo.porEstadoDeTarjeta && (
        <p className="max-w-3xl text-sm text-muted-foreground">
          Cada subestado detalla un estado de la tarjeta, por ejemplo «Extraviada» dentro de
          «Bloqueada». Los estados se ven en{' '}
          <Link href="/administracion/estados" className="underline">
            Estados
          </Link>
          .
        </p>
      )}

      <FiltrosDeListado
        etiquetaDeBusqueda="Buscar por código o nombre"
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
        titulo={`Valores de ${catalogo.nombre}`}
        ruta={ruta}
        columnas={columnas}
        filas={filas}
        claveDeFila={(fila) => fila.id}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={{
          titulo: 'No hay valores',
          descripcion:
            'No hay valores que coincidan con la búsqueda o el filtro. Para agregar uno, use «Agregar valor».',
        }}
      />
    </div>
  );
}
