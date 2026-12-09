import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HistorialDeFicha } from '@/components/auditoria/historial-de-ficha';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeFlujo, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial del flujo de aprobación' };

/**
 * Historial de un flujo de aprobación (B.4; docs/06-modulos-y-pantallas.md, regla 8): su creación y
 * cada cambio de sus condiciones, sus niveles y su estado, con los valores anteriores y nuevos.
 */
export default async function HistorialDelFlujo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.flujos');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeFlujo(usuario, id, parametros);
  if (!historial) notFound();

  return (
    <HistorialDeFicha
      regreso={{ href: '/administracion/flujos', texto: 'Flujos de aprobación' }}
      titulo={historial.registro.nombre}
      ruta={`/administracion/flujos/${historial.registro.id}`}
      descripcion="Creación y cambios del flujo, del más reciente al más antiguo. Las rendiciones ya enviadas conservan los niveles que tenían."
      historial={historial}
      parametros={parametros}
      busqueda={busqueda}
      enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
    />
  );
}
