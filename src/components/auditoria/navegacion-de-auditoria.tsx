import { NavegacionDeSecciones, type Seccion } from '@/components/comunes/navegacion-de-secciones';
import type { ContextoDeUsuario } from '@/server/permisos/contexto';
import { tienePermiso } from '@/server/permisos/verificar';

/**
 * Navegación entre la bitácora de auditoría y el registro de accesos, según los permisos del
 * usuario (docs/06-modulos-y-pantallas.md, «Auditoría»). Con uno solo de los dos, no se muestra.
 */
export function NavegacionDeAuditoria({
  usuario,
  actual,
}: {
  usuario: ContextoDeUsuario;
  actual: string;
}) {
  const secciones: Seccion[] = [
    ...(tienePermiso(usuario, 'auditoria.ver_bitacora')
      ? [{ titulo: 'Bitácora de auditoría', href: '/auditoria/bitacora' }]
      : []),
    ...(tienePermiso(usuario, 'auditoria.ver_accesos')
      ? [{ titulo: 'Registro de accesos', href: '/auditoria/accesos' }]
      : []),
  ];
  if (secciones.length < 2) return null;
  return (
    <NavegacionDeSecciones
      etiqueta="Secciones de auditoría"
      secciones={secciones}
      actual={actual}
    />
  );
}
