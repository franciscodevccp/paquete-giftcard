import { redirect } from 'next/navigation';

import { exigirPermisoEnPagina } from '@/server/sesion';

/**
 * «Asignación y entrega» (docs/06-modulos-y-pantallas.md, sección 4). Hasta T3.2, que agrega el
 * listado de asignaciones, lleva a los traspasos de custodia.
 */
export default async function Asignaciones(): Promise<never> {
  await exigirPermisoEnPagina('asignaciones.ver');
  redirect('/asignaciones/traspasos');
}
