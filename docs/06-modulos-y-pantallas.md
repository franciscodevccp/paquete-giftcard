# Módulos y pantallas

Cada pantalla indica su ruta, lo que muestra, las acciones que ofrece y los requisitos que cubre. La comisión evalúa mirando pantallas: lo que no se ve, no existe.

## Reglas comunes a toda la interfaz

1. **Los nombres visibles usan las palabras de las bases.** Si el requisito dice «Reporte de saldos no utilizados», el menú y el título dicen eso mismo.
2. **Toda pantalla funciona desde 360 píxeles de ancho** (O.7).
3. **Todo listado** tiene búsqueda, filtros, orden, paginación en el servidor, contador de resultados y estado vacío con una explicación. Los filtros quedan en la URL, para poder compartir el enlace. Las listas cerradas que define el código (los catálogos, los estados, las transiciones y los parámetros, desde T1.7) se muestran completas y agrupadas, sin búsqueda ni paginación: tienen pocas filas y no crecen con el uso (supuesto). Los valores de un catálogo sí son un listado.
4. **Toda acción que cambia datos** confirma el resultado con un mensaje. Las acciones que no se pueden deshacer piden confirmación y, cuando corresponde, un motivo.
5. **Los estados se muestran con etiqueta de texto y color.** Nunca solo con color.
6. **Los botones que el usuario no puede usar no se muestran.** El servidor comprueba el permiso igual.
7. **Los errores se dicen en español claro**, indican qué hacer y nunca muestran detalles técnicos.
8. **Cada ficha tiene una pestaña «Historial»** con los eventos de ese registro. Desde T1.6 es la ruta hija `historial` de la ficha (por ejemplo `/administracion/usuarios/[id]/historial`), con fecha, usuario, acción, descripción y resultado. La ve quien puede ver la ficha (supuesto), y cada evento enlaza a su detalle en la bitácora si el usuario tiene `auditoria.ver_bitacora`. El historial de un usuario y el de un rol suman las asignaciones de roles que los tocan. Desde T1.7 tienen historial cada valor de catálogo, cada estado y cada parámetro; las transiciones de la tarjeta, que se editan juntas, tienen uno común en `/administracion/estados/transiciones/historial`. Desde T2.1 lo tienen también cada proveedor, origen de adquisición, imputación presupuestaria y cuenta contable.
9. **Accesibilidad básica:** etiquetas en todos los campos, navegación por teclado, foco visible y contraste suficiente.
10. **Franjas fijas:** aviso de mantención vigente y, en la DEMO, la leyenda «Ambiente de demostración con datos ficticios».

## Menú principal

El menú se arma según los permisos del usuario. Orden y nombres:

| Entrada | Ruta | Permiso mínimo |
|---|---|---|
| Inicio | `/inicio` | `panel.ver` |
| Tarjetas | `/tarjetas` | `tarjetas.ver` |
| Asignación y entrega | `/asignaciones` | `asignaciones.ver` |
| Rendición de gastos | `/rendiciones` | `rendiciones.ver` |
| Revisión y aprobación | `/revision` | `revision.ver` |
| Saldos y reintegros | `/saldos` | `saldos.ver` |
| Alertas | `/alertas` | `alertas.ver` |
| Documentos | `/documentos` | `documentos.ver` |
| Reportes | `/reportes` | `reportes.ver` |
| Auditoría | `/auditoria` | Cualquier permiso `auditoria.*`. Lleva a la bitácora o, si solo puede consultar los accesos, al registro de accesos |
| Soporte | `/soporte` | `soporte.crear_ticket` |
| Administración | `/administracion` | Cualquier permiso `admin.*` |
| Ayuda | `/ayuda` | Todos |

La barra superior muestra el nombre de la plataforma, la unidad del usuario, la campana de notificaciones con su contador y el menú de la cuenta (Mi cuenta, Cerrar sesión).

---

## 1. Acceso

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/ingresar` | Inicio de sesión | Correo y contraseña. Enlace «¿Olvidó su contraseña?». Botón «Ingresar con Microsoft» si hay un proveedor configurado. Mensaje genérico ante credenciales incorrectas | B.5, B.6, O.1 |
| `/verificar` | Segundo factor | Código de seis dígitos o código de respaldo | O.2 |
| `/recuperar-acceso` | Recuperar acceso | Pide el correo y responde siempre lo mismo, exista o no la cuenta | B.7 |
| `/restablecer-clave` | Nueva contraseña | Llega desde el enlace del correo. El enlace sirve una vez y vence | B.7 |
| `/cambiar-clave` | Cambio obligatorio | Aparece cuando el usuario debe cambiar su contraseña | B.7 |
| `/mi-cuenta` | Mi cuenta | Datos personales, cambio de contraseña y sesiones abiertas con opción de cerrarlas | B.7, B.3 |
| `/mi-cuenta/seguridad` | Seguridad | Activar o desactivar el segundo factor y regenerar códigos de respaldo | O.2 |
| `/mi-cuenta/notificaciones` | Notificaciones | Qué alertas recibe y por qué canal. Desde T7.3: por cada tipo de alerta que le llega, «En la plataforma», «Por correo» y cuándo llega el correo («Al momento» o «Resumen diario, a las 08:00»), con «Guardar preferencias». Se llega desde «Mi cuenta» y desde «Mis notificaciones», con «Elegir cómo recibo las alertas» | O.14 |

## 2. Inicio

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/inicio` | Panel | Indicadores, gráficos y listas según el rol. «Personalizar panel». Indicador «Actualizado hace N segundos» | O.9, O.10, O.11 |
| `/inicio/graficos` | Gráficos | Gráficos de uso y de ejecución, con filtros y «Ver datos» | O.11 |

Hasta la fase 12, `/inicio` muestra un panel fijo simple: mis pendientes, alertas activas y accesos directos. Desde T1.1 saluda y muestra el ingreso anterior del usuario; los pendientes, las alertas y los accesos directos llegan con sus módulos. Desde T7.2 muestra las alertas activas por tipo a quien tiene `alertas.ver`, cada tipo con su total y el enlace al centro de alertas filtrado por él.

## 3. Tarjetas

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/tarjetas` | Listado | Columnas: identificador, proveedor, monto, estado, unidad que custodia, responsable, saldo disponible, vencimiento. Filtros: estado, proveedor, origen, unidad, región, fechas, lote. Acciones: «Registrar tarjeta», «Carga masiva», exportar. Desde T2.4: columnas identificador, proveedor, monto asignado, saldo disponible, estado y subestado, unidad que custodia, fecha de adquisición y vencimiento; búsqueda por identificador; filtros por estado, proveedor, número de origen, región, unidad que custodia, fecha de adquisición desde y hasta, y lote (llega desde «Ver tarjetas» de la carga masiva); orden por identificador, monto, adquisición y vencimiento; «Exportar a Excel» con los filtros de la pantalla, hasta 30.000 filas. Desde T3.2, la columna «Responsable»: el de la asignación vigente | C.8, J.10 |
| `/tarjetas/nueva` | Registro individual | Formulario con todos los datos: identificador (número de serie o código del emisor), proveedor, origen de la adquisición, monto asignado, imputación presupuestaria, cuenta contable, fecha de adquisición, fecha de vencimiento (opcional) y unidad que custodia. No tiene campo para la clave ni el código de canje. «Crear proveedor» y «Crear origen» abren un diálogo y dejan elegido lo que se creó. Al registrar, confirma con un mensaje y lleva a la ficha de la tarjeta (desde T2.4; antes quedaba lista para otra tarjeta) | C.1, C.3 a C.7 |
| `/tarjetas/carga-masiva` | Carga masiva de tarjetas | Tres pasos: subir el archivo, revisar la vista previa con los errores de cada fila y confirmar. «Descargar plantilla» entrega un Excel con la hoja «Tarjetas», que trae solo los encabezados, y la hoja «Instrucciones», con el contenido y un ejemplo de cada columna. Debajo, los lotes de carga a su alcance (fecha, archivo, unidad, tarjetas, cargado por y estado), con búsqueda por archivo, filtro por estado, paginación y «Anular lote» con motivo. Desde T2.4, «Ver tarjetas» lleva al listado filtrado por el lote | C.2, L.5 |
| `/tarjetas/[id]` | Ficha de tarjeta | Encabezado con identificador, estado, monto, saldos y custodia actual. Acciones según estado: asignar, bloquear, desbloquear, anular, reemitir, cerrar. Desde T2.2: encabezado con identificador, estado y subestado, monto asignado, unidad que custodia y vencimiento; «Bloquear», «Desbloquear», «Anular» y «Cambiar subestado» según el estado, las transiciones habilitadas y el permiso; y las pestañas «Historial de movimientos» (`/tarjetas/[id]/movimientos`) e «Historial» (`/tarjetas/[id]/historial`). Desde T2.4: enlace de regreso al listado, saldo disponible en el encabezado, «Editar» y «Ajustar monto» según el estado y el permiso (C.5, RN-16), y las pestañas «Resumen» (`/tarjetas/[id]`) y «Trazabilidad» (`/tarjetas/[id]/trazabilidad`). Desde T3.2: «Asignar» en una tarjeta Disponible y sin vencer, con `asignaciones.crear` sobre la unidad que la custodia, abre el asistente de asignación con la tarjeta elegida. Desde T3.3, «A cargo de» en el encabezado: la persona que tiene la tarjeta desde la entrega. Desde T3.5, la pestaña «Cadena de custodia» (`/tarjetas/[id]/custodia`), entre «Historial de movimientos» e «Historial». Desde T4.5, la pestaña «Gastos» (`/tarjetas/[id]/gastos`), entre «Cadena de custodia» y «Documentos», para quien tiene `rendiciones.ver` | A.2, C.5, C.8, D.6, E.7 |
| `/tarjetas/[id]/editar` | Editar tarjeta | Formulario del registro con los datos actuales, sin la unidad que custodia, que cambia con el traspaso. Solo antes de la primera asignación. Sin «Crear proveedor» ni «Crear origen»: ofrece los valores activos y el que la tarjeta ya tiene, aunque esté desactivado. Si la tarjeta ya no se edita, explica por qué en lugar del formulario. «Guardar cambios» vuelve a la ficha | C.5 |

Pestañas de la ficha:

| Pestaña | Contenido | Requisitos |
|---|---|---|
| Resumen | Datos de adquisición, imputación, saldos y asignación vigente. Desde T2.4: proveedor, origen, fechas, lote de carga, registro, imputación presupuestaria, cuenta contable, monto asignado y saldo disponible; desde T3.2, la asignación vigente: folio, centro de responsabilidad, responsable, finalidad, beneficiario y fecha; desde T3.3, su entrega: fecha de entrega, quién entregó, quién recibió, la recepción y el plazo de rendición | C.3 a C.6, D.3 |
| Trazabilidad | Línea de tiempo completa, de la adquisición al cierre. Desde T2.4, cada paso del historial de movimientos con su descripción, usuario, fecha y hora, empezando por la adquisición y el registro; las fases siguientes suman sus pasos | A.2 |
| Historial de movimientos | Tabla cronológica de movimientos con usuario, fecha y motivo | C.9 |
| Cadena de custodia | Cada traspaso: de quién a quién, cuándo y con qué comprobante. Desde T3.5: cada eslabón numerado, del registro a la custodia actual y en el orden en que ocurrió, con su fecha y hora, quién lo registró, «Desde» y «Hacia» (el proveedor, una unidad, o una unidad y la persona que tiene la tarjeta a su cargo), sus detalles y su comprobante: el folio, el enlace al traspaso o a la asignación y «Descargar PDF» con su código de verificación, según el permiso. Arriba dice si la cadena tiene vacíos (RN-34) y cuáles. Pagina en el servidor. Los supuestos están en `docs/05-reglas-de-negocio.md` (T3.5) | D.6, A.2 |
| Gastos | Todos los gastos de la tarjeta con su estado y su rendición. Desde T4.5 (`/tarjetas/[id]/gastos`, con `rendiciones.ver`): los gastos de todas las rendiciones de la tarjeta que el usuario ve, también los quitados o anulados con su rendición, con su motivo; fecha de utilización, descripción, categoría, documento, monto, estado y la rendición (su folio, con el enlace a su detalle, y su estado); búsqueda por descripción, número de documento o folio, filtro por estado del gasto, orden por fecha de utilización (la más reciente primero) y por monto, paginación y la fila «Total», que no suma los gastos anulados | E.7 |
| Saldos | Reintegros, devoluciones y reemisión, con el desglose del cálculo | F.1 a F.5 |
| Documentos | Expediente de la tarjeta. Desde T8.1 (`/tarjetas/[id]/documentos`, con `documentos.ver`): los documentos cargados en la tarjeta, los de sus asignaciones y traspasos, los respaldos de sus rendiciones y el archivo original de su lote, cada uno con el alcance de su registro, con «Vista previa», «Descargar», orden y paginación, y el enlace al repositorio filtrado por la tarjeta | I.7, O.15 |
| Historial | Eventos de la bitácora de esta tarjeta | B.4 |

## 4. Asignación y entrega

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/asignaciones` | Listado | Asignaciones con folio, centro de responsabilidad, responsable, cantidad de tarjetas, monto, estado y fecha de entrega. Filtros por estado, unidad y fechas. Desde T3.2: folio, fecha de asignación, centro de responsabilidad, responsable, cantidad de tarjetas, monto asignado total y estado; búsqueda por folio; filtros por estado, unidad (de origen o de destino) y fechas; orden por fecha y por cantidad de tarjetas; «Nueva asignación». Desde T3.3, la columna «Fecha de entrega» y el filtro «Responsable», con «A mi cargo». Las pestañas «Asignaciones» y «Traspasos de custodia» unen esta pantalla con la de traspasos | D.1, D.3 |
| `/asignaciones/nueva` | Nueva asignación | Paso 1: elegir tarjetas disponibles (búsqueda y selección múltiple). Paso 2: centro de responsabilidad, responsable, beneficiario por tarjeta (opcional), finalidad y detalle. Paso 3: confirmar. Desde T3.2, el paso va en la URL (`paso`). Paso 1: la unidad de origen y sus tarjetas Disponibles sin vencer, con búsqueda por identificador, filtro por lote, paginación y «Seleccionar las de esta página». Paso 2: centro de responsabilidad, responsable, finalidad, detalle y el código del beneficiario de cada tarjeta, opcional. Paso 3: el resumen y «Confirmar asignación», que lleva al detalle. Lo elegido se conserva al cambiar de página o de paso, y se descarta al salir de la pantalla o al recargarla | D.1, D.2, D.4 |
| `/asignaciones/[id]` | Detalle | Datos, tarjetas incluidas y estado. Acciones: «Registrar entrega», «Confirmar recepción», «Comprobante de asignación», «Acta de entrega», «Anular asignación». Desde T3.2: folio, estado, fecha y hora, centro de responsabilidad, unidades de origen y de destino, responsable, finalidad y detalle, registrado por, la anulación si la hubo, y las tarjetas con su beneficiario y su monto asignado, con el total; «Imprimir» y «Anular asignación», con motivo. Pestaña «Historial» (`/asignaciones/[id]/historial`). Desde T3.3: «Registrar entrega» en una asignación Emitida, con la fecha de entrega, quién entrega y quién recibe, que es el responsable; «Confirmar recepción», en una Entregada, solo para quien recibió; y las secciones «Entrega» (fecha de entrega, quién entregó, quién recibió y plazo de rendición) y «Recepción» (fecha y hora de la confirmación, o pendiente). Las acciones obran sobre las tarjetas vigentes: sin ellas no se ofrecen, y las secciones dicen que no corresponden; con una tarjeta Bloqueada o Vencida, «Entrega» dice qué impide entregarla, con el mensaje del servidor, en vez de ofrecer «Registrar entrega» (revisión de T3.3). Desde T3.4: sección «Documentos» con «Comprobante de asignación» y, desde la entrega, «Acta de entrega», cada uno con su fecha de emisión y su código de verificación, para quien tiene `documentos.descargar` sobre la asignación; mientras la plataforma lo genera, dice que está pendiente. Desde T8.1, la pestaña «Documentos» (`/asignaciones/[id]/documentos`, con `documentos.ver`): los documentos de la asignación, con «Vista previa» y «Descargar» | D.3, D.5 |
| `/asignaciones/traspasos` | Traspasos de custodia | Listado de traspasos entre unidades. Desde T3.1: folio, fecha, unidad de origen y de destino, quién entrega, quién recibe, cantidad de tarjetas y estado; búsqueda por folio, filtros por unidad (de origen o de destino) y fechas, orden por fecha y por cantidad de tarjetas, y «Nuevo traspaso» | D.6 |
| `/asignaciones/traspasos/nuevo` | Nuevo traspaso | Tarjetas, unidad de destino, quién entrega y quién recibe. Desde T3.1: primero la unidad de origen; después sus tarjetas Disponibles, con búsqueda por identificador, filtro por lote, paginación y selección múltiple («Seleccionar las de esta página»), que se conserva al cambiar de página; luego la unidad de destino, quién entrega, quién recibe y una observación opcional. «Registrar traspaso» lleva al comprobante | D.6 |
| `/asignaciones/traspasos/[id]` | Comprobante de traspaso | Folio, fecha y hora, estado, unidades de origen y de destino, quién entrega, quién recibe, observación, registrado por y las tarjetas con su monto asignado y el total; «Imprimir». Pestaña «Historial» (`/asignaciones/traspasos/[id]/historial`). Desde T3.4, la sección «Documentos» con «Comprobante de traspaso de custodia» en PDF, como en la asignación | D.6 |

El responsable ve en `/asignaciones` las tarjetas que le asignaron y puede confirmar su recepción. Desde T3.2, `/asignaciones` es el listado de asignaciones, y el responsable ve en él las de su unidad. Desde T3.3, el filtro «Responsable: A mi cargo» deja solo las suyas, y en el detalle de cada una confirma la recepción.

## 5. Rendición de gastos

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/rendiciones` | Listado | Folio, tarjeta, responsable, unidad, estado, total declarado, fecha de envío y nivel actual. Filtros por estado, incluidos «Aceptada», «Observada» y «Rechazada». Desde T4.2: folio, tarjeta, responsable, unidad, estado, total declarado (los gastos no anulados) y «Creada el», hasta que el envío (T4.4) y los flujos (fase 5) traigan la fecha de envío y el nivel actual; búsqueda por folio o tarjeta, filtros por estado y «Responsable: A mi cargo», orden por fecha de creación y «Nueva rendición» para quien tiene `rendiciones.crear`. Desde T4.4, «Fecha de envío» y «Nivel actual» (el número y el nombre del nivel) reemplazan a «Creada el», y se ordena también por fecha de envío. Desde T4.5, el filtro «Estado» ofrece los seis estados, en el orden del ciclo, y el listado y el detalle muestran «Aceptada», «Observada» y «Rechazada» con su etiqueta y su color; las decisiones que llevan a esos estados llegan con T5.2 y T5.3 | E.9 |
| `/rendiciones/nueva` | Nueva rendición | Elige una tarjeta entregada a su cargo. Crea el borrador. Desde T4.2: las tarjetas entregadas a cargo del usuario, Asignadas, Bloqueadas o Vencidas, con monto asignado, estado, fecha de entrega y plazo de rendición, búsqueda por identificador y orden por plazo; «Crear rendición» crea el borrador y abre su detalle, y una tarjeta con una rendición abierta la enlaza en su lugar (RN-47) | E.1 |
| `/rendiciones/[id]` | Detalle de la rendición | Resumen fijo: monto de la tarjeta, total de gastos, saldo disponible. Lista de gastos. Acciones en borrador: «Agregar gasto», «Enviar a revisión», «Anular». Desde T4.2: folio y estado; el monto de la tarjeta y el total de los gastos con su cantidad (el saldo disponible y «Enviar a revisión» llegan con T4.4); la tarjeta, la asignación, el responsable, la unidad y la fecha de creación; la anulación, si la hubo; y la lista de gastos con fecha de utilización, descripción, categoría, documento, monto y estado, con la fila «Total». En borrador, quien rinde tiene «Agregar gasto» y, en cada gasto registrado, «Editar» y «Quitar» con motivo; quien tiene `rendiciones.anular`, «Anular» con motivo. Un gasto quitado sigue en la lista, «Anulado» y con su motivo, y no suma. Pestañas «Gastos» e «Historial» (`/rendiciones/[id]/historial`), con los eventos de la rendición y de sus gastos. Desde T4.3, la descripción de cada gasto enlaza a su página, con la cantidad de respaldos debajo para quien tiene `documentos.ver`, cada gasto ofrece «Respaldos», y la pestaña «Documentos» va entre «Gastos» e «Historial». Desde T4.4, el resumen fijo muestra el monto de la tarjeta, los gastos de otras rendiciones de la tarjeta si los hay, el total de gastos de la rendición y el saldo disponible (RN-38); en borrador, quien rinde con `rendiciones.enviar` tiene «Enviar a revisión», o el motivo que lo impide (RN-43). Enviada, la rendición muestra su tipo, la fecha de envío, el flujo, el nivel actual, el total declarado y, si es final, el saldo no utilizado declarado, y la sección «Documentos» con el comprobante de rendición enviada para quien tiene `documentos.descargar` | E.1 a E.9 |
| `/rendiciones/[id]/gastos/[gastoId]` | Respaldos del gasto | Desde T4.3: los datos del gasto (fecha de utilización, descripción, categoría, documento, monto y estado); «Adjuntar respaldos» para quien rinde, mientras la rendición está en borrador y el gasto registrado; y la lista «Respaldos», con tipo de documento, origen, quién y cuándo lo cargó, «Vista previa» y «Descargar». Es la dirección del código QR de «Continuar en el teléfono», y «Agregar gasto» lleva a ella después de guardar | E.4, E.5, E.6, O.5 |
| `/rendiciones/[id]/documentos` | Documentos de la rendición | Desde T4.3: el expediente de la rendición, con sus respaldos generales y los de sus gastos («Respaldo de»: el gasto, con su enlace, o «La rendición»), búsqueda por nombre del archivo, orden por nombre o fecha de carga y paginación. Quien rinde adjunta ahí los respaldos generales. Exige `documentos.ver`. Desde T8.1, cada respaldo tiene la vista previa común del repositorio, con «Descargar» para quien puede descargarlo, y «Buscar en el repositorio» lleva a `/documentos` filtrado por el folio de la rendición | E.4, E.6, I.7 |

Formulario de gasto (panel lateral o pantalla completa en el teléfono). Desde T4.2 es un diálogo, «Agregar gasto» y «Editar», con la fecha de utilización (y el período que admite), la descripción, la categoría, el monto, el tipo de documento y su número; los errores del servidor aparecen junto a su campo. Desde T4.4, el diálogo muestra el saldo disponible que admite el gasto (al editar, con su monto anterior) y cuánto quedaría, y avisa en línea si el monto lo supera (E.8, RN-37, RN-38). Desde T4.3, al guardar un gasto nuevo se abre su página, donde se adjuntan sus respaldos («Documentos de respaldo»):

| Elemento | Detalle | Requisitos |
|---|---|---|
| Fecha de utilización | Selector de fecha | E.3 |
| Descripción | Texto obligatorio | E.2 |
| Categoría | Catálogo | |
| Monto | Con validación de saldo en línea | E.1, E.8 |
| Tipo y número de documento | Boleta, factura, comprobante u otro | E.5 |
| Documentos de respaldo | «Adjuntar archivo», «Tomar foto» y «Continuar en el teléfono». Varios archivos. Desde T4.3, en la página del gasto: «Tomar foto» en una pantalla táctil, con la cámara trasera, y «Continuar en el teléfono» en un computador, con el código QR del gasto. Cada archivo se revisa antes de guardarlo, con su tipo de documento, «Girar», «Repetir» y «Descartar», y se guardan con «Guardar respaldo» | E.4, E.6, O.5 |
| Datos leídos | Propuesta del OCR, con «Usar» y «Descartar» | O.8 |
| Advertencias | Posible duplicado o diferencia de monto | O.15 |

Pestañas del detalle:

| Pestaña | Contenido | Requisitos |
|---|---|---|
| Gastos | Lista con estado por gasto, observaciones y respuestas | E.1, G.3 |
| Documentos | Expediente de la rendición. Desde T4.3, `/rendiciones/[id]/documentos`, con los respaldos de la rendición y de sus gastos | I.7, E.6 |
| Historial de revisión | Línea de tiempo de envíos, observaciones, devoluciones y aprobaciones | G.8 |
| Evidencia de aprobación | Quién aprobó cada nivel, cuándo, con qué huella; acta en PDF y estado de firma | G.7, O.3 |
| Historial | Eventos de la bitácora | B.4 |

Diálogo «Enviar a revisión» (T4.4; RN-43 a RN-46): la cantidad de gastos y el total declarado, el tipo «Parcial» o «Final» (solo «Final» si el parámetro `rendicion.permite_parcial` está apagado) y, en la final, el saldo no utilizado que se declara y la casilla «Declaro que no habrá más gastos con esta tarjeta». Al enviar, la rendición queda «En revisión» y el aviso dice el folio y el nivel en que quedó.

En una rendición observada, el responsable ve cada observación junto al gasto, puede corregir, responder y pulsar «Reenviar a revisión».

## 6. Revisión y aprobación

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/revision` | Bandeja de revisión | Rendiciones que esperan al usuario según su rol, nivel y alcance. Columnas: folio, unidad, responsable, monto, nivel, días en espera | G.2 |
| `/revision/[id]` | Revisar rendición | A la izquierda, la lista de gastos; a la derecha, el respaldo del gasto elegido en vista previa. Por gasto: «Aceptar», «Observar» y «Rechazar». Para la rendición: «Aprobar», «Devolver para corrección» y «Rechazar rendición» | G.2 a G.6 |

La pantalla de revisión muestra además las advertencias (diferencia de monto, posible duplicado), las decisiones de niveles anteriores y el historial. Tras aprobar el último nivel aparece «Firmar con FirmaGob» si el nivel lo exige o el usuario tiene el permiso (O.3).

## 7. Saldos y reintegros

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/saldos` | Saldos | Totales del alcance del usuario y cuatro pestañas | F.1, F.2 |
| `/saldos/movimientos/nuevo` | Registrar movimiento | Tipo (reintegro o devolución de fondos), tarjeta, monto, fecha, motivo, medio, comprobante y respaldo | F.3, F.4 |
| `/saldos/movimientos/[id]` | Detalle del movimiento | Datos, comprobante y opción de anular con motivo | F.3, F.4 |

Pestañas de `/saldos`:

| Pestaña | Contenido | Requisitos |
|---|---|---|
| Saldos no utilizados | Tarjetas con saldo no utilizado, calculado por el sistema | F.1 |
| Pendientes de rendición | Tarjetas con monto por rendir y días desde la entrega | F.2 |
| Saldos por recuperar | Saldo por reintegrar y saldo pendiente de devolución por tarjeta. Acciones «Registrar reintegro» y «Registrar devolución de fondos» | F.3, F.4, F.7 |
| Movimientos | Reintegros, devoluciones y reemisiones registrados | F.3 a F.5 |

La reemisión se registra desde la ficha de la tarjeta, con la acción «Registrar reemisión» (F.5).

## 8. Alertas y notificaciones

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/alertas` | Centro de alertas | Alertas activas agrupadas por tipo, con contador. Filtros por tipo, unidad y antigüedad. Cada alerta enlaza a su registro. Pestaña «Resueltas». Desde T7.2: las de las unidades del alcance de `alertas.ver` (RN-96); cada contador enlaza a la lista filtrada por su tipo; búsqueda por título; columnas «Alerta» (título y detalle, con el enlace a su registro), «Severidad», «Tipo», «Unidad», «Responsable», «Generada» y «Último aviso», que en `/alertas/resueltas` es «Resuelta»; orden por fecha de generación o por severidad | F.6, F.7, I.1 a I.4 |
| `/notificaciones` | Mis notificaciones | Lista personal, con leídas y no leídas. Desde T7.2: búsqueda por título, filtro por estado, «Marcar como leída» en cada una y «Marcar todas como leídas»; abrir una la marca como leída y lleva a su registro | I.1 |
| Campana | Barra superior | Contador y últimas notificaciones. Desde T7.2, a quien tiene `alertas.ver`: el contador de las no leídas, las seis últimas, «Marcar todas como leídas» y «Ver todas las notificaciones». Se actualiza al navegar y al abrirla | I.1 |
| `/administracion/alertas` | Reglas de alerta | Activar o desactivar cada tipo, umbrales en días, recordatorios, canales y roles destinatarios. Desde T7.2, con `alertas.configurar` nacional: la lista muestra el estado, la severidad, el umbral, los canales y los destinatarios de cada regla, y cada cuántos días se recuerdan las alertas activas. La ficha `/administracion/alertas/[id]` edita si está activa, sus canales, si avisa al responsable y sus roles destinatarios, con «Historial». El umbral y el recordatorio son parámetros: los cambia ahí mismo quien tiene `admin.parametros` | L.4, J.12 |

## 9. Documentos

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/documentos` | Repositorio | Todos los documentos del alcance del usuario. Filtros por período, tipo, unidad, tarjeta y rendición. Desde T8.1: la versión vigente de cada documento, con su nombre, tipo, el registro al que pertenece (tarjeta, asignación, traspaso de custodia, rendición, gasto o lote de carga, con su enlace según el permiso), unidad, fecha de carga, tamaño, huella SHA-256 y estado; búsqueda por nombre del archivo o código de verificación; filtros por período, tipo, unidad, tarjeta (su identificador) y rendición (su folio, con los respaldos de la rendición y de sus gastos); orden por fecha, nombre y tamaño; «Vista previa», que muestra la imagen o el PDF en la página y ofrece abrirlo en otra pestaña (el archivo de una carga masiva solo se descarga), y «Descargar», con `documentos.descargar`; y «Verificar documento» | I.5, I.6, I.7 |
| `/documentos/busqueda` | Búsqueda avanzada | Texto libre, filtros combinables, resultados con fragmento resaltado y búsquedas guardadas | O.16 |
| `/documentos/[id]` | Ficha de documento | Vista previa, metadatos, registro al que pertenece, versiones, huella, «Verificar integridad», consultas y descargas | I.7, I.8, O.15 |
| `/documentos/expediente/[tipo]/[id]` | Expediente | Todos los documentos de una rendición o de una tarjeta, con «Descargar expediente» | O.15 |
| `/documentos/verificar` | Verificar documento | Ingresa un código de verificación y confirma si el documento es auténtico. Desde T3.4: con `documentos.ver`; el QR del PDF la abre con el código y la verificación corre sola. Muestra si el documento es auténtico, sus datos (título, folio, emisión, emisor, código y huellas) y su contenido, el registro con su estado actual y el enlace a él, «Descargar» con `documentos.descargar`, y «Comprobar un archivo», que calcula en el navegador, sin subirlo, la huella de un PDF y la compara con la del documento | O.4 |

## 10. Reportes

| Ruta | Pantalla | Requisitos |
|---|---|---|
| `/reportes` | Índice de reportes, con una tarjeta por reporte y los reportes personalizados | H.1 a H.11 |
| `/reportes/tarjetas-adquiridas` | Reporte de tarjetas adquiridas | H.1 |
| `/reportes/tarjetas-disponibles` | Reporte de tarjetas disponibles | H.2 |
| `/reportes/tarjetas-asignadas` | Reporte de tarjetas asignadas | H.3 |
| `/reportes/tarjetas-rendidas` | Reporte de tarjetas rendidas | H.4 |
| `/reportes/tarjetas-pendientes-de-rendicion` | Reporte de tarjetas pendientes de rendición | H.5 |
| `/reportes/saldos-no-utilizados` | Reporte de saldos no utilizados | H.6 |
| `/reportes/observaciones` | Reporte de observaciones | H.7 |
| `/reportes/por-periodo` | Reporte por período | H.8 |
| `/reportes/por-region` | Reporte por región | H.9 |
| `/reportes/por-residencia-o-programa` | Reporte por residencia familiar o programa de familias de acogida | H.10 |
| `/reportes/presupuestario-contable` | Reporte presupuestario contable | H.11 |
| `/reportes/personalizados` | Mis reportes personalizados y los compartidos | O.13 |
| `/reportes/personalizados/nuevo` | Constructor de reportes | O.13 |

Todas las pantallas de reporte tienen la misma estructura:

1. Título con el nombre exacto de las bases.
2. Panel de parámetros: período, región y unidad siempre; el resto según el reporte (O.12).
3. Tabla de resultados con totales.
4. Botones «Exportar a Excel» y «Exportar a PDF» (H.12, H.13).
5. «Guardar parámetros».

El motor de reportes (T9.1) arma esa estructura a partir de la definición de cada reporte, en `src/server/reportes/`: su nombre, la fecha a la que se aplica el período, sus filtros propios, sus columnas con sus totales y su consulta. Agregar un reporte es escribir su definición y sumarla a `src/server/reportes/catalogo.ts`; la dirección `/reportes/<clave>`, la pantalla, los parámetros, el alcance y los totales los pone el motor. Supuestos de los parámetros comunes, porque las bases no los precisan:

- «Desde» y «Hasta» son días de Chile y se aplican a la fecha de referencia del reporte (`docs/05`, sección 10), con los dos días incluidos. Si «Desde» es posterior a «Hasta», el reporte no se calcula y la pantalla pide corregir el período.
- «Región» ofrece las regiones de las unidades del alcance de `reportes.ver`, y «Unidad», esas unidades, también las desactivadas, que pueden tener historia. La unidad elegida incluye las que dependen de ella: una dirección regional suma sus residencias y programas. Una unidad fuera del alcance no devuelve nada.
- Los reportes no tienen búsqueda libre: la reemplaza el panel de parámetros. Se ordenan por columna y se paginan en el servidor, como los listados, y la fila «Total», al pie de la tabla, suma todas las páginas (RN-126).
- «Guardar parámetros» llega con los reportes paramétricos (O.12, T12.4).

«Reportes», en el menú principal, lleva al índice, con una entrada por reporte, su nombre exacto y lo que muestra (RN-124). Los reportes de tarjetas (T9.2) cuentan cada tarjeta una sola vez, en su unidad de referencia. Supuestos de cada uno, porque las bases no los precisan:

- «Reporte de tarjetas adquiridas» (H.1): una fila por proveedor y por orden de compra u otro origen, con la cantidad y el monto adquirido de las tarjetas registradas, en cualquier estado, que custodian las unidades elegidas. Filtros propios: «Proveedor» y «Tipo de origen». Con alcance nacional, cada fila da la misma cifra que el listado `/tarjetas` con ese proveedor, ese número de origen y esas fechas de adquisición (RN-129). Con un alcance menor, el listado suma además las tarjetas que la unidad custodió antes (`docs/03`, alcance de «Tarjeta»), y el reporte las cuenta en la unidad que hoy las custodia.
- «Reporte de tarjetas disponibles» (H.2): una fila por unidad que custodia, con la cantidad, el monto disponible y el vencimiento más cercano de las tarjetas que hoy están Disponibles. Una tarjeta Disponible no tiene gastos ni reintegros: su monto disponible es su monto asignado. `docs/05` no le da fecha de referencia («Sin período»), pero todo reporte tiene período (RN-125): se aplica a la fecha de adquisición. La unidad lleva al listado de tarjetas con el estado Disponible, esa unidad y ese período, que muestra las mismas tarjetas.
- «Reporte de tarjetas asignadas» (H.3): una fila por tarjeta de una asignación vigente, en la unidad de destino, con el folio, la fecha de asignación, el responsable, el centro de responsabilidad, el estado de la asignación, la fecha de entrega y el monto asignado. No cuenta las asignaciones anuladas ni las tarjetas que salieron de la suya al anularse (RN-06). Filtros propios: «Estado de la asignación» (Emitida, Entregada o Recibida) y «Centro de responsabilidad», con los centros del alcance. El identificador lleva a la ficha de la tarjeta, y el folio, al detalle de la asignación.
- Los reportes de H.4 a H.11 se suman al índice cuando existan las rendiciones, los gastos y los saldos (fases 4 a 6).

«Exportar a Excel» y «Exportar a PDF» (T9.3; H.12, H.13) aparecen en cada reporte a quien tiene `reportes.exportar`, y descargan el reporte con los parámetros de la pantalla. Un reporte nuevo se exporta sin código propio. Supuestos, porque las bases no los precisan:

- El archivo trae todas las filas, de todas las páginas, en el orden de la pantalla, con sus mismas columnas y la fila «Total» (RN-126). Entran solo las unidades del alcance de `reportes.ver` y de `reportes.exportar` a la vez (`docs/03`, «Regla central»): con un alcance menor para exportar, el archivo trae menos filas que la pantalla.
- Arriba van el título, los parámetros en palabras (el período con su fecha de referencia, la región, la unidad y los filtros propios, con las etiquetas del panel), la fecha y hora de emisión, el usuario (RN-127) y la cantidad de filas.
- El Excel llega hasta 30.000 filas, como las demás exportaciones, con los montos y las fechas como números y fechas de la planilla. El PDF llega hasta 5.000 filas, en carta apaisada: repite el encabezado de la tabla en cada página, numera las páginas, lleva la institución arriba y, en la DEMO, la marca de datos ficticios. No lleva código de verificación, porque es un listado y no un documento emitido (O.4).
- En el PDF, cada columna mide lo que su contenido. Si no caben, un texto con espacios se parte entre palabras, y una palabra de más de 24 caracteres, como un identificador largo, donde haga falta. Un identificador, un folio, una fecha o un monto más cortos no se parten.
- Con más filas que el máximo, sin filas o con el período invertido, el botón queda deshabilitado y la pantalla dice por qué y qué hacer. Si los dos botones comparten el motivo, lo dice una sola vez.
- Cada exportación deja en la bitácora el evento «Exportar» del módulo «Reportes», con el formato, la cantidad de filas y los parámetros, y cuenta para el límite de 30 exportaciones por hora (`docs/08`, sección 9).
- El archivo se llama `reporte-<clave>-AAAA-MM-DD-HHMM.xlsx` o `.pdf`, con la fecha y hora de Chile.

## 11. Auditoría

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/auditoria/bitacora` | Bitácora de auditoría | Fecha, usuario, módulo, acción, registro y resultado. Filtros por usuario, módulo, acción, registro, fechas y resultado. Al abrir un evento se ven los valores anterior y nuevo. Exportación. Arriba, el resultado de la última verificación de la cadena de huellas | B.4, J.13 |
| `/auditoria/bitacora/[id]` | Detalle del evento | Fecha, usuario, rol, módulo, acción, registro (con enlace a su ficha), descripción, resultado, IP, navegador y huellas. Tabla con cada campo que cambió, su valor anterior y su valor nuevo | B.4 |
| `/auditoria/accesos` | Registro de accesos | Ingresos, intentos fallidos, cierres, bloqueos y recuperaciones, con IP. Filtros por usuario, evento y fechas. Exportación | B.3 |

Ninguna de las pantallas tiene botones para editar o borrar. Una navegación arriba lleva de la bitácora al registro de accesos, según los permisos del usuario. «Exportar a Excel» aparece con `auditoria.exportar` y descarga lo que muestran los filtros, hasta 30.000 filas (supuesto: con más, el botón pide acotar los filtros). Las fechas de los filtros son días en hora de Chile, y «hasta» incluye el día completo.

## 12. Soporte

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/soporte` | Mis tickets | Tickets con folio, título, nivel, estado, responsable y vencimientos. Casilla de correo de soporte y horario de atención visibles. Desde T10.1: los tickets que registró el usuario, con folio, título, nivel, estado, responsable («Sin asignar» si no tiene) y fecha de registro; búsqueda por folio o título, filtros por estado y nivel, orden por fecha de registro, nivel y estado, y «Registrar incidencia». La sección «Mesa de ayuda» muestra el correo de soporte y el horario de atención, de los parámetros. Las pestañas «Mis tickets» y, para soporte, «Gestión de tickets» unen las dos pantallas. Desde T10.2, la columna «Plazo»: el indicador del plazo que corre («En plazo», «Vencido», «Cumplido» o «No cumplido») con su vencimiento, el de respuesta mientras soporte no responde y después el de solución | K.2, K.3, K.5, K.8, K.10 a K.13 |
| `/soporte/nuevo` | Registrar incidencia | Título, descripción, nivel propuesto con la definición de cada nivel a la vista, categoría y adjuntos. Desde T10.1: título, descripción, «Nivel del incidente» con la definición de cada nivel junto a su opción, y la categoría, entre las activas; «Registrar incidencia» lleva al detalle. Desde K.4, «Adjuntos» (opcional): imágenes o PDF, varios a la vez, revisados en el navegador al elegirlos (tipo y tamaño) y quitables antes de enviar; se adjuntan apenas se registra el ticket, y si uno falla la pantalla lo dice y el detalle permite adjuntarlo de nuevo | K.4, K.9 |
| `/soporte/[id]` | Detalle del ticket | Estado, nivel, responsable, vencimiento de respuesta y de solución con indicador de cumplimiento, historial de atención y cierre, y comentarios. Desde T10.1: folio, título, estado y nivel arriba; categoría, quién lo registró (con su cargo y su correo), unidad, responsable, fechas de registro, de primera respuesta, de solución y de cierre, y la descripción. «Historial de atención y cierre» muestra cada evento con su autor, su fecha y hora, lo que cambió y su texto. Quien registró el ticket ve «Agregar comentario» y, si está Resuelto, «Reabrir»; soporte con `soporte.gestionar` ve «Responder», «Asignar responsable», «Reclasificar», «Resolver» y, si está Resuelto, «Cerrar» (`docs/05`, sección 9). Pestaña «Historial» (`/soporte/[id]/historial`), con los eventos del ticket en la bitácora. Desde T10.2, la sección «Niveles de servicio»: para la respuesta y para la solución, el plazo máximo de su nivel, su vencimiento y su indicador, con el horario hábil en que cuentan. Un ticket registrado antes de T10.2 dice que no tiene vencimientos. Desde K.4, la sección «Adjuntos»: cada archivo con su formato, su tamaño, quién lo adjuntó y cuándo, con «Vista previa» (imagen o PDF en un diálogo) y «Descargar», y «Adjuntar archivos» para quien registró el ticket y para soporte, mientras el ticket no está cerrado; la pestaña «Historial» suma los eventos de los adjuntos | K.4 a K.8, K.10 a K.13 |
| `/soporte/gestion` | Gestión de tickets | Para soporte: todos los tickets, con asignar, responder, reclasificar, resolver y cerrar. Desde T10.1: los tickets de las unidades del alcance de `soporte.ver_todos`, con folio, título, nivel, estado, categoría, quién lo registró con su unidad, responsable y fecha de registro; búsqueda por folio o título, filtros por estado, nivel, categoría y responsable («A mi cargo» o «Sin asignar»), y orden por fecha de registro, nivel y estado. Cada ticket se atiende en su detalle. Desde T10.2, la columna «Plazo», como en «Mis tickets», y el filtro «Plazo»: «Vencidos» o «En plazo», entre los tickets sin resolver | K.3 a K.7, K.10 a K.13 |
| `/soporte/disponibilidad` | Disponibilidad del servicio | Porcentaje del mes en curso, informes mensuales para descargar y mantenciones programadas. Desde T10.3, pestaña de «Soporte» para todo usuario con `soporte.crear_ticket`: «Mes en curso», con la disponibilidad hasta ese momento, la meta de 99 %, los minutos medidos, de mantención y sin respuesta, y la última respuesta al monitor; «Mantenciones programadas», con las programadas y en curso, y «Informes mensuales», paginados y con filtros por año y por resultado («Cumple la meta», «No cumple la meta» y «Sin medición»), con el mes, la disponibilidad, si cumple la meta, los minutos sin respuesta y de mantención, la fecha de generación y «Descargar PDF». Con `soporte.publicar_avisos` nacional, «Generar informe» de un mes terminado que no lo tenga | K.14, K.15 |
| `/administracion/avisos` | Avisos de mantención | Publicar un aviso con inicio, fin y mensaje. Valida las 48 horas de anticipación. Desde T10.3, con `soporte.publicar_avisos` nacional: los avisos con título, ventana, estado, «Fuera de plazo», «En horario laboral» y autorización; búsqueda por título, filtro por estado, orden por inicio y publicación, y «Publicar aviso» | K.16, K.17 |
| `/administracion/avisos/nuevo` | Publicar aviso | Desde T10.3: título, mensaje, inicio y fin en hora de Chile, autorización opcional y justificación, que exige la plataforma si faltan menos de 48 horas o si la ventana toca el horario laboral. Mientras se escribe, avisa que quedará «Fuera de plazo» | K.16, K.17 |
| `/administracion/avisos/[id]` | Ficha del aviso | Desde T10.3: estado, ventana, mensaje, marcas, justificación, publicación y autorización. «Registrar autorización» y «Cancelar aviso» mientras está programada, y «Finalizar mantención» mientras está en curso. Pestaña «Historial» | K.16, K.17 |

## 13. Administración

| Ruta | Pantalla | Contenido y acciones | Requisitos |
|---|---|---|---|
| `/administracion/usuarios` | Usuarios | Listado con estado, roles y último acceso. Crear, editar, bloquear, desbloquear, desactivar, restablecer contraseña, cerrar sesiones, restablecer segundo factor y carga masiva | B.1, B.8, J.9 |
| `/administracion/usuarios/nuevo` | Nuevo usuario | Nombre, correo, cargo, unidad principal y contraseña temporal, que el usuario debe cambiar en su primer ingreso | B.1, J.9 |
| `/administracion/usuarios/carga-masiva` | Carga masiva de usuarios | Subir un archivo Excel o CSV con nombre, correo, cargo, código de unidad y rol opcional, revisar la vista previa con el resultado de cada fila y confirmar. Se guardan todos los usuarios o ninguno | J.9, L.5 |
| `/administracion/usuarios/[id]` | Ficha de usuario | Datos y estado; editar, bloquear, desbloquear, desactivar, reactivar, forzar el cambio de contraseña y enviar el enlace para restablecerla; roles vigentes con «Asignar rol» y «Quitar rol»; sesiones abiertas con «Cerrar sesiones» | B.1, B.3, B.7, B.8 |
| `/administracion/roles` | Perfiles y roles | Lista de roles. Al abrir uno, matriz de permisos por módulo con casillas | B.1, B.2, L.2 |
| `/administracion/roles/nuevo` | Nuevo rol | Nombre, descripción y matriz de permisos por módulo con casillas | B.2, L.2 |
| `/administracion/roles/[id]` | Ficha de rol | Edición del nombre, la descripción y la matriz de permisos; desactivar y reactivar un rol creado por el administrador; usuarios con el rol vigente, con «Asignar rol» (correo del usuario y unidad de alcance) y «Quitar rol» | B.1, B.2, L.2 |
| `/administracion` | Administración | Entrada a las secciones de administración que permite el perfil del usuario | J.9 |
| `/administracion/unidades` | Unidades organizacionales | Árbol de unidades. Crear, editar, desactivar y carga masiva | J.9, L.5 |
| `/administracion/unidades/nueva` | Nueva unidad | Tipo, código, nombre, unidad superior y, en una dirección regional, la región | J.9 |
| `/administracion/unidades/carga-masiva` | Carga masiva de unidades | Subir un archivo Excel o CSV, revisar la vista previa con el resultado de cada fila y confirmar. Se guardan todas las unidades o ninguna | J.9, L.5 |
| `/administracion/unidades/[id]` | Ficha de unidad | Datos de la unidad, edición del código y el nombre, desactivar y reactivar | J.9 |
| `/administracion/centros-responsabilidad` | Centros de responsabilidad | Catálogo ligado a unidades | D.1 |
| `/administracion/centros-responsabilidad/nuevo` | Nuevo centro de responsabilidad | Código, nombre y unidad activa | D.1 |
| `/administracion/centros-responsabilidad/[id]` | Ficha de centro de responsabilidad | Datos del centro, edición del código y el nombre, desactivar y reactivar | D.1 |
| `/administracion/catalogos` | Catálogos | Proveedores, orígenes de adquisición, imputaciones, cuentas contables, finalidades, categorías, motivos y tipos documentales. Desde T1.7, la lista de catálogos con su descripción y sus valores activos; T2.1 suma, en «Catálogos de adquisición», proveedores, orígenes, imputaciones y cuentas contables | L.4, C.4, C.6 |
| `/administracion/catalogos/proveedores` | Proveedores | RUT, razón social, nombre de fantasía y estado, con búsqueda y filtro por estado; «Nuevo proveedor» | C.4 |
| `/administracion/catalogos/origenes` | Orígenes de adquisición | Tipo (orden de compra, convenio o proyecto), número, proveedor, fecha, monto total y estado, con búsqueda y filtros por tipo y estado; «Nuevo origen» | C.3 |
| `/administracion/catalogos/imputaciones` | Imputaciones presupuestarias | Código, subtítulo, ítem, asignación, denominación y estado, con búsqueda y filtro por estado; «Nueva imputación» | C.6 |
| `/administracion/catalogos/cuentas-contables` | Cuentas contables | Código, nombre y estado, con búsqueda y filtro por estado; «Nueva cuenta contable» | C.6 |
| `/administracion/catalogos/<catálogo>/nuevo` y `/administracion/catalogos/<catálogo>/[id]` | Nuevo valor y ficha | En cada uno de los cuatro: el formulario con sus datos, y la ficha con la edición, desactivar y reactivar | C.3, C.4, C.6 |
| `/administracion/catalogos/[id]` | Valores de un catálogo | Valores con código, nombre, orden y estado, con búsqueda y filtro por estado; «Agregar valor». En los subestados, también el estado de la tarjeta | L.4, J.12 |
| `/administracion/catalogos/[id]/nuevo` | Nuevo valor | Código, nombre, orden y, en los subestados, el estado de la tarjeta | L.4, J.12 |
| `/administracion/catalogos/valores/[id]` | Ficha de un valor | Datos del valor, edición del nombre y el orden, desactivar y reactivar. Un valor que usa la plataforma no se desactiva | L.4 |
| `/administracion/estados` | Estados | Etiqueta, color y descripción de cada estado; subestados; transiciones habilitadas y si exigen motivo. Desde T1.7, los estados de cada entidad (tarjeta, asignación, rendición, gasto y ticket) con su etiqueta como se ve, los subestados de la tarjeta y el enlace a sus transiciones | L.4, C.8 |
| `/administracion/estados/[id]` | Ficha de un estado | Edición de la etiqueta, el color y la descripción, con la etiqueta como se verá | L.4, C.8 |
| `/administracion/estados/transiciones` | Transiciones de la tarjeta | Las transiciones de `docs/05`, sección 1.2, con su regla, su acción, su permiso y quién indica el motivo. Habilitar o deshabilitar las manuales, en un solo formulario. El motivo no se edita: toda transición lo exige (C.8) | L.4, C.8 |
| `/administracion/parametros` | Parámetros y reglas de negocio | Plazos, límites y reglas, agrupados por módulo, con el valor actual y quién lo cambió | L.1, L.4, J.12 |
| `/administracion/parametros/[id]` | Ficha de un parámetro | Descripción, valor inicial, rango permitido, quién lo cambió y cuándo, y edición del valor | L.1, L.4, J.12 |
| `/administracion/niveles-de-servicio` | Niveles de servicio | Desde T10.2: los cuatro niveles de ticket, de Crítico a Bajo, con cuándo se usa cada uno, su respuesta máxima, su solución máxima y su último cambio, y el horario hábil en que cuentan los plazos, con enlaces a los feriados y a los parámetros del horario. Exige `admin.parametros` nacional | K.8, K.10 a K.13 |
| `/administracion/niveles-de-servicio/[nivel]` | Ficha de un nivel de servicio | Desde T10.2: sus plazos vigentes, los valores de las bases, quién los cambió y cuándo, y la edición de la cantidad y la unidad (horas o días hábiles) de cada plazo. Pestaña «Historial» | K.10 a K.13 |
| `/administracion/feriados` | Feriados | Desde T10.2: los días que no cuentan en los plazos de soporte, con fecha, día de la semana, nombre y estado; búsqueda por nombre, filtros por año y estado, orden por fecha y nombre, y «Agregar feriado». Exige `admin.parametros` nacional | K.8 |
| `/administracion/feriados/nuevo` | Agregar feriado | Desde T10.2: fecha y nombre | K.8 |
| `/administracion/feriados/[id]` | Ficha de un feriado | Desde T10.2: fecha, nombre, estado y si cuenta en los plazos; edición del nombre (la fecha no cambia), «Desactivar» y «Reactivar» con confirmación. Pestaña «Historial» | K.8 |
| `/administracion/flujos` | Flujos de aprobación | Lista de flujos. Al abrir uno, sus condiciones y niveles (rol, alcance, firma). Desde T5.1: de mayor a menor prioridad, con sus condiciones en palabras, sus niveles (rol y alcance), su estado y los avisos de un flujo que nunca se aplica o de un nivel con el rol desactivado; búsqueda por nombre, filtro por estado, orden por prioridad o nombre, y «Nuevo flujo» | G.1, L.3, J.12 |
| `/administracion/flujos/nuevo` | Nuevo flujo de aprobación | Nombre, prioridad, condiciones (tipo de unidad, región y rango de monto, opcionales) y de 2 a 10 niveles, cada uno con su nombre, el rol que lo resuelve, su alcance, su plazo en días hábiles y si exige firma electrónica; «Agregar nivel», «Subir», «Bajar» y «Quitar» | G.1, L.3, J.12 |
| `/administracion/flujos/[id]` | Ficha de un flujo | Estado, prioridad, quién lo creó, condiciones, tabla de niveles (rol, alcance, plazo y firma), avisos, edición con el mismo formulario, «Desactivar» y «Reactivar», y la pestaña «Historial» (`/administracion/flujos/[id]/historial`) | G.1, L.3, J.12 |
| `/administracion/alertas` | Reglas de alerta | Ver el módulo 8 | L.4 |
| `/administracion/avisos` | Avisos de mantención | Ver el módulo 12 | K.16 |
| `/administracion/autenticacion` | Autenticación | Proveedor de inicio de sesión único, política de contraseñas y segundo factor obligatorio por rol | O.1, O.2 |
| `/administracion/firma` | Firma electrónica | Ambiente y modo de FirmaGob, y prueba de conexión | O.3 |
| `/administracion/correos` | Correos enviados | Bandeja de salida con estado, y «Enviar alerta de prueba». Desde T7.3: «Enviar alerta de prueba a mi correo», con el correo de la cuenta propuesto; la bandeja con destinatario, asunto y tipo de correo, estado (con su motivo), fecha e intentos, búsqueda por destinatario o asunto, filtros por estado y tipo, y orden por fecha o destinatario. En la DEMO muestra sus límites. Exige `admin.correos` nacional | O.14 |
| `/administracion/panel` | Panel por defecto | Panel inicial de cada rol | O.9 |

## 14. Ayuda

| Ruta | Pantalla | Contenido | Requisitos |
|---|---|---|---|
| `/ayuda` | Ayuda | Manual de usuario y manual de administrador para descargar, preguntas frecuentes y, en la DEMO, boletas de ejemplo para probar el OCR | L.8, L.9 |

## Pantallas de estado

| Situación | Qué se muestra |
|---|---|
| Sin permiso | «No tiene permiso para esta acción», con enlace a Inicio. Responde 403 en la misma dirección |
| Registro inexistente o fuera de alcance | «No encontramos lo que busca» |
| Error inesperado | Mensaje breve, código de referencia para soporte y botón «Reintentar» |
| Sesión expirada | Redirección a `/ingresar`, con retorno a la pantalla anterior después de entrar |
| Mantención en curso | Página de mantención con la hora estimada de término. Desde T10.3, `/mantencion` toma el fin del aviso en curso; sin aviso, un texto general |
