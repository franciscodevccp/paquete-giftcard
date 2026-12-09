import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HistorialDeFicha } from '@/components/auditoria/historial-de-ficha';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeAviso, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial del aviso' };

/** Historial de un aviso de mantención (B.4, K.16; docs/06-modulos-y-pantallas.md, regla 8). */
export default async function HistorialDelAviso({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('soporte.publicar_avisos');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeAviso(usuario, id, parametros);
  if (!historial) notFound();

  return (
    <HistorialDeFicha
      regreso={{ href: '/administracion/avisos', texto: 'Avisos de mantención' }}
      titulo={historial.registro.titulo}
      ruta={`/administracion/avisos/${historial.registro.id}`}
      descripcion="Publicación, autorización, cancelación y finalización de este aviso, de la más reciente a la más antigua."
      historial={historial}
      parametros={parametros}
      busqueda={busqueda}
      enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
    />
  );
}
