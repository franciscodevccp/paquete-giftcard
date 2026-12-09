-- CreateEnum
CREATE TYPE "AlcanceNivelFlujo" AS ENUM ('MISMA_UNIDAD', 'DIRECCION_REGIONAL', 'NACIONAL');

-- CreateTable
CREATE TABLE "flujo_aprobacion" (
    "id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "prioridad" INTEGER NOT NULL,
    "tipo_unidad" "TipoUnidad",
    "region_codigo" TEXT,
    "monto_desde" INTEGER,
    "monto_hasta" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "flujo_aprobacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nivel_flujo" (
    "id" UUID NOT NULL,
    "flujo_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "rol_id" UUID NOT NULL,
    "alcance" "AlcanceNivelFlujo" NOT NULL,
    "plazo_dias_habiles" INTEGER NOT NULL,
    "requiere_firma" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "nivel_flujo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "nivel_flujo_rol_id_idx" ON "nivel_flujo"("rol_id");

-- CreateIndex
CREATE UNIQUE INDEX "nivel_flujo_flujo_id_orden_key" ON "nivel_flujo"("flujo_id", "orden");

-- AddForeignKey
ALTER TABLE "flujo_aprobacion" ADD CONSTRAINT "flujo_aprobacion_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nivel_flujo" ADD CONSTRAINT "nivel_flujo_flujo_id_fkey" FOREIGN KEY ("flujo_id") REFERENCES "flujo_aprobacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nivel_flujo" ADD CONSTRAINT "nivel_flujo_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "rol"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Reglas que el esquema de Prisma no expresa (T5.1; docs/04, «FlujoAprobacion y NivelFlujo», y
-- docs/05, sección 4.1).

-- El nombre de un flujo no se repite aunque cambien las mayúsculas.
CREATE UNIQUE INDEX "flujo_aprobacion_nombre_sin_mayusculas" ON "flujo_aprobacion" (lower("nombre"));

-- Entre los flujos activos, la prioridad no se repite: así la elección de RN-50 nunca empata. Un
-- flujo desactivado conserva la suya.
CREATE UNIQUE INDEX "flujo_aprobacion_prioridad_entre_activos"
  ON "flujo_aprobacion" ("prioridad") WHERE "activo";

ALTER TABLE "flujo_aprobacion" ADD CONSTRAINT "flujo_aprobacion_prioridad_valida"
  CHECK ("prioridad" BETWEEN 1 AND 999);

-- Una de las 16 regiones (src/lib/regiones.ts), como en las unidades.
ALTER TABLE "flujo_aprobacion" ADD CONSTRAINT "flujo_aprobacion_region_valida"
  CHECK ("region_codigo" IS NULL OR "region_codigo" IN
    ('01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16'));

-- Rango del total declarado de la rendición: montos mayores que cero, y el inicio no pasa del fin.
ALTER TABLE "flujo_aprobacion" ADD CONSTRAINT "flujo_aprobacion_montos_validos"
  CHECK (
    ("monto_desde" IS NULL OR "monto_desde" > 0)
    AND ("monto_hasta" IS NULL OR "monto_hasta" > 0)
    AND ("monto_desde" IS NULL OR "monto_hasta" IS NULL OR "monto_desde" <= "monto_hasta")
  );

ALTER TABLE "nivel_flujo" ADD CONSTRAINT "nivel_flujo_orden_valido" CHECK ("orden" >= 1);

ALTER TABLE "nivel_flujo" ADD CONSTRAINT "nivel_flujo_plazo_valido"
  CHECK ("plazo_dias_habiles" > 0);

-- RN-49: un flujo tiene dos o más niveles, numerados desde 1 y sin saltos. Se revisa al confirmar la
-- transacción, porque el flujo se crea antes que sus niveles y una edición los reemplaza completos.
-- Con el orden único y mayor que cero, «tantos niveles como el orden mayor» significa 1, 2, …, n.
CREATE FUNCTION "exigir_niveles_del_flujo"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  id_del_flujo uuid;
  cantidad integer;
  mayor integer;
BEGIN
  IF TG_TABLE_NAME = 'flujo_aprobacion' THEN
    id_del_flujo := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    id_del_flujo := OLD."flujo_id";
  ELSE
    id_del_flujo := NEW."flujo_id";
  END IF;
  SELECT count(*), coalesce(max("orden"), 0) INTO cantidad, mayor
    FROM "nivel_flujo" WHERE "flujo_id" = id_del_flujo;
  IF cantidad < 2 OR mayor <> cantidad THEN
    RAISE EXCEPTION 'El flujo de aprobación % debe tener dos o más niveles, numerados desde 1 y sin saltos', id_del_flujo
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "flujo_aprobacion_con_niveles"
  AFTER INSERT ON "flujo_aprobacion"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "exigir_niveles_del_flujo"();

CREATE CONSTRAINT TRIGGER "nivel_flujo_completo"
  AFTER INSERT OR UPDATE OR DELETE ON "nivel_flujo"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "exigir_niveles_del_flujo"();

-- Cambiar los niveles de un flujo los reemplaza completos: es la única tabla de los flujos donde la
-- aplicación borra. Un flujo no se borra: se desactiva.
GRANT DELETE ON "nivel_flujo" TO giftcard_app;
