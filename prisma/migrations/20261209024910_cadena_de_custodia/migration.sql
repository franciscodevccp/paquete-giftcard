-- T3.5: cadena de custodia (D.6, RN-34).
--
-- Una tarjeta anulada mientras estaba a cargo de una persona deja de estar a su cargo: su movimiento
-- «Cambio de estado» guarda la unidad y la persona de las que sale, que son un eslabón de la cadena.
-- Ningún otro cambio de estado nombra unidades ni personas.
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_cambio_de_estado"
  CHECK (
    "tipo" <> 'CAMBIO_ESTADO' OR (
      "unidad_destino_id" IS NULL AND "responsable_destino_id" IS NULL
      AND ("unidad_origen_id" IS NULL) = ("responsable_origen_id" IS NULL)
      AND ("responsable_origen_id" IS NULL OR "estado_nuevo" = 'ANULADA')
    )
  );
