import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HistorialDeFicha } from '@/components/auditoria/historial-de-ficha';
import { etiquetaDeOrigen } from '@/lib/catalogos-de-adquisicion';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeOrigen, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial del origen de adquisición' };

/**
 * Historial del origen de adquisición (B.4; docs/06-modulos-y-pantallas.md, regla 8). Lo ve quien administra los
 * catálogos.
 */
export default async function HistorialDelOrigen({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeOrigen(usuario, id, parametros);
  if (!historial) notFound();

  return (
    <HistorialDeFicha
      regreso={{ href: '/administracion/catalogos/origenes', texto: 'Orígenes de adquisición' }}
      titulo={etiquetaDeOrigen(historial.registro)}
      ruta={`/administracion/catalogos/origenes/${historial.registro.id}`}
      descripcion="Cambios de este origen de adquisición, del más reciente al más antiguo."
      historial={historial}
      parametros={parametros}
      busqueda={busqueda}
      enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
    />
  );
}
