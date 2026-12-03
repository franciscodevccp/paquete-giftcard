import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HistorialDeFicha } from '@/components/auditoria/historial-de-ficha';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeCentro, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial del centro de responsabilidad' };

/**
 * Historial de un centro de responsabilidad (B.4; docs/06-modulos-y-pantallas.md, regla 8). Lo ve
 * quien puede ver la ficha; fuera del alcance responde «No encontramos lo que busca».
 */
export default async function HistorialDelCentro({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('admin.unidades');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeCentro(usuario, id, parametros);
  if (!historial) notFound();

  return (
    <HistorialDeFicha
      regreso={{
        href: '/administracion/centros-responsabilidad',
        texto: 'Centros de responsabilidad',
      }}
      titulo={historial.registro.nombre}
      ruta={`/administracion/centros-responsabilidad/${historial.registro.id}`}
      descripcion="Cambios de este centro de responsabilidad, del más reciente al más antiguo."
      historial={historial}
      parametros={parametros}
      busqueda={busqueda}
      enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
    />
  );
}
