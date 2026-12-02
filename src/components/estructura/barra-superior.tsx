import { LogOut, UserRound } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { cerrarSesionDeLaPlataforma } from '@/server/acciones/acceso';

/**
 * Barra superior (docs/06-modulos-y-pantallas.md, «Menú principal»): botón del menú, nombre de la
 * plataforma, usuario de la sesión y el menú de la cuenta, con «Mi cuenta» (T1.2) y «Cerrar sesión»
 * (T1.1). La unidad del usuario llega con T1.3 y la campana de notificaciones con T7.2.
 */
export function BarraSuperior({
  nombrePlataforma,
  nombreUsuario,
}: {
  nombrePlataforma: string;
  nombreUsuario: string;
}) {
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-2 md:px-4">
      <SidebarTrigger />
      <p className="min-w-0 flex-1 truncate text-sm font-semibold md:text-base">
        {nombrePlataforma}
      </p>
      <p className="hidden max-w-48 truncate text-sm text-muted-foreground sm:block">
        {nombreUsuario}
      </p>
      <Button asChild variant="ghost" size="sm">
        <Link href="/mi-cuenta" aria-label="Mi cuenta">
          <UserRound aria-hidden="true" />
          <span className="hidden sm:inline">Mi cuenta</span>
        </Link>
      </Button>
      <form action={cerrarSesionDeLaPlataforma}>
        <Button type="submit" variant="ghost" size="sm" aria-label="Cerrar sesión">
          <LogOut aria-hidden="true" />
          <span className="hidden sm:inline">Cerrar sesión</span>
        </Button>
      </form>
    </header>
  );
}
