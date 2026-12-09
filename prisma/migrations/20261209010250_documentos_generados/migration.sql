-- CreateEnum
CREATE TYPE "PlantillaDocumento" AS ENUM ('COMPROBANTE_ASIGNACION', 'ACTA_ENTREGA', 'COMPROBANTE_TRASPASO');

-- AlterTable
ALTER TABLE "documento" ADD COLUMN     "asignacion_id" UUID,
ADD COLUMN     "codigo_verificacion" TEXT,
ADD COLUMN     "contenido" JSONB,
ADD COLUMN     "huella_contenido" TEXT,
ADD COLUMN     "plantilla" "PlantillaDocumento",
ADD COLUMN     "traspaso_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "documento_codigo_verificacion_key" ON "documento"("codigo_verificacion");

-- CreateIndex
CREATE UNIQUE INDEX "documento_asignacion_id_plantilla_key" ON "documento"("asignacion_id", "plantilla");

-- CreateIndex
CREATE UNIQUE INDEX "documento_traspaso_id_plantilla_key" ON "documento"("traspaso_id", "plantilla");

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_asignacion_id_fkey" FOREIGN KEY ("asignacion_id") REFERENCES "asignacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_traspaso_id_fkey" FOREIGN KEY ("traspaso_id") REFERENCES "traspaso"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Documentos generados (O.4, T3.4; docs/04, «Documento»).

-- Vínculo (RN-102): al menos un registro. T3.4 suma la asignación y el traspaso de custodia.
ALTER TABLE "documento" DROP CONSTRAINT "documento_vinculado";
ALTER TABLE "documento" ADD CONSTRAINT "documento_vinculado"
  CHECK (num_nonnulls("lote_carga_id", "asignacion_id", "traspaso_id") >= 1);

-- Un documento generado tiene su plantilla, su código, su contenido y su huella; uno cargado, ninguno.
ALTER TABLE "documento" ADD CONSTRAINT "documento_generado_completo"
  CHECK (
    num_nulls("plantilla", "codigo_verificacion", "contenido", "huella_contenido") IN (0, 4)
    AND ("contenido" IS NULL OR jsonb_typeof("contenido") = 'object')
  );

-- Lo genera la plataforma, y su plantilla corresponde a su único vínculo.
ALTER TABLE "documento" ADD CONSTRAINT "documento_generado_por_la_plataforma"
  CHECK ("plantilla" IS NULL OR "origen" = 'GENERADO');
ALTER TABLE "documento" ADD CONSTRAINT "documento_plantilla_de_su_registro"
  CHECK (
    "plantilla" IS NULL
    OR (
      "plantilla" IN ('COMPROBANTE_ASIGNACION', 'ACTA_ENTREGA')
      AND "asignacion_id" IS NOT NULL
      AND num_nonnulls("traspaso_id", "lote_carga_id") = 0
    )
    OR (
      "plantilla" = 'COMPROBANTE_TRASPASO'
      AND "traspaso_id" IS NOT NULL
      AND num_nonnulls("asignacion_id", "lote_carga_id") = 0
    )
  );

-- Código de verificación: 12 caracteres del alfabeto base 32 de Crockford (sin I, L, O ni U).
ALTER TABLE "documento" ADD CONSTRAINT "documento_codigo_de_verificacion"
  CHECK (
    "codigo_verificacion" ~ '^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$'
  );

-- Huella del contenido: SHA-256 en hexadecimal.
ALTER TABLE "documento" ADD CONSTRAINT "documento_huella_contenido_hexadecimal"
  CHECK ("huella_contenido" ~ '^[0-9a-f]{64}$');

-- Un documento emitido no se sobrescribe (O.4, criterio 4): la aplicación no modifica sus filas.
-- T4.1 concederá UPDATE solo en las columnas que cambian, como el estado y la versión vigente.
REVOKE UPDATE ON "documento" FROM giftcard_app;
