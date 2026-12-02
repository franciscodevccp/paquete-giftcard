import type { Metadata } from 'next';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { FormularioDeUnidad } from '@/components/unidades/formulario-de-unidad';
import { unidadesAsignables } from '@/server/consultas/unidades';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nueva unidad' };

/** Nueva unidad organizacional (J.9). La unidad superior se elige entre las activas del alcance. */
export default async function NuevaUnidad() {
  const usuario = await exigirPermisoEnPagina('admin.unidades');
  const superiores = await unidadesAsignables(usuario);

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/unidades">Unidades organizacionales</EnlaceDeRegreso>
      <h1 className="text-2xl font-semibold">Nueva unidad</h1>
      <FormularioDeUnidad superiores={superiores} />
    </div>
  );
}
