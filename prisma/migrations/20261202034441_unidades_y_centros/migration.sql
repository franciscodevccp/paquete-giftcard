-- T1.3 · Unidades organizacionales y centros de responsabilidad (J.9, D.1, L.5).
-- docs/04-modelo-de-datos.md («UnidadOrganizacional», «CentroResponsabilidad») y
-- docs/03-roles-y-permisos.md («Unidades organizacionales»).

-- CreateEnum
CREATE TYPE "TipoUnidad" AS ENUM ('NACIONAL', 'DIRECCION_REGIONAL', 'RESIDENCIA_FAMILIAR', 'PROGRAMA_FAE', 'OTRA');

-- CreateTable
CREATE TABLE "unidad_organizacional" (
    "id" UUID NOT NULL,
    "tipo" "TipoUnidad" NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "padre_id" UUID,
    "region_codigo" TEXT,
    "ruta" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "unidad_organizacional_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "centro_responsabilidad" (
    "id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "unidad_id" UUID NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "centro_responsabilidad_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "unidad_organizacional_codigo_key" ON "unidad_organizacional"("codigo");

-- CreateIndex
CREATE INDEX "unidad_organizacional_padre_id_idx" ON "unidad_organizacional"("padre_id");

-- CreateIndex
CREATE INDEX "unidad_organizacional_ruta_idx" ON "unidad_organizacional"("ruta");

-- CreateIndex
CREATE UNIQUE INDEX "centro_responsabilidad_codigo_key" ON "centro_responsabilidad"("codigo");

-- CreateIndex
CREATE INDEX "centro_responsabilidad_unidad_id_idx" ON "centro_responsabilidad"("unidad_id");

-- AddForeignKey
ALTER TABLE "unidad_organizacional" ADD CONSTRAINT "unidad_organizacional_padre_id_fkey" FOREIGN KEY ("padre_id") REFERENCES "unidad_organizacional"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unidad_organizacional" ADD CONSTRAINT "unidad_organizacional_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "centro_responsabilidad" ADD CONSTRAINT "centro_responsabilidad_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "centro_responsabilidad" ADD CONSTRAINT "centro_responsabilidad_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reglas que el esquema de Prisma no expresa.

-- La ruta se compara byte a byte: así el índice sirve para buscar descendientes por prefijo
-- (`ruta LIKE '/nac/r08/%'`) con cualquier configuración regional de la base.
ALTER TABLE "unidad_organizacional" ALTER COLUMN "ruta" TYPE text COLLATE "C";
ALTER TABLE "unidad_organizacional" ADD CONSTRAINT "unidad_organizacional_ruta_formato"
  CHECK ("ruta" ~ '^/([a-z0-9-]+/)+$');

-- Códigos cortos en mayúsculas: letras, números y guiones.
ALTER TABLE "unidad_organizacional" ADD CONSTRAINT "unidad_organizacional_codigo_formato"
  CHECK ("codigo" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$');
ALTER TABLE "centro_responsabilidad" ADD CONSTRAINT "centro_responsabilidad_codigo_formato"
  CHECK ("codigo" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$');

-- Una de las 16 regiones (src/lib/regiones.ts).
ALTER TABLE "unidad_organizacional" ADD CONSTRAINT "unidad_organizacional_region_valida"
  CHECK ("region_codigo" IS NULL OR "region_codigo" IN
    ('01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16'));

-- La Dirección Nacional es la raíz y no tiene región. Las demás unidades dependen de otra. Las
-- direcciones regionales, residencias y programas tienen región.
ALTER TABLE "unidad_organizacional" ADD CONSTRAINT "unidad_organizacional_lugar_en_el_arbol"
  CHECK (
    ("tipo" = 'NACIONAL' AND "padre_id" IS NULL AND "region_codigo" IS NULL)
    OR ("tipo" = 'OTRA' AND "padre_id" IS NOT NULL)
    OR ("tipo" IN ('DIRECCION_REGIONAL', 'RESIDENCIA_FAMILIAR', 'PROGRAMA_FAE')
        AND "padre_id" IS NOT NULL AND "region_codigo" IS NOT NULL)
  );

-- Una sola Dirección Nacional, y una dirección regional por región.
CREATE UNIQUE INDEX "unidad_organizacional_una_nacional"
  ON "unidad_organizacional" ((true)) WHERE "tipo" = 'NACIONAL';
CREATE UNIQUE INDEX "unidad_organizacional_una_direccion_por_region"
  ON "unidad_organizacional" ("region_codigo") WHERE "tipo" = 'DIRECCION_REGIONAL';
