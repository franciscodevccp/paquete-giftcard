import type { Metadata } from 'next';

import { FormularioDeOrigen } from '@/components/catalogos/formulario-de-origen';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { opcionesDeProveedores } from '@/server/consultas/catalogos-de-adquisicion';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nuevo origen de adquisición' };

/** Nuevo origen de adquisición (C.3): orden de compra, convenio o proyecto. */
export default async function NuevoOrigen() {
  const usuario = await exigirPermisoNacionalEnPagina('admin.catalogos');
  const proveedores = await opcionesDeProveedores(usuario, 'admin.catalogos');
  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/catalogos/origenes">
        Orígenes de adquisición
      </EnlaceDeRegreso>
      <h1 className="text-2xl font-semibold">Nuevo origen de adquisición</h1>
      <FormularioDeOrigen proveedores={proveedores} />
    </div>
  );
}
