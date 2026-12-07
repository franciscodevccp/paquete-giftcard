-- CreateEnum
CREATE TYPE "TipoOrigen" AS ENUM ('ORDEN_COMPRA', 'CONVENIO', 'PROYECTO');

-- CreateEnum
CREATE TYPE "EstadoTarjeta" AS ENUM ('DISPONIBLE', 'ASIGNADA', 'RENDIDA', 'ANULADA', 'BLOQUEADA', 'REINTEGRADA', 'VENCIDA', 'REEMITIDA', 'CERRADA');

-- CreateTable
CREATE TABLE "proveedor" (
    "id" UUID NOT NULL,
    "rut" TEXT NOT NULL,
    "razon_social" TEXT NOT NULL,
    "nombre_fantasia" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "proveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "origen_adquisicion" (
    "id" UUID NOT NULL,
    "tipo" "TipoOrigen" NOT NULL,
    "numero" TEXT NOT NULL,
    "descripcion" TEXT,
    "fecha" DATE,
    "proveedor_id" UUID,
    "monto_total" INTEGER,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "origen_adquisicion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imputacion_presupuestaria" (
    "id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "subtitulo" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "asignacion" TEXT NOT NULL,
    "denominacion" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "imputacion_presupuestaria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cuenta_contable" (
    "id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cuenta_contable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tarjeta" (
    "id" UUID NOT NULL,
    "identificador" TEXT NOT NULL,
    "proveedor_id" UUID NOT NULL,
    "origen_id" UUID NOT NULL,
    "imputacion_id" UUID NOT NULL,
    "cuenta_contable_id" UUID NOT NULL,
    "monto_inicial" INTEGER NOT NULL,
    "fecha_adquisicion" DATE NOT NULL,
    "fecha_vencimiento" DATE,
    "estado" "EstadoTarjeta" NOT NULL,
    "unidad_custodia_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tarjeta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "proveedor_rut_key" ON "proveedor"("rut");

-- CreateIndex
CREATE INDEX "origen_adquisicion_proveedor_id_idx" ON "origen_adquisicion"("proveedor_id");

-- CreateIndex
CREATE UNIQUE INDEX "origen_adquisicion_tipo_numero_key" ON "origen_adquisicion"("tipo", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "imputacion_presupuestaria_codigo_key" ON "imputacion_presupuestaria"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "cuenta_contable_codigo_key" ON "cuenta_contable"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "tarjeta_identificador_key" ON "tarjeta"("identificador");

-- CreateIndex
CREATE INDEX "tarjeta_estado_unidad_custodia_id_idx" ON "tarjeta"("estado", "unidad_custodia_id");

-- CreateIndex
CREATE INDEX "tarjeta_proveedor_id_idx" ON "tarjeta"("proveedor_id");

-- CreateIndex
CREATE INDEX "tarjeta_origen_id_idx" ON "tarjeta"("origen_id");

-- CreateIndex
CREATE INDEX "tarjeta_fecha_adquisicion_idx" ON "tarjeta"("fecha_adquisicion");

-- AddForeignKey
ALTER TABLE "proveedor" ADD CONSTRAINT "proveedor_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "origen_adquisicion" ADD CONSTRAINT "origen_adquisicion_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "origen_adquisicion" ADD CONSTRAINT "origen_adquisicion_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imputacion_presupuestaria" ADD CONSTRAINT "imputacion_presupuestaria_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cuenta_contable" ADD CONSTRAINT "cuenta_contable_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_origen_id_fkey" FOREIGN KEY ("origen_id") REFERENCES "origen_adquisicion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_imputacion_id_fkey" FOREIGN KEY ("imputacion_id") REFERENCES "imputacion_presupuestaria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_cuenta_contable_id_fkey" FOREIGN KEY ("cuenta_contable_id") REFERENCES "cuenta_contable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_unidad_custodia_id_fkey" FOREIGN KEY ("unidad_custodia_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reglas que el esquema de Prisma no expresa (docs/04-modelo-de-datos.md, sección 2).

-- RUT sin puntos y con guion: el cuerpo sin ceros a la izquierda y el dígito verificador. Que el
-- dígito sea el correcto lo comprueba el servicio (src/lib/rut.ts).
ALTER TABLE "proveedor" ADD CONSTRAINT "proveedor_rut_formato"
  CHECK ("rut" ~ '^[1-9][0-9]{0,7}-[0-9K]$');

-- Número del origen sin espacios y en mayúsculas, como el identificador de la tarjeta.
ALTER TABLE "origen_adquisicion" ADD CONSTRAINT "origen_adquisicion_numero_formato"
  CHECK ("numero" ~ '^[A-Z0-9][A-Z0-9./-]{0,39}$');
ALTER TABLE "origen_adquisicion" ADD CONSTRAINT "origen_adquisicion_monto_total_positivo"
  CHECK ("monto_total" IS NULL OR "monto_total" > 0);

-- Códigos en mayúsculas: letras, números, puntos y guiones. Subtítulo, ítem y asignación son números
-- del clasificador presupuestario.
ALTER TABLE "imputacion_presupuestaria" ADD CONSTRAINT "imputacion_presupuestaria_codigo_formato"
  CHECK ("codigo" ~ '^[A-Z0-9][A-Z0-9.-]{1,19}$');
ALTER TABLE "imputacion_presupuestaria" ADD CONSTRAINT "imputacion_presupuestaria_clasificador"
  CHECK ("subtitulo" ~ '^[0-9]{1,3}$' AND "item" ~ '^[0-9]{1,3}$' AND "asignacion" ~ '^[0-9]{1,3}$');
ALTER TABLE "cuenta_contable" ADD CONSTRAINT "cuenta_contable_codigo_formato"
  CHECK ("codigo" ~ '^[A-Z0-9][A-Z0-9.-]{1,19}$');

-- Identificador normalizado (RN-14): sin espacios y en mayúsculas. Así el índice único rechaza un
-- repetido aunque se escriba con otras mayúsculas o con espacios (C.7).
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_identificador_formato"
  CHECK ("identificador" ~ '^[A-Z0-9][A-Z0-9./-]{2,49}$');

-- El monto asignado es un entero mayor que cero (C.5, RN-16).
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_monto_inicial_positivo"
  CHECK ("monto_inicial" > 0);

-- La tarjeta no vence antes de adquirirse.
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_vencimiento_posterior_a_la_adquisicion"
  CHECK ("fecha_vencimiento" IS NULL OR "fecha_vencimiento" >= "fecha_adquisicion");
