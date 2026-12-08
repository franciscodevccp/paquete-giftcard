# Plan de trabajo

Del martes 1/12 al lunes 21/12/2026. El cierre de ofertas es el 21/12 a las 15:00.

Este plan ordena el trabajo en 17 fases y 75 tareas. Cada tarea indica los requisitos que cubre, lo que hay que construir y cómo se sabe que está terminada. El estado de avance se lleva en `PROGRESO.md`.

## Reglas del plan

1. **Se trabaja una tarea a la vez, en el orden del plan.** Saltarse el orden solo si la tarea siguiente está bloqueada, y dejándolo anotado en `PROGRESO.md`.
2. **Una tarea está terminada cuando cumple todos sus criterios**, `pnpm verificar` pasa y sus pruebas llevan el ID del requisito en el nombre.
3. **Al cerrar cada fase se despliega en la DEMO** y se comprueba ahí lo construido.
4. **Los obligatorios no se negocian.** Si el calendario se atrasa, se recortan opcionales en este orden: O.3, O.13, O.15.
5. **El calendario no tiene holgura** y cuenta todos los días, incluidos los fines de semana y el feriado del 8/12. Cada día perdido se descuenta de las opcionales.
6. Las tareas marcadas «Persona» no las puede hacer Claude Code: requieren crear cuentas, grabar o subir la oferta. Las marcadas «Ambos» necesitan a una persona para una parte.

## Calendario

| Fase | Nombre | Fechas | Tareas |
|---|---|---|---|
| 0 | Base del proyecto | mar 1/12 | T0.1 a T0.7 |
| 1 | Acceso, usuarios y auditoría | mié 2 y jue 3/12 | T1.1 a T1.7 |
| 2 | Tarjetas | vie 4 y sáb 5/12 | T2.1 a T2.4 |
| 3 | Asignación y entrega | dom 6/12 | T3.1 a T3.5 |
| 4 | Rendición de gastos | lun 7 y mar 8/12 | T4.1 a T4.5 |
| 5 | Revisión y aprobación | mié 9/12 | T5.1 a T5.4 |
| 6 | Saldos, reintegros y cierre | jue 10/12 | T6.1 a T6.4 |
| 7 | Alertas y notificaciones | vie 11/12 | T7.1 a T7.3 |
| 8 | Repositorio documental y respaldos | vie 11/12 | T8.1 a T8.3 |
| 9 | Reportes | sáb 12/12 | T9.1 a T9.3 |
| 10 | Soporte, entrega de información y ayuda | dom 13/12 | T10.1 a T10.5 |
| 11 | Documentos avanzados | lun 14/12 | T11.1 a T11.3 |
| 12 | Panel y reportes avanzados | mar 15/12 | T12.1 a T12.5 |
| 13 | Autenticación avanzada y firma | mié 16 y jue 17/12 | T13.1 a T13.3 |
| 14 | DEMO lista | vie 18/12 | T14.1 a T14.4 |
| 15 | Verificación | sáb 19/12 | T15.1 a T15.5 |
| 16 | Oferta | dom 20 y lun 21/12 | T16.1 a T16.5 |

## Puntos de control

| Fecha | Punto | Qué debe ser cierto |
|---|---|---|
| dom 6/12 | Punto de control 1 | Fases 0 a 3 terminadas y desplegadas en la DEMO. Servicios externos probados (T0.7). |
| jue 10/12 | Punto de control 2 | Fases 4 a 6 terminadas. Revisar las respuestas del foro (se esperan entre el 10 y el 11/12) y actualizar `docs/13-pendientes-foro.md`. |
| dom 13/12 | Hito 1: obligatorios completos | Todos los requisitos de tipo Funcional y Mixto funcionan en la DEMO. Si no se alcanza el lunes 14/12, se recortan opcionales. |
| jue 17/12 | Punto de control 3 | Opcionales terminadas. Se decide qué se recorta y qué se declara. |
| sáb 19/12, 12:00 | Congelamiento del código | Desde aquí solo se corrigen fallas encontradas en la verificación. |
| lun 21/12, 12:00 | Envío | Oferta enviada, tres horas antes del cierre. |

## Trabajo en paralelo

Dos sesiones de Claude Code pueden avanzar a la vez si trabajan en ramas separadas y sus tareas no tocan los mismos archivos. Combinaciones seguras:

- Fase 7 (alertas) con fase 8 (documentos).
- Fase 9 (reportes) con fase 10 (soporte).
- Fase 11 (documentos avanzados) con fase 12 (panel y reportes avanzados).
- La tarea T0.7 y todas las tareas «Persona», con cualquier otra.

Nunca dos sesiones a la vez sobre `prisma/schema.prisma`: las migraciones se crean de a una y se integran antes de crear la siguiente.

## Fase 0. Base del proyecto

**Fechas:** mar 1/12. **Objetivo:** Un proyecto vacío pero completo: se instala, se prueba, registra en la bitácora y ya está desplegado en la DEMO.

### T0.1 Repositorio y herramientas

- **Requisitos:** A.1
- **Quién:** Claude Code
- **Leer antes:** `docs/07-arquitectura-y-stack.md`, `docs/08-seguridad.md`

Qué se construye:

- Proyecto Next.js 16 con TypeScript estricto y las versiones exactas de `docs/07-arquitectura-y-stack.md`.
- `pnpm-workspace.yaml` con las opciones de seguridad de `docs/08-seguridad.md` (sección 10).
- ESLint, Prettier, Vitest y Playwright configurados.
- Scripts de `package.json`: `dev`, `build`, `lint`, `tipos`, `test`, `test:e2e`, `verificar`, `requisitos`, `db:migrar`, `db:desplegar`, `db:generar`, `db:sembrar` y `db:volumen`.
- `scripts/cobertura-requisitos.ts`: lee los ID de `docs/01` y `docs/02`, busca cada uno al inicio del nombre de las pruebas y lista los que faltan.
- `.env.example` y validación de las variables de entorno con Zod al arrancar.

Está terminada cuando:

- `pnpm install --frozen-lockfile`, `pnpm verificar` y `pnpm build` pasan en un equipo limpio.
- `pnpm requisitos` lista los ID sin prueba (al inicio, todos).

### T0.2 Base de datos

- **Requisitos:** J.13
- **Quién:** Claude Code
- **Leer antes:** `docs/04-modelo-de-datos.md`, `docs/07-arquitectura-y-stack.md`

Qué se construye:

- Docker Compose local con PostgreSQL 18.7.
- Prisma 7: `prisma.config.ts`, generador con salida en `src/generated/prisma` y cliente con adaptador en `src/server/db.ts`.
- Primera migración: extensiones `unaccent` y `pg_trgm`, y dos usuarios de base de datos (aplicación y migraciones).
- Base de pruebas separada y utilidades para limpiar datos entre pruebas de integración.

Está terminada cuando:

- Una prueba de integración escribe y lee en la base de pruebas.
- El usuario de la aplicación no puede crear ni borrar tablas.

### T0.3 Estructura visual

- **Requisitos:** A.1, O.7
- **Quién:** Claude Code
- **Leer antes:** `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Tailwind 4 y componentes base de shadcn.
- Estructura de la plataforma: menú lateral plegable, barra superior, pie con el contacto de soporte y franjas de aviso.
- Componentes comunes: tabla paginada en el servidor con filtros en la URL, formulario con errores por campo, diálogo de confirmación con motivo, etiqueta de estado, estado vacío y formato de montos y fechas.
- Páginas de estado: sin permiso, no encontrado, error y mantención.

Está terminada cuando:

- La estructura se usa bien a 360, 768 y 1.280 píxeles de ancho.
- Playwright tiene tres perfiles: escritorio, Android e iPhone.

### T0.4 Piezas transversales

- **Requisitos:** B.4, B.6
- **Quién:** Claude Code
- **Leer antes:** `docs/07-arquitectura-y-stack.md`, `docs/08-seguridad.md`

Qué se construye:

- `src/server/acciones/cliente.ts`: sesión, permiso, validación, servicio y bitácora, en ese orden.
- Errores tipificados, con mensaje para el usuario y código de referencia.
- Registro del servidor con `pino`, sin datos sensibles.
- Cabeceras de seguridad y política de contenido (`docs/08-seguridad.md`, sección 8).
- Límite de peticiones reutilizable.

Está terminada cuando:

- Una acción de ejemplo demuestra el orden completo, con una prueba por cada tipo de rechazo.
- Las cabeceras aparecen en la respuesta.

### T0.5 Despliegue de la DEMO

- **Requisitos:** A.3, B.6, K.14, L.7
- **Quién:** Ambos
- **Leer antes:** `docs/07-arquitectura-y-stack.md`

Qué se construye:

- Dockerfile de varias etapas y Compose con aplicación, proceso de trabajos, base y proxy.
- Dominio de la DEMO detrás de Cloudflare, con HTTPS de punta a punta y redirección desde HTTP.
- Ruta `/api/salud`.
- Comando único de despliegue: respaldo previo, migraciones, comprobación de salud y vuelta atrás.
- Monitor externo cada minuto, con aviso al teléfono.
- `docs/operacion/despliegue.md`.

Está terminada cuando:

- La DEMO responde por HTTPS con la página de ingreso.
- Un despliegue fallido vuelve solo a la versión anterior.
- El monitor avisa cuando se detiene la aplicación a propósito.

### T0.6 Colas y tareas programadas

- **Requisitos:** I.1
- **Quién:** Claude Code
- **Leer antes:** `docs/07-arquitectura-y-stack.md`

Qué se construye:

- pg-boss y `src/worker.ts` como proceso aparte.
- Registro de tareas con horario en hora de Chile.
- Una tarea de ejemplo que puede ejecutarse dos veces sin duplicar efectos.

Está terminada cuando:

- La tarea de ejemplo corre en la DEMO a su hora y deja registro.

### T0.7 Pruebas de viabilidad de los servicios externos

- **Requisitos:** O.1, O.3, O.8, O.14
- **Quién:** Persona
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`
- **Nota:** Plazo máximo: viernes 4/12. No bloquea las fases 1 a 10.

Qué se construye:

- Microsoft Entra: crear el directorio de prueba, registrar una aplicación, crear el usuario de prueba y comprobar que ingresa a una aplicación sin que se le exija un segundo factor.
- FirmaGob: guardar el manual en `docs/referencias/firmagob-manual.md` y firmar un PDF de ejemplo contra el ambiente de pruebas desde el servidor de la DEMO.
- Google Cloud: proyecto, bucket privado en Santiago con versionado, API de Vision activa y cuenta de servicio con permisos mínimos. Leer una boleta de ejemplo.
- Resend: verificar el dominio de envío y mandar un correo de prueba.
- Anotar el resultado de cada prueba en `docs/13-pendientes-foro.md`.

Está terminada cuando:

- Cada servicio tiene resultado «funciona» o «descartado», con fecha.
- Si FirmaGob o Entra fallan, ese mismo día se decide si se descartan.

## Fase 1. Acceso, usuarios y auditoría

**Fechas:** mié 2 y jue 3/12. **Objetivo:** Entrar, saber quién es quién, qué puede hacer cada uno y dejar rastro de todo.

### T1.1 Inicio de sesión

- **Requisitos:** B.5, B.3
- **Quién:** Claude Code
- **Leer antes:** `docs/08-seguridad.md`, `docs/03-roles-y-permisos.md`

Qué se construye:

- Better Auth con correo y contraseña, Argon2id y sin registro público.
- Pantalla `/ingresar`, cierre de sesión y expiración por inactividad y absoluta.
- Bloqueo temporal por intentos fallidos y límite por IP.
- `RegistroAcceso` con cada ingreso, fallo, cierre y expiración.
- `src/proxy.ts` redirige a `/ingresar` cuando no hay sesión.

Está terminada cuando:

- Un usuario ingresa y sale.
- Cinco fallos seguidos bloquean la cuenta por el tiempo configurado.
- Cada evento aparece en el registro de accesos.

### T1.2 Contraseñas y recuperación de acceso

- **Requisitos:** B.7
- **Quién:** Claude Code
- **Leer antes:** `docs/08-seguridad.md`

Qué se construye:

- Cambio de contraseña en `/mi-cuenta`, con política de largo mínimo.
- Cambio obligatorio en el primer ingreso.
- Recuperación con enlace de un solo uso por correo. En desarrollo, el adaptador de correo escribe en la consola.
- Revocación de las demás sesiones al cambiar la contraseña.

Está terminada cuando:

- El enlace sirve una sola vez y vence.
- La respuesta de recuperación es idéntica exista o no el correo.

### T1.3 Unidades organizacionales y centros de responsabilidad

- **Requisitos:** J.9, D.1, L.5
- **Quién:** Claude Code
- **Leer antes:** `docs/03-roles-y-permisos.md`, `docs/04-modelo-de-datos.md`

Qué se construye:

- Árbol de unidades con las 16 regiones y catálogo de centros de responsabilidad.
- Pantallas de administración: crear, editar y desactivar.
- Carga masiva de unidades desde Excel o CSV, con vista previa.
- Ruta materializada para filtrar descendientes.

Está terminada cuando:

- El administrador agrega una residencia nueva y queda disponible para asignarle usuarios.

### T1.4 Roles, permisos y alcance

- **Requisitos:** B.1, B.2, L.2, J.9
- **Quién:** Claude Code
- **Leer antes:** `docs/03-roles-y-permisos.md`

Qué se construye:

- Catálogo de permisos en el código, sincronizado con la base.
- Roles editables con matriz de permisos en `/administracion/roles`.
- `src/server/sesion.ts` y las funciones `exigirPermiso` y `exigirAlcance`.
- Menú armado según los permisos.
- Reglas de segregación de funciones.

Está terminada cuando:

- Quitar un permiso a un rol oculta la opción y hace fallar la acción.
- Dos usuarios de regiones distintas no ven los datos del otro.
- El administrador crea un rol nuevo y lo asigna.

### T1.5 Administración de usuarios

- **Requisitos:** B.1, B.8, B.3, J.9, L.5
- **Quién:** Claude Code
- **Leer antes:** `docs/03-roles-y-permisos.md`, `docs/08-seguridad.md`

Qué se construye:

- Crear, editar, desactivar, bloquear y desbloquear usuarios.
- Asignar roles con alcance.
- Restablecer la contraseña y cerrar las sesiones de un usuario.
- Carga masiva de usuarios.
- Protección de las cuentas marcadas `esCuentaDemo`.

Está terminada cuando:

- Un usuario bloqueado pierde su sesión en el acto y no puede volver a entrar.
- Al desbloquearlo, entra de nuevo.
- Una cuenta de demostración no se puede editar ni bloquear.

### T1.6 Bitácora de auditoría y registro de accesos

- **Requisitos:** B.4, B.3, J.13, K.22
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`, `docs/08-seguridad.md`

Qué se construye:

- `EventoAuditoria` de solo inserción, con disparador en la base y cadena de huellas.
- Función única para registrar eventos, usada por el cliente de acciones.
- Pantallas `/auditoria/bitacora` y `/auditoria/accesos`, con filtros, detalle de valores anterior y nuevo, y exportación.
- Tarea diaria que verifica la cadena.

Está terminada cuando:

- El usuario de base de datos de la aplicación no puede actualizar ni borrar eventos.
- Cada acción de las tareas anteriores aparece en la bitácora.
- Alterar un evento a mano hace fallar la verificación de la cadena.

### T1.7 Catálogos, estados y parámetros

- **Requisitos:** L.1, L.4, J.12
- **Quién:** Claude Code
- **Leer antes:** `docs/04-modelo-de-datos.md`, `docs/05-reglas-de-negocio.md`

Qué se construye:

- Catálogo genérico con sus pantallas.
- Parámetros con tipo, valor inicial y pantalla de edición.
- Configuración de estados: etiqueta, color, subestados y transiciones.
- Semilla mínima con los catálogos y parámetros de `docs/05-reglas-de-negocio.md`.

Está terminada cuando:

- Cambiar un parámetro surte efecto sin desplegar y queda en la bitácora.
- Un valor de catálogo desactivado deja de ofrecerse y se conserva en los registros antiguos.

## Fase 2. Tarjetas

**Fechas:** vie 4 y sáb 5/12. **Objetivo:** Registrar tarjetas una a una o por archivo, controlar su estado y ver su historia.

### T2.1 Registro individual

- **Requisitos:** C.1, C.3, C.4, C.5, C.6, C.7
- **Quién:** Claude Code
- **Leer antes:** `docs/04-modelo-de-datos.md`, `docs/05-reglas-de-negocio.md`

Qué se construye:

- Modelos de tarjeta, proveedor, origen de adquisición, imputación presupuestaria y cuenta contable.
- Formulario `/tarjetas/nueva` con todos los datos y validación de identificador único.
- Catálogos administrables de proveedores, orígenes, imputaciones y cuentas.

Está terminada cuando:

- Un identificador repetido se rechaza con un mensaje claro, aunque cambien mayúsculas o espacios.
- No existe ningún campo para la clave o el código de canje.

### T2.2 Estados e historial de movimientos

- **Requisitos:** C.8, C.9, L.4
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Máquina de estados con la tabla de transiciones de `docs/05-reglas-de-negocio.md`.
- Acciones de bloquear, desbloquear y anular, con motivo.
- Tarea diaria de vencimiento.
- `MovimientoTarjeta` en cada cambio y pestaña «Historial de movimientos».
- Control de concurrencia por versión.

Está terminada cuando:

- Hay una prueba por cada transición permitida y por cada transición prohibida relevante.
- Dos cambios simultáneos sobre la misma tarjeta no se pisan.

### T2.3 Carga masiva

- **Requisitos:** C.2, L.5
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`, `docs/09-datos-demo.md`

Qué se construye:

- Subida de `.xlsx` y `.csv`, con plantilla descargable.
- Validación completa, con vista previa de errores por fila y columna.
- Confirmación en una sola transacción y registro del lote con su archivo.
- Anulación de un lote sin tarjetas asignadas.

Está terminada cuando:

- El archivo del caso C-01 crea 50 tarjetas.
- El archivo del caso C-02 muestra sus cinco errores y no crea nada.
- 5.000 filas se procesan en menos de 30 segundos.

### T2.4 Listado y ficha

- **Requisitos:** A.2, C.5, C.8, C.9, J.10
- **Quién:** Claude Code
- **Leer antes:** `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Listado con filtros, orden, paginación en el servidor y exportación.
- Ficha con encabezado, acciones según el estado y pestañas «Resumen», «Trazabilidad», «Historial de movimientos» e «Historial».
- Acciones «Editar», antes de la primera asignación (`tarjetas.editar`), y «Ajustar monto», después de ella (`tarjetas.ajustar_monto`, permiso propio por decisión de la persona del 07/12), con motivo y evento en la bitácora (C.5, RN-16). Las sumó la persona el 07/12: ninguna tarea las construía.

Está terminada cuando:

- El listado responde en menos de 1,5 segundos con 32.500 tarjetas.
- La línea de trazabilidad muestra cada paso con usuario y fecha.
- Después de la primera asignación, el monto solo cambia con «Ajustar monto», que pide motivo y queda en la bitácora.

## Fase 3. Asignación y entrega

**Fechas:** dom 6/12. **Objetivo:** Mover tarjetas entre unidades, asignarlas, entregarlas y dejar comprobante de cada paso.

### T3.1 Traspaso de custodia

- **Requisitos:** D.6, A.2
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Traspaso de tarjetas disponibles entre unidades, con quién entrega y quién recibe.
- Comprobante de traspaso.

Está terminada cuando:

- La tarjeta cambia de unidad y el movimiento queda en su historial.

### T3.2 Asignación

- **Requisitos:** D.1, D.2, D.4
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`, `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Asistente de tres pasos: tarjetas, datos de la asignación y confirmación.
- Centro de responsabilidad, responsable, beneficiario opcional por tarjeta, finalidad y detalle.
- Anulación de una asignación sin gastos.

Está terminada cuando:

- Asignar las tarjetas del caso C-03 las deja en estado Asignada, con su folio.
- No se puede asignar una tarjeta vencida, bloqueada o fuera del alcance.

### T3.3 Entrega y recepción

- **Requisitos:** D.3
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Registro de la fecha, de quién entrega y de quién recibe.
- Confirmación de recepción por el responsable.
- Cálculo de la fecha límite de rendición.

Está terminada cuando:

- Tras la entrega, el responsable ve la tarjeta a su cargo y empieza a correr el plazo.

### T3.4 Comprobante de asignación en PDF

- **Requisitos:** D.5, O.4
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Motor de PDF con plantilla común: encabezado, folio, código de verificación y QR.
- Comprobante de asignación y acta de entrega, generados solos y guardados en el repositorio.
- El comprobante de traspaso de T3.1 en PDF, generado solo, también para los traspasos ya registrados (O.4). Lo mismo para las asignaciones registradas desde T3.2.
- Pantalla `/documentos/verificar`.

Está terminada cuando:

- El comprobante aparece en la asignación sin que nadie lo pida.
- El código de verificación confirma el documento.

### T3.5 Cadena de custodia

- **Requisitos:** D.6, A.2
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Pestaña «Cadena de custodia» en la ficha de la tarjeta.
- Prueba que recorre todas las tarjetas y confirma que la cadena no tiene vacíos.

Está terminada cuando:

- La cadena muestra cada eslabón con su comprobante.

## Fase 4. Rendición de gastos

**Fechas:** lun 7 y mar 8/12. **Objetivo:** Registrar gastos con sus respaldos, validar el saldo y enviar la rendición.

### T4.1 Almacén de documentos

- **Requisitos:** E.4, E.5, I.5, I.7
- **Quién:** Claude Code
- **Leer antes:** `docs/08-seguridad.md`, `docs/04-modelo-de-datos.md`

Qué se construye:

- Interfaz de almacenamiento con adaptador local y adaptador de bucket.
- Subida con validación por contenido, recompresión, huella y clave aleatoria.
- Descarga y vista previa a través de la aplicación, con permiso, alcance y bitácora.
- Modelo `Documento` con versiones y vínculos.

Está terminada cuando:

- Un ejecutable renombrado como imagen se rechaza.
- Un usuario de otra región no puede abrir el archivo aunque conozca su dirección.

### T4.2 Rendición y gastos

- **Requisitos:** E.1, E.2, E.3
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`, `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Crear una rendición en borrador sobre una tarjeta entregada.
- Formulario de gasto: fecha de utilización, descripción, categoría, monto, tipo y número de documento.
- Editar y quitar gastos en borrador.

Está terminada cuando:

- No se acepta una fecha futura ni anterior a la entrega.
- No se puede rendir una tarjeta sin entrega registrada.

### T4.3 Respaldos y captura con el teléfono

- **Requisitos:** E.4, E.5, E.6, O.5
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Varios respaldos por gasto y respaldos generales de la rendición.
- «Tomar foto» con la cámara trasera y «Continuar en el teléfono» con código QR.
- Vista previa de cada respaldo.

Está terminada cuando:

- En los perfiles móviles, la foto queda adjunta.
- La imagen guardada no conserva metadatos de ubicación.

### T4.4 Validación de saldos y envío

- **Requisitos:** E.8, F.1
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Función única de recálculo de los totales de la tarjeta.
- Validación de saldo al guardar cada gasto y resumen fijo con monto, total y saldo.
- Envío a revisión: validaciones, tipo parcial o final y comprobante de rendición enviada.

Está terminada cuando:

- En el caso C-05, un gasto mayor que el saldo se rechaza e informa el saldo disponible.
- El ejemplo numérico de `docs/05-reglas-de-negocio.md` existe como prueba.

### T4.5 Estados, listado e historial de gastos

- **Requisitos:** E.7, E.9
- **Quién:** Claude Code
- **Leer antes:** `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Listado de rendiciones con filtro por estado.
- Detalle con pestañas «Gastos», «Documentos» e «Historial».
- Pestaña «Gastos» en la ficha de la tarjeta.

Está terminada cuando:

- Los estados Aceptada, Observada y Rechazada se ven y se filtran.
- La ficha de la tarjeta muestra todos sus gastos, de todas sus rendiciones.

## Fase 5. Revisión y aprobación

**Fechas:** mié 9/12. **Objetivo:** Revisar, observar, rechazar, devolver y aprobar rendiciones en varios niveles, con evidencia.

### T5.1 Flujos multinivel

- **Requisitos:** G.1, L.3, J.12
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Configuración de flujos y niveles en `/administracion/flujos`.
- Elección del flujo al enviar y copia de sus niveles a la rendición.
- Flujos de la semilla: general de dos niveles y de monto alto con tres.

Está terminada cuando:

- Crear un flujo de tres niveles hace que una rendición nueva pase por los tres.
- Cambiar un flujo no altera las rendiciones ya enviadas.

### T5.2 Bandeja y decisiones

- **Requisitos:** G.2, G.3, G.4, G.5
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`, `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Bandeja `/revision` según rol, nivel y alcance.
- Pantalla de revisión con el respaldo a la vista.
- Por gasto: aceptar, observar y rechazar. Por rendición: aprobar y rechazar.
- Efecto sobre los totales y sobre el estado de la tarjeta.

Está terminada cuando:

- Quien envió la rendición no la ve en su bandeja ni puede revisarla.
- Aprobar el último nivel deja la rendición Aceptada y, si es final, la tarjeta Rendida.
- Rechazar un gasto aumenta el saldo pendiente de devolución.

### T5.3 Devolución y corrección

- **Requisitos:** G.6, I.4
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- «Devolver para corrección», con observaciones por gasto.
- Corrección por el responsable: editar los gastos observados, reemplazar respaldos y responder.
- Reenvío al nivel que devolvió.

Está terminada cuando:

- El caso C-07 se corrige y se reenvía.
- Los gastos ya aceptados no se pueden tocar durante la corrección.

### T5.4 Evidencia, acta e historial

- **Requisitos:** G.7, G.8, O.4
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- `RevisionRendicion` con usuario, cargo, nivel, fecha, IP y huella del contenido.
- Acta de aprobación en PDF al aprobarse el último nivel.
- Pestañas «Evidencia de aprobación» e «Historial de revisión».

Está terminada cuando:

- El acta lista las aprobaciones de todos los niveles.
- El historial muestra cada envío, observación, respuesta y decisión en orden.

## Fase 6. Saldos, reintegros y cierre

**Fechas:** jue 10/12. **Objetivo:** Saber cuánto queda por rendir y por recuperar, registrar su recuperación y cerrar la tarjeta.

### T6.1 Vista de saldos

- **Requisitos:** F.1, F.2
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Pantalla `/saldos` con totales y las pestañas «Saldos no utilizados» y «Pendientes de rendición».
- Pestaña «Saldos» en la ficha de la tarjeta, con el desglose del cálculo.

Está terminada cuando:

- Las cifras coinciden con el cálculo desde cero para todas las tarjetas de la semilla.

### T6.2 Reintegros y devoluciones de fondos

- **Requisitos:** F.3, F.4, O.4
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Registro de reintegro y de devolución, con motivo, medio, comprobante y respaldo.
- Validaciones de monto máximo.
- Anulación con motivo y comprobante en PDF.
- Pestañas «Saldos por recuperar» y «Movimientos».

Está terminada cuando:

- En el caso C-09, el reintegro y la devolución dejan el saldo por recuperar en cero.
- Un reintegro mayor que el saldo disponible se rechaza.

### T6.3 Reemisión

- **Requisitos:** F.5, O.4
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Acción «Registrar reemisión» en la ficha de la tarjeta.
- Tarjeta nueva vinculada, con el saldo de la original y su asignación.
- Acta de reemisión.

Está terminada cuando:

- En el caso C-10, la tarjeta nueva queda con el saldo y la original queda Reemitida, con su historial intacto.

### T6.4 Cierre definitivo

- **Requisitos:** A.2, O.4
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Acción «Cerrar», individual y para varias tarjetas.
- Acta de cierre con el resumen.

Está terminada cuando:

- Una tarjeta con saldo por recuperar no se puede cerrar.
- Una tarjeta cerrada no admite ningún movimiento.

## Fase 7. Alertas y notificaciones

**Fechas:** vie 11/12. **Objetivo:** Que la plataforma avise sola de lo pendiente, en pantalla y por correo.

### T7.1 Motor de alertas

- **Requisitos:** F.6, F.7, I.1, I.2, I.3, I.4
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Reglas parametrizables y tarea que las evalúa cada hora.
- Los seis tipos obligatorios y los dos adicionales.
- Sin duplicados, con resolución automática y recordatorios.

Está terminada cuando:

- Hay una prueba por cada tipo: se genera cuando corresponde y se resuelve sola.
- Ejecutar la tarea dos veces no duplica alertas.

### T7.2 Centro de alertas y notificaciones

- **Requisitos:** F.6, F.7, I.1, I.2, I.3, I.4
- **Quién:** Claude Code
- **Leer antes:** `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Pantalla `/alertas`, campana y `/notificaciones`.
- Pantalla `/administracion/alertas` para reglas, umbrales, canales y destinatarios.

Está terminada cuando:

- Cada alerta enlaza a su registro.
- Cambiar un umbral cambia las alertas de la siguiente evaluación.

### T7.3 Alertas por correo

- **Requisitos:** O.14, K.2
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Adaptador de Resend con plantillas HTML propias.
- Preferencias por usuario: al momento o resumen diario.
- Bandeja de salida en `/administracion/correos` y envío de una alerta de prueba.
- Límites de la DEMO.

Está terminada cuando:

- Una alerta nueva produce un correo real en menos de un minuto.
- En la DEMO, un destinatario fuera de los dominios permitidos queda bloqueado y registrado.

## Fase 8. Repositorio documental y respaldos

**Fechas:** vie 11/12. **Objetivo:** Encontrar cualquier documento, saber qué pasó con él y poder recuperar todo ante una falla.

### T8.1 Repositorio y consulta histórica

- **Requisitos:** I.5, I.6, I.7
- **Quién:** Claude Code
- **Leer antes:** `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Pantalla `/documentos` con filtros por período, tipo, unidad, tarjeta y rendición.
- Pestaña «Documentos» en la rendición, en la tarjeta y en la asignación.

Está terminada cuando:

- Se encuentran documentos de cualquier fecha de la semilla.

### T8.2 Trazabilidad documental

- **Requisitos:** I.8
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Ficha de documento con versiones, huella, registro al que pertenece y consultas.
- Nueva versión y anulación con motivo. Sin borrado.

Está terminada cuando:

- La ficha muestra quién subió, quién consultó y quién descargó.

### T8.3 Respaldo y recuperación

- **Requisitos:** I.9, K.18, K.19, K.20, K.21, K.22
- **Quién:** Ambos
- **Leer antes:** `docs/07-arquitectura-y-stack.md`

Qué se construye:

- Respaldo diario cifrado de la base hacia el bucket, con retención.
- Versionado de objetos en el bucket.
- `docs/operacion/respaldo.md` y `docs/operacion/recuperacion.md`.
- Ensayo de restauración en un ambiente limpio.

Está terminada cuando:

- El ensayo de restauración deja una plataforma funcionando con los datos del respaldo.
- El resultado del ensayo queda escrito, con fecha y duración.

## Fase 9. Reportes

**Fechas:** sáb 12/12. **Objetivo:** Los once reportes de las bases, con sus filtros y su exportación.

### T9.1 Motor de reportes

- **Requisitos:** H.8, H.9, H.10
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`, `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Definición declarativa de un reporte: columnas, filtros, consulta y totales.
- Estructura común de pantalla, con panel de parámetros.
- Filtros de período, región y unidad en todos.

Está terminada cuando:

- Agregar un reporte nuevo requiere solo su definición.

### T9.2 Los once reportes

- **Requisitos:** H.1, H.2, H.3, H.4, H.5, H.6, H.7, H.8, H.9, H.10, H.11
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Cada reporte de `docs/05-reglas-de-negocio.md` (sección 10), con su ruta y su nombre exacto.
- Índice `/reportes`.

Está terminada cuando:

- Hay una prueba por reporte que compara sus totales con un cálculo independiente.
- Cada reporte responde en menos de 5 segundos con los datos de volumen.

### T9.3 Exportación a Excel y PDF

- **Requisitos:** H.12, H.13
- **Quién:** Claude Code
- **Leer antes:** `docs/08-seguridad.md`

Qué se construye:

- Exportación de cualquier reporte y listado, con los mismos filtros.
- Encabezado con título, filtros, fecha y usuario.
- Neutralización de fórmulas en las celdas.

Está terminada cuando:

- El archivo exportado tiene las mismas filas y totales que la pantalla.
- Cada exportación queda en la bitácora.

## Fase 10. Soporte, entrega de información y ayuda

**Fechas:** dom 13/12. **Objetivo:** Tickets con niveles de servicio, avisos de mantención, exportación total y manuales. Cierra los obligatorios.

### T10.1 Plataforma de tickets

- **Requisitos:** K.2, K.3, K.4, K.5, K.6, K.7, K.9
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`, `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Registro de incidencias con nivel, categoría y adjuntos.
- Estados, responsable, comentarios e historial.
- Pantalla de gestión para soporte.
- Correo a quien creó el ticket y a su responsable en cada cambio.

Está terminada cuando:

- El caso C-15 muestra estado, responsable e historial.
- Un usuario solo ve los tickets propios; soporte ve todos.

### T10.2 Niveles de servicio

- **Requisitos:** K.8, K.10, K.11, K.12, K.13
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Cálculo de plazos en horas y días hábiles, con horario y feriados.
- Vencimientos de respuesta y de solución, con indicador de cumplimiento.
- Tabla de niveles editable.

Está terminada cuando:

- Hay pruebas unitarias con al menos doce casos de fechas, incluidos fines de semana, feriados y creación fuera de horario.
- Un ticket crítico creado un viernes a las 17:00 vence según la regla.

### T10.3 Avisos de mantención y disponibilidad

- **Requisitos:** K.15, K.16, K.14, K.17, K.18
- **Quién:** Claude Code
- **Leer antes:** `docs/05-reglas-de-negocio.md`

Qué se construye:

- Publicación de avisos con validación de las 48 horas.
- Franja con el aviso vigente.
- Pantalla `/soporte/disponibilidad` e informe mensual en PDF a partir del monitor.
- `docs/operacion/mantenciones.md`: aviso con 48 horas, ejecución fuera del horario laboral y respaldo previo.

Está terminada cuando:

- Un aviso publicado con menos de 48 horas queda marcado «Fuera de plazo».
- Se genera el informe de un mes de prueba.

### T10.4 Entrega de información al término

- **Requisitos:** K.23, K.24, K.25, K.26, K.27
- **Quién:** Claude Code
- **Leer antes:** `docs/07-arquitectura-y-stack.md`

Qué se construye:

- `scripts/exportar-todo.ts`: base en SQL y CSV, documentos con índice, reportes históricos y bitácoras.
- `docs/operacion/entrega-de-informacion.md`.

Está terminada cuando:

- El script produce el paquete completo a partir de la base de la DEMO.

### T10.5 Ayuda y manuales

- **Requisitos:** L.8, L.9
- **Quién:** Ambos
- **Leer antes:** `docs/06-modulos-y-pantallas.md`

Qué se construye:

- Pantalla `/ayuda` con los manuales para descargar y las boletas de ejemplo.
- Manual de usuario y manual de administrador en PDF, redactados a partir de `docs/06-modulos-y-pantallas.md`.

Está terminada cuando:

- Ambos manuales se descargan desde la DEMO.

### Hito 1: obligatorios completos

Antes de empezar la fase 11:

- `pnpm requisitos` no lista ningún requisito de tipo Funcional o Mixto sin prueba.
- Las pruebas de extremo a extremo de los 13 flujos pasan contra la DEMO.
- En `docs/14-matriz-de-acreditacion.md`, todos los requisitos de tipo Funcional y Mixto están al menos en «Construido».

## Fase 11. Documentos avanzados

**Fechas:** lun 14/12. **Objetivo:** Lectura automática de boletas, gestión documental avanzada y búsqueda por contenido.

### T11.1 OCR de boletas y comprobantes

- **Requisitos:** O.8
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Interfaz de OCR con adaptadores de Vision y de Tesseract, elegidos por variable de entorno.
- Tarea en segundo plano por cada documento de respaldo.
- Extracción de monto, fecha, número, RUT y nombre del emisor en boletas y facturas chilenas.
- Propuesta en el formulario de gasto, con «Usar» y «Descartar», y advertencia de diferencia de monto.
- Tope diario en la DEMO.

Está terminada cuando:

- Con las 20 boletas ficticias, el monto, la fecha y el número salen bien en 18 o más.
- Con el OCR apagado, el gasto se registra a mano sin errores.

### T11.2 Gestión documental avanzada

- **Requisitos:** O.15
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Tipos documentales con metadatos.
- Versiones, etiquetas y estados.
- Expediente por rendición y por tarjeta, con descarga en ZIP con índice.
- Verificación de integridad y detección de duplicados.

Está terminada cuando:

- Se cumplen los cuatro criterios de O.15 en `docs/02-funcionalidades-opcionales.md`.

### T11.3 Búsqueda avanzada de documentos

- **Requisitos:** O.16
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Columna de búsqueda con índice GIN, en español y sin distinguir tildes.
- Pantalla `/documentos/busqueda` con texto, filtros combinables, fragmento resaltado y búsquedas guardadas.
- Exportación de los resultados.

Está terminada cuando:

- Se cumplen los cinco criterios de O.16 en `docs/02-funcionalidades-opcionales.md`.

## Fase 12. Panel y reportes avanzados

**Fechas:** mar 15/12. **Objetivo:** Panel ejecutivo configurable con indicadores y gráficos, y reportes paramétricos y personalizados.

### T12.1 Indicadores en tiempo real

- **Requisitos:** O.10
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Los diez indicadores de `docs/02-funcionalidades-opcionales.md`, calculados sobre datos vivos y con alcance.
- Actualización automática y marca «Actualizado hace N segundos».
- Enlace de cada indicador a su listado filtrado.

Está terminada cuando:

- Se cumplen los tres criterios de O.10.

### T12.2 Gráficos de uso y ejecución

- **Requisitos:** O.11
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Al menos cuatro gráficos de uso y cuatro de ejecución.
- Filtros, «Ver datos» y exportación de los datos.

Está terminada cuando:

- Se cumplen los tres criterios de O.11.

### T12.3 Panel ejecutivo configurable

- **Requisitos:** O.9
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Catálogo de doce componentes.
- «Personalizar panel»: agregar, quitar, reordenar, cambiar el ancho y ajustar cada componente.
- Configuración guardada por usuario y panel por defecto por rol.

Está terminada cuando:

- Se cumplen los cuatro criterios de O.9.

### T12.4 Reportes paramétricos

- **Requisitos:** O.12
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Panel de parámetros ampliado en los once reportes, con agrupación y nivel de detalle.
- Combinaciones de parámetros guardadas con nombre.
- Parámetros usados en el encabezado del archivo exportado.

Está terminada cuando:

- Se cumplen los tres criterios de O.12.

### T12.5 Reportes personalizados

- **Requisitos:** O.13
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`, `docs/08-seguridad.md`

Qué se construye:

- Constructor con conjunto de datos, columnas, filtros, agrupación, totales y orden.
- Lista cerrada de campos y operadores, y consulta armada con Prisma.
- Guardar, compartir por rol, duplicar, editar, eliminar y exportar.

Está terminada cuando:

- Se cumplen los tres criterios de O.13.

## Fase 13. Autenticación avanzada y firma

**Fechas:** mié 16 y jue 17/12. **Objetivo:** Segundo factor, inicio de sesión con Entra ID y firma con FirmaGob.

### T13.1 Autenticación multifactor

- **Requisitos:** O.2
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`, `docs/08-seguridad.md`

Qué se construye:

- Plugin `twoFactor`: activación con QR, verificación y códigos de respaldo.
- Obligatoriedad por rol y restablecimiento por el administrador.
- Cuenta `demo.mfa` con el segundo factor ya activo.

Está terminada cuando:

- Se cumplen los cinco criterios de O.2.

### T13.2 Integración con Microsoft Entra ID

- **Requisitos:** O.1
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`
- **Nota:** Requiere el directorio de prueba de la tarea T0.7.

Qué se construye:

- Plugin `@better-auth/sso`, con registro de proveedores limitado al administrador y sin alta automática.
- Pantalla `/administracion/autenticacion` y botón «Ingresar con Microsoft».
- Vinculación con el usuario existente y registro del acceso con método «SSO».
- Control diario del ingreso del usuario de prueba de Entra.

Está terminada cuando:

- Se cumplen los cinco criterios de O.1.

### T13.3 Firma electrónica con FirmaGob

- **Requisitos:** O.3
- **Quién:** Claude Code
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`
- **Nota:** Requiere la prueba de humo de la tarea T0.7. Si falló, esta tarea no se hace y O.3 no se declara.

Qué se construye:

- Interfaz de firma y adaptador de FirmaGob, según el manual guardado en `docs/referencias/`.
- Acción «Firmar con FirmaGob» sobre el acta de aprobación, con modo atendido y desatendido.
- Acta firmada guardada como nueva versión, con reintento ante fallas.
- Pantalla `/administracion/firma` con prueba de conexión.

Está terminada cuando:

- Se cumplen los cuatro criterios de O.3.

## Fase 14. DEMO lista

**Fechas:** vie 18/12. **Objetivo:** Datos ficticios completos, ambiente protegido y rendimiento medido.

### T14.1 Semilla completa y casos preparados

- **Requisitos:** Ninguno en particular; sostiene a todos
- **Quién:** Claude Code
- **Leer antes:** `docs/09-datos-demo.md`

Qué se construye:

- Semilla determinista que crea los datos llamando a los servicios.
- Volúmenes, distribución por estado y casos C-01 a C-15 de `docs/09-datos-demo.md`.
- Cuentas de demostración y usuarios comunes.
- Boletas ficticias con sus respuestas esperadas.

Está terminada cuando:

- Cada caso preparado existe y está en el estado indicado.
- Ejecutar la semilla dos veces produce los mismos datos.

### T14.2 Protección de la DEMO

- **Requisitos:** Ninguno en particular; sostiene a todos
- **Quién:** Claude Code
- **Leer antes:** `docs/08-seguridad.md`, `docs/09-datos-demo.md`

Qué se construye:

- Restricciones de las cuentas de demostración.
- Reinicio diario a las 03:00, con página de mantención y recálculo de fechas.
- Topes de correo, OCR y subidas.
- Franja de ambiente de demostración y `noindex`.

Está terminada cuando:

- Ninguna acción de la tabla de riesgos de `docs/08-seguridad.md` (sección 12) deja la DEMO inutilizable.
- Tras el reinicio, todas las cuentas de demostración ingresan.

### T14.3 Prueba de volumen

- **Requisitos:** J.1, J.2, J.3, J.4, J.5, J.10
- **Quién:** Claude Code
- **Leer antes:** `docs/07-arquitectura-y-stack.md`, `docs/09-datos-demo.md`

Qué se construye:

- `pnpm db:volumen` en una base separada: 650 usuarios, 32.500 tarjetas y 39.000 rendiciones.
- Medición de las metas de rendimiento.
- Índices y ajustes que hagan falta.
- `docs/operacion/prueba-de-volumen.md` con los resultados.

Está terminada cuando:

- Se cumplen las metas de `docs/07-arquitectura-y-stack.md`, o queda anotado qué falta y por qué.

### T14.4 Disponibilidad de la DEMO

- **Requisitos:** K.14
- **Quién:** Ambos
- **Leer antes:** `docs/09-datos-demo.md`

Qué se construye:

- Prueba funcional diaria que ingresa con cada cuenta de demostración.
- Aviso al teléfono ante una caída o una prueba fallida.
- Procedimiento para levantar la DEMO en otro servidor.
- Revisión de vencimientos del dominio, del servidor y de las cuentas externas.

Está terminada cuando:

- Apagar la DEMO a propósito genera el aviso en menos de tres minutos.
- El procedimiento alternativo se ensayó una vez.

## Fase 15. Verificación

**Fechas:** sáb 19/12. **Objetivo:** Comprobar en la DEMO pública, requisito por requisito, que todo lo que se va a declarar es cierto.

### T15.1 Verificación de los 130 requisitos

- **Requisitos:** Ninguno en particular; sostiene a todos
- **Quién:** Ambos
- **Leer antes:** `docs/14-matriz-de-acreditacion.md`, `docs/01-requisitos-obligatorios.md`

Qué se construye:

- Recorrer `docs/14-matriz-de-acreditacion.md` en la DEMO pública, con la cuenta que corresponde a cada requisito.
- Anotar el estado y la ruta de cada uno.
- Corregir lo que falle y volver a comprobar.

Está terminada cuando:

- Los 130 requisitos están en estado «Verificado».

### T15.2 Verificación de las opcionales

- **Requisitos:** Ninguno en particular; sostiene a todos
- **Quién:** Ambos
- **Leer antes:** `docs/02-funcionalidades-opcionales.md`

Qué se construye:

- Comprobar cada criterio de `docs/02-funcionalidades-opcionales.md` en la DEMO pública.
- Decidir la lista final del Anexo 2.

Está terminada cuando:

- Cada opcional está «Verificada» o «No se declara».

### T15.3 Pruebas de extremo a extremo

- **Requisitos:** L.6
- **Quién:** Claude Code
- **Leer antes:** `docs/12-guion-video-y-verificacion.md`

Qué se construye:

- Los 13 flujos del video, en los tres perfiles, contra la DEMO.
- Informe de pruebas guardado para la propuesta técnica.

Está terminada cuando:

- Todas las pruebas pasan en los tres perfiles.

### T15.4 Revisión de seguridad

- **Requisitos:** Ninguno en particular; sostiene a todos
- **Quién:** Ambos
- **Leer antes:** `docs/08-seguridad.md`

Qué se construye:

- Los diez pasos de `docs/08-seguridad.md` (sección 14).

Está terminada cuando:

- No queda ningún hallazgo alto sin corregir.

### T15.5 Prueba de acceso externo

- **Requisitos:** Ninguno en particular; sostiene a todos
- **Quién:** Persona
- **Leer antes:** `docs/09-datos-demo.md`

Qué se construye:

- Entrar a la DEMO desde otra red, en una ventana privada y desde un teléfono, con cada cuenta.
- Ingresar con Microsoft y con el segundo factor siguiendo solo el documento de credenciales.
- Pedirle a una persona ajena al proyecto que repita la prueba.

Está terminada cuando:

- Una persona que no conoce el sistema entra con todas las cuentas sin ayuda.

## Fase 16. Oferta

**Fechas:** dom 20 y lun 21/12. **Objetivo:** Video, propuesta técnica, anexos y envío, con margen antes del cierre.

### T16.1 Video demostrativo

- **Requisitos:** Ninguno en particular; sostiene a todos
- **Quién:** Persona
- **Leer antes:** `docs/12-guion-video-y-verificacion.md`

Qué se construye:

- Grabación según `docs/12-guion-video-y-verificacion.md`, sobre la DEMO pública.
- Edición hasta quedar bajo los 30 minutos.
- Anotar en `docs/14-matriz-de-acreditacion.md` el minuto en que aparece cada requisito.

Está terminada cuando:

- El video dura menos de 30 minutos y muestra los 13 flujos y las opcionales declaradas.
- El archivo o el enlace se abre desde otro equipo sin iniciar sesión.

### T16.2 Propuesta técnica

- **Requisitos:** J.6, J.7, J.8, J.11, K.1, K.17, L.7, L.10, L.11, L.12, L.13, L.14, L.15, L.16, L.17, L.18
- **Quién:** Ambos
- **Leer antes:** `docs/12-guion-video-y-verificacion.md`, `docs/01-requisitos-obligatorios.md`

Qué se construye:

- Documento con la descripción de la plataforma, la arquitectura, la seguridad, el plan de implementación en 30 días hábiles, el plan de capacitación, el soporte y los niveles de servicio, el respaldo y la entrega de información.
- Tabla que indica, para cada requisito de las letras J, K y L, dónde se acredita.
- Resultados de la prueba de volumen y del ensayo de restauración.

Está terminada cuando:

- Cada requisito de tipo Servicio o Mixto tiene su párrafo o su evidencia en la propuesta.

### T16.3 Anexos

- **Requisitos:** Ninguno en particular; sostiene a todos
- **Quién:** Persona
- **Leer antes:** `docs/12-guion-video-y-verificacion.md`

Qué se construye:

- Anexo 1 con los 130 requisitos marcados y los datos del jefe de proyecto.
- Anexo 2 con las opcionales verificadas.
- Anexo 3 con la oferta económica.
- Anexo 7 con el programa de integridad y su medio de verificación, y Anexo 9.
- Se completan los archivos originales de la entidad, sin cambiarles el formato.

Está terminada cuando:

- Todos los documentos exigidos están completos antes del envío: el criterio de requisitos formales da cero puntos si hay que corregir algo después.

### T16.4 Documento de credenciales de la DEMO

- **Requisitos:** Ninguno en particular; sostiene a todos
- **Quién:** Ambos
- **Leer antes:** `docs/09-datos-demo.md`

Qué se construye:

- Dirección de la DEMO, cuentas por perfil, cuenta con segundo factor y su clave, y usuario de Entra.
- Tabla «qué comprobar con cada cuenta» y lista de los casos preparados.
- Hora del reinicio diario y contacto de soporte.

Está terminada cuando:

- Una persona ajena al proyecto llega a cada caso preparado siguiendo solo el documento.

### T16.5 Envío de la oferta

- **Requisitos:** Ninguno en particular; sostiene a todos
- **Quién:** Persona

Qué se construye:

- Subir la oferta a Mercado Público antes de las 12:00 del lunes 21/12. El cierre es a las 15:00.
- Comprobar que cada archivo subido se abre.
- Congelar la DEMO: desde ese momento, solo correcciones críticas.

Está terminada cuando:

- Comprobante de envío guardado.

## Cobertura

Cada requisito obligatorio está asignado al menos a una tarea, y cada opcional ofrecida también. La tabla completa, requisito por requisito, está en `docs/14-matriz-de-acreditacion.md`.
