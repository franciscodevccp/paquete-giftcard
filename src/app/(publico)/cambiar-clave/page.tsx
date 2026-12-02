import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { FormularioDeCambioDeClave } from '@/components/acceso/formulario-de-cambio-de-clave';
import { PantallaDeAcceso } from '@/components/acceso/pantalla-de-acceso';
import { Button } from '@/components/ui/button';
import { RUTA_DE_INICIO } from '@/lib/acceso';
import { cerrarSesionDeLaPlataforma } from '@/server/acciones/acceso';
import { leerParametrosDeSeguridad } from '@/server/parametros';
import { exigirSesion } from '@/server/sesion';

export const metadata: Metadata = { title: 'Cambio de contraseña' };

/**
 * Cambio obligatorio (B.7; docs/06-modulos-y-pantallas.md, «Acceso»): aparece cuando el usuario debe
 * cambiar su contraseña, por ejemplo en su primer ingreso. Hasta cambiarla no puede usar la
 * plataforma.
 */
export default async function CambiarClave() {
  const sesion = await exigirSesion({ aunqueDebaCambiarClave: true });
  if (!sesion.debeCambiarClave) redirect(RUTA_DE_INICIO);
  const { claveLargoMinimo } = await leerParametrosDeSeguridad();

  return (
    <PantallaDeAcceso
      titulo="Cambie su contraseña"
      subtitulo={`${sesion.usuario.nombre}, antes de seguir debe crear una contraseña propia.`}
    >
      <FormularioDeCambioDeClave largoMinimo={claveLargoMinimo} />
      <form action={cerrarSesionDeLaPlataforma}>
        <Button type="submit" variant="link" className="px-0">
          Cerrar sesión
        </Button>
      </form>
    </PantallaDeAcceso>
  );
}
