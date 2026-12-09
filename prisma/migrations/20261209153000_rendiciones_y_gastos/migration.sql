-- Rendición y gastos (T4.2; docs/04-modelo-de-datos.md, «Rendicion» y «Gasto», y
-- docs/05-reglas-de-negocio.md, RN-32, RN-35, RN-36, RN-40 y RN-47).

-- Folio `REN-AAAA-NNNNNN` (docs/04, «Convenciones»), como el de las asignaciones: el correlativo sale
-- de una secuencia que no se reinicia cada año, y un disparador pone el año, en Chile, de la fecha de
-- creación de la rendición.
CREATE SEQUENCE "folio_rendicion_seq" AS BIGINT START 1;

CREATE FUNCTION folio_rendicion() RETURNS TEXT
  LANGUAGE sql VOLATILE
  AS $$
    SELECT 'REN-' || to_char(now() AT TIME ZONE 'America/Santiago', 'YYYY') || '-'
      || lpad(siguiente.numero::TEXT, greatest(6, char_length(siguiente.numero::TEXT)), '0')
    FROM (SELECT nextval('folio_rendicion_seq') AS numero) AS siguiente
  $$;

-- CreateEnum
CREATE TYPE "EstadoRendicion" AS ENUM ('BORRADOR', 'EN_REVISION', 'OBSERVADA', 'ACEPTADA', 'RECHAZADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "TipoRendicion" AS ENUM ('PARCIAL', 'FINAL');

-- CreateEnum
CREATE TYPE "EstadoGasto" AS ENUM ('REGISTRADO', 'EN_REVISION', 'ACEPTADO', 'OBSERVADO', 'RECHAZADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "TipoDocumentoGasto" AS ENUM ('BOLETA', 'FACTURA', 'COMPROBANTE', 'OTRO');

-- CreateTable
CREATE TABLE "rendicion" (
    "id" UUID NOT NULL,
    "folio" TEXT NOT NULL DEFAULT folio_rendicion(),
    "tarjeta_id" UUID NOT NULL,
    "asignacion_id" UUID NOT NULL,
    "unidad_id" UUID NOT NULL,
    "responsable_id" UUID NOT NULL,
    "tipo" "TipoRendicion",
    "estado" "EstadoRendicion" NOT NULL DEFAULT 'BORRADOR',
    "motivo_anulacion" TEXT,
    "anulada_en" TIMESTAMPTZ(3),
    "anulada_por_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rendicion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gasto" (
    "id" UUID NOT NULL,
    "rendicion_id" UUID NOT NULL,
    "tarjeta_id" UUID NOT NULL,
    "fecha_utilizacion" DATE NOT NULL,
    "descripcion" TEXT NOT NULL,
    "categoria_id" UUID NOT NULL,
    "monto" INTEGER NOT NULL,
    "tipo_documento" "TipoDocumentoGasto" NOT NULL,
    "numero_documento" TEXT,
    "estado" "EstadoGasto" NOT NULL DEFAULT 'REGISTRADO',
    "motivo_anulacion" TEXT,
    "anulado_en" TIMESTAMPTZ(3),
    "anulado_por_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "gasto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rendicion_folio_key" ON "rendicion"("folio");

-- CreateIndex
CREATE INDEX "rendicion_unidad_id_creado_en_idx" ON "rendicion"("unidad_id", "creado_en");

-- CreateIndex
CREATE INDEX "rendicion_responsable_id_idx" ON "rendicion"("responsable_id");

-- CreateIndex
CREATE INDEX "rendicion_tarjeta_id_idx" ON "rendicion"("tarjeta_id");

-- CreateIndex
CREATE INDEX "rendicion_asignacion_id_idx" ON "rendicion"("asignacion_id");

-- CreateIndex
CREATE UNIQUE INDEX "rendicion_id_tarjeta_id_key" ON "rendicion"("id", "tarjeta_id");

-- CreateIndex
CREATE INDEX "gasto_rendicion_id_fecha_utilizacion_idx" ON "gasto"("rendicion_id", "fecha_utilizacion");

-- CreateIndex
CREATE INDEX "gasto_tarjeta_id_estado_idx" ON "gasto"("tarjeta_id", "estado");

-- CreateIndex
CREATE INDEX "gasto_categoria_id_idx" ON "gasto"("categoria_id");

-- AddForeignKey
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_tarjeta_id_fkey" FOREIGN KEY ("tarjeta_id") REFERENCES "tarjeta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_asignacion_id_fkey" FOREIGN KEY ("asignacion_id") REFERENCES "asignacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_anulada_por_id_fkey" FOREIGN KEY ("anulada_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gasto" ADD CONSTRAINT "gasto_rendicion_id_tarjeta_id_fkey" FOREIGN KEY ("rendicion_id", "tarjeta_id") REFERENCES "rendicion"("id", "tarjeta_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gasto" ADD CONSTRAINT "gasto_tarjeta_id_fkey" FOREIGN KEY ("tarjeta_id") REFERENCES "tarjeta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gasto" ADD CONSTRAINT "gasto_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "item_catalogo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gasto" ADD CONSTRAINT "gasto_anulado_por_id_fkey" FOREIGN KEY ("anulado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gasto" ADD CONSTRAINT "gasto_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TRIGGER rendicion_folio_con_el_anio_de_su_fecha
  BEFORE INSERT ON "rendicion"
  FOR EACH ROW EXECUTE FUNCTION folio_con_el_anio_de_su_fecha('creado_en');

-- RN-47: una tarjeta tiene a lo más una rendición abierta (Borrador, En revisión u Observada).
CREATE UNIQUE INDEX "rendicion_una_abierta_por_tarjeta"
  ON "rendicion" ("tarjeta_id")
  WHERE "estado" IN ('BORRADOR', 'EN_REVISION', 'OBSERVADA');

-- Anular un borrador (supuestos de T4.2): el estado, el motivo, cuándo y quién van juntos.
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_anulacion"
  CHECK (
    ("estado" = 'ANULADA') = ("anulada_en" IS NOT NULL)
    AND ("anulada_en" IS NULL) = ("motivo_anulacion" IS NULL)
    AND ("anulada_en" IS NULL) = ("anulada_por_id" IS NULL)
  );
ALTER TABLE "rendicion" ADD CONSTRAINT "rendicion_motivo_anulacion_largo"
  CHECK ("motivo_anulacion" IS NULL OR char_length("motivo_anulacion") BETWEEN 10 AND 500);

-- Gasto (RN-35): monto positivo, descripción obligatoria (E.2) y número de documento acotado.
ALTER TABLE "gasto" ADD CONSTRAINT "gasto_monto_positivo" CHECK ("monto" > 0);
ALTER TABLE "gasto" ADD CONSTRAINT "gasto_descripcion_largo"
  CHECK (char_length(btrim("descripcion")) BETWEEN 3 AND 500);
ALTER TABLE "gasto" ADD CONSTRAINT "gasto_numero_documento_largo"
  CHECK ("numero_documento" IS NULL OR char_length(btrim("numero_documento")) BETWEEN 1 AND 30);

-- Quitar un gasto es una anulación lógica (RN-40): el estado, el motivo, cuándo y quién van juntos.
ALTER TABLE "gasto" ADD CONSTRAINT "gasto_anulacion"
  CHECK (
    ("estado" = 'ANULADO') = ("anulado_en" IS NOT NULL)
    AND ("anulado_en" IS NULL) = ("motivo_anulacion" IS NULL)
    AND ("anulado_en" IS NULL) = ("anulado_por_id" IS NULL)
  );
ALTER TABLE "gasto" ADD CONSTRAINT "gasto_motivo_anulacion_largo"
  CHECK ("motivo_anulacion" IS NULL OR char_length("motivo_anulacion") BETWEEN 10 AND 500);

-- La aplicación cambia solo lo que cambia una rendición o un gasto: nunca su tarjeta, su rendición,
-- su responsable, su unidad, su folio ni quién y cuándo lo creó. Cada tarea que agregue un cambio
-- (el envío de T4.4, la revisión de la fase 5) concede su columna.
REVOKE UPDATE ON "rendicion" FROM giftcard_app;
GRANT UPDATE ("estado", "motivo_anulacion", "anulada_en", "anulada_por_id", "version", "actualizado_en")
  ON "rendicion" TO giftcard_app;
REVOKE UPDATE ON "gasto" FROM giftcard_app;
GRANT UPDATE (
  "fecha_utilizacion", "descripcion", "categoria_id", "monto", "tipo_documento", "numero_documento",
  "estado", "motivo_anulacion", "anulado_en", "anulado_por_id", "version", "actualizado_en"
) ON "gasto" TO giftcard_app;
