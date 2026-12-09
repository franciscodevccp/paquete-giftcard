import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

import { BarraSuperior } from '@/components/estructura/barra-superior';
import { FranjaAviso } from '@/components/estructura/franja-aviso';
import { MenuLateral } from '@/components/estructura/menu-lateral';
import { rutasVisibles } from '@/components/estructura/menu-principal';
import { PieDePagina } from '@/components/estructura/pie-de-pagina';
import { FranjaDeMantenciones } from '@/components/soporte/franja-de-mantenciones';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { resumenDeNotificaciones } from '@/server/consultas/alertas';
import { miCuenta } from '@/server/consultas/usuarios';
import { entorno } from '@/server/entorno';
import { exigirSesion, obtenerContextoDeUsuario } from '@/server/sesion';

/** Cookie donde el menú lateral recuerda si quedó abierto o plegado (components/ui/sidebar.tsx). */
const COOKIE_DEL_MENU = 'sidebar_state';

/**
 * Estructura de la plataforma (T0.3 · A.1, O.7): menú lateral plegable, franjas de aviso, barra
 * superior, contenido y pie con el contacto de soporte. Se arma en cada petición: lee la cookie
 * del menú y el entorno validado.
 *
 * Exige una sesión válida (T1.1). src/proxy.ts ya la exige en cada petición; esta comprobación
 * cubre además las precargas de enlaces, que no pasan por el proxy. El menú muestra solo las
 * entradas que permiten los roles del usuario (T1.4), y la barra superior, la campana de
 * notificaciones a quien ve las alertas (T7.2). La franja de mantención muestra los avisos
 * vigentes a todos (T10.3, RN-123).
 */
export default async function EstructuraDeLaPlataforma({
  children,
}: Readonly<{ children: ReactNode }>) {
  const sesion = await exigirSesion();
  const [usuario, cuenta] = await Promise.all([
    obtenerContextoDeUsuario(),
    miCuenta(sesion.usuario.id),
  ]);
  const notificaciones = usuario ? await resumenDeNotificaciones(usuario) : null;
  const menuAbierto = (await cookies()).get(COOKIE_DEL_MENU)?.value !== 'false';
  const { ENTORNO, NEXT_PUBLIC_NOMBRE_PLATAFORMA, CORREO_SOPORTE } = entorno();

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={menuAbierto}>
        <MenuLateral rutasVisibles={rutasVisibles(usuario?.permisos ?? new Set())} />
        {/* min-w-0: la columna se ajusta al ancho disponible y la barra superior recorta sus textos. */}
        <SidebarInset className="min-w-0">
          {ENTORNO === 'demo' && (
            <FranjaAviso tipo="demo">Ambiente de demostración con datos ficticios</FranjaAviso>
          )}
          <FranjaDeMantenciones conEnlace />
          <BarraSuperior
            nombrePlataforma={NEXT_PUBLIC_NOMBRE_PLATAFORMA}
            nombreUsuario={sesion.usuario.nombre}
            unidadUsuario={cuenta.unidad}
            notificaciones={notificaciones}
          />
          <main id="contenido" className="flex-1 px-4 py-6 md:px-6">
            {children}
          </main>
          <PieDePagina correoSoporte={CORREO_SOPORTE} />
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
