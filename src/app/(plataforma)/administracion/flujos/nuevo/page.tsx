import type { Metadata } from 'next';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { FormularioDeFlujo } from '@/components/flujos/formulario-de-flujo';
import { rolesParaLosNiveles } from '@/server/consultas/flujos';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nuevo flujo de aprobación' };

/** Nuevo flujo de aprobación (G.1, L.3, J.12): nombre, prioridad, condiciones y niveles. */
export default async function NuevoFlujo() {
  const usuario = await exigirPermisoNacionalEnPagina('admin.flujos');
  const roles = await rolesParaLosNiveles(usuario);

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/flujos">Flujos de aprobación</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Nuevo flujo de aprobación</h1>
        <p className="max-w-3xl text-muted-foreground">
          Rige para las rendiciones que se envíen desde que se crea. Las ya enviadas siguen con el
          flujo que tenían.
        </p>
      </div>
      <FormularioDeFlujo roles={roles} />
    </div>
  );
}
