import type { Metadata } from 'next';

import { CentroDeAlertas } from '@/components/alertas/centro-de-alertas';
import type { ParametrosDeBusqueda } from '@/lib/listados';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Alertas resueltas' };

/** Pestaña «Resueltas» del centro de alertas (I.1, RN-92): las alertas cuya causa se corrigió. */
export default async function AlertasResueltas({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeBusqueda>;
}) {
  const usuario = await exigirPermisoEnPagina('alertas.ver');
  return <CentroDeAlertas usuario={usuario} resueltas busqueda={await searchParams} />;
}
