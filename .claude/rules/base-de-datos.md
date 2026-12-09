---
paths:
  - "prisma/**"
  - "prisma.config.ts"
---

# Reglas de la base de datos

## Esquema

- El modelo sale de `docs/04-modelo-de-datos.md`. Si agregas o cambias un campo, actualiza ese documento en el mismo commit.
- Modelos en singular y sin tildes. Tablas y columnas en `snake_case` con `@@map` y `@map`.
- Identificadores UUID versión 7. Folios legibles con secuencias de PostgreSQL.
- Dinero en `Int`. Fecha y hora en `Timestamptz`. Fecha sin hora en `Date`.
- Claves foráneas reales en todas las relaciones.
- Un índice por cada clave foránea usada en filtros y por cada combinación de filtros de listados y reportes.
- Las tablas de Better Auth no se renombran ni se editan a mano.

## Migraciones

- Siempre con `pnpm db:migrar`. Una migración por tarea, con nombre descriptivo. En el equipo no hay `.env`: se corre con `pnpm entorno`, como dice `trabajo-en-paralelo.md`. Si `migrate dev` falla por no tener terminal interactiva, o se cuelga en la base sombra, se sigue el camino de `docs/07-arquitectura-y-stack.md` («Trampas conocidas», Prisma 7): migración escrita a mano, `migrate deploy` y `migrate diff` sin diferencias.
- Nunca se edita una migración ya aplicada en la DEMO. Se crea otra.
- Una migración que borra una columna, una tabla o datos se consulta antes de crearla.
- El SQL manual va dentro de la migración: extensiones, índices parciales, disparadores, columna `tsvector` y restricciones `CHECK`.
- Después de migrar, ejecuta `pnpm db:generar` y `pnpm verificar`.
- En el trabajo en paralelo, cada carril crea sus migraciones contra sus propias bases y trae `main` antes de crear una. Dos carriles no cambian las mismas tablas: si una tarea necesita cambiar una tabla de otro carril, se anota en `PROGRESO.md` para el carril 1.

## Integridad que debe existir en SQL

- Único parcial: una asignación activa por tarjeta.
- Único parcial: una rendición abierta por tarjeta.
- `CHECK` de montos mayores o iguales a cero, o mayores que cero según el caso.
- `CHECK` de que un documento está vinculado al menos a un registro.
- Un `CHECK` cuyo resultado es nulo se acepta: cada rama exige sus columnas con `IS NOT NULL` (trampa de T10.3, `docs/07`).
- Disparador que rechaza `UPDATE` y `DELETE` en `evento_auditoria` y `registro_acceso`.

## Semilla (`prisma/semilla/`)

- Es determinista: ejecutarla dos veces produce los mismos datos.
- Crea los datos llamando a los servicios de la aplicación, no insertando filas directamente.
- Todo es ficticio. Las contraseñas se leen de variables de entorno.
- Las fechas son relativas al día de la carga.
- Los casos C-01 a C-15 de `docs/09-datos-demo.md` existen con sus identificadores exactos.
