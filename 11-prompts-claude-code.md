# Cómo trabajar con Claude Code en este proyecto

Este documento es para la persona que dirige el trabajo. Explica qué hace cada archivo del paquete, la rutina diaria y los mensajes exactos que conviene usar.

## 1. Qué contiene el paquete

```
CLAUDE.md                      Instrucciones que Claude Code lee al iniciar cada sesión
PROGRESO.md                    Estado del proyecto. Se carga junto con CLAUDE.md
docs/
  00-contexto-licitacion.md    Qué se licita y cómo se evalúa
  01-requisitos-obligatorios.md  Los 130 requisitos, con su criterio de aceptación
  02-funcionalidades-opcionales.md  Las 16 opcionales: diseño y criterios
  03-roles-y-permisos.md       Perfiles, permisos y alcance
  04-modelo-de-datos.md        Entidades y campos
  05-reglas-de-negocio.md      Estados, saldos, alertas, flujos y parámetros
  06-modulos-y-pantallas.md    Pantallas y rutas
  07-arquitectura-y-stack.md   Versiones, carpetas, capas y despliegue
  08-seguridad.md              Reglas de seguridad y protección de la DEMO
  09-datos-demo.md             Datos ficticios, cuentas y casos preparados
  10-plan-de-trabajo.md        17 fases y 75 tareas, del 1/12 al 21/12
  11-prompts-claude-code.md    Este documento
  12-guion-video-y-verificacion.md  Video, verificación y revisión de la oferta
  13-pendientes-foro.md        Supuestos vigentes y dudas abiertas
  14-matriz-de-acreditacion.md Estado de cada requisito
  operacion/                   Procedimientos que se escriben durante el proyecto
  referencias/                 Material externo guardado (manual de FirmaGob)
.claude/
  settings.json                Permisos: qué puede ejecutar sin preguntar y qué no puede leer
  rules/                       Reglas que se cargan según los archivos que se tocan
  skills/                      Rutinas que se invocan con una barra: /siguiente-tarea
```

## 2. Instalación

1. Crea el repositorio vacío del proyecto.
2. Copia el contenido del paquete en la raíz, incluida la carpeta oculta `.claude`.
3. Haz el primer commit solo con estos archivos.
4. Abre Claude Code en esa carpeta.

Los archivos `docs/01`, `docs/10`, `docs/12`, `docs/14` y `PROGRESO.md` se generaron a partir de las bases y de un plan único, y son coherentes entre sí. Si cambias un requisito, una tarea o una fecha en uno, revisa los demás.

## 3. Qué carga Claude Code y cuándo

| Archivo | Cuándo se carga | Para qué |
|---|---|---|
| `CLAUDE.md` | Al iniciar cada sesión | Reglas fijas y mapa de documentos |
| `PROGRESO.md` | Al iniciar cada sesión (lo importa `CLAUDE.md`) | Saber en qué va el proyecto sin que se lo expliques |
| `.claude/rules/*.md` | Cuando toca archivos de las rutas que indica cada regla | Reglas de servidor, interfaz, base de datos y pruebas |
| `.claude/skills/*` | Cuando escribes `/nombre` | Rutinas paso a paso |
| `docs/*.md` | Cuando la tarea lo indica | Especificación. No se cargan todos a la vez |

Por eso `CLAUDE.md` es corto: lo que se carga siempre debe ser poco. El detalle está en `docs/` y se lee cuando hace falta.

## 4. Rutina de trabajo

### Una tarea

1. Abre Claude Code.
2. Escribe `/siguiente-tarea`.
3. Lee el plan que propone. Aprueba o corrige (ver la sección 6).
4. Deja que implemente y verifique.
5. Prueba a mano lo que te indica, en tres pasos.
6. Escribe `/revisar-tarea`.
7. Si todo está bien, escribe `/clear` y pasa a la siguiente.

### Al terminar el día

1. Escribe `/cerrar-sesion`.
2. Lee el informe: qué quedó hecho, qué probar y cuántos días de adelanto o atraso hay.

### Al cerrar una fase

1. `/verificar-requisitos` con la letra de la fase, por ejemplo `/verificar-requisitos C`.
2. `/desplegar-demo`.
3. Entra a la DEMO pública y recorre tú mismo las pantallas de la fase.

### Si se corta una sesión

`claude --continue` retoma la última conversación. Si prefieres empezar limpio, abre una sesión nueva: `PROGRESO.md` le dice dónde quedó.

## 5. Mensajes listos para usar

Copia y ajusta. Están escritos para que no haya que explicar el contexto: eso ya está en los archivos.

### Primera sesión

```
/siguiente-tarea T0.1

Antes de crear el proyecto, confirma en el registro de npm que las versiones
de docs/07-arquitectura-y-stack.md siguen siendo las vigentes o seguras.
Si alguna cambió, dímelo antes de instalar.
```

### Tarea normal

```
/siguiente-tarea
```

### Tarea específica

```
/siguiente-tarea T4.4
```

### Corregir un error

```
En la pantalla /rendiciones/[id], al guardar un gasto de $5.001 con saldo
disponible de $5.000, el gasto se guarda. Debería rechazarse (E.8, RN-37).

1. Escribe primero una prueba que reproduzca el error y comprueba que falla.
2. Corrige la causa en el servicio, no en la pantalla.
3. Ejecuta pnpm verificar.
```

Da siempre la pantalla, lo que hiciste, lo que pasó y lo que debía pasar, con el ID del requisito.

### Cambiar algo por una respuesta del foro

```
El Servicio respondió en el foro que el plazo de rendición es de 15 días
hábiles desde la entrega, no 30 días corridos (supuesto S-04).

1. Actualiza docs/13-pendientes-foro.md: marca S-04 como confirmado y anota
   la respuesta.
2. Actualiza docs/05-reglas-de-negocio.md.
3. Dime qué código y qué pruebas cambian. No edites todavía.
```

Primero los documentos, después el código.

### Pedir una pantalla más clara

```
La pantalla /revision/[id] funciona, pero un revisor no ve de un vistazo
cuánto lleva aceptado y cuánto rechazado. Sin cambiar la lógica:
- agrega un resumen fijo con total aceptado, observado y rechazado;
- en el teléfono, el respaldo debe abrirse a pantalla completa.
Muéstrame el plan antes de editar.
```

### Auditar antes del Hito 1

```
/verificar-requisitos todo
```

### Revisión de seguridad

```
Haz la revisión de seguridad de docs/08-seguridad.md, sección 14, pasos 1,
2, 5, 6 y 7. Usa un subagente para los pasos 1 y 2. No corrijas nada:
entrega una tabla de hallazgos con archivo, riesgo y corrección propuesta.
```

### Preparar los datos de la demo

```
/siguiente-tarea T14.1
```

### Redactar un manual

```
Redacta el manual de usuario a partir de docs/06-modulos-y-pantallas.md y
de las pantallas reales. Un capítulo por módulo, con pasos numerados y el
nombre exacto de cada botón. No describas nada que no exista en la DEMO.
```

## 6. Qué revisar cuando propone un plan

Antes de decir «adelante», comprueba cinco cosas:

1. **¿Cita los ID correctos?** Deben ser los de la tarea en `docs/10-plan-de-trabajo.md`.
2. **¿Agrega algo que nadie pidió?** Si aparece una función «de paso», pídele que la quite.
3. **¿Agrega una dependencia?** Solo las de `docs/07-arquitectura-y-stack.md`.
4. **¿Hay una prueba por cada criterio de «Está terminada cuando»?**
5. **¿Toca el esquema de datos?** Mira que los campos coincidan con `docs/04-modelo-de-datos.md`.

Para planes grandes, usa el modo de planificación (Mayús+Tab): Claude Code investiga y propone sin editar nada hasta que apruebes.

## 7. Señales de que se está desviando

| Señal | Qué decirle |
|---|---|
| Empieza otra tarea sin que se lo pidas | «Detente. Cierra la tarea actual según el paso 8 de /siguiente-tarea» |
| Dice «listo» sin mostrar el resultado de las pruebas | «Muéstrame la salida de pnpm verificar y las pruebas nuevas con su ID» |
| Una pantalla muestra datos fijos escritos en el código | «Regla 3 de CLAUDE.md: nada de maquetas. Conecta la pantalla a una consulta real» |
| Cambia nombres de reportes o estados | «Usa el texto exacto del requisito en docs/01» |
| Propone otra biblioteca o una versión distinta | «Regla 11: dependencias cerradas. Explícame por qué la del stack no sirve» |
| Usa una API que no existe en la versión instalada | «Regla 12: consulta la documentación oficial de esa versión y corrige» |
| Desactiva o borra una prueba para que pase | «No se quitan pruebas. Arregla el código, o explícame por qué la prueba está mal» |
| Arregla «de paso» código de otra tarea | «Revierte lo que no es de esta tarea y anótalo en PROGRESO.md» |
| Las respuestas se vuelven vagas tras una sesión larga | `/cerrar-sesion`, después `/clear`, y sigue con `/siguiente-tarea` |
| Edita `.env` o pide leerlo | Está denegado en `.claude/settings.json`. Dale tú el nombre de la variable, nunca el valor |

## 8. Lo que no conviene pedir

| No | Mejor |
|---|---|
| «Haz el módulo de rendiciones completo» | `/siguiente-tarea T4.2`, y después las siguientes, una por una |
| «Arregla todo lo que veas mal» | `/revisar-tarea`, y después decides qué se corrige |
| «Hazlo como te parezca» | Indica el requisito y el criterio de aceptación |
| «Mejora el diseño» | Di qué pantalla, qué problema ve el usuario y qué debe poder hacer |
| Pegar un error sin contexto | Pantalla, pasos, resultado y resultado esperado |
| Varias tareas en una sesión larga | Una tarea, `/clear`, otra tarea |

## 9. Mantener limpio el contexto

- **Una tarea por conversación.** Al terminar, `/clear`. Lo que importa ya quedó en `PROGRESO.md` y en el repositorio.
- **Si corriges dos veces el mismo problema y sigue igual**, `/clear` y vuelve a plantearlo con lo que aprendiste. Una conversación llena de intentos fallidos empeora las respuestas.
- **No pegues documentos enteros.** Indica la ruta: Claude Code lee la sección que necesita.
- **Las investigaciones largas, a un subagente.** Así no llenan la conversación principal.

## 10. Dos sesiones a la vez

Sirve en las fases que el plan marca como compatibles (7 con 8, 9 con 10, 11 con 12).

1. Una rama y una carpeta de trabajo por sesión.
2. Cada sesión toma una tarea distinta: `/siguiente-tarea T9.2` en una y `/siguiente-tarea T10.1` en la otra.
3. Solo una de las dos puede crear migraciones. La otra espera a que se integre.
4. Integra una rama, ejecuta `pnpm verificar` y recién entonces integra la otra.
5. `PROGRESO.md` se actualiza al integrar, no en cada rama, para evitar conflictos.

## 11. Lo que solo puedes hacer tú

| Qué | Cuándo |
|---|---|
| Crear las cuentas externas y hacer las pruebas de viabilidad (T0.7) | Antes del viernes 4/12 |
| Revisar las respuestas del foro y actualizar `docs/13-pendientes-foro.md` | 10 y 11/12 |
| Probar la DEMO pública al cerrar cada fase | Todo el proyecto |
| Decidir qué opcionales se recortan si hay atraso | Jueves 17/12 |
| Marcar «Verificado» en la matriz de acreditación | Sábado 19/12 |
| Probar el acceso desde otra red y con otra persona (T15.5) | Sábado 19/12 |
| Grabar el video | Domingo 20/12 |
| Completar y firmar los anexos, y enviar la oferta | Antes de las 12:00 del lunes 21/12 |

## 12. Permisos

`.claude/settings.json` define tres listas:

- **Sin preguntar:** verificar, pruebas, migraciones locales y commits.
- **Pregunta antes:** instalar o quitar paquetes, ejecutar herramientas remotas, reiniciar la base local, subir al repositorio remoto y conectarse al servidor.
- **Denegado:** leer o editar archivos `.env`, forzar una subida y descartar cambios con `reset --hard`.

Puedes ver y cambiar las reglas con `/permissions`. Los secretos no se le entregan nunca a Claude Code: los pones tú en el archivo `.env` de cada ambiente.
