import { NextResponse, type NextRequest } from 'next/server';

import { generarNonce, politicaDeContenido } from '@/server/politica-de-contenido';

/**
 * Interceptor de peticiones de Next.js 16. Genera un nonce nuevo en cada petición, lo pasa a
 * Next.js, que lo pone en sus scripts, y devuelve la política de contenido. Las demás cabeceras de
 * seguridad van en next.config.mts. La tarea T1.1 agrega aquí la redirección a /ingresar.
 */
export function proxy(peticion: NextRequest) {
  const nonce = generarNonce();
  const politica = politicaDeContenido(nonce, process.env.NODE_ENV === 'development');

  const cabecerasDePeticion = new Headers(peticion.headers);
  cabecerasDePeticion.set('x-nonce', nonce);
  cabecerasDePeticion.set('Content-Security-Policy', politica);

  const respuesta = NextResponse.next({ request: { headers: cabecerasDePeticion } });
  respuesta.headers.set('Content-Security-Policy', politica);
  return respuesta;
}

export const config = {
  matcher: [
    {
      // Sin rutas API, archivos estáticos ni precargas de enlaces, que no necesitan la política.
      source: '/((?!api|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
