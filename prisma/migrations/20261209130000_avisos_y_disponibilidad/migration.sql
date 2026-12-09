-- CreateTable
CREATE TABLE "aviso_mantencion" (
    "id" UUID NOT NULL,
    "titulo" TEXT NOT NULL,
    "mensaje" TEXT NOT NULL,
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "fin" TIMESTAMPTZ(3) NOT NULL,
    "publicado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publicado_por_id" UUID NOT NULL,
    "fuera_de_plazo" BOOLEAN NOT NULL,
    "en_horario_laboral" BOOLEAN NOT NULL,
    "justificacion" TEXT,
    "autorizada_por" TEXT,
    "autorizacion_registrada_en" TIMESTAMPTZ(3),
    "finalizada_en" TIMESTAMPTZ(3),
    "cancelado_en" TIMESTAMPTZ(3),
    "motivo_cancelacion" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "actualizado_en" TIMESTAMPTZ(3),

    CONSTRAINT "aviso_mantencion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chequeo_monitor" (
    "minuto" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chequeo_monitor_pkey" PRIMARY KEY ("minuto")
);

-- CreateTable
CREATE TABLE "informe_disponibilidad" (
    "id" UUID NOT NULL,
    "anio" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "minutos_del_mes" INTEGER NOT NULL,
    "medido_desde" TIMESTAMPTZ(3),
    "minutos_medidos" INTEGER NOT NULL,
    "minutos_mantencion" INTEGER NOT NULL,
    "minutos_caida" INTEGER NOT NULL,
    "porcentaje_centesimas" INTEGER,
    "cumple_meta" BOOLEAN,
    "contenido" JSONB NOT NULL,
    "huella_contenido" TEXT NOT NULL,
    "generado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "generado_por_id" UUID,

    CONSTRAINT "informe_disponibilidad_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "aviso_mantencion_fin_idx" ON "aviso_mantencion"("fin");

-- CreateIndex
CREATE INDEX "aviso_mantencion_inicio_idx" ON "aviso_mantencion"("inicio");

-- CreateIndex
CREATE UNIQUE INDEX "informe_disponibilidad_anio_mes_key" ON "informe_disponibilidad"("anio", "mes");

-- AddForeignKey
ALTER TABLE "aviso_mantencion" ADD CONSTRAINT "aviso_mantencion_publicado_por_id_fkey" FOREIGN KEY ("publicado_por_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "informe_disponibilidad" ADD CONSTRAINT "informe_disponibilidad_generado_por_id_fkey" FOREIGN KEY ("generado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Escrito a mano (T10.3; docs/04-modelo-de-datos.md, «Avisos de mantención y disponibilidad»).

-- Aviso de mantención (K.16, K.17; RN-122 y RN-123). Los textos no llevan espacios al inicio ni al
-- final.
ALTER TABLE "aviso_mantencion" ADD CONSTRAINT "aviso_mantencion_textos"
  CHECK (
    char_length("titulo") BETWEEN 5 AND 150 AND "titulo" = btrim("titulo")
    AND char_length("mensaje") BETWEEN 10 AND 500 AND "mensaje" = btrim("mensaje")
  );

-- La ventana avisada empieza después de publicarse, termina después de empezar y dura hasta 72
-- horas (supuesto de T10.3).
ALTER TABLE "aviso_mantencion" ADD CONSTRAINT "aviso_mantencion_ventana"
  CHECK (
    "inicio" > "publicado_en" AND "fin" > "inicio" AND "fin" <= "inicio" + interval '72 hours'
  );

-- RN-122: queda «Fuera de plazo» si se publicó con menos de 48 horas de anticipación. Fuera de plazo
-- o en horario laboral (K.17), la justificación es obligatoria: es la constancia que pide K.16.
ALTER TABLE "aviso_mantencion" ADD CONSTRAINT "aviso_mantencion_plazo"
  CHECK (
    "fuera_de_plazo" = ("inicio" < "publicado_en" + interval '48 hours')
    AND ("justificacion" IS NOT NULL OR NOT ("fuera_de_plazo" OR "en_horario_laboral"))
    AND (
      "justificacion" IS NULL
      OR (
        char_length("justificacion") BETWEEN 10 AND 500
        AND "justificacion" = btrim("justificacion")
      )
    )
  );

-- La autorización del Servicio: quién la dio y cómo, con la fecha en que se registró, antes del
-- inicio de la mantención. Cada rama exige sus columnas con IS NOT NULL: un CHECK acepta un
-- resultado nulo, y sin eso pasaría una autorización sin su fecha.
ALTER TABLE "aviso_mantencion" ADD CONSTRAINT "aviso_mantencion_autorizacion"
  CHECK (
    ("autorizada_por" IS NULL AND "autorizacion_registrada_en" IS NULL)
    OR (
      "autorizada_por" IS NOT NULL AND "autorizacion_registrada_en" IS NOT NULL
      AND char_length("autorizada_por") BETWEEN 5 AND 300
      AND "autorizada_por" = btrim("autorizada_por")
      AND "autorizacion_registrada_en" >= "publicado_en"
      AND "autorizacion_registrada_en" < "inicio"
    )
  );

-- Se cancela antes de empezar, con su motivo, y se finaliza mientras está en curso. No las dos cosas.
ALTER TABLE "aviso_mantencion" ADD CONSTRAINT "aviso_mantencion_cierre"
  CHECK (
    (
      ("cancelado_en" IS NULL AND "motivo_cancelacion" IS NULL)
      OR (
        "cancelado_en" IS NOT NULL AND "motivo_cancelacion" IS NOT NULL
        AND "cancelado_en" >= "publicado_en" AND "cancelado_en" < "inicio"
        AND char_length("motivo_cancelacion") BETWEEN 10 AND 500
        AND "motivo_cancelacion" = btrim("motivo_cancelacion")
      )
    )
    AND ("finalizada_en" IS NULL OR ("finalizada_en" >= "inicio" AND "finalizada_en" < "fin"))
    AND ("cancelado_en" IS NULL OR "finalizada_en" IS NULL)
  );

-- Lo publicado no cambia: la aplicación registra la autorización, la cancelación y el fin real.
REVOKE UPDATE ON "aviso_mantencion" FROM giftcard_app;
GRANT UPDATE (
  "autorizada_por", "autorizacion_registrada_en", "finalizada_en", "cancelado_en",
  "motivo_cancelacion", "version", "actualizado_en"
) ON "aviso_mantencion" TO giftcard_app;

-- Un minuto por fila, sin segundos (K.14), y solo de inserción: los minutos medidos no cambian.
ALTER TABLE "chequeo_monitor" ADD CONSTRAINT "chequeo_monitor_minuto"
  CHECK (date_trunc('minute', "minuto" AT TIME ZONE 'UTC') = "minuto" AT TIME ZONE 'UTC');
REVOKE UPDATE ON "chequeo_monitor" FROM giftcard_app;

-- Informe mensual (K.15): un mes desde el año 2000, de 28 a 31 días con una hora más o menos por el
-- cambio de hora. Lo medido cabe en el mes, y la mantención y la caída, en lo medido. La
-- disponibilidad, en centésimas truncadas, y la meta de 99 % salen de esos minutos; faltan sin
-- medición o si todo lo medido fue mantención.
ALTER TABLE "informe_disponibilidad" ADD CONSTRAINT "informe_disponibilidad_cifras"
  CHECK (
    "anio" BETWEEN 2000 AND 2999 AND "mes" BETWEEN 1 AND 12
    AND "minutos_del_mes" BETWEEN 40000 AND 45000
    AND "minutos_medidos" BETWEEN 0 AND "minutos_del_mes"
    AND "minutos_mantencion" >= 0 AND "minutos_caida" >= 0
    AND "minutos_mantencion" + "minutos_caida" <= "minutos_medidos"
    AND ("medido_desde" IS NULL) = ("minutos_medidos" = 0)
    AND ("porcentaje_centesimas" IS NULL) = ("minutos_medidos" = "minutos_mantencion")
    AND ("cumple_meta" IS NULL) = ("porcentaje_centesimas" IS NULL)
    AND (
      "porcentaje_centesimas" IS NULL
      OR (
        "porcentaje_centesimas" = (
          ("minutos_medidos" - "minutos_mantencion" - "minutos_caida") * 10000
        ) / NULLIF("minutos_medidos" - "minutos_mantencion", 0)
        AND "cumple_meta" = (
          ("minutos_medidos" - "minutos_mantencion" - "minutos_caida") * 100
          >= 99 * ("minutos_medidos" - "minutos_mantencion")
        )
      )
    )
    AND "huella_contenido" ~ '^[0-9a-f]{64}$'
  );

-- Solo de inserción: un informe no se modifica ni se borra.
REVOKE UPDATE ON "informe_disponibilidad" FROM giftcard_app;
