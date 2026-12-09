-- Plataforma de tickets (T10.1; docs/04-modelo-de-datos.md, sección 9, y
-- docs/05-reglas-de-negocio.md, RN-115 a RN-121).

-- Folio `TKT-AAAA-NNNNNN` (docs/04, «Convenciones»), como el de las asignaciones: el correlativo sale
-- de una secuencia que no se reinicia cada año, y un disparador pone el año, en Chile, de la fecha
-- del propio ticket.
CREATE SEQUENCE "folio_ticket_seq" AS BIGINT START 1;

CREATE FUNCTION folio_ticket() RETURNS TEXT
  LANGUAGE sql VOLATILE
  AS $$
    SELECT 'TKT-' || to_char(now() AT TIME ZONE 'America/Santiago', 'YYYY') || '-'
      || lpad(siguiente.numero::TEXT, greatest(6, char_length(siguiente.numero::TEXT)), '0')
    FROM (SELECT nextval('folio_ticket_seq') AS numero) AS siguiente
  $$;

-- CreateEnum
CREATE TYPE "NivelTicket" AS ENUM ('CRITICO', 'ALTO', 'MEDIO', 'BAJO');

-- CreateEnum
CREATE TYPE "EstadoTicket" AS ENUM ('ABIERTO', 'EN_ATENCION', 'EN_ESPERA_USUARIO', 'RESUELTO', 'CERRADO');

-- CreateEnum
CREATE TYPE "TipoEventoTicket" AS ENUM ('CREACION', 'COMENTARIO', 'RESPUESTA', 'ASIGNACION', 'CAMBIO_NIVEL', 'RESOLUCION', 'CIERRE', 'REAPERTURA');

-- CreateTable
CREATE TABLE "ticket" (
    "id" UUID NOT NULL,
    "folio" TEXT NOT NULL DEFAULT folio_ticket(),
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "nivel" "NivelTicket" NOT NULL,
    "categoria_id" UUID NOT NULL,
    "estado" "EstadoTicket" NOT NULL DEFAULT 'ABIERTO',
    "creado_por_id" UUID NOT NULL,
    "unidad_id" UUID NOT NULL,
    "responsable_id" UUID,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respuesta_vence_en" TIMESTAMPTZ(3),
    "solucion_vence_en" TIMESTAMPTZ(3),
    "primera_respuesta_en" TIMESTAMPTZ(3),
    "resuelto_en" TIMESTAMPTZ(3),
    "cerrado_en" TIMESTAMPTZ(3),
    "cumplio_respuesta" BOOLEAN,
    "cumplio_solucion" BOOLEAN,
    "version" INTEGER NOT NULL DEFAULT 0,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_evento" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "tipo" "TipoEventoTicket" NOT NULL,
    "autor_id" UUID NOT NULL,
    "contenido" TEXT,
    "estado_anterior" "EstadoTicket",
    "estado_nuevo" "EstadoTicket",
    "valor_anterior" TEXT,
    "valor_nuevo" TEXT,
    "fecha" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ticket_evento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ticket_folio_key" ON "ticket"("folio");

-- CreateIndex
CREATE INDEX "ticket_creado_por_id_creado_en_idx" ON "ticket"("creado_por_id", "creado_en");

-- CreateIndex
CREATE INDEX "ticket_unidad_id_creado_en_idx" ON "ticket"("unidad_id", "creado_en");

-- CreateIndex
CREATE INDEX "ticket_responsable_id_idx" ON "ticket"("responsable_id");

-- CreateIndex
CREATE INDEX "ticket_estado_idx" ON "ticket"("estado");

-- CreateIndex
CREATE INDEX "ticket_categoria_id_idx" ON "ticket"("categoria_id");

-- CreateIndex
CREATE INDEX "ticket_creado_en_idx" ON "ticket"("creado_en");

-- CreateIndex
CREATE INDEX "ticket_evento_ticket_id_fecha_idx" ON "ticket_evento"("ticket_id", "fecha");

-- CreateIndex
CREATE INDEX "ticket_evento_autor_id_idx" ON "ticket_evento"("autor_id");

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "item_catalogo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidad_organizacional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_evento" ADD CONSTRAINT "ticket_evento_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "ticket"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ticket_evento" ADD CONSTRAINT "ticket_evento_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Reglas que el esquema de Prisma no expresa.

-- El año del folio es el de la fecha del ticket. El caso C-15 de la DEMO tiene un folio fijo,
-- `TKT-DEMO-0001` (docs/09), que el disparador no toca.
CREATE TRIGGER ticket_folio_con_el_anio_de_su_fecha
  BEFORE INSERT ON "ticket"
  FOR EACH ROW
  WHEN (NEW."folio" ~ '^TKT-[0-9]{4}-')
  EXECUTE FUNCTION folio_con_el_anio_de_su_fecha('creado_en');

ALTER TABLE "ticket" ADD CONSTRAINT "ticket_folio_formato"
  CHECK ("folio" ~ '^TKT-([0-9]{4}-[0-9]{6,}|DEMO-[0-9]{4})$');

-- Título de 5 a 150 caracteres y descripción de 10 a 4.000 (supuestos de T10.1).
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_titulo_largo"
  CHECK (char_length("titulo") BETWEEN 5 AND 150);

ALTER TABLE "ticket" ADD CONSTRAINT "ticket_descripcion_largo"
  CHECK (char_length("descripcion") BETWEEN 10 AND 4000);

-- Un ticket tiene responsable desde que soporte lo toma, al asignarlo, al responderlo o al
-- resolverlo: solo uno Abierto no lo tiene (K.6).
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_responsable_segun_estado"
  CHECK (("estado" = 'ABIERTO') = ("responsable_id" IS NULL));

-- Uno Resuelto o Cerrado tiene la fecha de su solución, y uno Cerrado la de su cierre (RN-119). Al
-- reabrirlo se borra la fecha de la solución.
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_resolucion_segun_estado"
  CHECK (("estado" IN ('RESUELTO', 'CERRADO')) = ("resuelto_en" IS NOT NULL));

ALTER TABLE "ticket" ADD CONSTRAINT "ticket_cierre_segun_estado"
  CHECK (("estado" = 'CERRADO') = ("cerrado_en" IS NOT NULL));

-- Las fechas de la atención siguen su orden: el registro, la primera respuesta, la solución y el
-- cierre.
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_fechas_en_orden"
  CHECK (
    ("primera_respuesta_en" IS NULL OR "primera_respuesta_en" >= "creado_en")
    AND ("resuelto_en" IS NULL OR "resuelto_en" >= "creado_en")
    AND ("cerrado_en" IS NULL OR "cerrado_en" >= "resuelto_en")
  );

-- Historial de atención (K.7). El contenido tiene hasta 4.000 caracteres, y lo llevan siempre el
-- comentario, la respuesta, la reclasificación (su motivo), la solución y la reapertura (su motivo).
ALTER TABLE "ticket_evento" ADD CONSTRAINT "ticket_evento_contenido"
  CHECK (
    ("contenido" IS NULL OR char_length("contenido") BETWEEN 1 AND 4000)
    AND (
      "tipo" NOT IN ('COMENTARIO', 'RESPUESTA', 'CAMBIO_NIVEL', 'RESOLUCION', 'REAPERTURA')
      OR "contenido" IS NOT NULL
    )
  );

-- Un cambio de estado guarda el anterior y el nuevo, distintos. Resolver deja el ticket Resuelto,
-- cerrar lo deja Cerrado, y se reabre uno Resuelto.
ALTER TABLE "ticket_evento" ADD CONSTRAINT "ticket_evento_cambio_de_estado"
  CHECK (
    ("estado_anterior" IS NULL) = ("estado_nuevo" IS NULL)
    AND ("estado_anterior" IS NULL OR "estado_anterior" <> "estado_nuevo")
    AND ("tipo" <> 'RESOLUCION' OR "estado_nuevo" = 'RESUELTO')
    AND ("tipo" <> 'CIERRE' OR "estado_nuevo" = 'CERRADO')
    AND ("tipo" <> 'REAPERTURA' OR "estado_anterior" = 'RESUELTO')
  );

-- La asignación guarda el responsable anterior, si lo había, y el nuevo; la respuesta y la solución
-- que toman un ticket sin responsable guardan a quien queda como responsable. La reclasificación
-- guarda el nivel anterior y el nuevo, distintos. Los demás eventos no guardan esos valores.
ALTER TABLE "ticket_evento" ADD CONSTRAINT "ticket_evento_valores"
  CHECK (
    CASE "tipo"
      WHEN 'ASIGNACION' THEN "valor_nuevo" IS NOT NULL
      WHEN 'RESPUESTA' THEN "valor_anterior" IS NULL
      WHEN 'RESOLUCION' THEN "valor_anterior" IS NULL
      WHEN 'CAMBIO_NIVEL' THEN
        "valor_anterior" IN ('CRITICO', 'ALTO', 'MEDIO', 'BAJO')
        AND "valor_nuevo" IN ('CRITICO', 'ALTO', 'MEDIO', 'BAJO')
        AND "valor_anterior" <> "valor_nuevo"
      ELSE "valor_anterior" IS NULL AND "valor_nuevo" IS NULL
    END
  );

-- La aplicación no cambia lo que se registró: quién, cuándo, desde qué unidad, el folio, el título,
-- la descripción ni la categoría. Solo cambia la atención del ticket.
REVOKE UPDATE ON "ticket" FROM giftcard_app;
GRANT UPDATE (
  "estado", "nivel", "responsable_id", "respuesta_vence_en", "solucion_vence_en",
  "primera_respuesta_en", "resuelto_en", "cerrado_en", "cumplio_respuesta", "cumplio_solucion",
  "version", "actualizado_en"
) ON "ticket" TO giftcard_app;

-- El historial de atención es solo de inserción.
REVOKE UPDATE ON "ticket_evento" FROM giftcard_app;
