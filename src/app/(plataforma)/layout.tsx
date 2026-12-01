import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

import { BarraSuperior } from '@/components/estructura/barra-superior';
import { FranjaAviso } from '@/components/estructura/franja-aviso';
import { MenuLateral } from '@/components/estructura/menu-lateral';
import { PieDePagina } from '@/components/estructura/pie-de-pagina';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { entorno } from '@/server/entorno';

/** Cookie donde el menú lateral recuerda si quedó abierto o plegado (components/ui/sidebar.tsx). */
const COOKIE_DEL_MENU = 'sidebar_state';

/**
 * Estructura de la plataforma (T0.3 · A.1, O.7): menú lateral plegable, franjas de aviso, barra
 * superior, contenido y pie con el contacto de soporte. Se arma en cada petición: lee la cookie
 * del menú y el entorno validado.
 */
export default async function EstructuraDeLaPlataforma({
  children,
}: Readonly<{ children: ReactNode }>) {
  const menuAbierto = (await cookies()).get(COOKIE_DEL_MENU)?.value !== 'false';
  const { ENTORNO, NEXT_PUBLIC_NOMBRE_PLATAFORMA, CORREO_SOPORTE } = entorno();

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={menuAbierto}>
        <MenuLateral />
        <SidebarInset>
          {ENTORNO === 'demo' && (
            <FranjaAviso tipo="demo">Ambiente de demostración con datos ficticios</FranjaAviso>
          )}
          <BarraSuperior nombrePlataforma={NEXT_PUBLIC_NOMBRE_PLATAFORMA} />
          <main id="contenido" className="flex-1 px-4 py-6 md:px-6">
            {children}
          </main>
          <PieDePagina correoSoporte={CORREO_SOPORTE} />
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
