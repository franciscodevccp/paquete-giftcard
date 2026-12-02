'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import {
  esquemaDeCambioDeClave,
  esquemaDeIngreso,
  esquemaDeRecuperacion,
  esquemaDeRestablecimiento,
  LARGO_MINIMO_DE_FORMA,
  MENSAJE_DE_RECUPERACION,
  RUTA_DE_CAMBIO_OBLIGATORIO,
  RUTA_DE_INGRESO,
  RUTA_DE_INICIO,
  rutaDeRetornoSegura,
} from '@/lib/acceso';
import { cerrarSesion, ingresar } from '@/server/acceso';
import { cambiarClave, restablecerClave, solicitarRecuperacion } from '@/server/contrasenas';
import { ErrorNoAutenticado, type ResultadoDeAccion } from '@/server/errores';
import { obtenerSesion } from '@/server/sesion';

import { definirAccionPublica } from './cliente';

/**
 * Acceso a la plataforma (B.5, B.3, B.7). Son acciones públicas: el ingreso y la recuperación no
 * pueden exigir una sesión, y cerrar sesión o cambiar la propia contraseña no exige un permiso. La
 * que necesita una sesión la comprueba ella misma.
 */

const accionDeIngreso = definirAccionPublica({
  modulo: 'acceso',
  accion: 'INGRESO',
  esquema: esquemaDeIngreso,
  servicio: async ({ correo, clave, volver }) => {
    const { debeCambiarClave } = await ingresar(
      { correo, clave },
      { cabeceras: await headers(), ahora: new Date() },
    );
    redirect(debeCambiarClave ? RUTA_DE_CAMBIO_OBLIGATORIO : rutaDeRetornoSegura(volver));
  },
});

const accionDeCierre = definirAccionPublica({
  modulo: 'acceso',
  accion: 'CIERRE_SESION',
  esquema: z.unknown(),
  servicio: async () => {
    await cerrarSesion(await headers());
    redirect(RUTA_DE_INGRESO);
  },
});

const accionDeRecuperacion = definirAccionPublica({
  modulo: 'acceso',
  accion: 'RECUPERACION_SOLICITADA',
  esquema: esquemaDeRecuperacion,
  servicio: async ({ correo }) => {
    await solicitarRecuperacion({ correo }, { cabeceras: await headers(), ahora: new Date() });
    return { mensaje: MENSAJE_DE_RECUPERACION };
  },
});

const accionDeRestablecimiento = definirAccionPublica({
  modulo: 'acceso',
  accion: 'CLAVE_RESTABLECIDA',
  esquema: esquemaDeRestablecimiento(LARGO_MINIMO_DE_FORMA),
  servicio: async ({ token, clave }) => {
    await restablecerClave({ token, clave }, { cabeceras: await headers(), ahora: new Date() });
    redirect(`${RUTA_DE_INGRESO}?aviso=clave-restablecida`);
  },
});

const accionDeCambioDeClave = definirAccionPublica({
  modulo: 'acceso',
  accion: 'CLAVE_CAMBIADA',
  esquema: esquemaDeCambioDeClave(LARGO_MINIMO_DE_FORMA),
  servicio: async ({ actual, clave }) => {
    const sesion = await obtenerSesion();
    if (!sesion) throw new ErrorNoAutenticado();
    await cambiarClave(
      { actual, clave },
      { cabeceras: await headers(), ahora: new Date(), sesion },
    );
    // Better Auth cambió la sesión de esta petición por una nueva: la pantalla siguiente se pide
    // de nuevo, ya con su cookie. Tras el cambio obligatorio, la persona sigue a la plataforma.
    redirect(sesion.debeCambiarClave ? RUTA_DE_INICIO : '/mi-cuenta?aviso=clave-cambiada');
  },
});

export async function ingresarALaPlataforma(entrada: unknown): Promise<ResultadoDeAccion<never>> {
  return accionDeIngreso(entrada);
}

/** Se usa como acción de un formulario: siempre termina en `/ingresar`. */
export async function cerrarSesionDeLaPlataforma(): Promise<void> {
  await accionDeCierre(undefined);
  redirect(RUTA_DE_INGRESO);
}

export async function solicitarRecuperacionDeAcceso(
  entrada: unknown,
): Promise<ResultadoDeAccion<{ mensaje: string }>> {
  return accionDeRecuperacion(entrada);
}

export async function restablecerClaveDeAcceso(
  entrada: unknown,
): Promise<ResultadoDeAccion<never>> {
  return accionDeRestablecimiento(entrada);
}

export async function cambiarMiClave(entrada: unknown): Promise<ResultadoDeAccion<never>> {
  return accionDeCambioDeClave(entrada);
}
