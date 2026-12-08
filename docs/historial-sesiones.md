# Historial de sesiones

Entradas de la bitácora de sesiones que salieron de `PROGRESO.md`, que conserva solo las cinco últimas. La más reciente arriba, con el mismo formato.

### 2026-12-02 · T1.7
- Hecho: catálogos, estados y parámetros en `/administracion`: los 13 catálogos con sus valores (agregar, editar, desactivar y reactivar), los estados de tarjeta, asignación, rendición, gasto y ticket con etiqueta, color y descripción editables, las transiciones de la tarjeta (habilitarlas y exigir motivo) y los 23 parámetros por módulo, con su rango. Cada ficha tiene historial. El servidor copia la configuración del código al iniciar, y la plataforma lee los parámetros de la base en cada uso.
- Verificación: `pnpm verificar` con 277 pruebas (38 nuevas). Pruebas de extremo a extremo: 79 en tres perfiles (6 nuevas), más 15 omitidas que corren solo contra la DEMO, en otro perfil o solo en escritorio.
- Pendiente: lo de la persona no cambia: monitor externo y `.env` local. Los commits de T0.6 a T1.7 no están en GitHub. La fase 1 está cerrada en el equipo y falta desplegarla en la DEMO.
- Siguiente paso: desplegar la fase 1 en la DEMO (`/desplegar-demo`) y seguir con T2.1.

### 2026-12-02 · T1.6
- Hecho: bitácora de auditoría en `/auditoria/bitacora`, solo de inserción y con cadena de huellas que se verifica cada día a la 01:30. Listado con filtros por usuario, módulo, acción, registro, resultado y fechas; detalle de cada evento con valores anteriores y nuevos. Registro de accesos en `/auditoria/accesos`. Pestaña «Historial» en las fichas de unidades, centros, roles y usuarios. Ambos registros se exportan a Excel. Las cargas masivas tienen plazo de transacción propio.
- Verificación: `pnpm verificar` con 239 pruebas (41 nuevas). Pruebas de extremo a extremo: 73 en tres perfiles (12 nuevas), más 9 omitidas que corren solo contra la DEMO o en otro perfil. Las de auditoría pasaron 3 veces seguidas en los tres perfiles.
- Pendiente: lo de la persona no cambia: monitor externo y `.env` local. Los commits de T0.6 a T1.6 no están en GitHub.
- Siguiente paso: T1.7.

### 2026-12-02 · T1.5
- Hecho: administración de usuarios en `/administracion/usuarios`: listado con búsqueda y filtro por estado, nuevo usuario con contraseña temporal, ficha con editar, bloquear, desbloquear, desactivar, reactivar, forzar el cambio de contraseña, enviar el enlace para restablecerla, roles y sesiones abiertas, y carga masiva desde Excel o CSV con vista previa. Mi cuenta muestra las sesiones abiertas y cierra las de otros equipos. La barra superior muestra la unidad principal.
- Verificación: `pnpm verificar` con 198 pruebas (35 nuevas). Pruebas de extremo a extremo: 61 en tres perfiles (6 nuevas), más 9 omitidas que corren solo contra la DEMO o en otro perfil.
- Pendiente: lo de la persona no cambia: monitor externo y `.env` local. Los commits de T0.6 a T1.5 no están en GitHub.
- Siguiente paso: T1.6.

### 2026-12-02 · T1.3 y T1.4
- Hecho: unidades organizacionales (árbol con la Dirección Nacional y las 16 direcciones regionales; crear, editar, desactivar, reactivar y carga masiva desde Excel o CSV con vista previa) y catálogo de centros de responsabilidad, en `/administracion` (T1.3). Perfiles y roles en `/administracion/roles`: los ocho roles iniciales, crear y editar roles con su matriz de permisos, asignarlos con una unidad de alcance y quitarlos. El menú y las pantallas siguen los permisos, y sin permiso responden 403 (T1.4).
- Verificación: `pnpm verificar` con 163 pruebas (29 nuevas de T1.3 y 33 de T1.4). Pruebas de extremo a extremo: 55 en tres perfiles, más 9 omitidas que corren solo contra la DEMO o en otro perfil.
- Pendiente: lo de la persona no cambia: monitor externo y `.env` local. Los commits de T0.6 a T1.4 no están en GitHub.
- Siguiente paso: T1.5.

### 2026-12-01 · T0.1 a T1.1
- Hecho: repositorio y herramientas, base de datos con Docker, estructura visual, piezas transversales, DEMO publicada en https://demo-giftcard.aeroconce.cl, proceso de trabajos con pg-boss, cuya tarea de ejemplo corre cada 15 minutos en la DEMO, inicio de sesión con Better Auth y contraseñas con recuperación de acceso (estas dos, todavía no desplegadas).
- Verificación: `pnpm verificar` con 101 pruebas. Pruebas de extremo a extremo en tres perfiles: 46 en local; contra la DEMO, 27 al desplegar T0.6. Ensayo de despliegue fallido con vuelta atrás automática en 20 s. En la DEMO, `sistema.latido` dejó su fila de las 23:00 (hora de Chile).
- Pendiente: T0.5 a medias, falta el monitor externo (persona). Crear el `.env` local desde `.env.example` (persona). Los commits de T0.6, T1.1 y T1.2 no están en GitHub.
- Siguiente paso: T1.3.
