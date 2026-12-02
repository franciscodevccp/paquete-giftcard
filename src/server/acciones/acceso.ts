'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { esquemaDeIngreso, RUTA_DE_INGRESO, rutaDeRetornoSegura } from '@/lib/acceso';
import { cerrarSesion, ingresar } from '@/server/acceso';
import type { ResultadoDeAccion } from '@/server/errores';

import { definirAccionPublica } from './cliente';

/**
 * Ingreso y cierre de sesión (B.5, B.3). Son las únicas acciones públicas: no pueden exigir una
 * sesión válida. Al ingresar, Better Auth deja la cookie de la sesión y la acción lleva a la
 * pantalla pedida, o a `/inicio`.
 */

const accionDeIngreso = definirAccionPublica({
  modulo: 'acceso',
  accion: 'INGRESO',
  esquema: esquemaDeIngreso,
  servicio: async ({ correo, clave, volver }) => {
    await ingresar({ correo, clave }, { cabeceras: await headers(), ahora: new Date() });
    redirect(rutaDeRetornoSegura(volver));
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

export async function ingresarALaPlataforma(entrada: unknown): Promise<ResultadoDeAccion<never>> {
  return accionDeIngreso(entrada);
}

/** Se usa como acción de un formulario: siempre termina en `/ingresar`. */
export async function cerrarSesionDeLaPlataforma(): Promise<void> {
  await accionDeCierre(undefined);
  redirect(RUTA_DE_INGRESO);
}
