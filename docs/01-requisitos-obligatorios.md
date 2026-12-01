# Requisitos técnicos mínimos y obligatorios (Anexo 1)

Fuente: Anexo N°1 de las bases de la licitación 1177296-26-LE26. El texto de cada requisito está copiado de las bases sin cambios.

**Regla:** la oferta es inadmisible si falta o no se acredita uno solo de estos 130 requisitos. La comisión los verifica con el Anexo 1, el video y las credenciales DEMO (bases administrativas, numeral 7.6).

## Cómo leer esta matriz

- **Tipo Funcional:** se demuestra operando la plataforma. Debe verse en la demo y en el video.
- **Tipo Servicio:** es un compromiso del proveedor. Se respalda en la propuesta técnica y en los procedimientos de operación.
- **Tipo Mixto:** es un compromiso que además tiene una evidencia visible en la plataforma. Esa evidencia debe existir en la demo.
- **Dónde se ve:** pantalla, ruta o documento donde la comisión encuentra el requisito. En la interfaz, el nombre visible debe coincidir con el texto del requisito.
- **Criterio de aceptación:** lo que debe ser cierto para marcar el requisito como cumplido en `PROGRESO.md`.

## Resumen

| Letra | Sección | Requisitos |
|---|---|---|
| A | Requisitos generales | 3 |
| B | Administración de usuarios y seguridad | 8 |
| C | Administración de tarjetas Gift Card | 9 |
| D | Asignación y entrega | 6 |
| E | Rendición electrónica de gastos | 9 |
| F | Gestión de saldos y reintegros | 7 |
| G | Flujo de revisión y aprobación | 8 |
| H | Reportabilidad y gestión ejecutiva | 13 |
| I | Notificaciones, alertas y gestión documental | 9 |
| J | Crecimiento y escalabilidad | 13 |
| K | Soporte técnico y niveles de servicio (SLA) | 27 |
| L | Implementación y capacitación | 18 |
| | **Total** | **130** |

Por tipo: 70 funcionales, 23 mixtos y 37 de servicio.

## A. Requisitos generales

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| A.1 | La plataforma opera íntegramente en modalidad web | Funcional | Toda la aplicación | Todas las funciones se usan desde un navegador actual, sin instalar programas ni complementos. |
| A.2 | La plataforma proporciona trazabilidad completa del ciclo de vida de las tarjetas Gift Card, desde su adquisición hasta la rendición y cierre definitivo | Funcional | Ficha de tarjeta, pestaña «Trazabilidad» | La ficha muestra en una sola línea de tiempo la adquisición, asignación, entrega, gastos, rendición, revisión, movimientos de saldo y cierre, cada paso con usuario, fecha y hora. |
| A.3 | La plataforma opera bajo modalidad de servicio (SaaS) | Mixto | URL pública de la plataforma; propuesta técnica | La plataforma se entrega alojada y operada por el proveedor; el Servicio solo necesita un navegador y sus credenciales. |

## B. Administración de usuarios y seguridad

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| B.1 | Administración de usuarios mediante perfiles y roles | Funcional | `/administracion/usuarios`, `/administracion/roles` | El administrador crea, edita y desactiva usuarios y les asigna uno o más roles, cada uno con alcance por unidad organizacional. |
| B.2 | Asignación de permisos diferenciados según funciones | Funcional | `/administracion/roles` (matriz de permisos) | Cada rol tiene permisos marcables por módulo y acción. Un usuario sin el permiso no ve la opción en el menú y, si entra por URL directa, recibe «Sin permiso» (403). |
| B.3 | Registro y control de accesos | Funcional | `/auditoria/accesos` | Cada ingreso, intento fallido, cierre de sesión, bloqueo y recuperación de acceso queda registrado con usuario, fecha, hora, IP y resultado. La sesión expira por inactividad y el administrador puede ver y cerrar las sesiones activas de un usuario. |
| B.4 | Bitácora de auditoría de acciones realizadas por los usuarios | Funcional | `/auditoria/bitacora` | Cada creación, edición, cambio de estado, exportación y descarga queda registrada con usuario, fecha, entidad afectada y valores anterior y nuevo. Ningún perfil puede editar ni borrar registros de la bitácora. |
| B.5 | Autenticación mediante usuario y contraseña | Funcional | `/ingresar` | El ingreso pide usuario (correo) y contraseña. Las contraseñas se guardan con hash Argon2id y cumplen una política mínima de largo. |
| B.6 | Conexión segura mediante protocolo HTTPS | Funcional | Candado del navegador | Todo el tráfico va por HTTPS; una petición HTTP redirige a HTTPS; la cabecera HSTS está activa. |
| B.7 | Gestión de contraseñas y recuperación de acceso | Funcional | `/recuperar-acceso`, `/mi-cuenta` | El usuario cambia su contraseña y la recupera con un enlace de un solo uso, con vencimiento, enviado a su correo. El administrador puede forzar el cambio en el próximo ingreso. |
| B.8 | Bloqueo y desbloqueo de usuarios | Funcional | `/administracion/usuarios` | El administrador bloquea y desbloquea usuarios. Un usuario bloqueado no puede ingresar y sus sesiones abiertas se cierran. Hay bloqueo automático tras N intentos fallidos (parámetro). |

## C. Administración de tarjetas Gift Card

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| C.1 | Registro individual de tarjetas | Funcional | `/tarjetas/nueva` | Un formulario registra una tarjeta con todos los datos de C.3 a C.7 y valida que el identificador no exista. |
| C.2 | Registro masivo mediante carga de archivos Excel y CSV | Funcional | `/tarjetas/carga-masiva` | Se sube un archivo .xlsx o .csv con la plantilla descargable. El sistema muestra una vista previa con los errores por fila y, al confirmar, crea las tarjetas y registra el lote con su archivo de origen. |
| C.3 | Asociación de tarjetas a órdenes de compra, convenios o proyectos | Funcional | Formulario y ficha de tarjeta | Cada tarjeta queda asociada a una orden de compra, convenio o proyecto (tipo y número), elegido de un catálogo o creado en el momento. |
| C.4 | Registro de proveedor | Funcional | Formulario de tarjeta; `/administracion/catalogos` | Cada tarjeta registra su proveedor emisor desde un catálogo administrable. |
| C.5 | Registro del monto asignado | Funcional | Formulario y ficha de tarjeta | El monto asignado es obligatorio, en pesos y mayor que cero. Después de la primera asignación solo cambia mediante un ajuste que queda en la bitácora. |
| C.6 | Registro de imputación presupuestaria y contable | Funcional | Formulario y ficha de tarjeta; `/administracion/catalogos` | La tarjeta registra su imputación presupuestaria (subtítulo, ítem, asignación) y su cuenta contable, ambas desde catálogos parametrizables. |
| C.7 | Registro de número único o identificador de tarjeta | Funcional | Formulario y ficha de tarjeta | Cada tarjeta tiene un identificador único (número de serie o código del emisor) y el sistema rechaza duplicados. Nunca se guarda la clave ni el código de canje. |
| C.8 | Control de estados: disponible, asignada, rendida, anulada, bloqueada, reintegrada, vencida u otros | Funcional | Listado y ficha de tarjeta | Existen los estados disponible, asignada, rendida, anulada, bloqueada, reintegrada y vencida, más reemitida y cerrada. El estado solo cambia por las transiciones definidas en `docs/05-reglas-de-negocio.md`, siempre con motivo. |
| C.9 | Mantención del historial de movimientos | Funcional | Ficha de tarjeta, pestaña «Historial de movimientos» | Se listan en orden cronológico todos los movimientos de la tarjeta (estado, custodia, montos) con usuario y fecha. |

## D. Asignación y entrega

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| D.1 | Asignación por centros de responsabilidad | Funcional | `/asignaciones/nueva` | Se asignan una o varias tarjetas a un centro de responsabilidad tomado de un catálogo ligado a la unidad organizacional. |
| D.2 | Asignación de tarjetas a beneficiarios o usuarios responsables | Funcional | `/asignaciones/nueva` | La asignación indica el usuario responsable y, si corresponde, el beneficiario (campo configurable, ver `docs/13-pendientes-foro.md`). |
| D.3 | Registro de fecha y responsable de entrega | Funcional | Asignación, sección «Entrega» | Se registra la fecha de entrega, quién entrega y quién recibe. El receptor confirma la recepción en la plataforma. |
| D.4 | Registro de finalidad o motivo de la asignación | Funcional | `/asignaciones/nueva` | La finalidad o motivo es obligatorio: se elige de un catálogo (alimentación, vestuario, calzado, aseo personal, otro) y admite detalle libre. |
| D.5 | Generación de comprobantes de asignación | Funcional | Asignación, botón «Comprobante de asignación» | Se genera un comprobante en PDF con folio, datos de las tarjetas, responsables, fecha y motivo. |
| D.6 | Trazabilidad completa de la cadena de custodia | Funcional | Ficha de tarjeta, pestaña «Cadena de custodia» | Se ve cada traspaso de custodia (de quién a quién, cuándo y con qué comprobante), sin vacíos entre un eslabón y el siguiente. |

## E. Rendición electrónica de gastos

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| E.1 | Registro de gastos asociados a cada tarjeta | Funcional | `/rendiciones/nueva` | Se registran uno o varios gastos por tarjeta, cada uno con su monto. |
| E.2 | Registro de descripción del gasto | Funcional | Formulario de gasto | La descripción del gasto es obligatoria. |
| E.3 | Registro de fecha de utilización | Funcional | Formulario de gasto | La fecha de utilización es obligatoria; no puede ser futura ni anterior a la entrega de la tarjeta. |
| E.4 | Incorporación de documentos de respaldo | Funcional | Formulario de gasto y de rendición | Se adjuntan documentos de respaldo tanto al gasto como a la rendición. |
| E.5 | Incorporación de boletas, facturas, comprobantes u otros antecedentes | Funcional | Formulario de gasto | El respaldo se clasifica como boleta, factura, comprobante u otro antecedente y admite imagen o PDF. |
| E.6 | Asociación de múltiples respaldos a una misma rendición | Funcional | Detalle de rendición | Una misma rendición admite varios respaldos; todos se listan con vista previa. |
| E.7 | Consulta del historial completo de gastos asociados a una tarjeta | Funcional | Ficha de tarjeta, pestaña «Gastos» | Se consulta el historial completo de gastos de la tarjeta con su estado y la rendición a la que pertenecen. |
| E.8 | Validación automática de saldos disponibles y montos rendidos | Funcional | Formulario y resumen de rendición | El sistema calcula en línea el saldo disponible y el total rendido, y no deja enviar gastos que superen el saldo de la tarjeta. |
| E.9 | Administración de estados de rendición: aceptada, observada y rechazada | Funcional | Listado y detalle de rendiciones | Las rendiciones muestran los estados aceptada, observada y rechazada (además de borrador y en revisión) y se pueden filtrar por ellos. |

## F. Gestión de saldos y reintegros

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| F.1 | Determinación automática de saldos no utilizados | Funcional | `/saldos`; ficha de tarjeta | El saldo no utilizado se calcula solo (monto asignado menos gastos), sin ingreso manual. |
| F.2 | Identificación de saldos pendientes de rendición | Funcional | `/saldos`, pestaña «Pendientes de rendición» | Se listan las tarjetas con monto asignado todavía sin rendir, con los días transcurridos desde la entrega. |
| F.3 | Registro de reintegros | Funcional | `/saldos`, acción «Registrar reintegro» | Se registra el reintegro con monto, fecha, motivo y respaldo; rebaja el saldo por recuperar. |
| F.4 | Registro de devoluciones de fondos | Funcional | `/saldos`, acción «Registrar devolución de fondos» | Se registra la devolución de fondos con monto, fecha, motivo y respaldo. |
| F.5 | Registro de reemisión de tarjetas | Funcional | Ficha de tarjeta, acción «Registrar reemisión» | Se registra la reemisión: la tarjeta nueva queda vinculada a la original, recibe su saldo y la original conserva su historial. |
| F.6 | Generación de alertas de rendiciones pendientes | Funcional | `/alertas` | El sistema genera sin intervención manual alertas de rendiciones pendientes. |
| F.7 | Generación de alertas de saldos por recuperar | Funcional | `/alertas` | El sistema genera sin intervención manual alertas de saldos por recuperar: saldos no utilizados sin reintegrar y gastos rechazados sin devolver. |

## G. Flujo de revisión y aprobación

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| G.1 | Definición de flujos de aprobación multinivel | Funcional | `/administracion/flujos` | El administrador define flujos de dos o más niveles, cada uno con el rol que aprueba y su alcance, y la regla que decide qué flujo se aplica. |
| G.2 | Revisión de rendiciones | Funcional | `/revision` | Cada revisor ve la bandeja de rendiciones que le corresponden según su nivel y su alcance. |
| G.3 | Formulación de observaciones (gasto observado) | Funcional | Detalle de revisión | El revisor marca uno o más gastos como observados con comentario obligatorio; la rendición queda observada. |
| G.4 | Rechazo de rendiciones (gasto rechazado) | Funcional | Detalle de revisión | El revisor rechaza gastos o la rendición completa indicando el motivo; el monto rechazado pasa a saldo pendiente de devolución. |
| G.5 | Aprobación de rendiciones (gasto aceptado) | Funcional | Detalle de revisión | El revisor aprueba; al aprobarse el último nivel, la rendición queda aceptada. |
| G.6 | Devolución de rendiciones para corrección | Funcional | Detalle de revisión | «Devolver para corrección» regresa la rendición a quien rindió, que la corrige y la vuelve a enviar. |
| G.7 | Registro de evidencia de aprobación | Funcional | Detalle de rendición, sección «Evidencia de aprobación» | Cada aprobación guarda usuario, cargo, fecha, hora, nivel, comentario y la huella (hash) de lo aprobado, y genera un acta en PDF. |
| G.8 | Mantención del historial completo del proceso de revisión | Funcional | Detalle de rendición, sección «Historial de revisión» | Una línea de tiempo muestra cada envío, observación, corrección, rechazo y aprobación. |

## H. Reportabilidad y gestión ejecutiva

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| H.1 | Reporte de tarjetas adquiridas | Funcional | `/reportes/tarjetas-adquiridas` | Reporte con ese nombre exacto: tarjetas registradas por período, proveedor y orden de compra, con cantidades y montos. |
| H.2 | Reporte de tarjetas disponibles | Funcional | `/reportes/tarjetas-disponibles` | Reporte con ese nombre exacto: tarjetas en estado disponible, por unidad que las custodia. |
| H.3 | Reporte de tarjetas asignadas | Funcional | `/reportes/tarjetas-asignadas` | Reporte con ese nombre exacto: tarjetas asignadas, con responsable, centro de responsabilidad y fecha de entrega. |
| H.4 | Reporte de tarjetas rendidas | Funcional | `/reportes/tarjetas-rendidas` | Reporte con ese nombre exacto: tarjetas rendidas, con monto rendido y fecha de aprobación. |
| H.5 | Reporte de tarjetas pendientes de rendición | Funcional | `/reportes/tarjetas-pendientes-de-rendicion` | Reporte con ese nombre exacto: tarjetas asignadas sin rendición aceptada, con días de atraso. |
| H.6 | Reporte de saldos no utilizados | Funcional | `/reportes/saldos-no-utilizados` | Reporte con ese nombre exacto: saldo no utilizado por tarjeta y totales por unidad. |
| H.7 | Reporte de observaciones | Funcional | `/reportes/observaciones` | Reporte con ese nombre exacto: gastos y rendiciones observados o rechazados, con motivo y estado de subsanación. |
| H.8 | Reportes por período | Funcional | `/reportes/por-periodo` | Reporte por período: resumen de tarjetas, montos y rendiciones entre dos fechas. Además, todo reporte tiene filtro de período. |
| H.9 | Reportes por región | Funcional | `/reportes/por-region` | Reporte por región: el mismo resumen agrupado por las 16 regiones. Además, todo reporte tiene filtro de región. |
| H.10 | Reportes por Residencia Familiar o Programa de Familias de Acogida | Funcional | `/reportes/por-residencia-o-programa` | Reporte por Residencia Familiar o Programa de Familias de Acogida. Además, todo reporte tiene filtro de unidad. |
| H.11 | Reporte presupuestario-contable | Funcional | `/reportes/presupuestario-contable` | Reporte con ese nombre exacto: montos adquiridos, asignados, rendidos y reintegrados agrupados por imputación presupuestaria y cuenta contable. |
| H.12 | Exportación de información a Excel | Funcional | Botón «Exportar a Excel» en cada reporte | Cada reporte descarga un archivo .xlsx con los mismos datos y filtros que se ven en pantalla. |
| H.13 | Exportación de información a PDF | Funcional | Botón «Exportar a PDF» en cada reporte | Cada reporte descarga un PDF con título, filtros aplicados, fecha de emisión y usuario que lo emite. |

## I. Notificaciones, alertas y gestión documental

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| I.1 | Generación de alertas automáticas de rendiciones pendientes | Funcional | `/alertas`; campana de notificaciones | Un proceso programado genera alertas de rendiciones pendientes sin que nadie lo ejecute. |
| I.2 | Alertas por vencimiento de plazos de rendición | Funcional | `/alertas` | Se alerta antes del vencimiento del plazo de rendición y cuando ya venció; los días son un parámetro. |
| I.3 | Alertas por saldos pendientes de devolución | Funcional | `/alertas` | Se alerta cuando un gasto rechazado lleva más días que el parámetro sin que su monto haya sido devuelto. |
| I.4 | Alertas por observaciones pendientes de subsanación | Funcional | `/alertas` | Se alerta a quien rindió cuando tiene observaciones sin subsanar. |
| I.5 | Almacenamiento de documentación electrónica | Funcional | `/documentos` | Todos los respaldos y comprobantes se guardan en el almacenamiento de la plataforma con su huella SHA-256. |
| I.6 | Consulta histórica de documentos | Funcional | `/documentos` | Se consultan documentos de cualquier fecha con filtros por período, tipo, unidad, tarjeta y rendición. |
| I.7 | Asociación de documentos a cada rendición | Funcional | Detalle de rendición, pestaña «Documentos» | Cada documento queda asociado a su rendición (y a su gasto, si corresponde). |
| I.8 | Trazabilidad documental completa | Funcional | Ficha de documento | Cada documento muestra quién lo subió, cuándo, a qué rendición pertenece, sus versiones y quién lo ha visto o descargado. No hay borrado físico. |
| I.9 | Respaldo de información durante el plazo contractual definido | Mixto | Propuesta técnica; operación | Hay respaldo diario de la base de datos y los documentos se guardan con versionado durante todo el contrato. |

## J. Crecimiento y escalabilidad

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| J.1 | Capacidad para soportar aproximadamente 500 usuarios | Servicio | Propuesta técnica; prueba con datos de volumen | Una prueba con 500 usuarios cargados y uso concurrente simulado responde sin errores. |
| J.2 | Capacidad para gestionar aproximadamente 25.000 tarjetas Gift Card anuales | Servicio | Propuesta técnica; prueba con datos de volumen | El listado y los reportes responden con 25.000 tarjetas cargadas (script de volumen). |
| J.3 | Capacidad para procesar entre 1.500 y 2.500 rendiciones mensuales | Servicio | Propuesta técnica; prueba con datos de volumen | El sistema procesa 2.500 rendiciones en un mes simulado sin degradación. |
| J.4 | Capacidad para procesar aproximadamente 18.000 a 30.000 rendiciones anuales | Servicio | Propuesta técnica; prueba con datos de volumen | Los reportes responden con 30.000 rendiciones cargadas. |
| J.5 | Capacidad para soportar un crecimiento mínimo de 30% sobre los volúmenes referenciales | Servicio | Propuesta técnica; prueba con datos de volumen | Las pruebas anteriores se repiten con 30% más de volumen (650 usuarios, 32.500 tarjetas, 39.000 rendiciones). |
| J.6 | Crecimiento de 30% sin costos adicionales para el Servicio | Servicio | Propuesta técnica | Compromiso comercial: el crecimiento de 30% no genera cobros adicionales. |
| J.7 | Escalabilidad sin requerir reemplazos de infraestructura o cambios de arquitectura | Servicio | Propuesta técnica (arquitectura) | El almacenamiento de documentos está separado del servidor y la base usa índices y paginación, de modo que crecer no exige cambiar la arquitectura. |
| J.8 | Escalabilidad sin interrupciones relevantes del servicio | Servicio | Propuesta técnica | Ampliar almacenamiento no requiere detener el servicio; ampliar el servidor se hace en una ventana de mantención avisada. |
| J.9 | Incorporación de nuevos usuarios, perfiles y unidades organizacionales | Mixto | `/administracion/usuarios`, `/administracion/roles`, `/administracion/unidades` | El administrador agrega usuarios, perfiles y unidades organizacionales sin intervención del proveedor. |
| J.10 | Incremento de la cantidad de tarjetas administradas y rendiciones procesadas | Mixto | Listados con paginación | No existen límites fijos de tarjetas ni de rendiciones; todos los listados paginan en el servidor. |
| J.11 | Incremento de la capacidad de almacenamiento documental | Servicio | Propuesta técnica (almacenamiento) | Los documentos se guardan en un bucket ampliable sin tope fijo. |
| J.12 | Incorporación de nuevas reglas de negocio, flujos de aprobación y parametrizaciones | Mixto | `/administracion/flujos`, `/administracion/parametros`, `/administracion/catalogos` | El administrador agrega reglas de negocio, flujos de aprobación y parametrizaciones desde la plataforma. |
| J.13 | Mantención de la trazabilidad histórica e integridad de los registros | Mixto | Bitácora; ficha de tarjeta | Los registros históricos no se borran ni se sobrescriben; la bitácora es inalterable también a nivel de base de datos. |

## K. Soporte técnico y niveles de servicio (SLA)

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| K.1 | Servicio formal de soporte técnico durante toda la vigencia contractual | Servicio | Propuesta técnica | Se describe el servicio de soporte durante los 24 meses. |
| K.2 | Mesa de ayuda mediante correo electrónico | Mixto | Propuesta técnica; `/soporte` | La casilla de soporte se publica en `/soporte` y en el pie de página, y cada ticket notifica por correo a quien lo creó y a su responsable. |
| K.3 | Plataforma de tickets | Mixto | `/soporte` | La plataforma incluye un módulo de tickets operativo. |
| K.4 | Registro de incidencias | Mixto | `/soporte/nuevo` | Cualquier usuario registra una incidencia con título, descripción, nivel y adjuntos. |
| K.5 | Seguimiento del estado de cada caso | Mixto | `/soporte` | Cada caso muestra su estado: abierto, en atención, en espera del usuario, resuelto o cerrado. |
| K.6 | Identificación del responsable asignado a cada caso | Mixto | Detalle del ticket | Cada caso muestra el responsable asignado. |
| K.7 | Historial de atención y cierre de incidentes | Mixto | Detalle del ticket | Cada caso conserva la línea de tiempo de la atención y de su cierre. |
| K.8 | Soporte mínimo de lunes a viernes, en horario hábil, excluidos festivos | Servicio | Propuesta técnica; `/administracion/parametros` | El horario de soporte (lunes a viernes, horario hábil, sin festivos) está parametrizado y se usa para calcular los plazos. |
| K.9 | Clasificación de incidentes en crítico, alto, medio y bajo | Mixto | Formulario y detalle del ticket | Todo incidente se clasifica como crítico, alto, medio o bajo. |
| K.10 | Incidente crítico: respuesta máxima 4 horas hábiles y solución máxima 24 horas hábiles | Mixto | Detalle del ticket | Un ticket crítico muestra vencimiento de respuesta a 4 horas hábiles y de solución a 24 horas hábiles. |
| K.11 | Incidente alto: respuesta máxima 8 horas hábiles y solución máxima 3 días hábiles | Mixto | Detalle del ticket | Un ticket alto muestra vencimiento de respuesta a 8 horas hábiles y de solución a 3 días hábiles. |
| K.12 | Incidente medio: respuesta máxima 1 día hábil y solución máxima 5 días hábiles | Mixto | Detalle del ticket | Un ticket medio muestra vencimiento de respuesta a 1 día hábil y de solución a 5 días hábiles. |
| K.13 | Incidente bajo: respuesta máxima 2 días hábiles y solución máxima 10 días hábiles | Mixto | Detalle del ticket | Un ticket bajo muestra vencimiento de respuesta a 2 días hábiles y de solución a 10 días hábiles. |
| K.14 | Disponibilidad mensual mínima de 99% | Servicio | Propuesta técnica; monitoreo externo | Un monitor externo mide la disponibilidad cada minuto; la meta mensual es 99%. |
| K.15 | Entrega de informe mensual de disponibilidad | Servicio | Propuesta técnica; `/soporte/disponibilidad` | Cada mes se publica el informe de disponibilidad generado desde el monitor. |
| K.16 | Comunicación de mantenciones programadas con mínimo 48 horas de anticipación | Mixto | `/administracion/avisos` | El soporte del proveedor publica el aviso de mantención con al menos 48 horas de anticipación; el sistema impide publicarlo con menos plazo sin dejar constancia, y el aviso se muestra a todos los usuarios. |
| K.17 | Mantenciones realizadas preferentemente fuera del horario laboral | Servicio | Propuesta técnica | Las mantenciones se programan fuera del horario laboral. |
| K.18 | Mantenciones sin afectar la integridad de la información | Servicio | Propuesta técnica (procedimiento de despliegue) | Todo despliegue va precedido de un respaldo y usa migraciones probadas. |
| K.19 | Mecanismos de respaldo y recuperación ante contingencias | Servicio | Propuesta técnica; `docs/operacion/` | Existen scripts de respaldo y de restauración probados. |
| K.20 | Respaldos periódicos de la información | Servicio | Propuesta técnica | Respaldo diario automático de la base de datos fuera del servidor. |
| K.21 | Procedimientos documentados de recuperación ante fallas | Servicio | `docs/operacion/recuperacion.md` | El procedimiento de recuperación está escrito y probado con un ensayo de restauración. |
| K.22 | Mecanismos que aseguren integridad, disponibilidad y trazabilidad de los datos | Servicio | Propuesta técnica | Huella SHA-256 por documento, bitácora inalterable y respaldos verificados. |
| K.23 | Entrega íntegra de la información al término del contrato, sin costo adicional | Servicio | Propuesta técnica; script de exportación total | Un script exporta toda la información de la plataforma. |
| K.24 | Entrega de base de datos en formato interoperable | Servicio | Script de exportación total | La base de datos se entrega en SQL estándar y en CSV por tabla. |
| K.25 | Entrega de documentación asociada a rendiciones y respaldos | Servicio | Script de exportación total | Los documentos se entregan en carpetas con un índice que los vincula a su rendición. |
| K.26 | Entrega de reportes históricos | Servicio | Script de exportación total | Se entregan los reportes históricos en Excel y PDF. |
| K.27 | Entrega de bitácoras de auditoría y trazabilidad | Servicio | Script de exportación total | Se entrega la bitácora completa en CSV. |

## L. Implementación y capacitación

| ID | Requisito (texto de las bases) | Tipo | Dónde se ve | Criterio de aceptación |
|---|---|---|---|---|
| L.1 | Configuración y parametrización inicial de la plataforma | Mixto | `/administracion/parametros` | La parametrización inicial se hace desde la plataforma. |
| L.2 | Creación de perfiles de usuario y roles | Mixto | `/administracion/roles` | Los perfiles y roles se crean desde la plataforma. |
| L.3 | Configuración de flujos de aprobación | Mixto | `/administracion/flujos` | Los flujos de aprobación se configuran desde la plataforma. |
| L.4 | Parametrización de catálogos, estados y reglas de negocio | Mixto | `/administracion/catalogos`, `/administracion/estados`, `/administracion/parametros` | Catálogos, estados (etiquetas, subestados y transiciones) y reglas de negocio se parametrizan desde la plataforma. |
| L.5 | Carga inicial de datos, cuando corresponda | Mixto | Cargas masivas de tarjetas, usuarios y unidades | La carga inicial se hace con archivos Excel o CSV. |
| L.6 | Ejecución de pruebas funcionales | Servicio | Suite de pruebas automatizadas; propuesta técnica | Las pruebas de extremo a extremo cubren los 13 flujos del video y pasan. |
| L.7 | Puesta en producción de la plataforma | Servicio | Propuesta técnica (plan de implementación) | El despliegue es reproducible con un solo comando documentado. |
| L.8 | Entrega de manual de usuario | Servicio | Manual de usuario; `/ayuda` | El manual cubre todos los módulos de uso diario y se puede descargar desde la plataforma. |
| L.9 | Entrega de manual de administrador | Servicio | Manual de administrador; `/ayuda` | El manual cubre usuarios, roles, unidades, catálogos, parámetros y flujos, y se puede descargar desde la plataforma. |
| L.10 | Puesta en producción en plazo máximo de 30 días hábiles desde la fecha establecida en el Acta de Inicio | Servicio | Propuesta técnica (carta Gantt) | El plan muestra la puesta en producción dentro de 30 días hábiles desde el acta de inicio. |
| L.11 | Capacitación remota para administradores | Servicio | Propuesta técnica (plan de capacitación) | El plan indica modalidad remota, por videoconferencia, para la capacitación de administradores. |
| L.12 | Capacitación de administradores con duración mínima de 4 horas | Servicio | Propuesta técnica (plan de capacitación) | El plan indica una duración de 4 horas o más para la capacitación de administradores. |
| L.13 | Capacitación remota para usuarios finales | Servicio | Propuesta técnica (plan de capacitación) | El plan indica modalidad remota, por videoconferencia, para la capacitación de usuarios finales. |
| L.14 | Capacitación de usuarios finales con duración mínima de 4 horas | Servicio | Propuesta técnica (plan de capacitación) | El plan indica una duración de 4 horas o más para la capacitación de usuarios finales. |
| L.15 | Capacitación orientada a usuarios de asignación, rendición, revisión y aprobación | Servicio | Propuesta técnica (plan de capacitación) | El temario de usuarios finales cubre asignación, rendición, revisión y aprobación. |
| L.16 | Entrega de presentación utilizada en las capacitaciones | Servicio | Propuesta técnica (plan de capacitación) | El plan compromete la entrega de la presentación usada en cada capacitación. |
| L.17 | Entrega de grabación de las sesiones remotas | Servicio | Propuesta técnica (plan de capacitación) | El plan compromete la entrega de la grabación de cada sesión. |
| L.18 | Ejecución de capacitaciones dentro de los 10 días hábiles posteriores a la puesta en producción | Servicio | Propuesta técnica (plan de capacitación) | El cronograma ubica ambas capacitaciones dentro de los 10 días hábiles posteriores a la puesta en producción. |

## Seguimiento

El estado de cada requisito (pendiente, construido, verificado en la demo, minuto del video) se lleva en `docs/14-matriz-de-acreditacion.md`. Este archivo no se edita a mano: se genera desde las bases.
