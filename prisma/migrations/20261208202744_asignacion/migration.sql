-- Asignación (T3.2; docs/04-modelo-de-datos.md, «Asignacion», «AsignacionTarjeta» y
-- «Beneficiario», y docs/05-reglas-de-negocio.md, RN-27 a RN-29 y RN-33).

-- Folios (docs/04, «Convenciones»). El correlativo sale de una secuencia que no se reinicia cada año,
-- y ya no se corta al pasar de 999.999: crece de largo. El valor por omisión de la columna toma el
-- correlativo con el año del reloj de la base; un disparador lo cambia por el año, en Chile, de la
-- fecha del propio registro. Así el folio y la fecha coinciden siempre, y una prueba que fija la
-- fecha fija también el folio (revisión de T3.1). La función de la columna no recibe argumentos, para
-- que el valor por omisión sea la misma expresión que declara el esquema de Prisma.
CREATE OR REPLACE FUNCTION folio_traspaso() RETURNS TEXT
  LANGUAGE sql VOLATILE
  AS $$
    SELECT 'TRA-' || to_char(now() AT TIME ZONE 'America/Santiago', 'YYYY') || '-'
      || lpad(siguiente.numero::TEXT, greatest(6, char_length(siguiente.numero::TEXT)), '0')
    FROM (SELECT nextval('folio_traspaso_seq') AS numero) AS siguiente
  $$;

CREATE SEQUENCE "folio_asignacion_seq" AS BIGINT START 1;

CREATE FUNCTION folio_asignacion() RETURNS TEXT
  LANGUAGE sql VOLATILE
  AS $$
    SELECT 'ASG-' || to_char(now() AT TIME ZONE 'America/Santiago', 'YYYY') || '-'
      || lpad(siguiente.numero::TEXT, greatest(6, char_length(siguiente.numero::TEXT)), '0')
    FROM (SELECT nextval('folio_asignacion_seq') AS numero) AS siguiente
  $$;

-- El primer argumento del disparador es la columna con la fecha del registro.
CREATE FUNCTION folio_con_el_anio_de_su_fecha() RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $$
  DECLARE
    fecha TIMESTAMPTZ := (to_jsonb(NEW) ->> TG_ARGV[0])::TIMESTAMPTZ;
  BEGIN
    NEW.folio := split_part(NEW.folio, '-', 1) || '-'
      || to_char(fecha AT TIME ZONE 'America/Santiago', 'YYYY') || '-'
      || split_part(NEW.folio, '-', 3);
    RETURN NEW;
  END
  $$;

CREATE TRIGGER traspaso_folio_con_el_anio_de_su_fecha
  BEFORE INSERT ON "traspaso"
  FOR EACH ROW EXECUTE FUNCTION folio_con_el_anio_de_su_fecha('fecha');

-- CreateEnum
CREATE TYPE "EstadoAsignacion" AS ENUM ('EMITIDA', 'ENTREGADA', 'RECIBIDA', 'ANULADA');

-- CreateTable
CREATE TABLE "asignacion" (
    "id" UUID NOT NULL,
    "folio" TEXT NOT NULL DEFAULT folio_asignacion(),
    "centro_responsabilidad_id" UUID NOT NULL,
    "unidad_origen_id" UUID NOT NULL,
    "unidad_destino_id" UUID NOT NULL,
    "responsable_id" UUID NOT NULL,
    "finalidad_id" UUID NOT NULL,
    "finalidad_detalle" TEXT,
    "estado" "EstadoAsignacion" NOT NULL DEFAULT 'EMITIDA',
    "fecha_asignacion" TIMESTAMPTZ(3) NOT NULL,
    "motivo_anulacion_id" UUID,
    "detalle_anulacion" TEXT,
    "anulada_en" TIMESTAMPTZ(3),
    "anulada_por_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "asignacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asignacion_tarjeta" (
    "asignacion_id" UUID NOT NULL,
    "tarjeta_id" UUID NOT NULL,
    "beneficiario_id" UUID,
    "monto" INTEGER NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "asignacion_tarjeta_pkey" PRIMARY KEY ("asignacion_id","tarjeta_id")
);

-- CreateTable
CREATE TABLE "beneficiario" (
    "id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "unidad_id" UUID NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "beneficiario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "asignacion_folio_key" ON "asignacion"("folio");

-- CreateIndex
CREATE INDEX "asignacion_unidad_origen_id_fecha_asignacion_idx" ON "asignacion"("unidad_origen_id", "fecha_asignacion");

-- CreateIndex
CREATE INDEX "asignacion_unidad_destino_id_fecha_asignacion_idx" ON "asignacion"("unidad_destino_id", "fecha_asignacion");

-- CreateIndex
CREATE INDEX "asignacion_fecha_asignacion_idx" ON "asignacion"("fecha_asignacion");

-- CreateIndex
CREATE INDEX "asignacion_centro_responsabilidad_id_idx" ON "asignacion"("centro_responsabilidad_id");

-- CreateIndex
CREATE INDEX "asignacion_responsable_id_idx" ON "asignacion"("responsable_id");

-- CreateIndex
CREATE INDEX "asignacion_tarjeta_tarjeta_id_idx" ON "asignacion_tarjeta"("tarjeta_id");

-- CreateIndex
CREATE UNIQUE INDEX "beneficiario_codigo_key" ON "beneficiario"("codigo");

-- CreateIndex
CREATE INDEX "beneficiario_unidad_id_idx" ON "beneficiario"("unidad_id");

-- AddForeignKey
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_centro_responsabilidad_id_fkey" FOREIGN KEY ("centro_responsabilidad_id") REFERENCES "centro_responsabilidad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_unidad_origen_id_fkey" FOREIGN KEY ("unidad_origen_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_unidad_destino_id_fkey" FOREIGN KEY ("unidad_destino_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_finalidad_id_fkey" FOREIGN KEY ("finalidad_id") REFERENCES "item_catalogo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_motivo_anulacion_id_fkey" FOREIGN KEY ("motivo_anulacion_id") REFERENCES "item_catalogo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_anulada_por_id_fkey" FOREIGN KEY ("anulada_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asignacion_tarjeta" ADD CONSTRAINT "asignacion_tarjeta_asignacion_id_fkey" FOREIGN KEY ("asignacion_id") REFERENCES "asignacion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "asignacion_tarjeta" ADD CONSTRAINT "asignacion_tarjeta_tarjeta_id_fkey" FOREIGN KEY ("tarjeta_id") REFERENCES "tarjeta"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "asignacion_tarjeta" ADD CONSTRAINT "asignacion_tarjeta_beneficiario_id_fkey" FOREIGN KEY ("beneficiario_id") REFERENCES "beneficiario"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "beneficiario" ADD CONSTRAINT "beneficiario_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beneficiario" ADD CONSTRAINT "beneficiario_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reglas que el esquema de Prisma no expresa.

CREATE TRIGGER asignacion_folio_con_el_anio_de_su_fecha
  BEFORE INSERT ON "asignacion"
  FOR EACH ROW EXECUTE FUNCTION folio_con_el_anio_de_su_fecha('fecha_asignacion');

-- El detalle de la finalidad y el de la anulación tienen hasta 500 caracteres, como el de un
-- movimiento.
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_finalidad_detalle_largo"
  CHECK ("finalidad_detalle" IS NULL OR char_length("finalidad_detalle") <= 500);

ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_detalle_anulacion_largo"
  CHECK ("detalle_anulacion" IS NULL OR char_length("detalle_anulacion") <= 500);

-- Una asignación Anulada tiene su motivo, la fecha y quién la anuló; las demás no tienen ninguno.
ALTER TABLE "asignacion" ADD CONSTRAINT "asignacion_anulacion_completa"
  CHECK (
    (
      "estado" = 'ANULADA'
      AND "motivo_anulacion_id" IS NOT NULL
      AND "anulada_en" IS NOT NULL
      AND "anulada_por_id" IS NOT NULL
    )
    OR (
      "estado" <> 'ANULADA'
      AND "motivo_anulacion_id" IS NULL
      AND "detalle_anulacion" IS NULL
      AND "anulada_en" IS NULL
      AND "anulada_por_id" IS NULL
    )
  );

-- Cada tarjeta de una asignación guarda su monto asignado de ese momento, mayor que cero.
ALTER TABLE "asignacion_tarjeta" ADD CONSTRAINT "asignacion_tarjeta_monto_positivo"
  CHECK ("monto" > 0);

-- Una tarjeta tiene a lo más una asignación vigente (docs/04, «Índices y restricciones»).
CREATE UNIQUE INDEX "asignacion_tarjeta_una_vigente_por_tarjeta"
  ON "asignacion_tarjeta" ("tarjeta_id") WHERE "activa";

-- De las tarjetas de una asignación, la aplicación solo cambia `activa`, al anularla.
REVOKE UPDATE ON "asignacion_tarjeta" FROM giftcard_app;
GRANT UPDATE ("activa") ON "asignacion_tarjeta" TO giftcard_app;

-- Del beneficiario se guarda solo un código interno: letras, un guion y dígitos, en mayúsculas. Así
-- no cabe un nombre ni un RUN (supuesto S-02).
ALTER TABLE "beneficiario" ADD CONSTRAINT "beneficiario_codigo_formato"
  CHECK ("codigo" ~ '^[A-Z]{2,10}-[0-9]{1,12}$');

-- Los movimientos «Asignación» y «Anulación de la asignación» llevan siempre las dos unidades, el
-- motivo (la finalidad, o el motivo de la anulación) y la persona: el responsable que recibe la
-- asignación o el que deja de serlo (docs/04, «MovimientoTarjeta»). Rige para las filas nuevas
-- (NOT VALID): las bases del equipo y de pruebas guardan movimientos «Asignación» que las pruebas
-- simulaban antes de T3.2, y el movimiento no se modifica ni se borra.
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_asignacion"
  CHECK (
    "tipo" NOT IN ('ASIGNACION', 'ANULACION_ASIGNACION') OR (
      "unidad_origen_id" IS NOT NULL AND "unidad_destino_id" IS NOT NULL
      AND "motivo_id" IS NOT NULL
      AND ("tipo" <> 'ASIGNACION' OR "responsable_destino_id" IS NOT NULL)
      AND ("tipo" <> 'ANULACION_ASIGNACION' OR "responsable_origen_id" IS NOT NULL)
    )
  ) NOT VALID;
