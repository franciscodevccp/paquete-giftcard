import type { Metadata } from 'next';

import { FormularioDeRestablecimiento } from '@/components/acceso/formulario-de-restablecimiento';
import { PantallaDeAcceso } from '@/components/acceso/pantalla-de-acceso';
import { leerParametrosDeSeguridad } from '@/server/parametros';

export const metadata: Metadata = { title: 'Nueva contraseña' };

/**
 * Nueva contraseña (B.7; docs/06-modulos-y-pantallas.md, «Acceso»). Llega desde el enlace del correo:
 * el enlace sirve una vez y vence.
 */
export default async function RestablecerClave() {
  const { claveLargoMinimo } = await leerParametrosDeSeguridad();
  return (
    <PantallaDeAcceso
      titulo="Nueva contraseña"
      subtitulo="Cree su nueva contraseña. Al guardarla se cerrarán todas sus sesiones."
    >
      <FormularioDeRestablecimiento largoMinimo={claveLargoMinimo} />
    </PantallaDeAcceso>
  );
}
