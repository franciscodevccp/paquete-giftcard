import { LogOut, UserRound } from 'lucide-react';
import Link from 'next/link';

import { CampanaDeNotificaciones } from '@/components/estructura/campana-de-notificaciones';
import { Button } from '@/components/ui/button';
import { SidebarTrigger } from '@/components/ui/sidebar';
import type { ResumenDeLaCampana } from '@/lib/alertas';
import { cerrarSesionDeLaPlataforma } from '@/server/acciones/acceso';

/**
 * Barra superior (docs/06-modulos-y-pantallas.md, «Menú principal»): botón del menú, nombre de la
 * plataforma, usuario de la sesión con su unidad principal (T1.5), la campana de notificaciones
 * (T7.2) y el menú de la cuenta, con «Mi cuenta» (T1.2) y «Cerrar sesión» (T1.1).
 */
export function BarraSuperior({
  nombrePlataforma,
  nombreUsuario,
  unidadUsuario,
  notificaciones,
}: {
  nombrePlataforma: string;
  nombreUsuario: string;
  unidadUsuario: string;
  /** Lo que muestra la campana. Sin `alertas.ver`, null: la campana no se muestra. */
  notificaciones: ResumenDeLaCampana | null;
}) {
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-2 md:px-4">
      <SidebarTrigger />
      <p className="min-w-0 flex-1 truncate text-sm font-semibold md:text-base">
        {nombrePlataforma}
      </p>
      <div className="hidden max-w-56 min-w-0 text-right sm:block">
        <p className="truncate text-sm">{nombreUsuario}</p>
        <p className="truncate text-xs text-muted-foreground">{unidadUsuario}</p>
      </div>
      {notificaciones && <CampanaDeNotificaciones inicial={notificaciones} />}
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
