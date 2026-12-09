import type { MetadataRoute } from 'next';

import { reglasDeRobots } from '@/lib/demo';
import { entorno } from '@/server/entorno';

// Se arma en cada petición: el ambiente se lee al iniciar el servidor, no al construir la imagen.
export const dynamic = 'force-dynamic';

/** `robots.txt` (T14.2; docs/08-seguridad.md, sección 12): en la DEMO, ningún buscador recorre nada. */
export default function robots(): MetadataRoute.Robots {
  return reglasDeRobots(entorno().ENTORNO);
}
