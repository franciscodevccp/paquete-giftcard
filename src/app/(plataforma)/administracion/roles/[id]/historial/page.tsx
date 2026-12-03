import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HistorialDeFicha } from '@/components/auditoria/historial-de-ficha';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeRol, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial del rol' };

/**
 * Historial de un rol (B.4; docs/06-modulos-y-pantallas.md, regla 8): los cambios de su matriz y de
 * su estado, y sus asignaciones en las unidades donde el usuario administra usuarios.
 */
export default async function HistorialDelRol({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoNacionalEnPagina('admin.roles');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeRol(usuario, id, parametros);
  if (!historial) notFound();

  return (
    <HistorialDeFicha
      regreso={{ href: '/administracion/roles', texto: 'Perfiles y roles' }}
      titulo={historial.registro.nombre}
      ruta={`/administracion/roles/${historial.registro.id}`}
      descripcion="Cambios del rol y sus asignaciones a usuarios de las unidades a su alcance, del más reciente al más antiguo."
      historial={historial}
      parametros={parametros}
      busqueda={busqueda}
      enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
    />
  );
}
