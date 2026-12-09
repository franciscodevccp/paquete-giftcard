-- CreateEnum
CREATE TYPE "UnidadPlazo" AS ENUM ('HORAS_HABILES', 'DIAS_HABILES');

-- AlterTable
ALTER TABLE "ticket" ADD COLUMN     "respuesta_plazo_cantidad" INTEGER,
ADD COLUMN     "respuesta_plazo_unidad" "UnidadPlazo",
ADD COLUMN     "solucion_plazo_cantidad" INTEGER,
ADD COLUMN     "solucion_plazo_unidad" "UnidadPlazo";

-- CreateTable
CREATE TABLE "sla_nivel" (
    "nivel" "NivelTicket" NOT NULL,
    "respuesta_cantidad" INTEGER NOT NULL,
    "respuesta_unidad" "UnidadPlazo" NOT NULL,
    "solucion_cantidad" INTEGER NOT NULL,
    "solucion_unidad" "UnidadPlazo" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "actualizado_por_id" UUID,
    "actualizado_en" TIMESTAMPTZ(3),

    CONSTRAINT "sla_nivel_pkey" PRIMARY KEY ("nivel")
);

-- CreateTable
CREATE TABLE "feriado" (
    "id" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "nombre" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3),

    CONSTRAINT "feriado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "feriado_fecha_key" ON "feriado"("fecha");

-- AddForeignKey
ALTER TABLE "sla_nivel" ADD CONSTRAINT "sla_nivel_actualizado_por_id_fkey" FOREIGN KEY ("actualizado_por_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Escrito a mano (T10.2; docs/04-modelo-de-datos.md, «Niveles de servicio y feriados»).

-- Los plazos de la tabla de niveles son números enteros de 1 a 999 (supuesto de T10.2).
ALTER TABLE "sla_nivel" ADD CONSTRAINT "sla_nivel_cantidades"
  CHECK ("respuesta_cantidad" BETWEEN 1 AND 999 AND "solucion_cantidad" BETWEEN 1 AND 999);

-- El nombre de un feriado tiene de 3 a 100 caracteres, sin espacios al inicio ni al final.
ALTER TABLE "feriado" ADD CONSTRAINT "feriado_nombre"
  CHECK (char_length("nombre") BETWEEN 3 AND 100 AND "nombre" = btrim("nombre"));

-- Los vencimientos del ticket y los plazos con que se calcularon van juntos: todos o ninguno (un
-- ticket registrado antes de T10.2 no los tiene). Los plazos van de 1 a 999, y cada vencimiento es
-- posterior al registro.
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_vencimientos"
  CHECK (
    (
      "respuesta_vence_en" IS NULL AND "respuesta_plazo_cantidad" IS NULL
      AND "respuesta_plazo_unidad" IS NULL AND "solucion_vence_en" IS NULL
      AND "solucion_plazo_cantidad" IS NULL AND "solucion_plazo_unidad" IS NULL
    )
    OR (
      "respuesta_vence_en" IS NOT NULL AND "respuesta_vence_en" > "creado_en"
      AND "respuesta_plazo_cantidad" IS NOT NULL
      AND "respuesta_plazo_cantidad" BETWEEN 1 AND 999
      AND "respuesta_plazo_unidad" IS NOT NULL
      AND "solucion_vence_en" IS NOT NULL AND "solucion_vence_en" > "creado_en"
      AND "solucion_plazo_cantidad" IS NOT NULL
      AND "solucion_plazo_cantidad" BETWEEN 1 AND 999
      AND "solucion_plazo_unidad" IS NOT NULL
    )
  );

-- Cumplimiento (RN-119): un plazo se cumple si la primera respuesta o la solución llegan a más tardar
-- a su vencimiento. Sin respuesta, sin solución o sin vencimiento, todavía no se sabe (nulo).
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_cumplimiento"
  CHECK (
    "cumplio_respuesta" IS NOT DISTINCT FROM ("primera_respuesta_en" <= "respuesta_vence_en")
    AND "cumplio_solucion" IS NOT DISTINCT FROM ("resuelto_en" <= "solucion_vence_en")
  );

-- La aplicación calcula los vencimientos al registrar el ticket y los recalcula al reclasificarlo.
GRANT UPDATE (
  "respuesta_plazo_cantidad", "respuesta_plazo_unidad", "solucion_plazo_cantidad",
  "solucion_plazo_unidad"
) ON "ticket" TO giftcard_app;

-- Un nivel de la tabla no cambia: la aplicación cambia sus plazos.
REVOKE UPDATE ON "sla_nivel" FROM giftcard_app;
GRANT UPDATE (
  "respuesta_cantidad", "respuesta_unidad", "solucion_cantidad", "solucion_unidad", "version",
  "actualizado_por_id", "actualizado_en"
) ON "sla_nivel" TO giftcard_app;

-- La fecha de un feriado no cambia: si estaba mal, se desactiva y se agrega el día correcto. Así la
-- copia de la configuración, que agrega los feriados iniciales por su fecha, no lo duplica.
REVOKE UPDATE ON "feriado" FROM giftcard_app;
GRANT UPDATE ("nombre", "activo", "version", "actualizado_en") ON "feriado" TO giftcard_app;
