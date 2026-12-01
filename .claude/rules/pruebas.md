---
paths:
  - "tests/**"
  - "**/*.test.ts"
  - "**/*.spec.ts"
---

# Reglas de las pruebas

## Nombre

- El nombre de cada prueba empieza con el ID del requisito que cubre: `C.7 rechaza un identificador repetido`.
- Si cubre una regla de negocio, agrega su código: `E.8 RN-37 rechaza un gasto que supera el saldo disponible`.
- Las pruebas de piezas transversales sin requisito propio usan el prefijo `BASE`.
- `pnpm requisitos` usa estos nombres para saber qué requisitos faltan.

## Qué probar

- Cada punto de «Está terminada cuando» de la tarea tiene al menos una prueba.
- Cada acción de servidor tiene una prueba sin permiso y una prueba fuera de alcance.
- Cada transición de estado permitida, y las prohibidas relevantes.
- Los cálculos de saldo, con el ejemplo numérico de `docs/05-reglas-de-negocio.md`.
- Los plazos en horas y días hábiles, con fines de semana, feriados y creación fuera de horario.

## Tipos

- **Unitarias** (`tests/unitarias/`): funciones puras. Sin base de datos.
- **Integración** (`tests/integracion/`): servicios y acciones contra PostgreSQL real, en la base de pruebas. Cada prueba prepara sus datos y no depende de otra.
- **Extremo a extremo** (`tests/e2e/`): los 13 flujos del video, sobre los casos preparados, en los perfiles de escritorio, Android e iPhone.

## Reglas

- Las pruebas nunca llaman a servicios externos reales. Usan los adaptadores locales.
- No se usan datos reales. Las boletas de prueba están en `tests/datos/boletas/`.
- No se desactiva ni se borra una prueba para que pase `pnpm verificar`. Si una prueba falla, se arregla el código o se corrige la prueba con una explicación.
- No se escribe una prueba que solo comprueba que el código «no falla». Debe comprobar el resultado.
- Las fechas se fijan en la prueba. No se usa la hora real del equipo.
