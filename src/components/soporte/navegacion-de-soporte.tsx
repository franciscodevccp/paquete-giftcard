import { NavegacionDeSecciones } from '@/components/comunes/navegacion-de-secciones';

/**
 * Pestañas de «Soporte» (docs/06-modulos-y-pantallas.md, sección 12): «Mis tickets», que ve todo
 * usuario con `soporte.crear_ticket`, y «Gestión de tickets», solo para soporte (`soporte.ver_todos`
 * o `soporte.gestionar`).
 */
export function NavegacionDeSoporte({ actual, deSoporte }: { actual: string; deSoporte: boolean }) {
  const secciones = [
    { titulo: 'Mis tickets', href: '/soporte' },
    ...(deSoporte ? [{ titulo: 'Gestión de tickets', href: '/soporte/gestion' }] : []),
  ];
  return (
    <NavegacionDeSecciones etiqueta="Secciones de Soporte" secciones={secciones} actual={actual} />
  );
}
