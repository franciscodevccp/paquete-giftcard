import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EncabezadoDeAsignacion } from '@/components/asignaciones/encabezado-de-asignacion';
import { TablaDeHistorial } from '@/components/auditoria/historial-de-ficha';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeAsignacion, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial de la asignación' };

/**
 * Historial de la asignación (B.4; docs/06-modulos-y-pantallas.md, regla 8): sus eventos en la
 * bitácora de auditoría. Lo ve quien ve el detalle.
 */
export default async function HistorialDeLaAsignacion({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('asignaciones.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeAsignacion(usuario, id, parametros);
  if (!historial) notFound();
  const ruta = `/asignaciones/${historial.registro.id}/historial`;

  return (
    <div className="space-y-6">
      <EncabezadoDeAsignacion asignacion={historial.registro} actual={ruta} />
      <p className="max-w-2xl text-muted-foreground">
        Cambios de esta asignación en la bitácora de auditoría, del más reciente al más antiguo.
      </p>
      <TablaDeHistorial
        titulo={historial.registro.folio}
        ruta={ruta}
        historial={historial}
        parametros={parametros}
        busqueda={busqueda}
        enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
      />
    </div>
  );
}
