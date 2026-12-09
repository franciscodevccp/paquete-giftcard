-- Alertas y notificaciones (T7.1; docs/04-modelo-de-datos.md, sección 7, y
-- docs/05-reglas-de-negocio.md, sección 6, RN-91 a RN-96).

-- CreateEnum
CREATE TYPE "TipoAlerta" AS ENUM ('RENDICION_PENDIENTE', 'PLAZO_POR_VENCER', 'PLAZO_VENCIDO', 'SALDO_POR_RECUPERAR', 'SALDO_PENDIENTE_DEVOLUCION', 'OBSERVACION_SIN_SUBSANAR', 'TARJETA_POR_VENCER', 'REVISION_PENDIENTE', 'BITACORA_ALTERADA');

-- CreateEnum
CREATE TYPE "SeveridadAlerta" AS ENUM ('INFORMATIVA', 'ADVERTENCIA', 'CRITICA');

-- CreateEnum
CREATE TYPE "EstadoAlerta" AS ENUM ('ACTIVA', 'RESUELTA');

-- CreateTable
CREATE TABLE "regla_alerta" (
    "id" UUID NOT NULL,
    "tipo" "TipoAlerta" NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "canal_plataforma" BOOLEAN NOT NULL DEFAULT true,
    "canal_correo" BOOLEAN NOT NULL DEFAULT true,
    "al_responsable" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3),

    CONSTRAINT "regla_alerta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regla_alerta_rol" (
    "regla_id" UUID NOT NULL,
    "rol_id" UUID NOT NULL,

    CONSTRAINT "regla_alerta_rol_pkey" PRIMARY KEY ("regla_id","rol_id")
);

-- CreateTable
CREATE TABLE "alerta" (
    "id" UUID NOT NULL,
    "tipo" "TipoAlerta" NOT NULL,
    "severidad" "SeveridadAlerta" NOT NULL,
    "clave" TEXT NOT NULL,
    "estado" "EstadoAlerta" NOT NULL DEFAULT 'ACTIVA',
    "unidad_id" UUID NOT NULL,
    "tarjeta_id" UUID,
    "responsable_id" UUID,
    "titulo" TEXT NOT NULL,
    "detalle" TEXT NOT NULL,
    "generada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimo_recordatorio_en" TIMESTAMPTZ(3),
    "resuelta_en" TIMESTAMPTZ(3),

    CONSTRAINT "alerta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notificacion" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "alerta_id" UUID,
    "titulo" TEXT NOT NULL,
    "cuerpo" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "leida_en" TIMESTAMPTZ(3),
    "creada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "regla_alerta_tipo_key" ON "regla_alerta"("tipo");

-- CreateIndex
CREATE INDEX "regla_alerta_rol_rol_id_idx" ON "regla_alerta_rol"("rol_id");

-- CreateIndex
CREATE INDEX "alerta_estado_unidad_id_idx" ON "alerta"("estado", "unidad_id");

-- CreateIndex
CREATE INDEX "alerta_tipo_estado_idx" ON "alerta"("tipo", "estado");

-- CreateIndex
CREATE INDEX "alerta_tarjeta_id_idx" ON "alerta"("tarjeta_id");

-- CreateIndex
CREATE INDEX "alerta_responsable_id_idx" ON "alerta"("responsable_id");

-- CreateIndex
CREATE INDEX "notificacion_usuario_id_creada_en_idx" ON "notificacion"("usuario_id", "creada_en");

-- CreateIndex
CREATE INDEX "notificacion_alerta_id_idx" ON "notificacion"("alerta_id");

-- AddForeignKey
ALTER TABLE "regla_alerta" ADD CONSTRAINT "regla_alerta_actualizado_por_id_fkey" FOREIGN KEY ("actualizado_por_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "regla_alerta_rol" ADD CONSTRAINT "regla_alerta_rol_regla_id_fkey" FOREIGN KEY ("regla_id") REFERENCES "regla_alerta"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "regla_alerta_rol" ADD CONSTRAINT "regla_alerta_rol_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "rol"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "alerta" ADD CONSTRAINT "alerta_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "alerta" ADD CONSTRAINT "alerta_tarjeta_id_fkey" FOREIGN KEY ("tarjeta_id") REFERENCES "tarjeta"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "alerta" ADD CONSTRAINT "alerta_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_alerta_id_fkey" FOREIGN KEY ("alerta_id") REFERENCES "alerta"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Reglas que el esquema de Prisma no expresa.

-- La regla de la bitácora alterada no se desactiva: es un control de seguridad (aviso de T1.6).
ALTER TABLE "regla_alerta" ADD CONSTRAINT "regla_alerta_bitacora_alterada_activa"
  CHECK ("tipo" <> 'BITACORA_ALTERADA' OR "activa");
-- De una regla, la aplicación cambia lo que edita el administrador; el tipo es fijo.
REVOKE UPDATE ON "regla_alerta" FROM giftcard_app;
GRANT UPDATE ("activa", "canal_plataforma", "canal_correo", "al_responsable", "version",
  "actualizado_por_id", "actualizado_en") ON "regla_alerta" TO giftcard_app;
-- Como en `rol_permiso`, quitar un rol destinatario borra su fila, y la fila no se modifica.
REVOKE UPDATE ON "regla_alerta_rol" FROM giftcard_app;
GRANT DELETE ON "regla_alerta_rol" TO giftcard_app;

-- Una sola alerta activa por clave (RN-91). Una resuelta no impide que el mismo caso vuelva a
-- generarse si la condición se cumple de nuevo.
CREATE UNIQUE INDEX "alerta_una_activa_por_clave" ON "alerta" ("clave") WHERE "estado" = 'ACTIVA';
-- La clave empieza con el tipo, y los textos tienen un largo acotado.
ALTER TABLE "alerta" ADD CONSTRAINT "alerta_clave_de_su_tipo"
  CHECK (starts_with("clave", "tipo"::text) AND char_length("clave") <= 300);
ALTER TABLE "alerta" ADD CONSTRAINT "alerta_textos"
  CHECK (
    char_length("titulo") BETWEEN 1 AND 200
    AND char_length("detalle") BETWEEN 1 AND 1000
  );
-- Una alerta de una tarjeta la nombra.
ALTER TABLE "alerta" ADD CONSTRAINT "alerta_de_tarjeta_con_su_tarjeta"
  CHECK (
    "tipo" NOT IN ('RENDICION_PENDIENTE', 'PLAZO_POR_VENCER', 'PLAZO_VENCIDO', 'TARJETA_POR_VENCER')
    OR "tarjeta_id" IS NOT NULL
  );
-- Una alerta Resuelta tiene su fecha de resolución, y una Activa no. Las fechas siguen el orden.
ALTER TABLE "alerta" ADD CONSTRAINT "alerta_resolucion_segun_estado"
  CHECK (("estado" = 'RESUELTA') = ("resuelta_en" IS NOT NULL));
ALTER TABLE "alerta" ADD CONSTRAINT "alerta_fechas_en_orden"
  CHECK (
    ("resuelta_en" IS NULL OR "resuelta_en" >= "generada_en")
    AND ("ultimo_recordatorio_en" IS NULL OR "ultimo_recordatorio_en" >= "generada_en")
  );
-- De una alerta, la aplicación solo cambia el estado, la resolución y el último recordatorio: nadie
-- la cierra a mano (RN-92), y lo demás describe el caso como se generó.
REVOKE UPDATE ON "alerta" FROM giftcard_app;
GRANT UPDATE ("estado", "resuelta_en", "ultimo_recordatorio_en") ON "alerta" TO giftcard_app;

-- La dirección de una notificación es de la plataforma: empieza con una sola barra y no lleva una
-- barra invertida (`chr(92)`), así no lleva a otro sitio.
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_url_interna"
  CHECK (
    left("url", 1) = '/'
    AND left("url", 2) <> '//'
    AND strpos("url", chr(92)) = 0
    AND char_length("url") <= 500
  );
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_textos"
  CHECK (
    char_length("titulo") BETWEEN 1 AND 250
    AND char_length("cuerpo") BETWEEN 1 AND 1000
  );
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_leida_despues_de_creada"
  CHECK ("leida_en" IS NULL OR "leida_en" >= "creada_en");
-- Contador de la campana: las no leídas de cada persona.
CREATE INDEX "notificacion_no_leidas" ON "notificacion" ("usuario_id") WHERE "leida_en" IS NULL;
-- De una notificación, la aplicación solo marca si se leyó.
REVOKE UPDATE ON "notificacion" FROM giftcard_app;
GRANT UPDATE ("leida_en") ON "notificacion" TO giftcard_app;
