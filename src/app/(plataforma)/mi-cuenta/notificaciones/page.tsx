import type { Metadata } from 'next';
import Link from 'next/link';

import { FormularioDePreferencias } from '@/components/alertas/formulario-de-preferencias';
import { EnlaceDeRegreso } from '@/components/comunes/enlace-de-regreso';
import { EstadoVacio } from '@/components/comunes/estado-vacio';
import { preferenciasDeNotificacion } from '@/server/consultas/alertas';
import { exigirPermisoEnPagina } from '@/server/sesion';

export const metadata: Metadata = { title: 'Notificaciones' };

/**
 * Notificaciones (O.14, T7.3; docs/06-modulos-y-pantallas.md, «Acceso»): qué alertas recibe la
 * persona y por qué canal. Cada una elige, por tipo de alerta, si la recibe en la plataforma y por
 * correo, y si el correo llega al momento o en el resumen diario. Solo cambia las suyas.
 */
export default async function PreferenciasDeNotificacion() {
  const usuario = await exigirPermisoEnPagina('alertas.ver');
  const preferencias = await preferenciasDeNotificacion(usuario);

  return (
    <div className="space-y-6">
      <EnlaceDeRegreso href="/mi-cuenta">Mi cuenta</EnlaceDeRegreso>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Notificaciones</h1>
        <p className="max-w-2xl text-muted-foreground">
          Elija cómo recibe cada alerta que le corresponde: en la plataforma, por correo, o de las
          dos formas. El correo puede llegar al momento o en un resumen diario a las 08:00. Aunque
          desactive los avisos, las alertas siguen en el{' '}
          <Link href="/alertas" className="underline underline-offset-4">
            centro de alertas
          </Link>
          .
        </p>
      </div>
      {preferencias.length === 0 ? (
        <EstadoVacio
          titulo="No le corresponden alertas"
          descripcion="Sus roles no reciben avisos de alertas. Si cree que debería recibirlos, consulte a la administración de la plataforma."
        />
      ) : (
        <FormularioDePreferencias preferencias={preferencias} />
      )}
    </div>
  );
}
