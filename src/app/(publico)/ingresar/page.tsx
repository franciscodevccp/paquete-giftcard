import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { FormularioDeIngreso } from '@/components/acceso/formulario-de-ingreso';
import { AvisoDeAcceso, PantallaDeAcceso } from '@/components/acceso/pantalla-de-acceso';
import { avisoDeBloqueo, rutaDeRetornoSegura } from '@/lib/acceso';
import { AVISO_DEL_REINICIO } from '@/lib/demo';
import { entorno } from '@/server/entorno';
import { leerParametrosDeSeguridad } from '@/server/parametros';
import { obtenerSesion } from '@/server/sesion';

export const metadata: Metadata = { title: 'Ingresar' };

/**
 * Inicio de sesión (B.5; docs/06-modulos-y-pantallas.md, «Acceso»): correo y contraseña, con el
 * enlace para recuperar el acceso (B.7). Quien ya tiene una sesión válida pasa directo a la pantalla
 * pedida. En la DEMO, la hora del reinicio diario y el contacto de soporte (T14.2;
 * docs/09-datos-demo.md, «Señales visibles»).
 */
export default async function Ingresar({
  searchParams,
}: {
  searchParams: Promise<{ volver?: string | string[]; aviso?: string | string[] }>;
}) {
  const { volver, aviso } = await searchParams;
  const pantallaPedida = typeof volver === 'string' ? volver : undefined;
  if (await obtenerSesion()) redirect(rutaDeRetornoSegura(pantallaPedida));

  const { ENTORNO, NEXT_PUBLIC_NOMBRE_PLATAFORMA, CORREO_SOPORTE } = entorno();
  const { intentosFallidosMax, bloqueoMinutos } = await leerParametrosDeSeguridad();

  return (
    <PantallaDeAcceso titulo="Ingresar" subtitulo={NEXT_PUBLIC_NOMBRE_PLATAFORMA}>
      {aviso === 'clave-restablecida' && (
        <AvisoDeAcceso tipo="exito">
          Su contraseña se cambió. Ingrese con la nueva contraseña.
        </AvisoDeAcceso>
      )}
      <FormularioDeIngreso
        volver={pantallaPedida}
        avisoDeBloqueo={avisoDeBloqueo(intentosFallidosMax, bloqueoMinutos)}
      />
      {ENTORNO === 'demo' && (
        <p className="text-center text-xs text-muted-foreground" data-aviso="reinicio-de-la-demo">
          {AVISO_DEL_REINICIO}. Soporte:{' '}
          <a href={`mailto:${CORREO_SOPORTE}`} className="underline underline-offset-2">
            {CORREO_SOPORTE}
          </a>
        </p>
      )}
    </PantallaDeAcceso>
  );
}
