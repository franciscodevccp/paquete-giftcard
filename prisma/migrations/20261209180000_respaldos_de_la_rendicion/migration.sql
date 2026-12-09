-- Respaldos de la rendición y de sus gastos (T4.3; docs/04-modelo-de-datos.md, «Documento»; E.4 a
-- E.6, RN-102), y el vínculo de los adjuntos de un ticket (K.4), que carga el módulo de soporte.

-- AlterTable
ALTER TABLE "documento" ADD COLUMN     "gasto_id" UUID,
ADD COLUMN     "rendicion_id" UUID,
ADD COLUMN     "ticket_id" UUID;

-- CreateIndex
CREATE INDEX "documento_rendicion_id_idx" ON "documento"("rendicion_id");

-- CreateIndex
CREATE INDEX "documento_gasto_id_idx" ON "documento"("gasto_id");

-- CreateIndex
CREATE INDEX "documento_ticket_id_idx" ON "documento"("ticket_id");

-- CreateIndex. La usa la clave foránea compuesta del respaldo de un gasto.
CREATE UNIQUE INDEX "gasto_id_rendicion_id_key" ON "gasto"("id", "rendicion_id");

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_rendicion_id_fkey" FOREIGN KEY ("rendicion_id") REFERENCES "rendicion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey. El respaldo de un gasto es de la rendición de ese gasto.
ALTER TABLE "documento" ADD CONSTRAINT "documento_gasto_id_rendicion_id_fkey" FOREIGN KEY ("gasto_id", "rendicion_id") REFERENCES "gasto"("id", "rendicion_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "ticket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Vínculo (RN-102): al menos un registro. T4.3 suma la rendición, el gasto y el ticket.
ALTER TABLE "documento" DROP CONSTRAINT "documento_vinculado";
ALTER TABLE "documento" ADD CONSTRAINT "documento_vinculado"
  CHECK (
    num_nonnulls(
      "lote_carga_id", "asignacion_id", "traspaso_id", "tarjeta_id", "rendicion_id", "gasto_id",
      "ticket_id"
    ) >= 1
  );

-- El respaldo de un gasto trae su rendición: sin ella, la clave foránea compuesta no se comprobaría
-- (una clave compuesta con un valor nulo no se revisa).
ALTER TABLE "documento" ADD CONSTRAINT "documento_gasto_con_su_rendicion"
  CHECK ("gasto_id" IS NULL OR "rendicion_id" IS NOT NULL);

-- Un respaldo de la rendición y un adjunto de un ticket no tienen otro vínculo.
ALTER TABLE "documento" ADD CONSTRAINT "documento_respaldo_solo_de_su_rendicion"
  CHECK (
    "rendicion_id" IS NULL
    OR num_nonnulls("lote_carga_id", "asignacion_id", "traspaso_id", "tarjeta_id", "ticket_id") = 0
  );
ALTER TABLE "documento" ADD CONSTRAINT "documento_adjunto_solo_de_su_ticket"
  CHECK (
    "ticket_id" IS NULL
    OR num_nonnulls(
      "lote_carga_id", "asignacion_id", "traspaso_id", "tarjeta_id", "rendicion_id", "gasto_id"
    ) = 0
  );

-- Un documento generado tiene un solo vínculo, el de su plantilla: tampoco una rendición, un gasto
-- ni un ticket. T5.4 y la fase 6 suman las plantillas de la rendición y de los movimientos.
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
  );

-- La aplicación sigue sin modificar las filas de `documento` (T3.4): un respaldo se agrega, y T8.2
-- trae su anulación y sus versiones.
