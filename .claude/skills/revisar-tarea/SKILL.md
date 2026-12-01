---
name: revisar-tarea
description: Revisa la última tarea terminada (o la indicada) contra sus requisitos, las reglas de negocio y las reglas de seguridad, usando un subagente con contexto limpio. Usar después de cerrar una tarea y antes de desplegar.
argument-hint: "[ID de tarea, por ejemplo T4.4]"
---

# Revisar tarea

Tarea por revisar: $ARGUMENTS

Si no se indicó ninguna, revisa la última tarea marcada en `PROGRESO.md`.

## 1. Reúne el material

- Los cambios de la tarea: el commit o los commits con su ID.
- La sección de la tarea en `docs/10-plan-de-trabajo.md`.
- Las filas de sus requisitos en `docs/01-requisitos-obligatorios.md` o sus fichas en `docs/02-funcionalidades-opcionales.md`.

## 2. Delega la revisión

Lanza un subagente que no haya visto cómo se escribió el código. Entrégale el material anterior y pídele que informe **solo** lo que rompe un requisito, una regla de negocio, una regla de seguridad o una prueba. Las preferencias de estilo no cuentan.

Debe comprobar:

1. **Requisitos:** cada criterio de aceptación se cumple de verdad, no solo en apariencia.
2. **Pruebas:** cada criterio tiene una prueba con su ID, y la prueba comprueba el resultado.
3. **Permiso y alcance:** toda acción y toda consulta nueva los comprueba en el servidor. Hay prueba sin permiso y prueba fuera de alcance.
4. **Bitácora:** cada cambio de datos deja su evento dentro de la transacción.
5. **Reglas de negocio:** transiciones, cálculos y validaciones coinciden con `docs/05-reglas-de-negocio.md`.
6. **Datos reales:** ninguna pantalla muestra datos escritos a mano en el código.
7. **Textos:** los nombres visibles son los de las bases.
8. **Teléfono:** la pantalla funciona a 360 píxeles de ancho.
9. **Seguridad:** entradas validadas, sin SQL manual fuera de lo permitido, sin secretos ni datos sensibles en registros o respuestas.
10. **Dependencias:** no se agregó ninguna sin autorización.
11. **Alcance de la tarea:** no se construyó nada que la tarea no pedía.

## 3. Informa

Una tabla con tres niveles:

| Nivel | Significado |
|---|---|
| Bloqueante | Rompe un requisito, la seguridad o los datos. La tarea no está terminada |
| Importante | Funciona, pero fallará en un caso real o en la revisión de la comisión |
| Menor | Mejora que puede esperar |

Para cada hallazgo: archivo, qué pasa, por qué importa y cómo corregirlo.

## 4. Corrige

- Corrige los hallazgos bloqueantes, agrega la prueba que los habría detectado y ejecuta `pnpm verificar`.
- Lista los importantes y los menores para que la persona decida.
- Si la tarea deja de cumplir un criterio, quítale la marca en `PROGRESO.md` y devuelve sus requisitos a «Pendiente» en `docs/14-matriz-de-acreditacion.md`.
