import { NextResponse, type NextRequest } from 'next/server';

import {
  RUTA_DE_CAMBIO_OBLIGATORIO,
  RUTA_DE_INGRESO,
  RUTA_DE_RECUPERACION,
  RUTA_DE_RESTABLECIMIENTO,
} from '@/lib/acceso';
import { INDICACION_A_LOS_BUSCADORES } from '@/lib/demo';
import { validarSesion, type SesionValida } from '@/server/acceso';
import { entorno } from '@/server/entorno';
import { generarNonce, politicaDeContenido } from '@/server/politica-de-contenido';
import { registro } from '@/server/registro';

/**
 * Interceptor de peticiones de Next.js 16.
 *
 * - Genera un nonce nuevo en cada petición, lo pasa a Next.js, que lo pone en sus scripts, y
 *   devuelve la política de contenido. Las demás cabeceras de seguridad van en next.config.mts.
 * - Sin una sesión válida, toda pantalla de la plataforma lleva a `/ingresar`, que vuelve después a
 *   la pantalla pedida (docs/06-modulos-y-pantallas.md, «Pantallas de estado»). La sesión se valida
 *   en cada petición, también al navegar dentro de la plataforma: así vence por inactividad aunque
 *   la página no se recargue. Las acciones de servidor la comprueban ellas mismas.
 * - Quien debe cambiar su contraseña solo llega a `/cambiar-clave` hasta que la cambie (B.7).
 * - En la DEMO, cada respuesta pide a los buscadores que no la indexen (`X-Robots-Tag`, T14.2), y
 *   `robots.txt` se entrega sin sesión.
 */

/** Pantallas que se ven sin sesión. */
const RUTAS_PUBLICAS = [
  RUTA_DE_INGRESO,
  RUTA_DE_RECUPERACION,
  RUTA_DE_RESTABLECIMIENTO,
  '/mantencion',
  '/robots.txt',
];

function esPublica(ruta: string): boolean {
  return RUTAS_PUBLICAS.some((publica) => ruta === publica || ruta.startsWith(`${publica}/`));
}

async function sesionDe(peticion: NextRequest): Promise<SesionValida | null> {
  try {
    return await validarSesion(peticion.headers, new Date());
  } catch (error) {
    // Si no se puede validar, no se deja pasar.
    registro.error({ err: error }, 'No se pudo validar la sesión');
    return null;
  }
}

/** Dirección de `/ingresar` con la pantalla a la que se vuelve después de entrar. */
function direccionDeIngreso(peticion: NextRequest): URL {
  const destino = new URL(RUTA_DE_INGRESO, entorno().APP_URL);
  const { pathname, searchParams } = peticion.nextUrl;
  if (pathname !== '/') {
    const consulta = new URLSearchParams(searchParams);
    // Parámetro interno de las navegaciones de Next.js.
    consulta.delete('_rsc');
    const texto = consulta.toString();
    destino.searchParams.set('volver', texto ? `${pathname}?${texto}` : pathname);
  }
  return destino;
}

/** Cabeceras de cada respuesta: la política de contenido y, en la DEMO, la de los buscadores. */
function conCabeceras(respuesta: NextResponse, politica: string): NextResponse {
  respuesta.headers.set('Content-Security-Policy', politica);
  if (entorno().ENTORNO === 'demo') {
    respuesta.headers.set('X-Robots-Tag', INDICACION_A_LOS_BUSCADORES);
  }
  return respuesta;
}

export async function proxy(peticion: NextRequest) {
  const nonce = generarNonce();
  const politica = politicaDeContenido(nonce, process.env.NODE_ENV === 'development');

  const ruta = peticion.nextUrl.pathname;
  if (!esPublica(ruta) && !peticion.headers.has('next-action')) {
    const sesion = await sesionDe(peticion);
    const destino = !sesion
      ? direccionDeIngreso(peticion)
      : sesion.debeCambiarClave && ruta !== RUTA_DE_CAMBIO_OBLIGATORIO
        ? new URL(RUTA_DE_CAMBIO_OBLIGATORIO, entorno().APP_URL)
        : null;
    if (destino) return conCabeceras(NextResponse.redirect(destino), politica);
  }

  const cabecerasDePeticion = new Headers(peticion.headers);
  cabecerasDePeticion.set('x-nonce', nonce);
  cabecerasDePeticion.set('Content-Security-Policy', politica);

  return conCabeceras(NextResponse.next({ request: { headers: cabecerasDePeticion } }), politica);
}

export const config = {
  matcher: [
    {
      // Sin rutas API, archivos estáticos ni precargas de enlaces, que no necesitan la política.
      // Las precargas de pantallas de la plataforma las protege su propia estructura, que exige
      // la sesión (src/app/(plataforma)/layout.tsx).
      source: '/((?!api|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
