import type { Metadata } from 'next';

import { FormularioDeRecuperacion } from '@/components/acceso/formulario-de-recuperacion';
import { PantallaDeAcceso } from '@/components/acceso/pantalla-de-acceso';
import { VIGENCIA_DEL_ENLACE_MINUTOS } from '@/lib/acceso';

export const metadata: Metadata = { title: 'Recuperar acceso' };

/**
 * Recuperar acceso (B.7; docs/06-modulos-y-pantallas.md, «Acceso»): pide el correo y responde siempre
 * lo mismo, exista o no la cuenta.
 */
export default function RecuperarAcceso() {
  return (
    <PantallaDeAcceso
      titulo="Recuperar acceso"
      subtitulo={`Ingrese su correo. Le enviaremos un enlace para crear una nueva contraseña, que vence en ${VIGENCIA_DEL_ENLACE_MINUTOS} minutos.`}
    >
      <FormularioDeRecuperacion />
    </PantallaDeAcceso>
  );
}
