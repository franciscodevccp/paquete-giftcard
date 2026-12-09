import type { Metadata } from 'next';
import Link from 'next/link';

import { FormularioDeCambioDeClave } from '@/components/acceso/formulario-de-cambio-de-clave';
import { AvisoDeAcceso } from '@/components/acceso/pantalla-de-acceso';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { BotonCerrarSesionPropia } from '@/components/usuarios/boton-cerrar-sesion-propia';
import { formatearFechaHora } from '@/lib/formato';
import { miCuenta, misSesiones } from '@/server/consultas/usuarios';
import { leerParametrosDeSeguridad } from '@/server/parametros';
import { tienePermiso } from '@/server/permisos/verificar';
import { exigirSesion, obtenerContextoDeUsuario } from '@/server/sesion';

export const metadata: Metadata = { title: 'Mi cuenta' };

/**
 * Mi cuenta (B.3, B.7; docs/06-modulos-y-pantallas.md, «Acceso»): datos personales, cambio de
 * contraseña y sesiones abiertas, con la opción de cerrar las de otros equipos. Quien recibe alertas
 * llega desde aquí a sus preferencias de notificación (O.14). Una cuenta de
 * demostración no cambia su contraseña ni cierra sesiones, y no muestra las IP de sus sesiones: la
 * usan varias personas.
 */
export default async function MiCuenta({
  searchParams,
}: {
  searchParams: Promise<{ aviso?: string | string[] }>;
}) {
  const { aviso } = await searchParams;
  const sesion = await exigirSesion();
  const [{ claveLargoMinimo }, cuenta, sesiones, usuario] = await Promise.all([
    leerParametrosDeSeguridad(),
    miCuenta(sesion.usuario.id),
    misSesiones(sesion),
    obtenerContextoDeUsuario(),
  ]);
  const recibeAlertas = usuario !== null && tienePermiso(usuario, 'alertas.ver');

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
          <dt className="text-muted-foreground">Cargo</dt>
          <dd>{cuenta.cargo ?? '—'}</dd>
          <dt className="text-muted-foreground">Unidad principal</dt>
          <dd>{cuenta.unidad}</dd>
        </dl>
      </section>

      {recibeAlertas && (
        <section aria-labelledby="notificaciones" className="space-y-1">
          <h2 id="notificaciones" className="text-lg font-semibold">
            Notificaciones
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Qué alertas recibe en la plataforma y por correo, y si el correo llega al momento o en
            un resumen diario.
          </p>
          <Link
            href="/mi-cuenta/notificaciones"
            className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline md:min-h-9"
          >
            Elegir cómo recibo las alertas
          </Link>
        </section>
      )}

      <section aria-labelledby="cambio-de-clave" className="space-y-3">
        <h2 id="cambio-de-clave" className="text-lg font-semibold">
          Cambiar contraseña
        </h2>
        {cuenta.esCuentaDemo ? (
          <p className="max-w-2xl text-sm text-muted-foreground">
            Es una cuenta de demostración: su contraseña no se cambia, para que la DEMO siga
            disponible para todos.
          </p>
        ) : (
          <>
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
          </>
        )}
      </section>

      <section aria-labelledby="sesiones-abiertas" className="space-y-3">
        <div className="space-y-1">
          <h2 id="sesiones-abiertas" className="text-lg font-semibold">
            Sesiones abiertas
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {cuenta.esCuentaDemo
              ? 'Es una cuenta de demostración: la usan varias personas, así que aquí no se cierran sesiones ni se muestran sus IP.'
              : 'Si no reconoce una sesión, ciérrela y cambie su contraseña.'}
          </p>
        </div>
        <div className="rounded-lg border">
          <Table aria-label="Sesiones abiertas">
            <TableHeader>
              <TableRow>
                <TableHead className="sticky left-0 z-10 bg-background">Navegador</TableHead>
                <TableHead>Inicio</TableHead>
                <TableHead>Última actividad</TableHead>
                {!cuenta.esCuentaDemo && <TableHead>IP</TableHead>}
                {!cuenta.esCuentaDemo && <TableHead>Acciones</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sesiones.map((abierta) => (
                <TableRow key={abierta.id}>
                  <TableCell className="sticky left-0 bg-background font-medium">
                    {abierta.navegador}
                  </TableCell>
                  <TableCell>{formatearFechaHora(abierta.inicio)}</TableCell>
                  <TableCell>{formatearFechaHora(abierta.ultimaActividad)}</TableCell>
                  {!cuenta.esCuentaDemo && <TableCell>{abierta.ip ?? '—'}</TableCell>}
                  {!cuenta.esCuentaDemo && (
                    <TableCell>
                      {abierta.esLaActual ? (
                        <span className="text-sm text-muted-foreground">Esta sesión</span>
                      ) : (
                        <BotonCerrarSesionPropia id={abierta.id} navegador={abierta.navegador} />
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
