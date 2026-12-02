import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';

import { registrarAcceso } from './auditoria/registro-de-accesos';
import { opcionesDeEsquemaDeAuth } from './auth-opciones';
import { calcularHashDeClave, verificarClave } from './claves';
import { db } from './db';
import { entorno } from './entorno';
import { registro } from './registro';

/**
 * Better Auth (B.5, B.3; docs/08-seguridad.md, secciones 1 y 2).
 *
 * - Correo y contraseña, con hash Argon2id (src/server/claves.ts) y sin registro público.
 * - La sesión vive como máximo 12 horas, sin renovarse con el uso: así lo dice también la cookie.
 *   La expiración por inactividad la controla src/server/servicios/acceso.ts en cada petición.
 * - Cookie `HttpOnly`, `SameSite=Lax` y, con HTTPS, `Secure` y prefijo `__Secure-`.
 * - No se publican sus rutas HTTP (`/api/auth/*`): el ingreso y el cierre pasan por las acciones de
 *   servidor de src/server/acciones/acceso.ts, que aplican el bloqueo por intentos, el límite por IP
 *   y el registro de accesos. Nadie puede saltarse esos controles llamando a Better Auth directo.
 *
 * Se crea en el primer uso, como el cliente de Prisma, para que `next build` no necesite el entorno.
 */

/** Vida máxima de una sesión, con o sin actividad (docs/08-seguridad.md, sección 2). */
export const VIDA_MAXIMA_DE_SESION_SEGUNDOS = 12 * 60 * 60;

function crearAuth() {
  const { BETTER_AUTH_SECRET, BETTER_AUTH_URL, NEXT_PUBLIC_NOMBRE_PLATAFORMA } = entorno();

  return betterAuth({
    ...opcionesDeEsquemaDeAuth,
    appName: NEXT_PUBLIC_NOMBRE_PLATAFORMA,
    secret: BETTER_AUTH_SECRET,
    baseURL: BETTER_AUTH_URL,
    database: prismaAdapter(db, { provider: 'postgresql' }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      password: {
        hash: calcularHashDeClave,
        verify: ({ hash, password }) => verificarClave(hash, password),
      },
    },
    session: {
      expiresIn: VIDA_MAXIMA_DE_SESION_SEGUNDOS,
      disableSessionRefresh: true,
      // Sin copia de la sesión en la cookie: una sesión revocada deja de valer en el acto.
      cookieCache: { enabled: false },
    },
    advanced: {
      ...opcionesDeEsquemaDeAuth.advanced,
      cookiePrefix: 'giftcard',
      // La IP sale solo de la cabecera que fija el nginx del servidor.
      ipAddress: { ipAddressHeaders: ['x-real-ip'] },
    },
    // Sin rutas HTTP no hay nada que limitar aquí: los límites de uso están en src/server/limites.ts.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    logger: {
      level: 'error',
      log: (nivel, mensaje, ...detalles) => {
        registro[nivel]({ origen: 'better-auth', detalles }, mensaje);
      },
    },
    databaseHooks: {
      session: {
        delete: {
          // Cierre de sesión y sesiones vencidas que Better Auth borra al recibirlas. Las que borra
          // la plataforma (inactividad, limpieza periódica) se registran donde se borran.
          after: async (sesion, contexto) => {
            const cabeceras = contexto?.headers;
            await registrarAcceso(db, {
              evento:
                contexto?.path === '/sign-out'
                  ? 'CIERRE_SESION'
                  : sesion.expiresAt <= new Date()
                    ? 'SESION_EXPIRADA'
                    : 'SESIONES_REVOCADAS',
              usuarioId: sesion.userId,
              ip: cabeceras?.get('x-real-ip') ?? sesion.ipAddress ?? null,
              agenteUsuario: cabeceras?.get('user-agent') ?? sesion.userAgent ?? null,
            });
          },
        },
      },
    },
    // Escribe las cookies de la sesión desde las acciones de servidor. Debe ir al final.
    plugins: [nextCookies()],
  });
}

type Auth = ReturnType<typeof crearAuth>;

// Una instancia por proceso, también con la recarga en caliente de `next dev`.
const proceso = globalThis as typeof globalThis & { authDeLaPlataforma?: Auth };

export function auth(): Auth {
  proceso.authDeLaPlataforma ??= crearAuth();
  return proceso.authDeLaPlataforma;
}
