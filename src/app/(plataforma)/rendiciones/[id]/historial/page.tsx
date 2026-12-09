import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { TablaDeHistorial } from '@/components/auditoria/historial-de-ficha';
import { EncabezadoDeRendicion } from '@/components/rendiciones/encabezado-de-rendicion';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeRendicion, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial de la rendición' };

/**
 * Historial de la rendición (B.4; docs/06-modulos-y-pantallas.md, regla 8): sus eventos, los de sus
 * gastos y los de sus respaldos en la bitácora de auditoría. Lo ve quien ve el detalle.
 */
export default async function HistorialDeLaRendicion({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('rendiciones.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const historial = await historialDeRendicion(usuario, id, parametros);
  if (!historial) notFound();
  const ruta = `/rendiciones/${historial.registro.id}/historial`;

  return (
    <div className="space-y-6">
      <EncabezadoDeRendicion
        rendicion={historial.registro}
        actual={ruta}
        conDocumentos={tienePermiso(usuario, 'documentos.ver')}
      />
      <p className="max-w-2xl text-muted-foreground">
        Cambios de esta rendición, de sus gastos y de sus respaldos en la bitácora de auditoría, del
        más reciente al más antiguo.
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
