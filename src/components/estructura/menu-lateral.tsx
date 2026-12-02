'use client';

import { CreditCard } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';

import { MENU_PRINCIPAL } from './menu-principal';

function estaActiva(rutaActual: string, ruta: string): boolean {
  return rutaActual === ruta || rutaActual.startsWith(`${ruta}/`);
}

/**
 * Menú lateral plegable (O.7). En pantallas anchas se pliega a solo iconos; bajo 768 píxeles se
 * abre como panel deslizable desde el botón de la barra superior. Muestra solo las entradas que
 * permiten los roles del usuario (B.2): sus rutas las calcula el servidor.
 */
export function MenuLateral({ rutasVisibles }: { rutasVisibles: readonly string[] }) {
  const rutaActual = usePathname();
  const { setOpenMobile } = useSidebar();
  const entradas = MENU_PRINCIPAL.filter((entrada) => rutasVisibles.includes(entrada.ruta));

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-10 items-center gap-2 px-2 group-data-[collapsible=icon]:px-0">
          <CreditCard className="size-5 shrink-0" aria-hidden />
          <span className="truncate font-semibold group-data-[collapsible=icon]:hidden">
            Tarjetas Gift Card
          </span>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Menú principal">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {entradas.map((entrada) => {
                  const activa = estaActiva(rutaActual, entrada.ruta);
                  return (
                    <SidebarMenuItem key={entrada.ruta}>
                      <SidebarMenuButton asChild isActive={activa} tooltip={entrada.titulo}>
                        <Link
                          href={entrada.ruta}
                          aria-current={activa ? 'page' : undefined}
                          onClick={() => setOpenMobile(false)}
                        >
                          <entrada.icono aria-hidden />
                          <span>{entrada.titulo}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
