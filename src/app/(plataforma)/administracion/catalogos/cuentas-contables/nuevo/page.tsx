import type { Metadata } from 'next';

import { FormularioDeCuenta } from '@/components/catalogos/formulario-de-cuenta';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Nueva cuenta contable' };

/** Nueva cuenta contable (C.6). */
export default async function NuevaCuenta() {
  await exigirPermisoNacionalEnPagina('admin.catalogos');
  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/catalogos/cuentas-contables">
        Cuentas contables
      </EnlaceDeRegreso>
      <h1 className="text-2xl font-semibold">Nueva cuenta contable</h1>
      <FormularioDeCuenta />
    </div>
  );
}
