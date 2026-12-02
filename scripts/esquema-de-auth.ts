// Configuración que lee la CLI de Better Auth para escribir sus modelos en prisma/schema.prisma.
// La usa `pnpm auth:esquema` (scripts/generar-esquema-de-auth.mjs); la aplicación no la usa.
import { betterAuth } from 'better-auth';

import { opcionesDeEsquemaDeAuth } from '../src/server/auth-opciones';

export const auth = betterAuth({
  ...opcionesDeEsquemaDeAuth,
  emailAndPassword: { enabled: true },
});
