import type { Metadata } from 'next';

import { FormularioDeImputacion } from '@/components/catalogos/formulario-de-imputacion';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nueva imputación presupuestaria' };

/** Nueva imputación presupuestaria (C.6). */
export default async function NuevaImputacion() {
  await exigirPermisoNacionalEnPagina('admin.catalogos');
  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/catalogos/imputaciones">
        Imputaciones presupuestarias
      </EnlaceDeRegreso>
      <h1 className="text-2xl font-semibold">Nueva imputación presupuestaria</h1>
      <FormularioDeImputacion />
    </div>
  );
}
