import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HistorialDeFicha } from '@/components/auditoria/historial-de-ficha';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeDocumento, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial del documento' };

/**
 * Historial de un documento (I.8, B.4; docs/06-modulos-y-pantallas.md, regla 8): los eventos de
 * todas sus versiones en la bitácora, de la carga de la primera a hoy. Lo ve quien ve la ficha.
 */
export default async function HistorialDelDocumento({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('documentos.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeDocumento(usuario, id, parametros);
  if (!historial) notFound();

  return (
    <HistorialDeFicha
      regreso={{ href: '/documentos', texto: 'Documentos' }}
      titulo={historial.registro.nombreOriginal}
      ruta={`/documentos/${historial.registro.id}`}
      descripcion="Carga, versiones nuevas, anulación, vistas previas, descargas y verificaciones de todas las versiones del documento, de la más reciente a la más antigua."
      historial={historial}
      parametros={parametros}
      busqueda={busqueda}
      enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
    />
  );
}
