-- CreateTable
CREATE TABLE "catalogo" (
    "id" UUID NOT NULL,
    "clave" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,

    CONSTRAINT "catalogo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_catalogo" (
    "id" UUID NOT NULL,
    "catalogo_id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "orden" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "es_sistema" BOOLEAN NOT NULL DEFAULT false,
    "datos" JSONB,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "item_catalogo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parametro" (
    "id" UUID NOT NULL,
    "clave" TEXT NOT NULL,
    "valor" JSONB NOT NULL,
    "tipo" TEXT NOT NULL,
    "modulo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3),

    CONSTRAINT "parametro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estado_config" (
    "id" UUID NOT NULL,
    "entidad" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "etiqueta" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3),

    CONSTRAINT "estado_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transicion_config" (
    "id" UUID NOT NULL,
    "entidad" TEXT NOT NULL,
    "regla" TEXT NOT NULL,
    "desde" TEXT NOT NULL,
    "hacia" TEXT NOT NULL,
    "accion" TEXT NOT NULL,
    "permiso_clave" TEXT,
    "automatica" BOOLEAN NOT NULL DEFAULT false,
    "motivo_obligatorio" BOOLEAN NOT NULL DEFAULT false,
    "requiere_motivo" BOOLEAN NOT NULL DEFAULT false,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3),

    CONSTRAINT "transicion_config_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "catalogo_clave_key" ON "catalogo"("clave");

-- CreateIndex
CREATE UNIQUE INDEX "item_catalogo_catalogo_id_codigo_key" ON "item_catalogo"("catalogo_id", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "parametro_clave_key" ON "parametro"("clave");

-- CreateIndex
CREATE UNIQUE INDEX "estado_config_entidad_codigo_key" ON "estado_config"("entidad", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "transicion_config_entidad_desde_hacia_key" ON "transicion_config"("entidad", "desde", "hacia");

-- AddForeignKey
ALTER TABLE "item_catalogo" ADD CONSTRAINT "item_catalogo_catalogo_id_fkey" FOREIGN KEY ("catalogo_id") REFERENCES "catalogo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_catalogo" ADD CONSTRAINT "item_catalogo_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parametro" ADD CONSTRAINT "parametro_actualizado_por_id_fkey" FOREIGN KEY ("actualizado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estado_config" ADD CONSTRAINT "estado_config_actualizado_por_id_fkey" FOREIGN KEY ("actualizado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transicion_config" ADD CONSTRAINT "transicion_config_actualizado_por_id_fkey" FOREIGN KEY ("actualizado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reglas que el esquema de Prisma no expresa (docs/04, «Catálogos, estados, transiciones y
-- parámetros»). Ninguna de estas tablas recibe DELETE: un valor se desactiva y una transición se
-- deshabilita.

-- Un valor no repite su nombre en el catálogo aunque cambien las mayúsculas. Su código va en
-- mayúsculas: letras, números, guiones y guiones bajos.
CREATE UNIQUE INDEX "item_catalogo_nombre_sin_mayusculas"
  ON "item_catalogo" ("catalogo_id", lower("nombre"));
ALTER TABLE "item_catalogo" ADD CONSTRAINT "item_catalogo_codigo_formato"
  CHECK ("codigo" ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$');
ALTER TABLE "item_catalogo" ADD CONSTRAINT "item_catalogo_orden_valido"
  CHECK ("orden" BETWEEN 1 AND 999);

-- Los tipos de parámetro que la plataforma sabe leer (src/server/configuracion/parametros.ts).
ALTER TABLE "parametro" ADD CONSTRAINT "parametro_tipo_valido"
  CHECK ("tipo" IN ('ENTERO', 'BOOLEANO', 'HORA', 'OPCION'));

-- Los estados son de una de las cinco entidades con estado, y su color es uno de los tonos de la
-- etiqueta de estado (src/components/comunes/etiqueta-estado.tsx). Dos estados de una entidad no
-- comparten etiqueta.
ALTER TABLE "estado_config" ADD CONSTRAINT "estado_config_entidad_valida"
  CHECK ("entidad" IN ('TARJETA', 'ASIGNACION', 'RENDICION', 'GASTO', 'TICKET'));
ALTER TABLE "estado_config" ADD CONSTRAINT "estado_config_color_valido"
  CHECK ("color" IN ('neutro', 'informacion', 'exito', 'advertencia', 'peligro'));
CREATE UNIQUE INDEX "estado_config_etiqueta_sin_mayusculas"
  ON "estado_config" ("entidad", lower("etiqueta"));

-- Una transición automática está siempre habilitada, y una que exige motivo por regla lo pide
-- siempre (docs/05, sección 1.2). Una transición cambia de estado.
ALTER TABLE "transicion_config" ADD CONSTRAINT "transicion_config_automatica_habilitada"
  CHECK (NOT "automatica" OR "activa");
ALTER TABLE "transicion_config" ADD CONSTRAINT "transicion_config_motivo_por_regla"
  CHECK (NOT "motivo_obligatorio" OR "requiere_motivo");
ALTER TABLE "transicion_config" ADD CONSTRAINT "transicion_config_cambia_de_estado"
  CHECK ("desde" <> "hacia");
