---
paths:
  - "src/server/**/*.ts"
  - "src/app/api/**/*.ts"
  - "src/worker.ts"
---

# Reglas del código de servidor

## Acciones (`src/server/acciones/`)

- Toda acción se crea con `cliente.ts`. Declara su permiso y su esquema Zod.
- Una acción no contiene lógica de negocio: valida, llama a un servicio y devuelve el resultado.
- Devuelve datos o un error tipificado con mensaje para el usuario. Nunca una traza técnica.

## Servicios (`src/server/servicios/`)

- Reciben la entrada ya validada y el contexto del usuario (`ctx`).
- Comprueban el **alcance** sobre el registro concreto con `exigirAlcance` antes de leerlo o modificarlo. Fuera de alcance se responde «no encontrado».
- Toda operación que toca más de una tabla va en una transacción.
- La escritura en la bitácora va dentro de la misma transacción.
- Los cambios de estado pasan por la máquina de estados. No se asigna `estado` a mano.
- Los totales de una tarjeta se recalculan con `recalcularTotalesTarjeta`. No se suman ni se restan a mano.
- Los cambios de estado comparan y aumentan `version`.
- No conocen React, cookies, cabeceras ni peticiones.

## Consultas (`src/server/consultas/`)

- Solo leen. Reciben `ctx` y aplican el filtro de alcance dentro de la consulta, nunca después en memoria.
- Todo listado pagina en el servidor y valida el orden y los filtros contra una lista cerrada.

## Datos

- Solo Prisma, importado desde `src/server/db.ts`.
- SQL manual solo en la búsqueda de documentos, con parámetros, y en la lectura de la entrega de información (`src/server/entrega/base-de-datos.ts`: solo lee, en una transacción de solo lectura, con los nombres del catálogo entre comillas y los valores como parámetros). Nunca se concatena texto del usuario.
- Nada de `delete` ni `deleteMany` sobre entidades de negocio. Se anula con motivo.
- Nada de `update` ni `delete` sobre `EventoAuditoria` ni `RegistroAcceso`.
- Montos como `Int`. Fechas con zona horaria.

## Servicios externos

- Siempre detrás de su interfaz (`almacenamiento`, `ocr`, `correo`, `firma`).
- Las pruebas usan el adaptador local. Nunca llaman a un servicio real.
- Un fallo externo no rompe la operación principal: se registra, se informa y se puede reintentar.
- Los secretos se leen de las variables de entorno validadas. No se escriben en registros, bitácora ni respuestas.

## Tareas en segundo plano

- Toda tarea puede ejecutarse dos veces sin duplicar efectos.
- Las horas se definen en hora de Chile.

## Antes de terminar

- Hay una prueba sin permiso y una prueba fuera de alcance por cada acción nueva.
- Cada prueba lleva al inicio de su nombre el ID del requisito que cubre.
