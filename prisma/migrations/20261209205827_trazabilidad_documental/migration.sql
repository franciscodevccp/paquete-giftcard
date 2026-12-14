-- Trazabilidad documental (T8.2: I.8, RN-101, RN-104, RN-105): versiones nuevas y anulación de un
-- documento, sin borrarlo (docs/04-modelo-de-datos.md, «Documento»).

-- AlterTable
ALTER TABLE "documento" ADD COLUMN     "anulado_en" TIMESTAMPTZ(3),
ADD COLUMN     "anulado_por_id" UUID,
ADD COLUMN     "motivo_anulacion" TEXT,
ADD COLUMN     "motivo_version" TEXT;

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_anulado_por_id_fkey" FOREIGN KEY ("anulado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- El motivo de una versión nueva: obligatorio desde la versión 2 y vacío en la 1.
ALTER TABLE "documento" ADD CONSTRAINT "documento_motivo_de_la_version"
  CHECK (("numero_version" = 1) = ("motivo_version" IS NULL));
ALTER TABLE "documento" ADD CONSTRAINT "documento_motivo_de_la_version_largo"
  CHECK ("motivo_version" IS NULL OR char_length("motivo_version") BETWEEN 10 AND 500);

-- Anular un documento (RN-101): el estado, el motivo, cuándo y quién van juntos, y la anulación no
-- es anterior a la carga.
ALTER TABLE "documento" ADD CONSTRAINT "documento_anulacion"
  CHECK (
    ("estado" = 'ANULADO') = ("anulado_en" IS NOT NULL)
    AND ("anulado_en" IS NULL) = ("motivo_anulacion" IS NULL)
    AND ("anulado_en" IS NULL) = ("anulado_por_id" IS NULL)
  );
ALTER TABLE "documento" ADD CONSTRAINT "documento_motivo_anulacion_largo"
  CHECK ("motivo_anulacion" IS NULL OR char_length("motivo_anulacion") BETWEEN 10 AND 500);
ALTER TABLE "documento" ADD CONSTRAINT "documento_anulado_despues_de_subido"
  CHECK ("anulado_en" IS NULL OR "anulado_en" >= "subido_en");

-- Una versión reemplazada o un documento anulado ya no cambian (RN-101: la anterior se conserva).
-- Solo la versión vigente pasa a «Reemplazado», con su versión nueva, o a «Anulado».
CREATE FUNCTION documento_reemplazado_o_anulado_no_cambia() RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $$
  BEGIN
    IF OLD.estado <> 'VIGENTE' THEN
      RAISE EXCEPTION 'El documento % ya está reemplazado o anulado: no cambia', OLD.id
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END
  $$;

CREATE TRIGGER documento_reemplazado_o_anulado_no_cambia
  BEFORE UPDATE ON "documento"
  FOR EACH ROW EXECUTE FUNCTION documento_reemplazado_o_anulado_no_cambia();

-- La aplicación cambia de un documento solo su estado, si es la versión vigente y los datos de su
-- anulación: el archivo, su huella, sus vínculos, su número de versión y su motivo no cambian.
GRANT UPDATE ("estado", "es_version_vigente", "motivo_anulacion", "anulado_en", "anulado_por_id")
  ON "documento" TO giftcard_app;
