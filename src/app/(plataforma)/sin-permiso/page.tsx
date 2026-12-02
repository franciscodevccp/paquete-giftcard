import type { Metadata } from 'next';
import { forbidden } from 'next/navigation';

export const metadata: Metadata = { title: 'Sin permiso' };

/**
 * Dirección directa de la página de estado «Sin permiso» (docs/06-modulos-y-pantallas.md, «Pantallas
 * de estado»). Responde lo mismo que una pantalla sin permiso: 403 y src/app/(plataforma)/forbidden.tsx.
 */
export default function SinPermiso(): never {
  forbidden();
}
