import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { FormularioDeIngreso } from '@/components/acceso/formulario-de-ingreso';
import { avisoDeBloqueo, rutaDeRetornoSegura } from '@/lib/acceso';
import { entorno } from '@/server/entorno';
import { leerParametrosDeSeguridad } from '@/server/parametros';
import { obtenerSesion } from '@/server/sesion';

export const metadata: Metadata = { title: 'Ingresar' };

/**
 * Inicio de sesión (B.5; docs/06-modulos-y-pantallas.md, «Acceso»): correo y contraseña. Quien ya
 * tiene una sesión válida pasa directo a la pantalla pedida.
 */
export default async function Ingresar({
  searchParams,
}: {
  searchParams: Promise<{ volver?: string | string[] }>;
}) {
  const { volver } = await searchParams;
  const pantallaPedida = typeof volver === 'string' ? volver : undefined;
  if (await obtenerSesion()) redirect(rutaDeRetornoSegura(pantallaPedida));

  const { NEXT_PUBLIC_NOMBRE_PLATAFORMA } = entorno();
  const { intentosFallidosMax, bloqueoMinutos } = await leerParametrosDeSeguridad();

  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-semibold">Ingresar</h1>
          <p className="text-sm text-balance text-muted-foreground">
            {NEXT_PUBLIC_NOMBRE_PLATAFORMA}
          </p>
        </div>
        <FormularioDeIngreso
          volver={pantallaPedida}
          avisoDeBloqueo={avisoDeBloqueo(intentosFallidosMax, bloqueoMinutos)}
        />
      </div>
    </main>
  );
}
