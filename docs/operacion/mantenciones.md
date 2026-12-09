# Mantenciones

Respalda K.16 (aviso con 48 horas de anticipación), K.17 (fuera del horario laboral) y K.18 (sin afectar la integridad de la información), y explica cómo se mide la disponibilidad y se entrega su informe mensual (K.14 y K.15). Lo escribió la tarea T10.3. Las reglas están en `docs/05-reglas-de-negocio.md`: RN-122, RN-123 y los supuestos de T10.3 en la sección 9.

## Quién hace qué

| Paso | Quién |
|---|---|
| Planificar la ventana y pedir la autorización | La persona a cargo de la operación |
| Autorizar la mantención | El Servicio, por escrito (por ejemplo, un correo de la contraparte técnica) |
| Publicar, autorizar, cancelar y finalizar el aviso en la plataforma | Una cuenta con `soporte.publicar_avisos` de alcance nacional: los roles «Soporte del proveedor» y «Administrador de plataforma» |
| Ejecutar la mantención | La persona que despliega (`despliegue.md`) |

## 1. Planificar la ventana

- **Fuera del horario laboral (K.17).** El horario de soporte es de lunes a viernes, de 09:00 a 18:00, sin los feriados de `/administracion/feriados` (parámetros `soporte.horario_inicio` y `soporte.horario_fin`). Prefiera las noches y los fines de semana.
- **Con 48 horas de anticipación (K.16).** Se cuentan desde que se publica el aviso hasta el inicio de la ventana.
- **Hasta 72 horas por aviso.** Una mantención más larga se avisa por partes.
- **Con la autorización del Servicio antes del inicio.** Sin ella, el tiempo de la mantención cuenta como no disponible en el informe mensual: solo se descuentan las mantenciones avisadas y autorizadas (`docs/00-contexto-licitacion.md`).

## 2. Publicar el aviso

En la plataforma: **Administración › Avisos de mantención › Publicar aviso** (`/administracion/avisos/nuevo`).

| Campo | Qué escribir |
|---|---|
| Título | Qué se hará, de 5 a 150 caracteres. Por ejemplo, «Actualización de la plataforma» |
| Mensaje | Lo que verán todos los usuarios en la franja superior: qué no estará disponible. De 10 a 500 caracteres |
| Inicio y Fin | Fecha y hora de Chile |
| Autorizada por (opcional) | Quién autorizó la mantención en el Servicio y cómo, si ya la autorizó |
| Justificación | Obligatoria si faltan menos de 48 horas para el inicio o si la ventana toca el horario laboral. Queda como constancia |

Al publicarlo:

- La plataforma compara el inicio con su propia hora. Con menos de 48 horas, el aviso queda marcado «Fuera de plazo». Si la ventana toca el horario laboral, queda marcado «En horario laboral». En los dos casos exige la justificación (RN-122). Las marcas se ven en el listado, en la ficha y en el historial del aviso.
- La franja superior lo muestra a todos los usuarios, también en las pantallas de ingreso, desde que se publica hasta que termina, se cancela o se finaliza. Muestra hasta tres avisos a la vez, por su inicio. Si hay más, avisa cuántos y enlaza a **Soporte › Disponibilidad del servicio** (RN-123).
- La ventana y los textos publicados no cambian. Si la fecha cambia, use «Cancelar aviso» con su motivo y publique un aviso nuevo.

## 3. Registrar la autorización

Si el aviso se publicó sin autorización, ábralo en **Administración › Avisos de mantención** y use **Registrar autorización** antes del inicio, con quién autorizó y cómo. Desde el inicio ya no se puede registrar.

Si la mantención no se hará, use **Cancelar aviso** antes del inicio, con el motivo. El aviso sale de la franja y no cuenta como mantención.

## 4. Antes de empezar (K.18)

1. La versión que se va a desplegar cumple «Antes de desplegar» de `despliegue.md`. Entre otras cosas, `pnpm verificar` pasa, y con él las migraciones nuevas ya se aplicaron y se probaron en la base de pruebas.
2. El respaldo diario está al día y verificado (`respaldo.md`, «Comprobar»).
3. El aviso está autorizado: en la ficha, «Autorización» muestra quién la dio y cuándo se registró.

El despliegue respalda la base antes de aplicar las migraciones, con un volcado y un respaldo cifrado y verificado, y se detiene si no puede respaldar (`despliegue.md`, «Desplegar», paso 5). No aplique migraciones a mano sin ese respaldo.

## 5. Durante la mantención

- Despliegue con `despliegue.md`, «Desplegar». Si la versión nueva no queda sana, el despliegue vuelve solo a la anterior (`despliegue.md`, «Si un despliegue falla»).
- Mientras la ventana está en curso, la franja dice «Mantención en curso», con el término estimado, y la página `/mantencion` muestra el título del aviso y su hora estimada de término.

## 6. Al terminar

1. Compruebe la plataforma con `despliegue.md`, «Comprobar».
2. Si terminó antes del fin avisado, abra el aviso y use **Finalizar mantención**. Sale de la franja, y desde ese momento el tiempo vuelve a contar en la disponibilidad.
3. Si se extendió más allá del fin avisado, el tiempo de más cuenta como no disponible. No se publica un aviso para el pasado.

## Disponibilidad e informe mensual (K.14 y K.15)

### Cómo se mide

- El monitor externo consulta `/api/salud` cada minuto con su token. La plataforma guarda cada minuto en que respondió y la base de datos estaba disponible. La configuración del monitor está en `despliegue.md`, «Monitor externo».
- Una consulta sin el token también recibe respuesta, pero no se guarda. Si el monitor no envía el token, el mes queda «Sin medición».
- La disponibilidad del mes es el tiempo con respuesta sobre el tiempo medido, sin contar las mantenciones avisadas y autorizadas. Se trunca a dos decimales y se compara con la meta de 99 % sin redondear.
- Un hueco de hasta 2 minutos entre dos respuestas no es caída. Uno mayor es caída desde el minuto siguiente a la última respuesta.
- El tiempo en que el monitor no consultó cuenta como no disponible. Contraste el informe con el historial del servicio de monitoreo.

### Dónde se ve

**Soporte › Disponibilidad del servicio** (`/soporte/disponibilidad`) la muestra a todo usuario con `soporte.crear_ticket`:

- La disponibilidad del mes en curso hasta ese momento.
- Las mantenciones programadas y en curso.
- Los informes mensuales, con filtros por año y por resultado, y «Descargar PDF».

### El informe de cada mes

- La plataforma lo genera sola el día 1 de cada mes a las 00:30, hora de Chile, para el mes que terminó (tarea `disponibilidad.informe`). Si el proceso de trabajos estaba detenido ese día, una cuenta con `soporte.publicar_avisos` nacional lo genera desde la misma pantalla con **Generar informe**, eligiendo el mes. La tarea no repite un informe que ya existe.
- Un informe no cambia después de generado. Guarda sus cifras y una huella SHA-256 de su contenido, y el PDF se arma de nuevo en cada descarga. Si el contenido guardado no coincide con su huella, la plataforma no lo entrega.
- El PDF trae el resultado contra la meta, las cifras del mes, los lapsos sin respuesta, las mantenciones avisadas y autorizadas, y cómo se mide. Cada descarga queda en la bitácora.
- Para entregarlo al Servicio cada mes, descargue el PDF del mes anterior desde la pantalla.
