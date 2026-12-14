# Matriz de acreditación

Una fila por requisito. Dice qué tarea lo construye, en qué bloque del video aparece y en qué estado está. Es la lista que se recorre en la verificación final (tareas T15.1 y T15.2) y la base de la tabla de acreditación de la propuesta técnica.

## Cómo se actualiza

| Estado | Significado | Quién lo cambia |
|---|---|---|
| Pendiente | No se ha construido | Valor inicial |
| Construido | Existe, tiene pruebas con su ID y `pnpm verificar` pasa | Claude Code, al cerrar la tarea |
| Verificado | Una persona lo comprobó en la DEMO pública | Persona, en la fase 15 |
| Documentado | Su compromiso está escrito en la propuesta técnica | Persona, en la tarea T16.2 |
| No se declara | Opcional que no se ofrece | Persona |

- La columna «Evidencia» se llena con la ruta exacta de la DEMO o con la sección de la propuesta técnica.
- La columna «Minuto» se llena al editar el video (tarea T16.1).
- La habilidad `/verificar-requisitos` revisa el código y las pruebas y propone los cambios de estado. No marca «Verificado»: eso exige a una persona mirando la DEMO.

## Resumen

| Grupo | Total | Pendiente | Construido | Verificado o documentado |
|---|---|---|---|---|
| A. Requisitos generales | 3 | 1 | 2 | 0 |
| B. Administración de usuarios y seguridad | 8 | 0 | 8 | 0 |
| C. Administración de tarjetas Gift Card | 9 | 0 | 9 | 0 |
| D. Asignación y entrega | 6 | 0 | 6 | 0 |
| E. Rendición electrónica de gastos | 9 | 0 | 9 | 0 |
| F. Gestión de saldos y reintegros | 7 | 7 | 0 | 0 |
| G. Flujo de revisión y aprobación | 8 | 7 | 1 | 0 |
| H. Reportabilidad y gestión ejecutiva | 13 | 8 | 5 | 0 |
| I. Notificaciones, alertas y gestión documental | 9 | 4 | 5 | 0 |
| J. Crecimiento y escalabilidad | 13 | 10 | 3 | 0 |
| K. Soporte técnico y niveles de servicio (SLA) | 27 | 3 | 24 | 0 |
| L. Implementación y capacitación | 18 | 13 | 5 | 0 |
| **Obligatorios** | **130** | **53** | **77** | **0** |
| Opcionales ofrecidas | 15 | 13 | 2 | 0 |

## A. Requisitos generales

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| A.1 | La plataforma opera íntegramente en modalidad web | Funcional | T0.1, T0.3 | 0 | Construido | | |
| A.2 | La plataforma proporciona trazabilidad completa del ciclo de vida de las tarjetas Gift Card, desde su adquisición hasta la rendición y cierre definitivo | Funcional | T2.4, T3.1, T3.5, T6.4 | 5 | Pendiente | | |
| A.3 | La plataforma opera bajo modalidad de servicio (SaaS) | Mixto | T0.5 | 0 | Construido | https://demo-giftcard.aeroconce.cl | |

## B. Administración de usuarios y seguridad

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| B.1 | Administración de usuarios mediante perfiles y roles | Funcional | T1.4, T1.5 | 1 | Construido | `/administracion/usuarios` (llega a la DEMO al cerrar la fase 1) | |
| B.2 | Asignación de permisos diferenciados según funciones | Funcional | T1.4 | 1 | Construido | `/administracion/roles` (llega a la DEMO al cerrar la fase 1) | |
| B.3 | Registro y control de accesos | Funcional | T1.1, T1.5, T1.6 | 1, 13 | Construido | `/auditoria/accesos` (llega a la DEMO al cerrar la fase 1) | |
| B.4 | Bitácora de auditoría de acciones realizadas por los usuarios | Funcional | T0.4, T1.6 | 13 | Construido | `/auditoria/bitacora` y la pestaña «Historial» de cada ficha de `/administracion` (llegan a la DEMO al cerrar la fase 1) | |
| B.5 | Autenticación mediante usuario y contraseña | Funcional | T1.1 | 1 | Construido | `/ingresar` (llega a la DEMO al cerrar la fase 1) | |
| B.6 | Conexión segura mediante protocolo HTTPS | Funcional | T0.4, T0.5 | 1 | Construido | https://demo-giftcard.aeroconce.cl (HTTP redirige a HTTPS) | |
| B.7 | Gestión de contraseñas y recuperación de acceso | Funcional | T1.2, T1.5 | 1 | Construido | `/recuperar-acceso`, `/mi-cuenta` y la ficha de cada usuario en `/administracion/usuarios` (llegan a la DEMO al cerrar la fase 1) | |
| B.8 | Bloqueo y desbloqueo de usuarios | Funcional | T1.5 | 1 | Construido | Ficha de cada usuario en `/administracion/usuarios` (llega a la DEMO al cerrar la fase 1) | |

## C. Administración de tarjetas Gift Card

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| C.1 | Registro individual de tarjetas | Funcional | T2.1 | 3 | Construido | `/tarjetas/nueva` (llega a la DEMO al cerrar la fase 2) | |
| C.2 | Registro masivo mediante carga de archivos Excel y CSV | Funcional | T2.3 | 3 | Construido | `/tarjetas/carga-masiva`, con la plantilla descargable, la vista previa de errores por fila y los lotes de carga con su archivo (llega a la DEMO al cerrar la fase 2) | |
| C.3 | Asociación de tarjetas a órdenes de compra, convenios o proyectos | Funcional | T2.1 | 3 | Construido | «Origen de la adquisición» en `/tarjetas/nueva` y `/administracion/catalogos/origenes` (llegan a la DEMO al cerrar la fase 2) | |
| C.4 | Registro de proveedor | Funcional | T2.1 | 3 | Construido | «Proveedor» en `/tarjetas/nueva` y `/administracion/catalogos/proveedores` (llegan a la DEMO al cerrar la fase 2) | |
| C.5 | Registro del monto asignado | Funcional | T2.1, T2.4 | 3 | Construido | «Monto asignado» en `/tarjetas/nueva`; «Editar» antes de la primera asignación y «Ajustar monto» después, con motivo, en la ficha de cada tarjeta (llegan a la DEMO al cerrar la fase 2) | |
| C.6 | Registro de imputación presupuestaria y contable | Funcional | T2.1 | 3 | Construido | «Imputación presupuestaria» y «Cuenta contable» en `/tarjetas/nueva`, `/administracion/catalogos/imputaciones` y `/administracion/catalogos/cuentas-contables` (llegan a la DEMO al cerrar la fase 2) | |
| C.7 | Registro de número único o identificador de tarjeta | Funcional | T2.1 | 3 | Construido | «Identificador de la tarjeta» en `/tarjetas/nueva`, que rechaza el repetido (llega a la DEMO al cerrar la fase 2) | |
| C.8 | Control de estados: disponible, asignada, rendida, anulada, bloqueada, reintegrada, vencida u otros | Funcional | T2.2, T2.4 | 3 | Construido | `/tarjetas`, con el filtro por estado, y «Bloquear», «Desbloquear», «Anular» y «Cambiar subestado» en la ficha de cada tarjeta (llegan a la DEMO al cerrar la fase 2) | |
| C.9 | Mantención del historial de movimientos | Funcional | T2.2, T2.4 | 3 | Construido | Pestaña «Historial de movimientos» de la ficha de cada tarjeta en `/tarjetas` (llega a la DEMO al cerrar la fase 2) | |

## D. Asignación y entrega

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| D.1 | Asignación por centros de responsabilidad | Funcional | T1.3, T3.2 | 4 | Construido | `/asignaciones/nueva`, que asigna tarjetas Disponibles a un centro de responsabilidad y les da folio, y `/asignaciones` con el detalle de cada asignación (llegan a la DEMO al cerrar la fase 3) | |
| D.2 | Asignación de tarjetas a beneficiarios o usuarios responsables | Funcional | T3.2 | 4 | Construido | «Responsable» y «Beneficiario de cada tarjeta», con su código interno, en `/asignaciones/nueva`, y la asignación vigente en la ficha de cada tarjeta (llegan a la DEMO al cerrar la fase 3) | |
| D.3 | Registro de fecha y responsable de entrega | Funcional | T3.3 | 5 | Construido | «Registrar entrega» en `/asignaciones/[id]`, con la fecha de entrega, quién entrega, quién recibe y la fecha límite de rendición, y «Confirmar recepción» para quien recibió; la ficha de cada tarjeta muestra a cargo de quién está y su plazo de rendición (llegan a la DEMO al cerrar la fase 3) | |
| D.4 | Registro de finalidad o motivo de la asignación | Funcional | T3.2 | 4 | Construido | «Finalidad» y «Detalle de la finalidad» en `/asignaciones/nueva`, del catálogo «Finalidades de asignación» de `/administracion/catalogos` (llegan a la DEMO al cerrar la fase 3) | |
| D.5 | Generación de comprobantes de asignación | Funcional | T3.4 | 4 | Construido | «Comprobante de asignación» en la sección «Documentos» de `/asignaciones/[id]`: un PDF que la plataforma genera sola al asignar, con folio, tarjetas, responsable, fecha y finalidad o motivo, y un código de verificación con QR que se confirma en `/documentos/verificar` (llegan a la DEMO al cerrar la fase 3) | |
| D.6 | Trazabilidad completa de la cadena de custodia | Funcional | T3.1, T3.5 | 5 | Construido | Pestaña «Cadena de custodia» de la ficha de cada tarjeta en `/tarjetas`: cada registro, traspaso, asignación, entrega y anulación, de quién a quién, cuándo y con su comprobante en PDF, y si la cadena tiene vacíos; `/asignaciones/traspasos`, con cada traspaso de custodia y su comprobante (llegan a la DEMO al cerrar la fase 3) | |

## E. Rendición electrónica de gastos

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| E.1 | Registro de gastos asociados a cada tarjeta | Funcional | T4.2 | 6 | Construido | `/rendiciones/nueva`, que crea la rendición en borrador de una tarjeta entregada, y `/rendiciones/[id]`, con «Agregar gasto», «Editar» y «Quitar» y el total de los gastos (llegan a la DEMO al cerrar la fase 4) | |
| E.2 | Registro de descripción del gasto | Funcional | T4.2 | 6 | Construido | «Descripción», obligatoria, en «Agregar gasto» y «Editar» de `/rendiciones/[id]` (llega a la DEMO al cerrar la fase 4) | |
| E.3 | Registro de fecha de utilización | Funcional | T4.2 | 6 | Construido | «Fecha de utilización», obligatoria, en «Agregar gasto» y «Editar» de `/rendiciones/[id]`, que rechaza una fecha futura, anterior a la entrega o posterior al vencimiento (llega a la DEMO al cerrar la fase 4) | |
| E.4 | Incorporación de documentos de respaldo | Funcional | T4.1, T4.3 | 8 | Construido | «Adjuntar respaldos» en la página de cada gasto, `/rendiciones/[id]/gastos/[gastoId]`, y los respaldos generales en la pestaña «Documentos», `/rendiciones/[id]/documentos` (llegan a la DEMO al cerrar la fase 4) | |
| E.5 | Incorporación de boletas, facturas, comprobantes u otros antecedentes | Funcional | T4.1, T4.3 | 8 | Construido | «Tipo de documento» de cada respaldo (boleta, factura, comprobante u otro antecedente), con fotos JPEG, PNG o WebP o archivos PDF, en `/rendiciones/[id]/gastos/[gastoId]` (llega a la DEMO al cerrar la fase 4) | |
| E.6 | Asociación de múltiples respaldos a una misma rendición | Funcional | T4.3 | 8 | Construido | La lista «Respaldos» de cada gasto y de la pestaña «Documentos» de `/rendiciones/[id]`, con «Vista previa» de cada uno (llega a la DEMO al cerrar la fase 4) | |
| E.7 | Consulta del historial completo de gastos asociados a una tarjeta | Funcional | T4.5 | 6 | Construido | `/tarjetas/[id]/gastos`: pestaña «Gastos» de la ficha, con los gastos de todas las rendiciones de la tarjeta, su estado y su rendición (llega a la DEMO al cerrar la fase 4) | |
| E.8 | Validación automática de saldos disponibles y montos rendidos | Funcional | T4.4 | 9 | Construido | El resumen fijo de `/rendiciones/[id]` (monto de la tarjeta, total de gastos y saldo disponible), el saldo en «Agregar gasto» y «Editar», que rechaza junto al campo un monto mayor que el saldo y lo informa, y «Enviar a revisión», parcial o final, con el comprobante de rendición enviada; el saldo disponible también en el listado y la ficha de la tarjeta (llegan a la DEMO al cerrar la fase 4) | |
| E.9 | Administración de estados de rendición: aceptada, observada y rechazada | Funcional | T4.5 | 6 | Construido | `/rendiciones`: filtro «Estado» con «Aceptada», «Observada» y «Rechazada», y el estado en el listado y en `/rendiciones/[id]`; las decisiones que llevan a esos estados llegan con T5.2 y T5.3 (llega a la DEMO al cerrar la fase 4) | |

## F. Gestión de saldos y reintegros

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| F.1 | Determinación automática de saldos no utilizados | Funcional | T4.4, T6.1 | 9 | Pendiente | | |
| F.2 | Identificación de saldos pendientes de rendición | Funcional | T6.1 | 9 | Pendiente | | |
| F.3 | Registro de reintegros | Funcional | T6.2 | 10 | Pendiente | | |
| F.4 | Registro de devoluciones de fondos | Funcional | T6.2 | 10 | Pendiente | | |
| F.5 | Registro de reemisión de tarjetas | Funcional | T6.3 | 10 | Pendiente | | |
| F.6 | Generación de alertas de rendiciones pendientes | Funcional | T7.1, T7.2 | 16 | Pendiente | | |
| F.7 | Generación de alertas de saldos por recuperar | Funcional | T7.1, T7.2 | 16 | Pendiente | | |

## G. Flujo de revisión y aprobación

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| G.1 | Definición de flujos de aprobación multinivel | Funcional | T5.1 | 11 | Construido | `/administracion/flujos`: flujos de dos a diez niveles, cada uno con el rol que lo resuelve, su alcance y su plazo, y las condiciones y la prioridad que deciden qué flujo se aplica; «Enviar a revisión» en `/rendiciones/[id]` elige el flujo y copia sus niveles a la rendición, que muestra el flujo y el nivel actual (llegan a la DEMO al cerrar la fase 4) | |
| G.2 | Revisión de rendiciones | Funcional | T5.2 | 11 | Pendiente | | |
| G.3 | Formulación de observaciones (gasto observado) | Funcional | T5.2 | 11 | Pendiente | | |
| G.4 | Rechazo de rendiciones (gasto rechazado) | Funcional | T5.2 | 11 | Pendiente | | |
| G.5 | Aprobación de rendiciones (gasto aceptado) | Funcional | T5.2 | 11 | Pendiente | | |
| G.6 | Devolución de rendiciones para corrección | Funcional | T5.3 | 11 | Pendiente | | |
| G.7 | Registro de evidencia de aprobación | Funcional | T5.4 | 11 | Pendiente | | |
| G.8 | Mantención del historial completo del proceso de revisión | Funcional | T5.4 | 11 | Pendiente | | |

## H. Reportabilidad y gestión ejecutiva

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| H.1 | Reporte de tarjetas adquiridas | Funcional | T9.2 | 14 | Construido | `/reportes/tarjetas-adquiridas`, desde el índice `/reportes`: cantidad y monto por proveedor y orden de compra, con período, región, unidad, proveedor y tipo de origen, y la fila «Total» (llega a la DEMO al integrar el carril 3) | |
| H.2 | Reporte de tarjetas disponibles | Funcional | T9.2 | 14 | Construido | `/reportes/tarjetas-disponibles`: cantidad, monto y próximo vencimiento de las tarjetas Disponibles por unidad que las custodia, con enlace al listado de tarjetas y la fila «Total» (llega a la DEMO al integrar el carril 3) | |
| H.3 | Reporte de tarjetas asignadas | Funcional | T9.2 | 14 | Construido | `/reportes/tarjetas-asignadas`: cada tarjeta asignada con su folio, responsable, centro de responsabilidad, estado de la asignación, fecha de entrega y monto, y la fila «Total» (llega a la DEMO al integrar el carril 3) | |
| H.4 | Reporte de tarjetas rendidas | Funcional | T9.2 | 14 | Pendiente | | |
| H.5 | Reporte de tarjetas pendientes de rendición | Funcional | T9.2 | 14 | Pendiente | | |
| H.6 | Reporte de saldos no utilizados | Funcional | T9.2 | 14 | Pendiente | | |
| H.7 | Reporte de observaciones | Funcional | T9.2 | 14 | Pendiente | | |
| H.8 | Reportes por período | Funcional | T9.1, T9.2 | 14 | Pendiente | | |
| H.9 | Reportes por región | Funcional | T9.1, T9.2 | 14 | Pendiente | | |
| H.10 | Reportes por Residencia Familiar o Programa de Familias de Acogida | Funcional | T9.1, T9.2 | 14 | Pendiente | | |
| H.11 | Reporte presupuestario-contable | Funcional | T9.2 | 14 | Pendiente | | |
| H.12 | Exportación de información a Excel | Funcional | T9.3 | 14 | Construido | «Exportar a Excel» en cada reporte de `/reportes`: todas las filas, en el orden de la pantalla, con la fila «Total», y un encabezado con los parámetros, la fecha y hora de emisión y el usuario. También exportan a Excel la bitácora, el registro de accesos y el listado de tarjetas (llega a la DEMO al integrar el carril 3) | |
| H.13 | Exportación de información a PDF | Funcional | T9.3 | 14 | Construido | «Exportar a PDF» en cada reporte de `/reportes`: carta apaisada, con el encabezado de la tabla en cada página, la fila «Total», los parámetros, la fecha y hora de emisión, el usuario y el número de página (llega a la DEMO al integrar el carril 3) | |

## I. Notificaciones, alertas y gestión documental

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| I.1 | Generación de alertas automáticas de rendiciones pendientes | Funcional | T0.6, T7.1, T7.2 | 16 | Pendiente | | |
| I.2 | Alertas por vencimiento de plazos de rendición | Funcional | T7.1, T7.2 | 16 | Construido | «Plazo por vencer» y «Plazo vencido» en `/alertas`, que la tarea de cada hora genera sola con los días de los parámetros, que se cambian en `/administracion/alertas`; avisan al responsable y al encargado regional en la campana de notificaciones y en `/notificaciones` (llegan a la DEMO al cerrar la fase 7) | |
| I.3 | Alertas por saldos pendientes de devolución | Funcional | T7.1, T7.2 | 16 | Pendiente | | |
| I.4 | Alertas por observaciones pendientes de subsanación | Funcional | T5.3, T7.1, T7.2 | 16 | Pendiente | | |
| I.5 | Almacenamiento de documentación electrónica | Funcional | T4.1, T8.1 | 18 | Construido | `/documentos` lista cada documento del alcance (los respaldos de las rendiciones y de sus gastos, los cargados en las tarjetas, los comprobantes y actas generados y el archivo de cada carga masiva) con su huella SHA-256, que coincide con la del archivo guardado; la vista previa y la descarga la comparan antes de entregar | |
| I.6 | Consulta histórica de documentos | Funcional | T8.1 | 18 | Construido | `/documentos` encuentra documentos de cualquier fecha con filtros por período (días de Chile), tipo, unidad, tarjeta y rendición (su folio), búsqueda por nombre o código de verificación, orden y paginación en el servidor, vista previa y descarga | |
| I.7 | Asociación de documentos a cada rendición | Funcional | T4.1, T8.1 | 18 | Construido | `/rendiciones/[id]/documentos` reúne los respaldos de la rendición y de sus gastos (T4.3), y el repositorio dice de cada respaldo a qué rendición y a qué gasto pertenece, con su enlace. Pestañas «Documentos» de la tarjeta (su expediente, con los respaldos de sus rendiciones) y de la asignación, con el alcance de cada documento | |
| I.8 | Trazabilidad documental completa | Funcional | T8.2 | 18 | Pendiente | | |
| I.9 | Respaldo de información durante el plazo contractual definido | Mixto | T8.3 | Propuesta técnica | Construido | Respaldo diario cifrado y verificado, con retención de 35 días y un mensual por 24 meses, en la carpeta `respaldos/` del bucket (`respaldos-gcs.ts`, probado con un bucket de mentira); los documentos nunca se reemplazan (`ifGenerationMatch: 0`). Falta el bucket con versionado (persona) | |

## J. Crecimiento y escalabilidad

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| J.1 | Capacidad para soportar aproximadamente 500 usuarios | Servicio | T14.3 | Propuesta técnica | Pendiente | | |
| J.2 | Capacidad para gestionar aproximadamente 25.000 tarjetas Gift Card anuales | Servicio | T14.3 | Propuesta técnica | Pendiente | | |
| J.3 | Capacidad para procesar entre 1.500 y 2.500 rendiciones mensuales | Servicio | T14.3 | Propuesta técnica | Pendiente | | |
| J.4 | Capacidad para procesar aproximadamente 18.000 a 30.000 rendiciones anuales | Servicio | T14.3 | Propuesta técnica | Pendiente | | |
| J.5 | Capacidad para soportar un crecimiento mínimo de 30% sobre los volúmenes referenciales | Servicio | T14.3 | Propuesta técnica | Pendiente | | |
| J.6 | Crecimiento de 30% sin costos adicionales para el Servicio | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 3.4 | |
| J.7 | Escalabilidad sin requerir reemplazos de infraestructura o cambios de arquitectura | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, secciones 3.1 y 3.4 | |
| J.8 | Escalabilidad sin interrupciones relevantes del servicio | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, secciones 3.4 y 6.1 | |
| J.9 | Incorporación de nuevos usuarios, perfiles y unidades organizacionales | Mixto | T1.3, T1.4, T1.5 | 1 | Construido | `/administracion/usuarios`, `/administracion/roles` y `/administracion/unidades` (llegan a la DEMO al cerrar la fase 1) | |
| J.10 | Incremento de la cantidad de tarjetas administradas y rendiciones procesadas | Mixto | T2.4, T14.3 | 3 | Pendiente | | |
| J.11 | Incremento de la capacidad de almacenamiento documental | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 3.4 | |
| J.12 | Incorporación de nuevas reglas de negocio, flujos de aprobación y parametrizaciones | Mixto | T1.7, T5.1 | 21 | Construido | `/administracion/flujos` (flujos de aprobación nuevos o cambiados, que rigen para las rendiciones que se envían después), `/administracion/parametros` (reglas como «Rendiciones parciales» o «Exige respaldo por gasto») y `/administracion/catalogos`, con historial (llegan a la DEMO al cerrar la fase 4) | |
| J.13 | Mantención de la trazabilidad histórica e integridad de los registros | Mixto | T0.2, T1.6 | 13 | Construido | Cadena de huellas de la bitácora, verificada cada día a la 01:30, con su resultado en `/auditoria/bitacora` (llega a la DEMO al cerrar la fase 1) | |

## K. Soporte técnico y niveles de servicio (SLA)

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| K.1 | Servicio formal de soporte técnico durante toda la vigencia contractual | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 5.1 | |
| K.2 | Mesa de ayuda mediante correo electrónico | Mixto | T7.3, T10.1 | 21 | Pendiente | El canal de correo existe desde T7.3: la bandeja de salida de `/administracion/correos`. Desde el 09/12, cada cambio de un ticket deja ahí su aviso a quien lo registró y a su responsable, con la plantilla «Cambio de ticket», y se envía al confirmar. El envío real espera la clave de Resend (T0.7) | |
| K.3 | Plataforma de tickets | Mixto | T10.1 | 21 | Construido | `/soporte`, con «Mis tickets» para quien registra y «Gestión de tickets» (`/soporte/gestion`) para soporte, con búsqueda, filtros y orden (llega a la DEMO al cerrar la fase 10) | |
| K.4 | Registro de incidencias | Mixto | T10.1 | 21 | Construido | `/soporte/nuevo` registra la incidencia con título, descripción, nivel, categoría y adjuntos (imágenes o PDF, varios a la vez), y la sección «Adjuntos» de `/soporte/[id]` los muestra con «Vista previa», «Descargar» y «Adjuntar archivos» (llega a la DEMO al cerrar la fase 10) | |
| K.5 | Seguimiento del estado de cada caso | Mixto | T10.1 | 21 | Construido | La columna «Estado» de `/soporte` y el estado en `/soporte/[id]`: Abierto, En atención, En espera del usuario, Resuelto o Cerrado, con «Responder», «Agregar comentario», «Resolver», «Cerrar» y «Reabrir» (llega a la DEMO al cerrar la fase 10) | |
| K.6 | Identificación del responsable asignado a cada caso | Mixto | T10.1 | 21 | Construido | «Responsable» en `/soporte`, `/soporte/gestion` y `/soporte/[id]`, con «Asignar responsable» para soporte (llega a la DEMO al cerrar la fase 10) | |
| K.7 | Historial de atención y cierre de incidentes | Mixto | T10.1 | 21 | Construido | «Historial de atención y cierre» en `/soporte/[id]`, con cada evento, su autor y su fecha, y la pestaña «Historial» con la bitácora (llega a la DEMO al cerrar la fase 10) | |
| K.8 | Soporte mínimo de lunes a viernes, en horario hábil, excluidos festivos | Servicio | T10.2 | 21 | Construido | «Horario hábil» en `/administracion/niveles-de-servicio` (lunes a viernes, de 09:00 a 18:00, parámetros `soporte.horario_inicio` y `soporte.horario_fin`) y los feriados en `/administracion/feriados`: los plazos de cada ticket cuentan solo en ese horario. El compromiso de servicio va en la propuesta técnica (T16.2) (llega a la DEMO al cerrar la fase 10) | |
| K.9 | Clasificación de incidentes en crítico, alto, medio y bajo | Mixto | T10.1 | 21 | Construido | «Nivel del incidente» en `/soporte/nuevo`, con la definición de cada nivel, y «Reclasificar» con motivo en `/soporte/[id]` (llega a la DEMO al cerrar la fase 10) | |
| K.10 | Incidente crítico: respuesta máxima 4 horas hábiles y solución máxima 24 horas hábiles | Mixto | T10.2 | 21 | Construido | Nivel Crítico en `/administracion/niveles-de-servicio` (4 horas hábiles y 24 horas hábiles, editables), y «Niveles de servicio» en `/soporte/[id]` con el vencimiento y el indicador de cumplimiento de la respuesta y de la solución; la columna y el filtro «Plazo» en `/soporte/gestion` (llega a la DEMO al cerrar la fase 10) | |
| K.11 | Incidente alto: respuesta máxima 8 horas hábiles y solución máxima 3 días hábiles | Mixto | T10.2 | 21 | Construido | Nivel Alto en `/administracion/niveles-de-servicio` (8 horas hábiles y 3 días hábiles, editables), y «Niveles de servicio» en `/soporte/[id]` con el vencimiento y el indicador de cumplimiento de la respuesta y de la solución; la columna y el filtro «Plazo» en `/soporte/gestion` (llega a la DEMO al cerrar la fase 10) | |
| K.12 | Incidente medio: respuesta máxima 1 día hábil y solución máxima 5 días hábiles | Mixto | T10.2 | 21 | Construido | Nivel Medio en `/administracion/niveles-de-servicio` (1 día hábil y 5 días hábiles, editables), y «Niveles de servicio» en `/soporte/[id]` con el vencimiento y el indicador de cumplimiento de la respuesta y de la solución; la columna y el filtro «Plazo» en `/soporte/gestion` (llega a la DEMO al cerrar la fase 10) | |
| K.13 | Incidente bajo: respuesta máxima 2 días hábiles y solución máxima 10 días hábiles | Mixto | T10.2 | 21 | Construido | Nivel Bajo en `/administracion/niveles-de-servicio` (2 días hábiles y 10 días hábiles, editables), y «Niveles de servicio» en `/soporte/[id]` con el vencimiento y el indicador de cumplimiento de la respuesta y de la solución; la columna y el filtro «Plazo» en `/soporte/gestion` (llega a la DEMO al cerrar la fase 10) | |
| K.14 | Disponibilidad mensual mínima de 99% | Servicio | T0.5, T10.3, T14.4 | Propuesta técnica | Pendiente | `/api/salud` guarda cada minuto en que responde al monitor con su token, y «Mes en curso» en `/soporte/disponibilidad` muestra la disponibilidad hasta ese momento contra la meta de 99 %. Falta que el monitor externo consulte con su token (persona, T0.5, `docs/operacion/despliegue.md`, «Monitor externo») y la disponibilidad de la DEMO (T14.4) (llega a la DEMO al cerrar la fase 10) | |
| K.15 | Entrega de informe mensual de disponibilidad | Servicio | T10.3 | 21 | Construido | «Informes mensuales» en `/soporte/disponibilidad`: la tarea `disponibilidad.informe` genera el informe de cada mes el día 1 a las 00:30, «Generar informe» genera el de un mes que falte, y «Descargar PDF» entrega el informe con su huella. Con datos reales cuando el monitor externo consulte con su token (persona, T0.5) (llega a la DEMO al cerrar la fase 10) | |
| K.16 | Comunicación de mantenciones programadas con mínimo 48 horas de anticipación | Mixto | T10.3 | 21 | Construido | «Publicar aviso» en `/administracion/avisos/nuevo`: con menos de 48 horas el aviso queda «Fuera de plazo» y exige su justificación como constancia; la franja superior lo muestra a todos los usuarios, también en `/ingresar`, y `/mantencion` muestra el término estimado. Procedimiento en `docs/operacion/mantenciones.md` (llega a la DEMO al cerrar la fase 10) | |
| K.17 | Mantenciones realizadas preferentemente fuera del horario laboral | Servicio | T10.3, T16.2 | Propuesta técnica | Construido | Un aviso cuya ventana toca el horario de soporte queda marcado «En horario laboral» y exige justificación (`/administracion/avisos`); procedimiento en `docs/operacion/mantenciones.md`, «Planificar la ventana». Borrador: `docs/oferta/propuesta-tecnica.md`, sección 6.1 | |
| K.18 | Mantenciones sin afectar la integridad de la información | Servicio | T8.3, T10.3 | Propuesta técnica | Construido | Cada despliegue toma un respaldo cifrado y verificado antes de aplicar las migraciones, y no despliega si no puede respaldar (`docs/operacion/despliegue.md`). Llega a la DEMO al desplegar T8.3. El procedimiento de mantención exige ese respaldo y las migraciones probadas (`docs/operacion/mantenciones.md`, «Antes de empezar») | |
| K.19 | Mecanismos de respaldo y recuperación ante contingencias | Servicio | T8.3 | Propuesta técnica | Construido | `docker/demo/respaldar.sh`, `docker/demo/restaurar.sh` y la orden `respaldo` (`docs/operacion/respaldo.md` y `recuperacion.md`), con el ensayo de restauración del 09/12/2026. Llegan a la DEMO al desplegar T8.3 | |
| K.20 | Respaldos periódicos de la información | Servicio | T8.3 | Propuesta técnica | Construido | Temporizador diario a las 02:00 de Chile (`docker/demo/giftcard-respaldo.timer`) y almacén de respaldos en el bucket (`respaldos-gcs.ts`, `docker/demo/respaldo.sh`, `compose.bucket.yml`), probado con un bucket de mentira. Sale del servidor cuando la persona entrega la credencial del bucket | |
| K.21 | Procedimientos documentados de recuperación ante fallas | Servicio | T8.3 | Propuesta técnica | Construido | `docs/operacion/recuperacion.md`, con el ensayo de restauración del 09/12/2026 en el equipo de desarrollo. El ensayo en el servidor lo hace la persona al desplegar T8.3 | |
| K.22 | Mecanismos que aseguren integridad, disponibilidad y trazabilidad de los datos | Servicio | T1.6, T8.3 | Propuesta técnica | Construido | Huella SHA-256 de cada documento, que se comprueba al descargarlo; bitácora solo de inserción, con su cadena de huellas verificada cada día (`/auditoria/bitacora`); respaldos cifrados, autenticados y verificados al guardarlos (`docs/operacion/respaldo.md`, llegan a la DEMO al desplegar T8.3) | |
| K.23 | Entrega íntegra de la información al término del contrato, sin costo adicional | Servicio | T10.4 | Propuesta técnica | Construido | `pnpm exportar-todo --destino <carpeta>` (`scripts/exportar-todo.ts`) genera la carpeta `entrega-aaaa-mm-dd-hhmm` con la base, los documentos, los reportes y las bitácoras, un `LEEME.txt` y la huella SHA-256 de cada archivo, sin reemplazar una entrega anterior; en el servidor, el servicio `entrega` (`docs/operacion/entrega-de-informacion.md`). Ensayo del 09/12/2026 en la base del carril 2; en la DEMO lo corre la persona después de desplegar T10.4. Borrador: `docs/oferta/propuesta-tecnica.md`, sección 7 | |
| K.24 | Entrega de base de datos en formato interoperable | Servicio | T10.4 | Propuesta técnica | Construido | `base-de-datos/esquema-y-datos.sql`, que se carga en una base vacía de PostgreSQL con sus claves, restricciones e índices únicos, y un CSV por tabla (RFC 4180, UTF-8, nulo vacío y texto vacío entre comillas), sin las sesiones ni las credenciales. La prueba carga el SQL en un esquema vacío y compara con la base cada fila del SQL y de los CSV | |
| K.25 | Entrega de documentación asociada a rendiciones y respaldos | Servicio | T10.4 | Propuesta técnica | Construido | `pnpm exportar-todo`: cada documento va en la carpeta de su tarjeta, asignación, traspaso, lote de carga, rendición o ticket (los respaldos de un gasto, en la de su rendición), con `documentos/indice.csv`, una columna por vínculo y su huella comprobada (uno que falta o cambió queda marcado). Pruebas «K.25 …» de `tests/integracion/entrega-de-informacion.test.ts` y `tests/unitarias/entrega-de-informacion.test.ts`. La corrida sobre la base de la DEMO queda para después del despliegue (T10.4) | |
| K.26 | Entrega de reportes históricos | Servicio | T10.4 | Propuesta técnica | Construido | `reportes/`: cada reporte del catálogo, un archivo por año desde el primer registro, en Excel y en PDF con su fila «Total», y cada informe mensual de disponibilidad en PDF. H.4 a H.11 entran solos al sumarse al catálogo | |
| K.27 | Entrega de bitácoras de auditoría y trazabilidad | Servicio | T10.4 | Propuesta técnica | Construido | `bitacoras/`: la bitácora de auditoría completa, el registro de accesos y los movimientos de las tarjetas, en CSV, con la cadena de la bitácora verificada al generar el paquete | |

## L. Implementación y capacitación

| ID | Requisito | Tipo | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| L.1 | Configuración y parametrización inicial de la plataforma | Mixto | T1.7 | 21 | Construido | `/administracion/parametros`, `/administracion/catalogos` y `/administracion/estados` (llegan a la DEMO al cerrar la fase 1) | |
| L.2 | Creación de perfiles de usuario y roles | Mixto | T1.4 | 1 | Construido | `/administracion/roles/nuevo` (llega a la DEMO al cerrar la fase 1) | |
| L.3 | Configuración de flujos de aprobación | Mixto | T5.1 | 11 | Construido | `/administracion/flujos`, con «Nuevo flujo», «Editar», «Desactivar» y «Reactivar» y el historial de cada flujo (llega a la DEMO al cerrar la fase 4) | |
| L.4 | Parametrización de catálogos, estados y reglas de negocio | Mixto | T1.7, T2.2 | 21 | Construido | `/administracion/catalogos`, `/administracion/estados` y `/administracion/parametros`; la ficha de la tarjeta aplica las transiciones habilitadas y los subestados (llega a la DEMO al cerrar la fase 2) | |
| L.5 | Carga inicial de datos, cuando corresponda | Mixto | T1.3, T1.5, T2.3 | 3 | Construido | Cargas masivas desde Excel o CSV en `/administracion/unidades/carga-masiva`, `/administracion/usuarios/carga-masiva` y `/tarjetas/carga-masiva` (la de tarjetas llega a la DEMO al cerrar la fase 2) | |
| L.6 | Ejecución de pruebas funcionales | Servicio | T15.3 | Propuesta técnica | Pendiente | | |
| L.7 | Puesta en producción de la plataforma | Servicio | T0.5, T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 8.4 | |
| L.8 | Entrega de manual de usuario | Servicio | T10.5 | Propuesta técnica | Pendiente | | |
| L.9 | Entrega de manual de administrador | Servicio | T10.5 | Propuesta técnica | Pendiente | | |
| L.10 | Puesta en producción en plazo máximo de 30 días hábiles desde la fecha establecida en el Acta de Inicio | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, secciones 8.1 y 8.2 | |
| L.11 | Capacitación remota para administradores | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 9 | |
| L.12 | Capacitación de administradores con duración mínima de 4 horas | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 9 | |
| L.13 | Capacitación remota para usuarios finales | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 9 | |
| L.14 | Capacitación de usuarios finales con duración mínima de 4 horas | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 9 | |
| L.15 | Capacitación orientada a usuarios de asignación, rendición, revisión y aprobación | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 9 | |
| L.16 | Entrega de presentación utilizada en las capacitaciones | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 9 | |
| L.17 | Entrega de grabación de las sesiones remotas | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, sección 9 | |
| L.18 | Ejecución de capacitaciones dentro de los 10 días hábiles posteriores a la puesta en producción | Servicio | T16.2 | Propuesta técnica | Pendiente | Borrador: `docs/oferta/propuesta-tecnica.md`, secciones 8.2 y 9 | |

## Funcionalidades opcionales

| ID | Funcionalidad | Puntos | Tareas | Bloque del video | Estado | Evidencia | Minuto |
|---|---|---|---|---|---|---|---|
| O.1 | Integración con Microsoft Entra ID (Azure AD) o sistema corporativo equivalente | 10 | T0.7, T13.2 | 2 | Pendiente | | |
| O.2 | Autenticación Multifactor (MFA) | 8 | T13.1 | 2 | Pendiente | | |
| O.3 | Firma electrónica avanzada. El Servicio actualmente cuenta con FirmaGob. | 8 | T0.7, T13.3 | 12 | Pendiente | | |
| O.4 | Generación automática de actas o comprobantes en PDF | 4 | T3.4, T5.4, T6.2, T6.3, T6.4 | 4 | Pendiente | | |
| O.5 | Captura de documentos mediante dispositivo móvil | 4 | T4.3 | 7 | Construido | «Tomar foto» en el teléfono y «Continuar en el teléfono», con el código QR del gasto, en el computador, en `/rendiciones/[id]/gastos/[gastoId]` (llega a la DEMO al cerrar la fase 4) | |
| O.6 | Aplicación móvil Android/iOS | 7 | — | — | No se declara | Fuera de alcance | — |
| O.7 | Plataforma responsive para dispositivos móviles | 3 | T0.3 | 7 | Pendiente | | |
| O.8 | OCR para lectura automática de boletas y comprobantes | 8 | T0.7, T11.1 | 7 | Pendiente | | |
| O.9 | Dashboard ejecutivo configurable | 8 | T12.3 | 20 | Pendiente | | |
| O.10 | Indicadores de gestión en tiempo real | 6 | T12.1 | 20 | Pendiente | | |
| O.11 | Gráficos de uso y ejecución | 4 | T12.2 | 20 | Pendiente | | |
| O.12 | Reportes paramétricos | 6 | T12.4 | 15 | Pendiente | | |
| O.13 | Reportes personalizados | 6 | T12.5 | 15 | Pendiente | | |
| O.14 | Alertas automáticas por correo electrónico | 4 | T0.7, T7.3 | 17 | Construido | Cada alerta llega también por correo, con su tipo, registro, unidad, plazo y enlace directo, apenas la genera la tarea de cada hora; cada persona elige en `/mi-cuenta/notificaciones` si la recibe en la plataforma, por correo, al momento o en el resumen diario de las 08:00; `/administracion/correos` muestra la bandeja de salida con su estado y «Enviar alerta de prueba a mi correo», y en la DEMO limita los dominios y el total diario. El envío real espera la clave de Resend (T0.7). Llega a la DEMO al cerrar la fase 7 | |
| O.15 | Gestión documental avanzada | 7 | T11.2 | 19 | Pendiente | | |
| O.16 | Búsqueda avanzada de documentos | 7 | T11.3 | 19 | Pendiente | | |

Puntaje ofrecido: 93 de 100.
