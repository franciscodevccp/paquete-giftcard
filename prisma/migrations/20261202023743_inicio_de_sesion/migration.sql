-- T1.1 · Inicio de sesión (B.5, B.3).
-- docs/04-modelo-de-datos.md («Campos adicionales de `user`» y «RegistroAcceso») y docs/08-seguridad.md
-- (secciones 1 y 2). Las tablas user, session, account y verification las escribió la CLI de Better
-- Auth desde scripts/esquema-de-auth.ts.

-- CreateEnum
CREATE TYPE "EventoAcceso" AS ENUM ('INGRESO_OK', 'INGRESO_FALLIDO', 'CIERRE_SESION', 'SESION_EXPIRADA', 'BLOQUEO_AUTOMATICO', 'BLOQUEO_MANUAL', 'DESBLOQUEO', 'RECUPERACION_SOLICITADA', 'CLAVE_CAMBIADA', 'MFA_OK', 'MFA_FALLIDO', 'SSO_OK', 'SSO_RECHAZADO', 'SESIONES_REVOCADAS');

-- CreateEnum
CREATE TYPE "MetodoAcceso" AS ENUM ('CLAVE', 'SSO');

-- CreateTable
CREATE TABLE "user" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "intentosFallidos" INTEGER NOT NULL DEFAULT 0,
    "bloqueadoHasta" TIMESTAMP(3),
    "ultimoAccesoEn" TIMESTAMP(3),

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" UUID NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registro_acceso" (
    "id" UUID NOT NULL,
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario_id" UUID,
    "correo_intentado" TEXT,
    "evento" "EventoAcceso" NOT NULL,
    "metodo" "MetodoAcceso",
    "ip" TEXT,
    "agente_usuario" TEXT,
    "detalle" JSONB,

    CONSTRAINT "registro_acceso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE INDEX "session_userId_idx" ON "session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_key" ON "session"("token");

-- CreateIndex
CREATE INDEX "account_userId_idx" ON "account"("userId");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- CreateIndex
CREATE INDEX "registro_acceso_fecha_idx" ON "registro_acceso"("fecha");

-- CreateIndex
CREATE INDEX "registro_acceso_usuario_id_fecha_idx" ON "registro_acceso"("usuario_id", "fecha");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registro_acceso" ADD CONSTRAINT "registro_acceso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reglas que el esquema de Prisma no expresa.

-- Better Auth busca el correo en minúsculas al ingresar: se guarda siempre así.
ALTER TABLE "user" ADD CONSTRAINT "user_email_en_minusculas" CHECK ("email" = lower("email"));
ALTER TABLE "user" ADD CONSTRAINT "user_estado_valido"
  CHECK ("estado" IN ('ACTIVO', 'BLOQUEADO', 'INACTIVO'));
ALTER TABLE "user" ADD CONSTRAINT "user_intentos_fallidos_no_negativos"
  CHECK ("intentosFallidos" >= 0);

-- Las sesiones se borran al cerrarlas, al vencer y al revocarlas (docs/07, «Base de datos»).
GRANT DELETE ON "session" TO giftcard_app;

-- El registro de accesos solo admite inserciones (docs/07, «Base de datos»). La aplicación no puede
-- modificarlo, y un disparador rechaza cualquier cambio o borrado, también del dueño de la tabla.
-- La bitácora (T1.6) usa la misma función.
REVOKE UPDATE ON "registro_acceso" FROM giftcard_app;

CREATE FUNCTION solo_insercion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La tabla % solo admite inserciones', TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END
$$;

CREATE TRIGGER registro_acceso_solo_insercion
  BEFORE UPDATE OR DELETE ON "registro_acceso"
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
