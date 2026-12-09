-- Saldo disponible y envío a revisión de la rendición (T4.4; E.8, F.1; RN-37, RN-38, RN-43 a RN-48 y
-- RN-69; docs/04-modelo-de-datos.md, «Tarjeta», «Rendicion», «RendicionNivel» y «Documento»).

-- CreateEnum
CREATE TYPE "EstadoNivelRendicion" AS ENUM ('PENDIENTE', 'APROBADO', 'DEVUELTO', 'RECHAZADO');

-- AlterTable
ALTER TABLE "rendicion" ADD COLUMN     "enviada_en" TIMESTAMPTZ(3),
ADD COLUMN     "flujo_id" UUID,
ADD COLUMN     "nivel_actual" INTEGER,
ADD COLUMN     "numero_envio" INTEGER,
ADD COLUMN     "saldo_no_utilizado_declarado" INTEGER,
ADD COLUMN     "total_declarado" INTEGER;

-- AlterTable
ALTER TABLE "tarjeta" ADD COLUMN     "total_aceptado" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "total_en_revision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "total_gastado" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "total_rechazado" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "rendicion_nivel" (
    "id" UUID NOT NULL,
    "rendicion_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "rol_id" UUID NOT NULL,
    "alcance" "AlcanceNivelFlujo" NOT NULL,
    "plazo_dias_habiles" INTEGER NOT NULL,
    "requiere_firma" BOOLEAN NOT NULL,
    "estado" "EstadoNivelRendicion" NOT NULL DEFAULT 'PENDIENTE',

    CONSTRAINT "rendicion_nivel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rendicion_nivel_rol_id_idx" ON "rendicion_nivel"("rol_id");

-- CreateIndex
CREATE UNIQUE INDEX "rendicion_nivel_rendicion_id_orden_key" ON "rendicion_nivel"("rendicion_id", "orden");

-- CreateIndex
CREATE UNIQUE INDEX "documento_rendicion_id_plantilla_key" ON "documento"("rendicion_id", "plantilla");

-- CreateIndex
CREATE INDEX "rendicion_estado_unidad_id_idx" ON "rendicion"("estado", "unidad_id");

-- CreateIndex
CREATE INDEX "rendicion_enviada_en_idx" ON "rendicion"("enviada_en");

-- CreateIndex
CREATE INDEX "rendicion_flujo_id_idx" ON "rendicion"("flujo_id");

-- AddForeignKey
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_flujo_id_fkey" FOREIGN KEY ("flujo_id") REFERENCES "flujo_aprobacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rendicion_nivel" ADD CONSTRAINT "rendicion_nivel_rendicion_id_fkey" FOREIGN KEY ("rendicion_id") REFERENCES "rendicion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rendicion_nivel" ADD CONSTRAINT "rendicion_nivel_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "rol"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Totales de los gastos ya registrados (regla de recálculo): los vigentes son todos menos los
-- anulados. Desde aquí los recalcula `recalcularTotalesTarjeta` en cada cambio.
UPDATE "tarjeta" AS t
SET "total_gastado" = g."gastado",
    "total_en_revision" = g."en_revision",
    "total_aceptado" = g."aceptado",
    "total_rechazado" = g."rechazado"
FROM (
  SELECT
    "tarjeta_id",
    COALESCE(SUM("monto") FILTER (WHERE "estado" <> 'ANULADO'), 0) AS "gastado",
    COALESCE(SUM("monto") FILTER (WHERE "estado" = 'EN_REVISION'), 0) AS "en_revision",
    COALESCE(SUM("monto") FILTER (WHERE "estado" = 'ACEPTADO'), 0) AS "aceptado",
    COALESCE(SUM("monto") FILTER (WHERE "estado" = 'RECHAZADO'), 0) AS "rechazado"
  FROM "gasto"
  GROUP BY "tarjeta_id"
) AS g
WHERE g."tarjeta_id" = t."id";

-- Los totales no son negativos, y sus partes no superan los gastos vigentes.
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_totales_no_negativos"
  CHECK (
    "total_gastado" >= 0 AND "total_en_revision" >= 0 AND "total_aceptado" >= 0
    AND "total_rechazado" >= 0
  );
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_totales_dentro_de_lo_gastado"
  CHECK ("total_en_revision" + "total_aceptado" + "total_rechazado" <= "total_gastado");

-- RN-37 y RN-69: los gastos vigentes no superan el monto de la tarjeta, así que el saldo disponible
-- no queda bajo cero. La fase 6 le suma lo traspasado por reemisión y los reintegros.
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_saldo_disponible"
  CHECK ("monto_inicial" - "total_gastado" >= 0);

-- Envío (RN-44, RN-45): una rendición en borrador o anulada no tiene datos de envío, y una enviada
-- los tiene todos, con el nivel y el envío desde 1 y un total mayor que cero. Cada rama exige sus
-- columnas: un CHECK cuyo resultado es nulo se acepta (docs/07, trampas).
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_envio"
  CHECK (
    (
      "estado" IN ('BORRADOR', 'ANULADA')
      AND num_nonnulls(
        "tipo", "nivel_actual", "flujo_id", "numero_envio", "enviada_en", "total_declarado",
        "saldo_no_utilizado_declarado"
      ) = 0
    )
    OR (
      "estado" IN ('EN_REVISION', 'OBSERVADA', 'ACEPTADA', 'RECHAZADA')
      AND "tipo" IS NOT NULL
      AND "nivel_actual" IS NOT NULL AND "nivel_actual" >= 1
      AND "flujo_id" IS NOT NULL
      AND "numero_envio" IS NOT NULL AND "numero_envio" >= 1
      AND "enviada_en" IS NOT NULL
      AND "total_declarado" IS NOT NULL AND "total_declarado" > 0
    )
  );

-- RN-44: el saldo no utilizado declarado va solo en la rendición final, y no es negativo.
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_saldo_no_utilizado_declarado"
  CHECK (
    (
      "tipo" = 'FINAL'
      AND "saldo_no_utilizado_declarado" IS NOT NULL
      AND "saldo_no_utilizado_declarado" >= 0
    )
    OR ("tipo" IS DISTINCT FROM 'FINAL' AND "saldo_no_utilizado_declarado" IS NULL)
  );

-- La aplicación cambia además lo que pone el envío (T4.4). La revisión de la fase 5 concede lo suyo.
GRANT UPDATE (
  "tipo", "nivel_actual", "flujo_id", "numero_envio", "enviada_en", "total_declarado",
  "saldo_no_utilizado_declarado"
) ON "rendicion" TO giftcard_app;

-- Niveles copiados del flujo (RN-45, RN-51): orden desde 1 y plazo positivo, como en el flujo. La
-- aplicación solo los inserta: la fase 5 concede el cambio de su estado.
ALTER TABLE "rendicion_nivel" ADD CONSTRAINT "rendicion_nivel_orden" CHECK ("orden" >= 1);
ALTER TABLE "rendicion_nivel" ADD CONSTRAINT "rendicion_nivel_plazo" CHECK ("plazo_dias_habiles" >= 1);
REVOKE UPDATE ON "rendicion_nivel" FROM giftcard_app;

-- RN-48: el comprobante de rendición enviada se vincula solo a su rendición. Las demás ramas no
-- cambian (T3.4 y T4.3).
ALTER TABLE "documento" DROP CONSTRAINT "documento_plantilla_de_su_registro";
ALTER TABLE "documento" ADD CONSTRAINT "documento_plantilla_de_su_registro"
  CHECK (
    "plantilla" IS NULL
    OR (
      "plantilla" IN ('COMPROBANTE_ASIGNACION', 'ACTA_ENTREGA')
      AND "asignacion_id" IS NOT NULL
      AND num_nonnulls(
        "traspaso_id", "lote_carga_id", "tarjeta_id", "rendicion_id", "gasto_id", "ticket_id"
      ) = 0
    )
    OR (
      "plantilla" = 'COMPROBANTE_TRASPASO'
      AND "traspaso_id" IS NOT NULL
      AND num_nonnulls(
        "asignacion_id", "lote_carga_id", "tarjeta_id", "rendicion_id", "gasto_id", "ticket_id"
      ) = 0
    )
    OR (
      "plantilla" = 'COMPROBANTE_RENDICION'
      AND "rendicion_id" IS NOT NULL
      AND num_nonnulls(
        "asignacion_id", "traspaso_id", "lote_carga_id", "tarjeta_id", "gasto_id", "ticket_id"
      ) = 0
    )
  );
