import { NavegacionDeSecciones } from '@/components/comunes/navegacion-de-secciones';

const SECCIONES = [
  { titulo: 'Asignaciones', href: '/asignaciones' },
  { titulo: 'Traspasos de custodia', href: '/asignaciones/traspasos' },
] as const;

/**
 * Pestañas de «Asignación y entrega» (docs/06-modulos-y-pantallas.md, sección 4): el listado de
 * asignaciones y el de traspasos de custodia. Las dos se ven con `asignaciones.ver`.
 */
export function NavegacionDeAsignaciones({ actual }: { actual: string }) {
  return (
    <NavegacionDeSecciones
      etiqueta="Secciones de Asignación y entrega"
      secciones={SECCIONES}
      actual={actual}
    />
  );
}
