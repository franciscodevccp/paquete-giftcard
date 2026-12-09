import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { TablaDeHistorial } from '@/components/auditoria/historial-de-ficha';
import { EncabezadoDeTicket } from '@/components/soporte/encabezado-de-ticket';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeTicket, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { esDeSoporte } from '@/server/consultas/tickets';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirAlgunPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial del ticket' };

/**
 * Historial del ticket (B.4; docs/06-modulos-y-pantallas.md, regla 8): sus eventos en la bitácora de
 * auditoría. Lo ve quien ve el ticket. El historial de atención y cierre está en «Detalle».
 */
export default async function HistorialDelTicket({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirAlgunPermisoEnPagina([
    'soporte.crear_ticket',
    'soporte.ver_todos',
    'soporte.gestionar',
  ]);
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeTicket(usuario, id, parametros);
  if (!historial) notFound();
  const ruta = `/soporte/${historial.registro.id}/historial`;

  return (
    <div className="space-y-6">
      <EncabezadoDeTicket
        ticket={historial.registro}
        deSoporte={esDeSoporte(usuario)}
        actual={ruta}
      />
      <p className="max-w-2xl text-muted-foreground">
        Cambios de este ticket en la bitácora de auditoría, del más reciente al más antiguo.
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
