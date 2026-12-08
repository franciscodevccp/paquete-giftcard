-- Entrega y recepción (T3.3; docs/04-modelo-de-datos.md, «Tarjeta», «MovimientoTarjeta»,
-- «Asignacion» y «Beneficiario», y docs/05-reglas-de-negocio.md, RN-30 a RN-32 y S-04).
-- Desde la revisión de T3.2, el código del beneficiario es único en su unidad, no en toda la
-- institución: el mismo código en otra residencia es otro beneficiario, y nadie lo ve fuera de su
-- alcance (docs/03, «Reglas de alcance»). El índice único nuevo empieza por la unidad, así que
-- reemplaza también al índice por unidad.

-- DropIndex
DROP INDEX "beneficiario_codigo_key";

-- DropIndex
DROP INDEX "beneficiario_unidad_id_idx";

-- AlterTable
ALTER TABLE "asignacion" ADD COLUMN     "entregado_por_id" UUID,
ADD COLUMN     "fecha_entrega" DATE,
ADD COLUMN     "fecha_limite_rendicion" DATE,
ADD COLUMN     "recepcion_confirmada_en" TIMESTAMPTZ(3),
ADD COLUMN     "recibido_por_id" UUID;

-- AlterTable
ALTER TABLE "tarjeta" ADD COLUMN     "fecha_entrega" DATE,
ADD COLUMN     "fecha_limite_rendicion" DATE,
ADD COLUMN     "responsable_custodia_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "beneficiario_unidad_id_codigo_key" ON "beneficiario"("unidad_id", "codigo");

-- CreateIndex
CREATE INDEX "tarjeta_responsable_custodia_id_idx" ON "tarjeta"("responsable_custodia_id");

-- AddForeignKey
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_responsable_custodia_id_fkey" FOREIGN KEY ("responsable_custodia_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_entregado_por_id_fkey" FOREIGN KEY ("entregado_por_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_recibido_por_id_fkey" FOREIGN KEY ("recibido_por_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Reglas que el esquema de Prisma no expresa.

-- Desde la entrega, la tarjeta está a cargo de una persona, con el día de la entrega y la fecha
-- límite de rendición: están los tres o no está ninguno, y la fecha límite es posterior a la entrega.
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_entrega_completa"
  CHECK (
    ("responsable_custodia_id" IS NULL) = ("fecha_entrega" IS NULL)
    AND ("fecha_entrega" IS NULL) = ("fecha_limite_rendicion" IS NULL)
  );
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_plazo_de_rendicion"
  CHECK ("fecha_limite_rendicion" > "fecha_entrega");

-- La entrega de una asignación tiene su día, quién entregó, quién recibió y la fecha límite de
-- rendición, o no tiene ninguno.
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_entrega_completa"
  CHECK (
    ("fecha_entrega" IS NULL) = ("entregado_por_id" IS NULL)
    AND ("fecha_entrega" IS NULL) = ("recibido_por_id" IS NULL)
    AND ("fecha_entrega" IS NULL) = ("fecha_limite_rendicion" IS NULL)
  );
-- Entregan y reciben dos personas distintas.
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_entrega_personas_distintas"
  CHECK ("entregado_por_id" <> "recibido_por_id");
-- La entrega no es anterior al día de la asignación en Chile, y la fecha límite es posterior a ella.
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_entrega_fechas"
  CHECK (
    "fecha_entrega" >= ("fecha_asignacion" AT TIME ZONE 'America/Santiago')::DATE
    AND "fecha_limite_rendicion" > "fecha_entrega"
  );
-- Una asignación Emitida no tiene entrega ni recepción; una Entregada tiene entrega y no recepción;
-- una Recibida tiene las dos, y en una Anulada la recepción exige la entrega.
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_entrega_segun_estado"
  CHECK (
    CASE "estado"
      WHEN 'EMITIDA' THEN "fecha_entrega" IS NULL AND "recepcion_confirmada_en" IS NULL
      WHEN 'ENTREGADA' THEN "fecha_entrega" IS NOT NULL AND "recepcion_confirmada_en" IS NULL
      WHEN 'RECIBIDA' THEN "fecha_entrega" IS NOT NULL AND "recepcion_confirmada_en" IS NOT NULL
      ELSE "recepcion_confirmada_en" IS NULL OR "fecha_entrega" IS NOT NULL
    END
  );

-- Los movimientos «Entrega» y «Recepción» llevan siempre la unidad que custodia la tarjeta, quien
-- recibe y la asignación; la entrega, además, quien entrega, distinto de quien recibe (docs/04,
-- «MovimientoTarjeta»).
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_entrega"
  CHECK (
    "tipo" NOT IN ('ENTREGA', 'RECEPCION') OR (
      "unidad_origen_id" IS NOT NULL AND "unidad_destino_id" IS NOT NULL
      AND "responsable_destino_id" IS NOT NULL
      AND "referencia_tipo" = 'Asignacion' AND "referencia_id" IS NOT NULL
      AND (
        "tipo" <> 'ENTREGA' OR (
          "responsable_origen_id" IS NOT NULL
          AND "responsable_origen_id" <> "responsable_destino_id"
        )
      )
    )
  );
