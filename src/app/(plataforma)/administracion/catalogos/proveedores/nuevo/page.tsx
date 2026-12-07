import type { Metadata } from 'next';

import { FormularioDeProveedor } from '@/components/catalogos/formulario-de-proveedor';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nuevo proveedor' };

/** Nuevo proveedor (C.4): RUT, razón social y nombre de fantasía. */
export default async function NuevoProveedor() {
  await exigirPermisoNacionalEnPagina('admin.catalogos');
  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/catalogos/proveedores">Proveedores</EnlaceDeRegreso>
      <h1 className="text-2xl font-semibold">Nuevo proveedor</h1>
      <FormularioDeProveedor />
    </div>
  );
}
