-- Historial de tickets (K.7): dos restricciones de 20261209030500_tickets_de_soporte aceptaban un
-- evento incompleto, porque un CHECK cuyo resultado es nulo se acepta. Una solución, un cierre o
-- una reapertura sin el estado que cambian, o una reclasificación sin sus niveles, daban nulo y
-- pasaban. Ahora cada rama exige sus columnas con IS NOT NULL. Los eventos ya guardados las tienen,
-- porque el servicio siempre las escribe.

-- Un cambio de estado guarda el anterior y el nuevo, distintos. Resolver deja el ticket Resuelto,
-- cerrar lo deja Cerrado, y se reabre uno Resuelto.
ALTER TABLE "ticket_evento" DROP CONSTRAINT "ticket_evento_cambio_de_estado";
ALTER TABLE "ticket_evento" ADD CONSTRAINT "ticket_evento_cambio_de_estado"
  CHECK (
    ("estado_anterior" IS NULL) = ("estado_nuevo" IS NULL)
    AND ("estado_anterior" IS NULL OR "estado_anterior" <> "estado_nuevo")
    AND (
      "tipo" <> 'RESOLUCION'
      OR ("estado_nuevo" IS NOT NULL AND "estado_nuevo" = 'RESUELTO')
    )
    AND ("tipo" <> 'CIERRE' OR ("estado_nuevo" IS NOT NULL AND "estado_nuevo" = 'CERRADO'))
    AND (
      "tipo" <> 'REAPERTURA'
      OR ("estado_anterior" IS NOT NULL AND "estado_anterior" = 'RESUELTO')
    )
  );

-- La asignación guarda el responsable anterior, si lo había, y el nuevo; la respuesta y la solución
-- que toman un ticket sin responsable guardan a quien queda como responsable. La reclasificación
-- guarda el nivel anterior y el nuevo, distintos. Los demás eventos no guardan esos valores.
ALTER TABLE "ticket_evento" DROP CONSTRAINT "ticket_evento_valores";
ALTER TABLE "ticket_evento" ADD CONSTRAINT "ticket_evento_valores"
  CHECK (
    CASE "tipo"
      WHEN 'ASIGNACION' THEN "valor_nuevo" IS NOT NULL
      WHEN 'RESPUESTA' THEN "valor_anterior" IS NULL
      WHEN 'RESOLUCION' THEN "valor_anterior" IS NULL
      WHEN 'CAMBIO_NIVEL' THEN
        "valor_anterior" IS NOT NULL AND "valor_nuevo" IS NOT NULL
        AND "valor_anterior" IN ('CRITICO', 'ALTO', 'MEDIO', 'BAJO')
        AND "valor_nuevo" IN ('CRITICO', 'ALTO', 'MEDIO', 'BAJO')
        AND "valor_anterior" <> "valor_nuevo"
      ELSE "valor_anterior" IS NULL AND "valor_nuevo" IS NULL
    END
  );
