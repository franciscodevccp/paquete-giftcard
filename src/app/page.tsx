import { redirect } from 'next/navigation';

import { RUTA_DE_INICIO } from '@/lib/acceso';

/** La dirección raíz lleva a Inicio. Sin sesión, src/proxy.ts lleva antes a `/ingresar`. */
export default function Raiz() {
  redirect(RUTA_DE_INICIO);
}
