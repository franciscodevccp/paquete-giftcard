import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HistorialDeFicha } from '@/components/auditoria/historial-de-ficha';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeUsuario, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial del usuario' };

/**
 * Historial de un usuario (B.3, B.4; docs/06-modulos-y-pantallas.md, regla 8): los cambios de su
 * cuenta y de sus roles. Fuera del alcance responde «No encontramos lo que busca».
 */
export default async function HistorialDelUsuario({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('admin.usuarios');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeUsuario(usuario, id, parametros);
  if (!historial) notFound();

  return (
    <HistorialDeFicha
      regreso={{ href: '/administracion/usuarios', texto: 'Usuarios' }}
      titulo={historial.registro.nombre}
      ruta={`/administracion/usuarios/${historial.registro.id}`}
      descripcion="Cambios de esta cuenta y de sus roles, del más reciente al más antiguo."
      historial={historial}
      parametros={parametros}
      busqueda={busqueda}
      enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
    />
  );
}
