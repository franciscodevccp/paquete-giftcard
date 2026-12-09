import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EncabezadoDeAsignacion } from '@/components/asignaciones/encabezado-de-asignacion';
import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaDeDocumentos } from '@/components/documentos/tabla-de-documentos';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { buscarAsignacionVisible } from '@/server/consultas/asignaciones';
import {
  LISTADO_DE_DOCUMENTOS_DEL_REGISTRO,
  listarDocumentos,
} from '@/server/consultas/repositorio-de-documentos';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Documentos de la asignación' };

/**
 * «Documentos» de la asignación (I.7, T8.1): los documentos vinculados a ella, hoy el comprobante de
 * asignación y el acta de entrega, con su vista previa y su descarga. Lo ve quien ve la asignación y
 * tiene `documentos.ver`. Los de las rendiciones se suman con T4.3.
 */
export default async function DocumentosDeLaAsignacion({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  await exigirPermisoEnPagina('asignaciones.ver');
  const usuario = await exigirPermisoEnPagina('documentos.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_DOCUMENTOS_DEL_REGISTRO);
  const asignacion = await buscarAsignacionVisible(usuario, id);
  if (!asignacion) notFound();
  const { filas, total } = await listarDocumentos(usuario, parametros, {
    asignacionId: asignacion.id,
  });
  const ruta = `/asignaciones/${asignacion.id}/documentos`;

  return (
    <div className="space-y-6">
      <EncabezadoDeAsignacion asignacion={asignacion} actual={ruta} />
      <p className="max-w-2xl text-muted-foreground">
        Los documentos de esta asignación: el comprobante de asignación y, desde la entrega, el acta
        de entrega.
      </p>
      <FiltrosDeListado etiquetaDeBusqueda="Buscar por nombre o código de verificación" />
      <TablaDeDocumentos
        titulo={`Documentos de la asignación ${asignacion.folio}`}
        ruta={ruta}
        filas={filas}
        total={total}
        parametros={parametros}
        busqueda={busqueda}
        vacio={
          parametros.busqueda
            ? {
                titulo: 'No hay documentos con esta búsqueda',
                descripcion: 'Revise el nombre o el código de verificación.',
              }
            : {
                titulo: 'Sin documentos',
                descripcion: 'Esta asignación todavía no tiene documentos que usted pueda ver.',
              }
        }
      />
    </div>
  );
}
