---
name: verificar-requisitos
description: Audita qué requisitos de la licitación están realmente construidos, compara el código y las pruebas con la matriz de acreditación e informa las brechas. Usar al cerrar una fase, antes del Hito 1 y antes de la verificación final.
argument-hint: "[letra, lista de ID o «todo»; por ejemplo C, E.8 o todo]"
---

# Verificar requisitos

Alcance pedido: $ARGUMENTS

Si no se indicó, audita los requisitos de las fases ya cerradas según `PROGRESO.md`.

Esta habilidad **no corrige nada**. Solo comprueba e informa.

## 1. Mide

- Ejecuta `pnpm requisitos` y guarda la lista de ID sin prueba.
- Ejecuta `pnpm verificar` y anota el resultado.

## 2. Comprueba cada requisito del alcance

Para cada ID, con su fila de `docs/01-requisitos-obligatorios.md` o su ficha de `docs/02-funcionalidades-opcionales.md`:

| Pregunta | Dónde mirar |
|---|---|
| ¿Existe la pantalla o la ruta indicada en «Dónde se ve»? | `src/app/` |
| ¿Existe la acción y el servicio que lo hacen? | `src/server/` |
| ¿Hay una prueba con el ID en el nombre, y pasa? | `tests/` |
| ¿Se cumple el criterio de aceptación tal como está escrito? | Leyendo el código y la prueba |
| ¿El texto visible usa las palabras de las bases? | Componentes de la pantalla |

Clasifica cada uno:

- **Construido:** las cinco respuestas son «sí».
- **Con brecha:** existe, pero falla alguna respuesta. Indica cuál.
- **Pendiente:** no existe.

Para los requisitos de tipo Servicio, comprueba que exista su evidencia: el documento de `docs/operacion/`, el script o el resultado medido.

## 3. Actualiza la matriz

En `docs/14-matriz-de-acreditacion.md`:

- Pasa a «Construido» solo los que cumplen todo.
- Devuelve a «Pendiente» los que estaban como construidos y tienen una brecha.
- Actualiza la tabla de resumen.
- **No marques «Verificado» ni «Documentado».** Eso lo hace una persona mirando la DEMO pública o la propuesta técnica.

## 4. Informa

1. Resumen: cuántos construidos, con brecha y pendientes, por letra.
2. Tabla de brechas: ID, qué falta, tarea que lo cubre y esfuerzo estimado.
3. Riesgos para la admisibilidad: cualquier requisito de tipo Funcional o Mixto de una fase cerrada que no esté construido.
4. Lo que solo una persona puede comprobar en la DEMO.
