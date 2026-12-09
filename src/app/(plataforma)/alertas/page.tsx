import type { Metadata } from 'next';

import { CentroDeAlertas } from '@/components/alertas/centro-de-alertas';
import type { ParametrosDeBusqueda } from '@/lib/listados';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Alertas' };

/**
 * Centro de alertas (F.6, F.7, I.1 a I.4; docs/06-modulos-y-pantallas.md, módulo 8): las alertas
 * activas de las unidades a cargo del usuario, contadas por tipo.
 */
export default async function Alertas({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('alertas.ver');
  return <CentroDeAlertas usuario={usuario} resueltas={false} busqueda={await searchParams} />;
}
