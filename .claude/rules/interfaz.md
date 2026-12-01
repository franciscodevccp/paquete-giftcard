---
paths:
  - "src/app/**/*.tsx"
  - "src/components/**/*.tsx"
---

# Reglas de la interfaz

## Textos

- Español de Chile, trato de «usted» y frases cortas.
- Los nombres de menús, pantallas, reportes, estados y acciones son los de las bases. Ante la duda, copia el texto del requisito desde `docs/01-requisitos-obligatorios.md`.
- Los mensajes de error dicen qué pasó y qué hacer. Sin términos técnicos.

## Estructura

- Server Components por defecto. `'use client'` solo en el componente que necesita interacción, lo más abajo posible.
- Una página pide sus datos a una función de `src/server/consultas/`. No importa Prisma ni servicios.
- Los componentes de cliente cambian datos solo llamando acciones de servidor.
- Los componentes comunes están en `src/components/comunes/`. Antes de crear una tabla, un formulario o un diálogo nuevo, usa el que existe.

## Pantallas

- Toda pantalla funciona desde 360 píxeles de ancho. Las tablas pasan a tarjetas o a desplazamiento horizontal con la primera columna fija.
- Todo listado tiene búsqueda, filtros en la URL, orden, paginación en el servidor, contador y estado vacío.
- Toda ficha tiene la pestaña «Historial».
- Los estados se muestran con el componente de etiqueta de estado: texto y color, nunca solo color.
- Un botón que el usuario no puede usar no se muestra. El servidor comprueba el permiso igual.
- Las acciones que no se pueden deshacer piden confirmación y, si corresponde, motivo.
- Toda acción confirma su resultado con un mensaje.

## Datos en pantalla

- Montos con el formateador común: `$1.234.567`.
- Fechas con el formateador común: `dd-mm-aaaa`, en hora de Chile.
- Nada de datos escritos a mano en la pantalla para «completar» una vista. Si falta el dato, se muestra el estado vacío.

## Formularios

- `react-hook-form` con el mismo esquema Zod que usa la acción.
- Etiqueta visible en cada campo, error junto al campo y foco en el primer error.
- El botón de envío se desactiva mientras la acción está en curso.

## Accesibilidad

- Navegación completa por teclado y foco visible.
- Controles táctiles de al menos 44 píxeles.
- Contraste suficiente en texto y en etiquetas de estado.

## No hacer

- No usar `dangerouslySetInnerHTML`.
- No agregar bibliotecas de interfaz que no estén en `docs/07-arquitectura-y-stack.md`.
- No dejar pantallas a medias con textos como «Próximamente».
