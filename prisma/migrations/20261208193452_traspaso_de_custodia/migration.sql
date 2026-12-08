-- Traspaso de custodia (T3.1; docs/04-modelo-de-datos.md, «Traspaso y TraspasoTarjeta», y
-- docs/05-reglas-de-negocio.md, RN-26).

-- Folio TRA-AAAA-NNNNNN (docs/05, sección 11): el año es el de Chile al insertar, y el correlativo
-- sale de una secuencia que no se reinicia cada año (supuesto de T3.1). La función no recibe
-- argumentos, para que el valor por omisión de la columna sea la misma expresión que declara el
-- esquema de Prisma.
CREATE SEQUENCE "folio_traspaso_seq" AS BIGINT START 1;

CREATE FUNCTION folio_traspaso() RETURNS TEXT
  LANGUAGE sql VOLATILE
  AS $$
    SELECT 'TRA-' || to_char(now() AT TIME ZONE 'America/Santiago', 'YYYY') || '-'
      || lpad(nextval('folio_traspaso_seq')::TEXT, 6, '0')
  $$;

-- CreateEnum
CREATE TYPE "EstadoTraspaso" AS ENUM ('EMITIDO', 'RECIBIDO', 'ANULADO');

-- CreateTable
CREATE TABLE "traspaso" (
    "id" UUID NOT NULL,
    "folio" TEXT NOT NULL DEFAULT folio_traspaso(),
    "unidad_origen_id" UUID NOT NULL,
    "unidad_destino_id" UUID NOT NULL,
    "entregado_por_id" UUID NOT NULL,
    "recibido_por_id" UUID NOT NULL,
    "fecha" TIMESTAMPTZ(3) NOT NULL,
    "observacion" TEXT,
    "estado" "EstadoTraspaso" NOT NULL DEFAULT 'EMITIDO',
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "traspaso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "traspaso_tarjeta" (
    "traspaso_id" UUID NOT NULL,
    "tarjeta_id" UUID NOT NULL,

    CONSTRAINT "traspaso_tarjeta_pkey" PRIMARY KEY ("traspaso_id","tarjeta_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "traspaso_folio_key" ON "traspaso"("folio");

-- CreateIndex
CREATE INDEX "traspaso_unidad_origen_id_fecha_idx" ON "traspaso"("unidad_origen_id", "fecha");

-- CreateIndex
CREATE INDEX "traspaso_unidad_destino_id_fecha_idx" ON "traspaso"("unidad_destino_id", "fecha");

-- CreateIndex
CREATE INDEX "traspaso_fecha_idx" ON "traspaso"("fecha");

-- CreateIndex
CREATE INDEX "traspaso_tarjeta_tarjeta_id_idx" ON "traspaso_tarjeta"("tarjeta_id");

-- CreateIndex
CREATE INDEX "movimiento_tarjeta_unidad_origen_id_idx" ON "movimiento_tarjeta"("unidad_origen_id");

-- AddForeignKey
ALTER TABLE "traspaso" ADD CONSTRAINT "traspaso_unidad_origen_id_fkey" FOREIGN KEY ("unidad_origen_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traspaso" ADD CONSTRAINT "traspaso_unidad_destino_id_fkey" FOREIGN KEY ("unidad_destino_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traspaso" ADD CONSTRAINT "traspaso_entregado_por_id_fkey" FOREIGN KEY ("entregado_por_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traspaso" ADD CONSTRAINT "traspaso_recibido_por_id_fkey" FOREIGN KEY ("recibido_por_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traspaso" ADD CONSTRAINT "traspaso_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traspaso_tarjeta" ADD CONSTRAINT "traspaso_tarjeta_traspaso_id_fkey" FOREIGN KEY ("traspaso_id") REFERENCES "traspaso"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "traspaso_tarjeta" ADD CONSTRAINT "traspaso_tarjeta_tarjeta_id_fkey" FOREIGN KEY ("tarjeta_id") REFERENCES "tarjeta"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Reglas que el esquema de Prisma no expresa.

-- Un traspaso va de una unidad a otra distinta, entre dos personas distintas, con una observación
-- de hasta 500 caracteres.
ALTER TABLE "traspaso" ADD CONSTRAINT "traspaso_unidades_distintas"
  CHECK ("unidad_origen_id" <> "unidad_destino_id");

ALTER TABLE "traspaso" ADD CONSTRAINT "traspaso_personas_distintas"
  CHECK ("entregado_por_id" <> "recibido_por_id");

ALTER TABLE "traspaso" ADD CONSTRAINT "traspaso_observacion_largo"
  CHECK ("observacion" IS NULL OR char_length("observacion") <= 500);

-- Las tarjetas de un traspaso no cambian: la aplicación las lee e inserta, pero no las modifica.
REVOKE UPDATE ON "traspaso_tarjeta" FROM giftcard_app;

-- El movimiento «Traspaso de custodia» lleva siempre las dos unidades, distintas, y las dos personas
-- (docs/04, «MovimientoTarjeta»).
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_traspaso_de_custodia"
  CHECK (
    "tipo" <> 'TRASPASO_CUSTODIA' OR (
      "unidad_origen_id" IS NOT NULL AND "unidad_destino_id" IS NOT NULL
      AND "unidad_origen_id" <> "unidad_destino_id"
      AND "responsable_origen_id" IS NOT NULL AND "responsable_destino_id" IS NOT NULL
    )
  );
