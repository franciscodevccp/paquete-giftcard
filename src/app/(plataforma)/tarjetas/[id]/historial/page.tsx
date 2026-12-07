import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { TablaDeHistorial } from '@/components/auditoria/historial-de-ficha';
import { EncabezadoDeTarjeta } from '@/components/tarjetas/encabezado-de-tarjeta';
import { leerParametrosDeListado, type ParametrosDeBusqueda } from '@/lib/listados';
import { historialDeTarjeta, LISTADO_DEL_HISTORIAL } from '@/server/consultas/auditoria';
import { obtenerFichaDeTarjeta } from '@/server/consultas/tarjetas';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Historial de la tarjeta' };

/**
 * Historial de la tarjeta (B.4; docs/06-modulos-y-pantallas.md, regla 8): sus eventos en la bitácora
 * de auditoría. Lo ve quien ve la ficha: `tarjetas.ver` sobre la unidad que la custodia.
 */
export default async function HistorialDeLaTarjeta({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('tarjetas.ver');
  const { id } = await params;
  const busqueda = await searchParams;
  const parametros = leerParametrosDeListado(busqueda, LISTADO_DEL_HISTORIAL);
  const [ficha, historial] = await Promise.all([
    obtenerFichaDeTarjeta(usuario, id),
    historialDeTarjeta(usuario, id, parametros),
  ]);
  if (!ficha || !historial) notFound();
  const ruta = `/tarjetas/${ficha.id}/historial`;

  return (
    <div className="space-y-6">
      <EncabezadoDeTarjeta ficha={ficha} actual={ruta} />
      <p className="max-w-2xl text-muted-foreground">
        Cambios de esta tarjeta en la bitácora de auditoría, del más reciente al más antiguo.
      </p>
      <TablaDeHistorial
        titulo={ficha.identificador}
        ruta={ruta}
        historial={historial}
        parametros={parametros}
        busqueda={busqueda}
        enlazarAlDetalle={tienePermiso(usuario, 'auditoria.ver_bitacora')}
      />
    </div>
  );
}
