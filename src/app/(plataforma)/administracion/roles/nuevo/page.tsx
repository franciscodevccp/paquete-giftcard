import type { Metadata } from 'next';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { FormularioDeRol } from '@/components/roles/formulario-de-rol';
import { permisosPorModulo } from '@/server/permisos/catalogo';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nuevo rol' };

/** Nuevo rol (L.2, B.2): nombre, descripción y matriz de permisos por módulo. */
export default async function NuevoRol() {
  await exigirPermisoNacionalEnPagina('admin.roles');

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/roles">Perfiles y roles</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Nuevo rol</h1>
        <p className="text-muted-foreground">
          Después de crearlo, asígnelo a cada usuario con su unidad de alcance.
        </p>
      </div>
      <FormularioDeRol grupos={permisosPorModulo()} />
    </div>
  );
}
