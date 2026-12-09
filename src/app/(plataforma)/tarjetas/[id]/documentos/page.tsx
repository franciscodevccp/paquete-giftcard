import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { FiltrosDeListado } from '@/components/comunes/filtros-de-listado';
import { TablaDeDocumentos } from '@/components/documentos/tabla-de-documentos';
import { EncabezadoDeTarjeta } from '@/components/tarjetas/encabezado-de-tarjeta';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import {
  LISTADO_DE_DOCUMENTOS_DEL_REGISTRO,
  listarDocumentos,
} from '@/server/consultas/repositorio-de-documentos';
import { obtenerFichaDeTarjeta } from '@/server/consultas/tarjetas';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Documentos de la tarjeta' };

/**
 * «Documentos» de la ficha de la tarjeta (I.7, T8.1): su expediente, con los documentos cargados en
 * ella, los de sus asignaciones y traspasos, los respaldos de sus rendiciones y el archivo original
 * de su lote, cada uno con el alcance de su registro. Lo ve quien ve la tarjeta y tiene
 * `documentos.ver`.
 */
export default async function DocumentosDeLaTarjeta({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  await exigirPermisoEnPagina('tarjetas.ver');
  const usuario = await exigirPermisoEnPagina('documentos.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DE_DOCUMENTOS_DEL_REGISTRO);
  const ficha = await obtenerFichaDeTarjeta(usuario, id);
  if (!ficha) notFound();
  const { filas, total } = await listarDocumentos(usuario, parametros, { tarjetaId: ficha.id });
  const ruta = `/tarjetas/${ficha.id}/documentos`;
  const enElRepositorio = `/documentos?tarjeta=${encodeURIComponent(ficha.identificador)}`;

  return (
    <div className="space-y-6">
      <EncabezadoDeTarjeta ficha={ficha} actual={ruta} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <p className="max-w-3xl text-muted-foreground">
          El expediente de la tarjeta: los documentos cargados en ella, los comprobantes y actas de
          sus asignaciones y traspasos, los respaldos de sus rendiciones y el archivo de la carga
          masiva con que se registró.
        </p>
        <Link href={enElRepositorio} className="text-sm whitespace-nowrap hover:underline">
          Buscar en el repositorio
        </Link>
      </div>
      <FiltrosDeListado etiquetaDeBusqueda="Buscar por nombre o código de verificación" />
      <TablaDeDocumentos
        titulo={`Documentos de la tarjeta ${ficha.identificador}`}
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
                descripcion: 'Esta tarjeta todavía no tiene documentos que usted pueda ver.',
              }
        }
      />
    </div>
  );
}
