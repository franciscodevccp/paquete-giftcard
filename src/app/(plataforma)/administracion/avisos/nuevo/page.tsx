import type { Metadata } from 'next';

import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { FormularioDeAviso } from '@/components/soporte/formulario-de-aviso';
import { exigirPermisoNacionalEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Publicar aviso' };

/** «Publicar aviso» (K.16, K.17; RN-122): una mantención avisada a todos los usuarios. */
export default async function NuevoAviso() {
  await exigirPermisoNacionalEnPagina('soporte.publicar_avisos');
  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/administracion/avisos">Avisos de mantención</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Publicar aviso</h1>
        <p className="max-w-3xl text-muted-foreground">
          El aviso se muestra a todos los usuarios desde que se publica hasta el fin de la
          mantención. La ventana no cambia después: para moverla, cancele el aviso y publique otro.
        </p>
      </div>
      <FormularioDeAviso />
    </div>
  );
}
