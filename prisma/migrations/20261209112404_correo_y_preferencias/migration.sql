-- CreateEnum
CREATE TYPE "ModoCorreo" AS ENUM ('INMEDIATO', 'RESUMEN_DIARIO');

-- CreateEnum
CREATE TYPE "EstadoCorreo" AS ENUM ('EN_COLA', 'ENVIADO', 'ERROR', 'BLOQUEADO_DEMO');

-- CreateEnum
CREATE TYPE "PlantillaCorreo" AS ENUM ('ALERTA', 'RESUMEN_DIARIO', 'ALERTA_DE_PRUEBA', 'RECUPERACION_DE_ACCESO');

-- CreateTable
CREATE TABLE "preferencia_notificacion" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "tipo_alerta" "TipoAlerta" NOT NULL,
    "plataforma" BOOLEAN NOT NULL,
    "correo" BOOLEAN NOT NULL,
    "modo_correo" "ModoCorreo" NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "preferencia_notificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "correo_enviado" (
    "id" UUID NOT NULL,
    "destinatario" TEXT NOT NULL,
    "usuario_id" UUID,
    "asunto" TEXT NOT NULL,
    "plantilla" "PlantillaCorreo" NOT NULL,
    "texto" TEXT,
    "html" TEXT,
    "estado" "EstadoCorreo" NOT NULL DEFAULT 'EN_COLA',
    "id_proveedor" TEXT,
    "error" TEXT,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "alerta_id" UUID,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimo_intento_en" TIMESTAMPTZ(3),
    "enviado_en" TIMESTAMPTZ(3),

    CONSTRAINT "correo_enviado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "preferencia_notificacion_usuario_id_tipo_alerta_key" ON "preferencia_notificacion"("usuario_id", "tipo_alerta");

-- CreateIndex
CREATE INDEX "correo_enviado_estado_creado_en_idx" ON "correo_enviado"("estado", "creado_en");

-- CreateIndex
CREATE INDEX "correo_enviado_creado_en_idx" ON "correo_enviado"("creado_en");

-- CreateIndex
CREATE INDEX "correo_enviado_alerta_id_idx" ON "correo_enviado"("alerta_id");

-- AddForeignKey
ALTER TABLE "preferencia_notificacion" ADD CONSTRAINT "preferencia_notificacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "correo_enviado" ADD CONSTRAINT "correo_enviado_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "correo_enviado" ADD CONSTRAINT "correo_enviado_alerta_id_fkey" FOREIGN KEY ("alerta_id") REFERENCES "alerta"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Reglas que el esquema de Prisma no expresa.

-- «Bitácora alterada» siempre llega en la plataforma: es un control de seguridad (aviso de T1.6).
ALTER TABLE "preferencia_notificacion" ADD CONSTRAINT "preferencia_notificacion_bitacora_en_la_plataforma"
  CHECK ("tipo_alerta" <> 'BITACORA_ALTERADA' OR "plataforma");
-- De una preferencia, la aplicación cambia los canales y el modo; la persona y el tipo son fijos.
REVOKE UPDATE ON "preferencia_notificacion" FROM giftcard_app;
GRANT UPDATE ("plataforma", "correo", "modo_correo", "actualizado_en")
  ON "preferencia_notificacion" TO giftcard_app;

-- Destinatario y asunto con un largo acotado.
ALTER TABLE "correo_enviado" ADD CONSTRAINT "correo_enviado_textos"
  CHECK (
    char_length("destinatario") BETWEEN 3 AND 320
    AND strpos("destinatario", '@') > 1
    AND char_length("asunto") BETWEEN 1 AND 300
    AND ("error" IS NULL OR char_length("error") BETWEEN 1 AND 1000)
  );
-- El contenido de la recuperación de acceso no se guarda: su enlace vale como una contraseña. Los
-- demás correos guardan su texto y su HTML, para enviarlos y reintentarlos.
ALTER TABLE "correo_enviado" ADD CONSTRAINT "correo_enviado_contenido_segun_plantilla"
  CHECK (
    CASE
      WHEN "plantilla" = 'RECUPERACION_DE_ACCESO' THEN "texto" IS NULL AND "html" IS NULL
      ELSE "texto" IS NOT NULL AND "html" IS NOT NULL
    END
  );
-- Un correo de alerta dice qué alerta avisa, y los demás no avisan ninguna.
ALTER TABLE "correo_enviado" ADD CONSTRAINT "correo_enviado_alerta_segun_plantilla"
  CHECK (("plantilla" = 'ALERTA') = ("alerta_id" IS NOT NULL));
-- Un correo Enviado tiene su fecha de envío, y solo él tiene identificador del proveedor. Uno con
-- Error o Bloqueado en la DEMO dice por qué, y uno bloqueado nunca se intentó enviar.
ALTER TABLE "correo_enviado" ADD CONSTRAINT "correo_enviado_estado"
  CHECK (
    ("estado" = 'ENVIADO') = ("enviado_en" IS NOT NULL)
    AND ("id_proveedor" IS NULL OR "estado" = 'ENVIADO')
    AND ("estado" NOT IN ('ERROR', 'BLOQUEADO_DEMO') OR "error" IS NOT NULL)
    AND ("estado" <> 'BLOQUEADO_DEMO' OR "intentos" = 0)
  );
-- Cada intento guarda su fecha, y las fechas siguen el orden.
ALTER TABLE "correo_enviado" ADD CONSTRAINT "correo_enviado_intentos"
  CHECK (
    "intentos" BETWEEN 0 AND 10
    AND ("intentos" = 0) = ("ultimo_intento_en" IS NULL)
    AND ("ultimo_intento_en" IS NULL OR "ultimo_intento_en" >= "creado_en")
    AND ("enviado_en" IS NULL OR "enviado_en" >= "creado_en")
  );
-- Los pendientes de envío, para la tarea que los reintenta.
CREATE INDEX "correo_enviado_en_cola" ON "correo_enviado" ("creado_en") WHERE "estado" = 'EN_COLA';
-- De un correo, la aplicación solo cambia su estado y sus intentos: el destinatario, el asunto y el
-- contenido quedan como se encolaron.
REVOKE UPDATE ON "correo_enviado" FROM giftcard_app;
GRANT UPDATE ("estado", "id_proveedor", "error", "intentos", "ultimo_intento_en", "enviado_en")
  ON "correo_enviado" TO giftcard_app;
