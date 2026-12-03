import { redirect } from 'next/navigation';

import { tienePermiso } from '@/server/permisos/verificar';
import { exigirAlgunPermisoEnPagina } from '@/server/sesion';

/**
 * Entrada «Auditoría» del menú (docs/06-modulos-y-pantallas.md, «Menú principal»): lleva a la
 * bitácora o, si el usuario solo puede consultar los accesos, al registro de accesos.
 */
export default async function Auditoria(): Promise<never> {
  const usuario = await exigirAlgunPermisoEnPagina([
    'auditoria.ver_bitacora',
    'auditoria.ver_accesos',
  ]);
  redirect(
    tienePermiso(usuario, 'auditoria.ver_bitacora') ? '/auditoria/bitacora' : '/auditoria/accesos',
  );
}
