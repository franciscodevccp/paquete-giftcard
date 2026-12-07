import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HistorialDeFicha } from '@/components/auditoria/historial-de-ficha';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeImputacion, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial de la imputación presupuestaria' };

/**
 * Historial de la imputación presupuestaria (B.4; docs/06-modulos-y-pantallas.md, regla 8). Lo ve quien administra los
 * catálogos.
 */
export default async function HistorialDeLaImputacion({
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
  const historial = await historialDeImputacion(usuario, id, parametros);
  if (!historial) notFound();

  return (
    <HistorialDeFicha
      regreso={{
        href: '/administracion/catalogos/imputaciones',
        texto: 'Imputaciones presupuestarias',
      }}
      titulo={historial.registro.denominacion}
      ruta={`/administracion/catalogos/imputaciones/${historial.registro.id}`}
      descripcion="Cambios de esta imputación presupuestaria, de la más reciente a la más antigua."
      historial={historial}
      parametros={parametros}
      busqueda={busqueda}
      enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
    />
  );
}
