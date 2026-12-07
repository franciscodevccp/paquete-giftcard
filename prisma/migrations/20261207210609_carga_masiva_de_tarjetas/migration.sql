-- CreateEnum
CREATE TYPE "TipoLoteCarga" AS ENUM ('TARJETAS', 'USUARIOS', 'UNIDADES');

-- CreateEnum
CREATE TYPE "EstadoLoteCarga" AS ENUM ('CONFIRMADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "OrigenDocumento" AS ENUM ('CARGA', 'CAMARA', 'GENERADO', 'FIRMADO');

-- AlterTable
ALTER TABLE "tarjeta" ADD COLUMN     "lote_carga_id" UUID;

-- CreateTable
CREATE TABLE "lote_carga" (
    "id" UUID NOT NULL,
    "tipo" "TipoLoteCarga" NOT NULL,
    "total_filas" INTEGER NOT NULL,
    "estado" "EstadoLoteCarga" NOT NULL DEFAULT 'CONFIRMADO',
    "unidad_id" UUID NOT NULL,
    "motivo_anulacion_id" UUID,
    "detalle_anulacion" TEXT,
    "anulado_en" TIMESTAMPTZ(3),
    "anulado_por_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "lote_carga_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documento" (
    "id" UUID NOT NULL,
    "tipo_documental_id" UUID NOT NULL,
    "origen" "OrigenDocumento" NOT NULL,
    "nombre_original" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamano_bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "clave_almacen" TEXT NOT NULL,
    "lote_carga_id" UUID,
    "unidad_id" UUID NOT NULL,
    "subido_por_id" UUID,
    "subido_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lote_carga_tipo_creado_en_idx" ON "lote_carga"("tipo", "creado_en");

-- CreateIndex
CREATE INDEX "lote_carga_unidad_id_idx" ON "lote_carga"("unidad_id");

-- CreateIndex
CREATE UNIQUE INDEX "documento_clave_almacen_key" ON "documento"("clave_almacen");

-- CreateIndex
CREATE INDEX "documento_lote_carga_id_idx" ON "documento"("lote_carga_id");

-- CreateIndex
CREATE INDEX "documento_unidad_id_idx" ON "documento"("unidad_id");

-- CreateIndex
CREATE INDEX "tarjeta_lote_carga_id_idx" ON "tarjeta"("lote_carga_id");

-- AddForeignKey
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_lote_carga_id_fkey" FOREIGN KEY ("lote_carga_id") REFERENCES "lote_carga"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_carga" ADD CONSTRAINT "lote_carga_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_carga" ADD CONSTRAINT "lote_carga_motivo_anulacion_id_fkey" FOREIGN KEY ("motivo_anulacion_id") REFERENCES "item_catalogo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_carga" ADD CONSTRAINT "lote_carga_anulado_por_id_fkey" FOREIGN KEY ("anulado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_carga" ADD CONSTRAINT "lote_carga_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_tipo_documental_id_fkey" FOREIGN KEY ("tipo_documental_id") REFERENCES "item_catalogo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_lote_carga_id_fkey" FOREIGN KEY ("lote_carga_id") REFERENCES "lote_carga"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documento" ADD CONSTRAINT "documento_subido_por_id_fkey" FOREIGN KEY ("subido_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reglas que el esquema de Prisma no expresa (docs/04-modelo-de-datos.md, «LoteCarga» y
-- «Documento»). La aplicación no puede borrar lotes ni documentos: no tiene permiso DELETE sobre
-- las tablas nuevas (permisos por omisión de T0.2).

-- Un lote tiene al menos una fila.
ALTER TABLE "lote_carga" ADD CONSTRAINT "lote_carga_total_filas_positivo" CHECK ("total_filas" > 0);

-- Un lote Anulado tiene su motivo, la fecha y quién lo anuló; uno Confirmado no tiene ninguno.
ALTER TABLE "lote_carga" ADD CONSTRAINT "lote_carga_anulacion_completa"
  CHECK (
    (
      "estado" = 'ANULADO'
      AND "motivo_anulacion_id" IS NOT NULL
      AND "anulado_en" IS NOT NULL
      AND "anulado_por_id" IS NOT NULL
    )
    OR (
      "estado" = 'CONFIRMADO'
      AND "motivo_anulacion_id" IS NULL
      AND "detalle_anulacion" IS NULL
      AND "anulado_en" IS NULL
      AND "anulado_por_id" IS NULL
    )
  );

-- El detalle de la anulación tiene hasta 500 caracteres, como el de un movimiento.
ALTER TABLE "lote_carga" ADD CONSTRAINT "lote_carga_detalle_largo"
  CHECK ("detalle_anulacion" IS NULL OR char_length("detalle_anulacion") <= 500);

-- Todo documento queda vinculado al menos a un registro (RN-102, I.7). T4.1 amplía la condición con
-- los demás vínculos.
ALTER TABLE "documento" ADD CONSTRAINT "documento_vinculado" CHECK ("lote_carga_id" IS NOT NULL);

-- Tamaño mayor que cero y huella SHA-256 en hexadecimal.
ALTER TABLE "documento" ADD CONSTRAINT "documento_tamano_positivo" CHECK ("tamano_bytes" > 0);
ALTER TABLE "documento" ADD CONSTRAINT "documento_sha256_hexadecimal"
  CHECK ("sha256" ~ '^[0-9a-f]{64}$');
