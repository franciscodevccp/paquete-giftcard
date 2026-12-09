import { LEYENDA_DE_LA_DEMO } from '@/lib/demo';
import { entorno } from '@/server/entorno';

import { FranjaAviso } from './franja-aviso';

/**
 * Franja permanente de la DEMO (T14.2; docs/09-datos-demo.md, «Señales visibles»): en la plataforma,
 * en las pantallas de acceso y en la de mantención. Fuera de la DEMO no se muestra.
 */
export function FranjaDeLaDemo() {
  if (entorno().ENTORNO !== 'demo') return null;
  return <FranjaAviso tipo="demo">{LEYENDA_DE_LA_DEMO}</FranjaAviso>;
}
