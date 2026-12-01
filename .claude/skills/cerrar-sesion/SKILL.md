---
name: cerrar-sesion
description: Cierra la sesión de trabajo dejando el repositorio limpio y PROGRESO.md al día, para que la próxima sesión pueda continuar sin contexto previo. Usar antes de terminar de trabajar o antes de limpiar el contexto.
---

# Cerrar sesión

## 1. Estado del repositorio

- Revisa `git status`. No debe quedar trabajo sin commit.
- Si una tarea quedó a medias, haz un commit con el prefijo `WIP T2.3:` y márcala `[~]` en `PROGRESO.md`.
- Ejecuta `pnpm verificar`. Si falla, corrige o deja anotado exactamente qué falla y por qué.

## 2. Actualiza `PROGRESO.md`

- **Estado:** fase en curso, próxima tarea, último despliegue y bloqueos.
- **Tareas:** marcas al día.
- **Supuestos y decisiones nuevas:** todo lo decidido en la sesión que no esté en `docs/`.
- **Bitácora de sesiones:** una entrada nueva arriba, con este formato:

```
### AAAA-MM-DD · T2.2, T2.3
- Hecho: ...
- Verificación: resultado de `pnpm verificar` y de las pruebas nuevas
- Pendiente: ...
- Siguiente paso: ...
```

- Conserva las cinco entradas más recientes. Mueve las anteriores a `docs/historial-sesiones.md`.
- Mantén el archivo por debajo de 150 líneas.

## 3. Documentos

- Si en la sesión cambió una decisión de diseño, confirma que el documento de `docs/` correspondiente quedó actualizado.
- Si cambió el estado de algún requisito, confirma que `docs/14-matriz-de-acreditacion.md` lo refleja.

## 4. Informe para la persona

- Tareas cerradas y tareas a medias.
- Qué conviene probar a mano, y en qué pantalla.
- Decisiones que necesitan respuesta.
- Próxima tarea.
- Avance contra el calendario: días de adelanto o de atraso según `docs/10-plan-de-trabajo.md`.

No hagas cambios de código en esta habilidad, salvo los necesarios para que `pnpm verificar` pase.
