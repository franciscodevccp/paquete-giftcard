-- T1.2 · Contraseñas y recuperación de acceso (B.7).
-- docs/04-modelo-de-datos.md («Campos adicionales de `user`») y docs/08-seguridad.md (sección 1).
-- La columna la escribió la CLI de Better Auth (`pnpm auth:esquema`).

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "debeCambiarClave" BOOLEAN NOT NULL DEFAULT false;

-- Los enlaces de recuperación se guardan en `verification` y se borran al usarlos: así sirven una
-- sola vez (docs/07, «Base de datos»).
GRANT DELETE ON "verification" TO giftcard_app;
