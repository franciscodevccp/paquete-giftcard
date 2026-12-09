# Historial de sesiones

Entradas de la bitácora de sesiones que salieron de `PROGRESO.md`, que conserva solo las cinco últimas. La más reciente arriba, con el mismo formato.

### 2026-12-08 · Revisión de T3.2 y T3.3
- Hecho: revisión de T3.2 con contexto limpio (sin bloqueantes ni importantes; seis menores, corregidos en T3.3). Entrega y recepción en `/asignaciones/[id]`: «Registrar entrega» con la fecha, quién entrega y quién recibe, que deja las tarjetas a cargo del responsable y calcula la fecha límite de rendición (30 días corridos, parámetro), y «Confirmar recepción» para quien recibió. El listado suma la fecha de entrega y el filtro «A mi cargo»; la ficha de la tarjeta muestra a cargo de quién está, la entrega y el plazo, y su trazabilidad, los pasos «Entrega» y «Recepción». Una tarjeta anulada sale de su asignación.
- Verificación: `pnpm verificar` con 472 pruebas (18 nuevas: entrega, recepción, fechas, personas, permisos y alcance, cambios simultáneos, el plazo con otro parámetro, las restricciones de la base, la anulación después de la entrega, la tarjeta anulada que sale de la asignación, el beneficiario por unidad y el subestado en los eventos). Pruebas de extremo a extremo: la nueva de la entrega y la recepción, con dos cuentas, pasa en tres perfiles, y las de asignaciones también a 360 píxeles. La suite completa dio 103 aprobadas y 3 fallidas, más 15 omitidas, todas por tiempo con el equipo cargado y en pantallas que T3.3 no cambia: estados y transiciones (L.4) buscaba el historial antes de que cargara y ahora espera su dirección; el registro de tarjetas (C.1) agotó su plazo de 30 s en escritorio, y el ingreso (B.5) encontró el botón todavía inactivo en iPhone. Las tres pasaron al repetirlas.
- Pendiente: D.5 sigue con T3.4, D.6 con T3.5 y A.2 con T6.4. Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub, y las fases 2 y 3 faltan en la DEMO.
- Siguiente paso: T3.4.

### 2026-12-08 · T3.2
- Hecho: asignación de tarjetas en `/asignaciones/nueva`, en tres pasos: las tarjetas Disponibles y sin vencer de una unidad, con búsqueda, filtro por lote y una selección que se conserva entre páginas; el centro de responsabilidad, el responsable, la finalidad con su detalle y el código del beneficiario de cada tarjeta; y la confirmación. Las tarjetas pasan a Asignada con su movimiento, y la asignación queda «Emitida» con folio `ASG-AAAA-NNNNNN`. Detalle con «Imprimir», «Historial» y «Anular asignación»; listado con búsqueda por folio, filtros y orden; «Asignar» y la asignación vigente en la ficha de la tarjeta, y la columna «Responsable» en el listado de tarjetas. También se corrigieron dos hallazgos de la revisión de T3.1: el año del folio sale de la fecha del registro, y el traspaso compara la versión de cada tarjeta.
- Verificación: `pnpm verificar` con 454 pruebas (24 nuevas: el caso C-03, las tarjetas vencidas, bloqueadas o fuera del alcance, la anulación, los folios de año nuevo y de siete cifras, y cambios simultáneos en la asignación, el traspaso, «Editar» y «Ajustar monto»). Pruebas de extremo a extremo: la nueva de la asignación pasa en tres perfiles y a 360 píxeles, y encontró un fallo real que se corrigió (la tarjeta elegida desde la ficha no salía de la URL). La suite completa dio 102 aprobadas y 1 fallida en iPhone, más 15 omitidas: la de la bitácora de T1.6, que superaba su plazo de 30 s con el equipo cargado; con `test.slow()` pasó 3 veces seguidas.
- Pendiente: D.3 y D.5 siguen con T3.3 y T3.4, D.6 con T3.5 y A.2 con T6.4. Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub, y las fases 2 y 3 faltan en la DEMO.
- Siguiente paso: T3.3.

### 2026-12-08 · Revisión de T2.4 y T3.1
- Hecho: revisión de T2.4 con contexto limpio (sin bloqueantes ni importantes; cinco menores anotados para T3.2, T9.3, T15.3 y T15.4). Traspaso de custodia en `/asignaciones/traspasos`: unidad de origen, sus tarjetas Disponibles con búsqueda, filtro por lote y una selección que se conserva entre páginas, unidad de destino, quién entrega, quién recibe y observación. Comprobante con folio `TRA-AAAA-NNNNNN`, «Imprimir» e «Historial», y listado con búsqueda por folio, filtros y orden. Cada tarjeta cambia de unidad, sigue Disponible y deja su movimiento; la unidad de origen la sigue viendo sin actuar sobre ella, y la trazabilidad muestra el paso «Custodia».
- Verificación: `pnpm verificar` con 430 pruebas (12 nuevas, entre ellas un traspaso y un bloqueo simultáneos que no se pisan). Pruebas de extremo a extremo: la suite completa dio 100 aprobadas y 15 omitidas en tres perfiles (3 nuevas, del traspaso).
- Pendiente: D.6 se completa con la cadena de custodia (T3.5) y A.2 con el cierre definitivo (T6.4). Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub, y las fases 2 y 3 faltan en la DEMO.
- Siguiente paso: T3.2.

### 2026-12-08 · T2.4
- Hecho: listado de tarjetas en `/tarjetas` con búsqueda por identificador, filtros por estado, proveedor, número de origen, región, unidad, fechas y lote, orden y paginación en el servidor, y «Exportar a Excel» hasta 30.000 filas. Ficha con «Resumen», «Trazabilidad» (cada paso con su usuario, fecha y motivo), «Historial de movimientos» e «Historial». «Editar» antes de la primera asignación y «Ajustar monto» después, con motivo y su propio permiso. Al registrar se abre la ficha, y «Ver tarjetas» de un lote lleva al listado filtrado.
- Verificación: `pnpm verificar` con 418 pruebas (19 nuevas): el listado, sus filtros y sus opciones responden bajo 1,5 s con 32.500 tarjetas (J.10). Se actualizaron dos pruebas anteriores que comparaban completos el catálogo de permisos (T1.4) y las acciones y los movimientos de la ficha (T2.2). Pruebas de extremo a extremo de tarjetas: 18 en tres perfiles (3 nuevas). La nueva falló una vez en escritorio, porque el servidor de desarrollo compilaba la pestaña «Trazabilidad», y pasa en los tres perfiles desde que espera la dirección de cada pestaña. La suite completa dio 96 aprobadas y 1 fallida en iPhone, más 15 omitidas: la de estados de T2.2, intermitente (ver los avisos de T2.4), que pasó 3 veces seguidas al repetirla.
- Pendiente: A.2 sigue «Pendiente» hasta que la trazabilidad sume las etapas de las fases 3 a 6, y J.10 hasta la prueba de volumen (T14.3). Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub. La fase 2 está cerrada en el equipo y falta desplegarla en la DEMO.
- Siguiente paso: revisar T2.4 con contexto limpio (`/revisar-tarea`), desplegar la fase 2 en la DEMO (`/desplegar-demo`) y seguir con T3.1.

### 2026-12-07 · T2.3
- Hecho: carga masiva de tarjetas en `/tarjetas/carga-masiva`, desde Excel o CSV: plantilla descargable, vista previa con los errores de cada fila y columna, y confirmación en una sola transacción que registra el lote con su archivo original en el almacén. Los lotes se listan a su alcance y se anulan completos, con motivo, si ninguna tarjeta fue asignada. Se rechaza el archivo con una columna para la clave, el PIN o el código de canje. Archivos C-01 y C-02 en `tests/datos/cargas/`.
- Verificación: `pnpm verificar` con 399 pruebas (29 nuevas): el archivo C-01 crea 50 tarjetas, el C-02 muestra sus cinco errores sin crear nada, y 5.000 filas se revisan y se cargan en 7,4 s. Pruebas de extremo a extremo: la suite completa dio 92 aprobadas y 2 fallidas en iPhone, más 15 omitidas. Una falla la causó esta tarea (la carga de unidades volvía a leer la página y cortaba la navegación siguiente) y se corrigió; la otra es intermitente (ver los avisos de T2.3). Después, las 16 pruebas afectadas pasan en tres perfiles.
- Pendiente: lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub. La fase 2 no está desplegada en la DEMO.
- Siguiente paso: T2.4.

### 2026-12-07 · T2.2
- Hecho: máquina de estados de la tarjeta sobre la tabla de transiciones configurable: «Bloquear», «Desbloquear» y «Anular» con motivo, y «Cambiar subestado», con control de versión. Tarea diaria `tarjetas.vencer` a las 00:10. Cada cambio, y también el registro, deja un `MovimientoTarjeta` solo de inserción; la migración agregó el «Registro» a las tarjetas existentes. Ficha de la tarjeta en `/tarjetas/[id]` con encabezado, acciones y las pestañas «Historial de movimientos» e «Historial». Una unidad que custodia tarjetas vigentes no se desactiva.
- Verificación: `pnpm verificar` con 370 pruebas (63 nuevas: una por cada una de las 23 transiciones permitidas, las prohibidas relevantes, y dos cambios simultáneos que no se pisan). Pruebas de extremo a extremo: 91 en tres perfiles (3 nuevas), más 15 omitidas que corren solo contra la DEMO, en otro perfil o solo en escritorio.
- Pendiente: C.8 y C.9 se completan en T2.4. Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub.
- Siguiente paso: T2.3.

### 2026-12-07 · T2.1
- Hecho: registro individual de tarjetas en `/tarjetas/nueva`, con identificador único sin distinguir mayúsculas ni espacios y sin campo para la clave, el PIN ni el código de canje. Proveedores y orígenes se crean en el momento desde el formulario. Proveedores, orígenes de adquisición, imputaciones presupuestarias y cuentas contables se administran en `/administracion/catalogos`, con historial. Las consultas de opciones comprueban el permiso de la pantalla.
- Verificación: `pnpm verificar` con 307 pruebas (27 nuevas). Pruebas de extremo a extremo de tarjetas: 10 en tres perfiles. Las de configuración, administración, usuarios y roles siguen pasando: 22, más 6 omitidas que corren solo en escritorio.
- Pendiente: C.5 se completa en T2.4. Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub.
- Siguiente paso: T2.2.

### 2026-12-07 · Revisión de T1.7 y despliegue de la fase 1
- Hecho: revisión de T1.7 con contexto limpio (sin bloqueantes, un hallazgo importante y cuatro menores). Se corrigieron tres: toda transición manual exige motivo y la pantalla ya no permite quitarlo (C.8); la copia de la configuración corre en una transacción y deja en la bitácora lo que repone del administrador; y los servicios que corren en una transacción leen los parámetros con ella. Los otros dos quedaron como avisos para T2.1 y T15.4. Después, la fase 1 quedó desplegada en la DEMO, con la semilla automática en cada despliegue y la cuenta provisoria del administrador.
- Verificación: `pnpm verificar` con 280 pruebas (3 nuevas). Pruebas de extremo a extremo de configuración y administración: 13 en tres perfiles, más 6 omitidas que corren solo en escritorio. Imagen de la aplicación y de la semilla probadas en el equipo. En la DEMO: 7 migraciones con respaldo previo, `/api/salud` sana, `app` y `worker` sanos, y 15 pruebas públicas en tres perfiles.
- Pendiente: pruebas con sesión contra la DEMO (persona), y lo de siempre: monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub.
- Siguiente paso: T2.1.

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
