-- CreateEnum
CREATE TYPE "TipoMovimientoTarjeta" AS ENUM ('REGISTRO', 'CAMBIO_ESTADO', 'CAMBIO_SUBESTADO', 'TRASPASO_CUSTODIA', 'ASIGNACION', 'ENTREGA', 'RECEPCION', 'ANULACION_ASIGNACION', 'GASTO', 'RENDICION_ENVIADA', 'RENDICION_RESUELTA', 'REINTEGRO', 'DEVOLUCION', 'REEMISION', 'AJUSTE_MONTO', 'VENCIMIENTO', 'CIERRE');

-- AlterTable
ALTER TABLE "tarjeta" ADD COLUMN     "estado_previo" "EstadoTarjeta",
ADD COLUMN     "subestado_id" UUID;

-- CreateTable
CREATE TABLE "movimiento_tarjeta" (
    "id" UUID NOT NULL,
    "tarjeta_id" UUID NOT NULL,
    "tipo" "TipoMovimientoTarjeta" NOT NULL,
    "estado_anterior" "EstadoTarjeta",
    "estado_nuevo" "EstadoTarjeta",
    "subestado_id" UUID,
    "unidad_origen_id" UUID,
    "unidad_destino_id" UUID,
    "responsable_origen_id" UUID,
    "responsable_destino_id" UUID,
    "monto" INTEGER,
    "motivo_id" UUID,
    "detalle" TEXT,
    "referencia_tipo" TEXT,
    "referencia_id" UUID,
    "usuario_id" UUID,
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimiento_tarjeta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "movimiento_tarjeta_tarjeta_id_fecha_idx" ON "movimiento_tarjeta"("tarjeta_id", "fecha");

-- CreateIndex
CREATE INDEX "tarjeta_fecha_vencimiento_idx" ON "tarjeta"("fecha_vencimiento");

-- AddForeignKey
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_subestado_id_fkey" FOREIGN KEY ("subestado_id") REFERENCES "item_catalogo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_tarjeta_id_fkey" FOREIGN KEY ("tarjeta_id") REFERENCES "tarjeta"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_subestado_id_fkey" FOREIGN KEY ("subestado_id") REFERENCES "item_catalogo"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_unidad_origen_id_fkey" FOREIGN KEY ("unidad_origen_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_unidad_destino_id_fkey" FOREIGN KEY ("unidad_destino_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_responsable_origen_id_fkey" FOREIGN KEY ("responsable_origen_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_responsable_destino_id_fkey" FOREIGN KEY ("responsable_destino_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_motivo_id_fkey" FOREIGN KEY ("motivo_id") REFERENCES "item_catalogo"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Reglas que el esquema de Prisma no expresa (docs/04-modelo-de-datos.md, «Tarjeta» y
-- «MovimientoTarjeta»).

-- El estado previo existe solo en una tarjeta Bloqueada: es el estado al que vuelve al
-- desbloquearla, Disponible o Asignada (RN-04, RN-05).
ALTER TABLE "tarjeta" ADD CONSTRAINT "tarjeta_estado_previo_solo_bloqueada"
  CHECK (
    ("estado" = 'BLOQUEADA') = ("estado_previo" IS NOT NULL)
    AND ("estado_previo" IS NULL OR "estado_previo" IN ('DISPONIBLE', 'ASIGNADA'))
  );

-- El detalle de un movimiento tiene hasta 500 caracteres.
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_detalle_largo"
  CHECK ("detalle" IS NULL OR char_length("detalle") <= 500);

-- El historial de movimientos solo admite inserciones, como la bitácora. La aplicación puede leerlo
-- e insertar, pero no modificarlo, y el disparador rechaza cualquier cambio o borrado, también del
-- dueño de la tabla. La función solo_insercion() es la del registro de accesos (T1.1).
REVOKE UPDATE ON "movimiento_tarjeta" FROM giftcard_app;

CREATE TRIGGER movimiento_tarjeta_solo_insercion
  BEFORE UPDATE OR DELETE ON "movimiento_tarjeta"
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();

-- Movimiento «Registro» de las tarjetas registradas antes de T2.2, como lo deja el registro desde
-- T2.2: la unidad que la recibió en custodia, el monto asignado, la fecha y quién la registró. Hasta
-- T2.2 ninguna tarjeta cambiaba de estado ni de custodia: todas siguen Disponibles en su unidad.
INSERT INTO "movimiento_tarjeta"
  ("id", "tarjeta_id", "tipo", "estado_nuevo", "unidad_destino_id", "monto", "usuario_id", "fecha")
SELECT gen_random_uuid(), "id", 'REGISTRO', 'DISPONIBLE', "unidad_custodia_id", "monto_inicial",
  "creado_por_id", "creado_en"
FROM "tarjeta";
