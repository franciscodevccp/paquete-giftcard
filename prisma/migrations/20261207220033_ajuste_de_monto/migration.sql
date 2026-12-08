-- AlterTable
ALTER TABLE "movimiento_tarjeta" ADD COLUMN     "monto_anterior" INTEGER;

-- Ajuste de monto (T2.4; docs/04-modelo-de-datos.md, «MovimientoTarjeta»): lleva el monto asignado
-- nuevo y el anterior, mayores que cero y distintos. Ningún otro movimiento lleva monto anterior.
ALTER TABLE "movimiento_tarjeta" ADD CONSTRAINT "movimiento_tarjeta_ajuste_de_monto"
  CHECK (
    CASE WHEN "tipo" = 'AJUSTE_MONTO'
      THEN "monto" IS NOT NULL AND "monto_anterior" IS NOT NULL
        AND "monto" > 0 AND "monto_anterior" > 0 AND "monto" <> "monto_anterior"
      ELSE "monto_anterior" IS NULL
    END
  );
