import type { Metadata } from 'next';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { FormularioDeFeriadoNuevo } from '@/components/soporte/formulario-de-feriado';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Agregar feriado' };

/** «Agregar feriado» (K.8; RN-117): un día que no cuenta en los plazos de soporte. */
export default async function NuevoFeriado() {
  await exigirPermisoNacionalEnPagina('admin.parametros');
  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/feriados">Feriados</EnlaceDeRegreso>
      <h1 className="text-2xl font-semibold">Agregar feriado</h1>
      <FormularioDeFeriadoNuevo />
    </div>
  );
}
