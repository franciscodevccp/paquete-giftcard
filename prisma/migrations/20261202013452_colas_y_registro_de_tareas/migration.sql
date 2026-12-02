-- T0.6 · Colas y registro de las tareas programadas (I.1).
-- docs/04-modelo-de-datos.md («Tareas en segundo plano») y docs/07-arquitectura-y-stack.md.

-- Esquema de las colas de pg-boss. Su dueño es giftcard_trabajos: pg-boss crea sus tablas y, a diario,
-- sus particiones e índices. El usuario de la aplicación no recibe permisos aquí.
CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION giftcard_trabajos;

-- Registro de ejecuciones: una fila por tarea y franja.
-- CreateTable
CREATE TABLE "ejecucion_tarea" (
    "id" UUID NOT NULL,
    "tarea" TEXT NOT NULL,
    "franja" TIMESTAMPTZ(3) NOT NULL,
    "iniciada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "detalle" JSONB,

    CONSTRAINT "ejecucion_tarea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ejecucion_tarea_tarea_franja_key" ON "ejecucion_tarea"("tarea", "franja");
