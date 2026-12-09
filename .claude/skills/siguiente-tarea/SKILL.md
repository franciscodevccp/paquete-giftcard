---
name: siguiente-tarea
description: Toma la siguiente tarea del plan de trabajo (o la que se indique), la planifica, la implementa con sus pruebas y la cierra. Usar al empezar a trabajar o cuando se pida avanzar con el plan.
argument-hint: "[ID de tarea, por ejemplo T2.3]"
---

# Siguiente tarea

Tarea pedida: $ARGUMENTS

Si no se indicó ninguna, toma la primera tarea sin marcar de `PROGRESO.md`.

## 1. Ubícate

- Confirma en `PROGRESO.md` cuál es la fase en curso y que las tareas anteriores están cerradas.
- Si la tarea pedida depende de otra que no está cerrada, anótalo en `PROGRESO.md` y pasa a la siguiente de tu carril que no dependa de ella (`.claude/rules/trabajo-en-paralelo.md`). Si no queda ninguna, detente.
- Si la tarea dice «Persona», no la ejecutes: entrega la lista de pasos que debe hacer la persona y detente.

## 2. Lee solo lo necesario

- En `docs/10-plan-de-trabajo.md`, busca el título de la tarea (`### T2.3`) y lee solo esa sección.
- Lee las filas de sus requisitos en `docs/01-requisitos-obligatorios.md`, o sus fichas en `docs/02-funcionalidades-opcionales.md`.
- Lee los documentos de «Leer antes», en las secciones que tocan a la tarea.
- Revisa `docs/13-pendientes-foro.md` por si algún supuesto afecta a la tarea.

## 3. Propón el plan

En menos de 25 líneas:

- Requisitos que cubre y criterios de «Está terminada cuando».
- Modelos y migraciones.
- Archivos que se crean o cambian.
- Pruebas que se escribirán, con su ID.
- Dudas o supuestos.

Por decisión de la persona (08/12), no esperes el visto bueno: escribe el plan en tu respuesta y sigue. Ante una duda, aplica la regla 13 de `CLAUDE.md`.

## 4. Consulta la documentación de terceros

Si vas a usar una API de Next.js 16, Prisma 7, Better Auth, pg-boss, Resend, Google Cloud o FirmaGob que no hayas usado en esta sesión, consulta antes su documentación oficial. Las versiones del proyecto cambiaron respecto de las anteriores.

## 5. Implementa

En este orden: esquema y migración, servicio, acción, consulta, pantalla y pruebas.

- Sigue las reglas de `.claude/rules/`.
- No agregues nada que la tarea no pida.
- No agregues dependencias sin preguntar.
- Si descubres que falta algo de una tarea anterior, anótalo en `PROGRESO.md` y sigue. No lo arregles de paso.

## 6. Prueba

- Una prueba por cada criterio de «Está terminada cuando», con el ID del requisito al inicio del nombre.
- Una prueba sin permiso y una prueba fuera de alcance por cada acción nueva.
- Si la tarea tiene pantalla, agrega o amplía la prueba de extremo a extremo del flujo.

## 7. Verifica

- Ejecuta `pnpm verificar` hasta que pase.
- Si hay pantalla, ejecuta `pnpm test:e2e` para el flujo afectado, en los tres perfiles. La suite completa se corre al cerrar cada fase.
- Recorre la lista de control de `docs/08-seguridad.md` (sección 13).

## 8. Cierra

- `PROGRESO.md`: marca la tarea, actualiza «Próxima tarea» y anota los supuestos nuevos.
- `docs/14-matriz-de-acreditacion.md`: pasa a «Construido» los requisitos que quedaron completos, y solo esos.
- Un commit: `T2.3: carga masiva de tarjetas [C.2, L.5]`.

## 9. Informa

- Qué se hizo, en cinco líneas o menos.
- Resultado de `pnpm verificar` y de las pruebas nuevas.
- Cómo probarlo a mano en tres pasos.
- Qué quedó pendiente, si algo.

Después sigue con la siguiente tarea de tu carril, sin esperar a que te lo pidan. Detente solo en los casos de `.claude/rules/trabajo-en-paralelo.md`, «Cuándo se detiene un carril».
