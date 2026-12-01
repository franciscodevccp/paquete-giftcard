import { SidebarTrigger } from '@/components/ui/sidebar';

/**
 * Barra superior (docs/06-modulos-y-pantallas.md, «Menú principal»). Por ahora muestra el botón del
 * menú y el nombre de la plataforma; la unidad del usuario, la campana de notificaciones y el menú
 * de la cuenta llegan con el inicio de sesión (T1.1) y el centro de alertas (T7.2).
 */
export function BarraSuperior({ nombrePlataforma }: { nombrePlataforma: string }) {
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-2 md:px-4">
      <SidebarTrigger />
      <p className="truncate text-sm font-semibold md:text-base">{nombrePlataforma}</p>
    </header>
  );
}
