-- CreateEnum
CREATE TYPE "ResultadoEvento" AS ENUM ('OK', 'DENEGADO', 'ERROR');

-- CreateTable
CREATE TABLE "evento_auditoria" (
    "id" BIGSERIAL NOT NULL,
    "fecha" TIMESTAMPTZ(3) NOT NULL,
    "usuario_id" UUID,
    "usuario_nombre" TEXT,
    "rol_nombre" TEXT,
    "modulo" TEXT NOT NULL,
    "accion" TEXT NOT NULL,
    "entidad_tipo" TEXT,
    "entidad_id" TEXT,
    "entidad_folio" TEXT,
    "descripcion" TEXT NOT NULL,
    "datos_antes" JSONB,
    "datos_despues" JSONB,
    "resultado" "ResultadoEvento" NOT NULL,
    "ip" TEXT,
    "agente_usuario" TEXT,
    "hash_anterior" TEXT,
    "hash" TEXT NOT NULL,

    CONSTRAINT "evento_auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cadena_auditoria" (
    "id" INTEGER NOT NULL,
    "ultimo_hash" TEXT,
    "eventos" BIGINT NOT NULL DEFAULT 0,
    "actualizada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cadena_auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "evento_auditoria_fecha_idx" ON "evento_auditoria"("fecha");

-- CreateIndex
CREATE INDEX "evento_auditoria_usuario_id_fecha_idx" ON "evento_auditoria"("usuario_id", "fecha");

-- CreateIndex
CREATE INDEX "evento_auditoria_entidad_tipo_entidad_id_idx" ON "evento_auditoria"("entidad_tipo", "entidad_id");

-- AddForeignKey
ALTER TABLE "evento_auditoria" ADD CONSTRAINT "evento_auditoria_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- La bitácora solo admite inserciones (docs/08, sección 7). La aplicación puede leerla e insertar,
-- pero no modificarla ni borrarla, y el disparador rechaza cualquier cambio o borrado, también del
-- dueño de la tabla. La función solo_insercion() es la del registro de accesos (T1.1).
REVOKE UPDATE ON "evento_auditoria" FROM giftcard_app;

CREATE TRIGGER evento_auditoria_solo_insercion
  BEFORE UPDATE OR DELETE ON "evento_auditoria"
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();

-- Las huellas son SHA-256 en hexadecimal (docs/04, «EventoAuditoria»).
ALTER TABLE "evento_auditoria" ADD CONSTRAINT "evento_auditoria_hash_sha256"
  CHECK ("hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "evento_auditoria" ADD CONSTRAINT "evento_auditoria_hash_anterior_sha256"
  CHECK ("hash_anterior" IS NULL OR "hash_anterior" ~ '^[0-9a-f]{64}$');

-- Una sola punta de la cadena de huellas (docs/04, «CadenaAuditoria»).
ALTER TABLE "cadena_auditoria" ADD CONSTRAINT "cadena_auditoria_una_sola_fila" CHECK ("id" = 1);
ALTER TABLE "cadena_auditoria" ADD CONSTRAINT "cadena_auditoria_eventos_no_negativos"
  CHECK ("eventos" >= 0);
ALTER TABLE "cadena_auditoria" ADD CONSTRAINT "cadena_auditoria_ultimo_hash_sha256"
  CHECK ("ultimo_hash" IS NULL OR "ultimo_hash" ~ '^[0-9a-f]{64}$');
