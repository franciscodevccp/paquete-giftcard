-- Almacén de documentos (T4.1; docs/04, «Documento»): el estado, las versiones y los documentos
-- cargados en una tarjeta.

-- CreateEnum
CREATE TYPE "EstadoDocumento" AS ENUM ('VIGENTE', 'REEMPLAZADO', 'ANULADO');

-- AlterTable. La raíz se agrega vacía, se llena con el propio documento y recién después se exige:
-- con su valor por omisión, cada documento ya guardado recibiría una raíz que no existe.
ALTER TABLE "documento" ADD COLUMN     "es_version_vigente" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "estado" "EstadoDocumento" NOT NULL DEFAULT 'VIGENTE',
ADD COLUMN     "numero_version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "raiz_id" UUID,
ADD COLUMN     "tarjeta_id" UUID;

UPDATE "documento" SET "raiz_id" = "id";

ALTER TABLE "documento" ALTER COLUMN "raiz_id" SET NOT NULL,
ALTER COLUMN "raiz_id" SET DEFAULT gen_random_uuid();

-- CreateIndex
CREATE INDEX "documento_tarjeta_id_idx" ON "documento"("tarjeta_id");

-- CreateIndex
CREATE UNIQUE INDEX "documento_raiz_id_numero_version_key" ON "documento"("raiz_id", "numero_version");

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_tarjeta_id_fkey" FOREIGN KEY ("tarjeta_id") REFERENCES "tarjeta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_raiz_id_fkey" FOREIGN KEY ("raiz_id") REFERENCES "documento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Versiones (I.8). La versión 1 es su propia raíz: la base la pone al insertarla, sobre el valor
-- por omisión, así que ningún servicio la calcula. Las versiones siguientes llegan con su raíz.
CREATE FUNCTION documento_version_1_es_su_raiz() RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $$
  BEGIN
    IF NEW.numero_version = 1 THEN
      NEW.raiz_id := NEW.id;
    END IF;
    RETURN NEW;
  END
  $$;

CREATE TRIGGER documento_version_1_es_su_raiz
  BEFORE INSERT ON "documento"
  FOR EACH ROW EXECUTE FUNCTION documento_version_1_es_su_raiz();

ALTER TABLE "documento" ADD CONSTRAINT "documento_numero_de_version"
  CHECK ("numero_version" >= 1);

-- Solo la versión 1 es su propia raíz.
ALTER TABLE "documento" ADD CONSTRAINT "documento_raiz_de_su_version"
  CHECK (("numero_version" = 1) = ("raiz_id" = "id"));

-- Una versión reemplazada no es la vigente; la vigente está «Vigente» o «Anulada».
ALTER TABLE "documento" ADD CONSTRAINT "documento_vigencia_de_su_estado"
  CHECK ("es_version_vigente" = ("estado" <> 'REEMPLAZADO'));

-- Una sola versión vigente por raíz.
CREATE UNIQUE INDEX "documento_una_vigente_por_raiz"
  ON "documento" ("raiz_id") WHERE "es_version_vigente";

-- Vínculo (RN-102): al menos un registro. T4.1 suma la tarjeta.
ALTER TABLE "documento" DROP CONSTRAINT "documento_vinculado";
ALTER TABLE "documento" ADD CONSTRAINT "documento_vinculado"
  CHECK (num_nonnulls("lote_carga_id", "asignacion_id", "traspaso_id", "tarjeta_id") >= 1);

-- Un documento generado tiene un solo vínculo, el de su plantilla: tampoco una tarjeta.
ALTER TABLE "documento" DROP CONSTRAINT "documento_plantilla_de_su_registro";
ALTER TABLE "documento" ADD CONSTRAINT "documento_plantilla_de_su_registro"
  CHECK (
    "plantilla" IS NULL
    OR (
      "plantilla" IN ('COMPROBANTE_ASIGNACION', 'ACTA_ENTREGA')
      AND "asignacion_id" IS NOT NULL
      AND num_nonnulls("traspaso_id", "lote_carga_id", "tarjeta_id") = 0
    )
    OR (
      "plantilla" = 'COMPROBANTE_TRASPASO'
      AND "traspaso_id" IS NOT NULL
      AND num_nonnulls("asignacion_id", "lote_carga_id", "tarjeta_id") = 0
    )
  );

-- La aplicación sigue sin modificar las filas de `documento` (T3.4). T8.2, con la nueva versión y
-- la anulación, le concederá UPDATE solo en las columnas que cambian.
