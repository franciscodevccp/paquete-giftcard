import type { Metadata } from 'next';

import { FormularioDeCambioDeClave } from '@/components/acceso/formulario-de-cambio-de-clave';
import { AvisoDeAcceso } from '@/components/acceso/pantalla-de-acceso';
import { leerParametrosDeSeguridad } from '@/server/parametros';
import { exigirSesion } from '@/server/sesion';

export const metadata: Metadata = { title: 'Mi cuenta' };

/**
 * Mi cuenta (B.7; docs/06-modulos-y-pantallas.md, «Acceso»): datos personales y cambio de contraseña.
 * Las sesiones abiertas, con la opción de cerrarlas, llegan con la tarea T1.5 (B.3).
 */
export default async function MiCuenta({
  searchParams,
}: {
  searchParams: Promise<{ aviso?: string | string[] }>;
}) {
  const { aviso } = await searchParams;
  const sesion = await exigirSesion();
  const { claveLargoMinimo } = await leerParametrosDeSeguridad();

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Mi cuenta</h1>

      <section aria-labelledby="datos-personales" className="space-y-3">
        <h2 id="datos-personales" className="text-lg font-semibold">
          Datos personales
        </h2>
        <dl className="grid max-w-xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Nombre</dt>
          <dd>{sesion.usuario.nombre}</dd>
          <dt className="text-muted-foreground">Correo</dt>
          <dd className="break-all">{sesion.usuario.correo}</dd>
        </dl>
      </section>

      <section aria-labelledby="cambio-de-clave" className="space-y-3">
        <h2 id="cambio-de-clave" className="text-lg font-semibold">
          Cambiar contraseña
        </h2>
        <p className="text-sm text-muted-foreground">
          Al cambiarla se cierran sus sesiones en otros equipos.
        </p>
        {aviso === 'clave-cambiada' && (
          <div className="max-w-sm">
            <AvisoDeAcceso tipo="exito">
              Su contraseña se cambió. Se cerraron sus demás sesiones.
            </AvisoDeAcceso>
          </div>
        )}
        <FormularioDeCambioDeClave largoMinimo={claveLargoMinimo} />
      </section>
    </div>
  );
}
