# Roles, permisos y alcance

Requisitos que cubre: B.1, B.2, B.8, J.9, L.2.

Las bases piden «administración de usuarios mediante perfiles y roles» y «asignación de permisos diferenciados según funciones», pero no nombran los perfiles. Los de este documento son nuestra propuesta inicial. El modelo es configurable: el administrador puede crear, cambiar o quitar roles y permisos desde la plataforma, sin tocar código.

## Modelo

La autorización combina tres cosas:

1. **Permiso:** una acción sobre un módulo, con una clave fija definida en el código (por ejemplo `tarjetas.crear`).
2. **Rol:** un conjunto de permisos con nombre, editable desde `/administracion/roles`.
3. **Alcance:** la unidad organizacional sobre la que el usuario ejerce ese rol. Incluye a todas las unidades que dependen de ella.

Un usuario puede tener varios roles, cada uno con su propio alcance. Por ejemplo, la misma persona puede ser revisora en la Dirección Regional del Biobío y auditora a nivel nacional.

**Regla central:** para ejecutar una acción sobre un registro, el usuario necesita el permiso **y** que el registro pertenezca a una unidad dentro de su alcance para ese permiso. Las dos condiciones se comprueban en el servidor, en cada acción y en cada consulta. La exportación del listado de tarjetas y la de los reportes (T9.3) exigen además `reportes.exportar`, y el archivo trae solo los registros que están en el alcance de los dos permisos a la vez.

## Unidades organizacionales

Árbol de cuatro tipos:

```
Dirección Nacional
└── Dirección Regional (16)
    ├── Residencia Familiar (40 en total)
    └── Programa de Familias de Acogida (9 en total)
```

- El administrador agrega, edita y desactiva unidades desde `/administracion/unidades` (J.9).
- Cada unidad pertenece a una región, salvo la Dirección Nacional.
- Los centros de responsabilidad (D.1) son un catálogo ligado a una unidad.
- Desactivar una unidad no borra su historia: deja de aparecer para operaciones nuevas.

## Roles iniciales

| Rol | Quién lo usa | Alcance habitual | Qué hace |
|---|---|---|---|
| Administrador de plataforma | Unidad de Tesorería (contraparte técnica) | Nacional | Usuarios, roles, unidades, catálogos, parámetros, flujos de aprobación, autenticación y avisos |
| Gestión nacional | Tesorería de la Dirección Nacional | Nacional | Registra tarjetas adquiridas, las distribuye a regiones, ve todo el país, cierra tarjetas y emite reportes nacionales |
| Encargado regional | Administración y Soporte de la Dirección Regional | Su región | Recibe y custodia tarjetas, las asigna y entrega, registra reintegros, devoluciones y reemisiones, y emite reportes de su región |
| Responsable de rendición | Residencia Familiar o Programa de Familias de Acogida | Su unidad | Recibe tarjetas, registra gastos, adjunta respaldos, envía rendiciones y corrige observaciones |
| Revisor | Dirección Regional | Su región | Revisa rendiciones: acepta, observa o rechaza gastos y devuelve para corrección |
| Aprobador | Jefatura regional o nacional | Su región o nacional | Aprueba el nivel final y firma |
| Auditor | Control interno, fiscalización | Nacional o regional | Solo consulta: bitácora, accesos, reportes y documentos |
| Soporte del proveedor | Mesa de ayuda del proveedor | Nacional | Atiende tickets, publica avisos de mantención e informes de disponibilidad. No opera tarjetas ni rendiciones |

Los ocho roles vienen marcados como «de sistema»: se pueden editar sus permisos, pero no eliminarlos. Tampoco se renombran ni se desactivan, porque la semilla los reconoce por su nombre. El administrador puede crear todos los roles adicionales que necesite (L.2). Un rol creado por el administrador se desactiva cuando nadie lo tiene vigente, y se puede reactivar. Un rol desactivado no da permisos.

## Catálogo de permisos

Las claves son fijas. La pantalla de roles las muestra agrupadas por módulo, con su descripción en español.

| Módulo | Clave | Permite |
|---|---|---|
| Panel | `panel.ver` | Ver el panel de inicio |
| | `panel.personalizar` | Personalizar el panel propio |
| | `panel.definir_por_defecto` | Definir el panel por defecto de un rol |
| Tarjetas | `tarjetas.ver` | Ver listado y ficha |
| | `tarjetas.crear` | Registro individual |
| | `tarjetas.cargar_masivo` | Carga masiva |
| | `tarjetas.editar` | Editar datos antes de la primera asignación |
| | `tarjetas.ajustar_monto` | Ajustar el monto después de la primera asignación |
| | `tarjetas.cambiar_estado` | Bloquear, desbloquear, anular y cambiar el subestado |
| | `tarjetas.reemitir` | Registrar reemisión |
| | `tarjetas.cerrar` | Cierre definitivo |
| Asignaciones | `asignaciones.ver` | Ver asignaciones y traspasos |
| | `asignaciones.traspasar` | Traspasar custodia entre unidades |
| | `asignaciones.crear` | Asignar tarjetas |
| | `asignaciones.registrar_entrega` | Registrar la entrega |
| | `asignaciones.confirmar_recepcion` | Confirmar la recepción |
| | `asignaciones.anular` | Anular una asignación sin gastos |
| Rendiciones | `rendiciones.ver` | Ver rendiciones |
| | `rendiciones.crear` | Crear rendición y registrar gastos |
| | `rendiciones.enviar` | Enviar y reenviar a revisión |
| | `rendiciones.anular` | Anular un borrador |
| Revisión | `revision.ver` | Ver la bandeja de revisión |
| | `revision.revisar` | Aceptar, observar, rechazar gastos y devolver |
| | `revision.aprobar` | Aprobar el nivel que corresponde |
| | `revision.firmar` | Firmar el acta con firma electrónica |
| Saldos | `saldos.ver` | Ver saldos |
| | `saldos.registrar_reintegro` | Registrar reintegros |
| | `saldos.registrar_devolucion` | Registrar devoluciones de fondos |
| | `saldos.anular_movimiento` | Anular un movimiento registrado por error |
| Alertas | `alertas.ver` | Ver alertas y notificaciones |
| | `alertas.configurar` | Cambiar reglas de alerta |
| Documentos | `documentos.ver` | Consultar y previsualizar |
| | `documentos.descargar` | Descargar archivos y expedientes |
| | `documentos.cargar` | Cargar documentos y nuevas versiones |
| | `documentos.anular` | Anular un documento con motivo |
| Reportes | `reportes.ver` | Ver reportes |
| | `reportes.exportar` | Exportar a Excel y PDF |
| | `reportes.personalizar` | Crear reportes personalizados |
| Auditoría | `auditoria.ver_bitacora` | Consultar la bitácora |
| | `auditoria.ver_accesos` | Consultar el registro de accesos |
| | `auditoria.exportar` | Exportar bitácora y accesos |
| Soporte | `soporte.crear_ticket` | Registrar y seguir tickets propios |
| | `soporte.ver_todos` | Ver los tickets de su alcance |
| | `soporte.gestionar` | Asignar, responder, reclasificar y cerrar |
| | `soporte.publicar_avisos` | Publicar avisos de mantención e informes |
| Administración | `admin.usuarios` | Crear, editar, bloquear y desbloquear usuarios |
| | `admin.roles` | Crear y editar roles y permisos |
| | `admin.unidades` | Unidades y centros de responsabilidad |
| | `admin.catalogos` | Catálogos y estados |
| | `admin.parametros` | Parámetros y reglas de negocio |
| | `admin.flujos` | Flujos de aprobación |
| | `admin.autenticacion` | Proveedores de inicio de sesión y firma |
| | `admin.correos` | Bandeja de salida de correos |

Al agregar un módulo o una acción nueva, se agrega su permiso aquí y en `src/server/permisos/catalogo.ts`.

## Matriz inicial de roles y permisos

Leyenda: ● tiene el permiso. Los permisos de administración solo los tiene el administrador, salvo donde se indica.

| Grupo de permisos | Admin. | Gestión nacional | Encargado regional | Responsable de rendición | Revisor | Aprobador | Auditor | Soporte |
|---|---|---|---|---|---|---|---|---|
| Panel (ver y personalizar) | ● | ● | ● | ● | ● | ● | ● | ● |
| Panel: definir el panel por defecto de un rol (O.9) | ● | | | | | | | |
| Tarjetas: ver | ● | ● | ● | ● | ● | ● | ● | |
| Tarjetas: crear, carga masiva, editar, ajustar monto | | ● | ● | | | | | |
| Tarjetas: cambiar estado, reemitir | | ● | ● | | | | | |
| Tarjetas: cerrar | | ● | ● | | | | | |
| Asignaciones: ver | ● | ● | ● | ● | ● | ● | ● | |
| Asignaciones: traspasar, crear, entregar, anular | | ● | ● | | | | | |
| Asignaciones: confirmar recepción | | | ● | ● | | | | |
| Rendiciones: ver | ● | ● | ● | ● | ● | ● | ● | |
| Rendiciones: crear, enviar, anular borrador | | | | ● | | | | |
| Revisión: ver y revisar | | | | | ● | ● | | |
| Revisión: aprobar y firmar | | | | | | ● | | |
| Saldos: ver | ● | ● | ● | ● | ● | ● | ● | |
| Saldos: reintegros, devoluciones, anular movimiento | | ● | ● | | | | | |
| Alertas: ver | ● | ● | ● | ● | ● | ● | ● | |
| Alertas: configurar | ● | | | | | | | |
| Documentos: ver y descargar | ● | ● | ● | ● | ● | ● | ● | |
| Documentos: cargar | | ● | ● | ● | | | | |
| Documentos: anular | | ● | ● | | | | | |
| Reportes: ver y exportar | ● | ● | ● | ● | ● | ● | ● | |
| Reportes: personalizar | ● | ● | ● | | | | ● | |
| Auditoría: bitácora, accesos, exportar | ● | | | | | | ● | |
| Soporte: crear ticket | ● | ● | ● | ● | ● | ● | ● | ● |
| Soporte: ver todos | ● | | | | | | | ● |
| Soporte: gestionar tickets | | | | | | | | ● |
| Soporte: publicar avisos e informes | ● | | | | | | | ● |
| Administración (todos) | ● | | | | | | | |

La semilla carga esta matriz. Después es un dato editable, no código.

Un permiso nuevo que se separa de otro se agrega una sola vez, cuando aparece en el catálogo, a los roles que tienen el permiso del que se separa, con un evento de la plataforma en la bitácora por cada rol. Después es un dato editable como los demás: si el administrador lo quita, no vuelve. Desde T2.4, `tarjetas.ajustar_monto` se separa de `tarjetas.editar` (decisión de la persona, 07/12).

## Reglas de alcance

| Dato | Cómo se determina su unidad |
|---|---|
| Tarjeta | Unidad que la custodia en ese momento. Además la ve toda unidad que la custodió antes (para no perder la trazabilidad): desde T3.1, la unidad de origen de cualquiera de sus movimientos. Esa unidad ve la ficha, la trazabilidad, la cadena de custodia y los historiales, pero no actúa sobre la tarjeta: toda acción exige el alcance sobre la unidad que la custodia. Registrarla exige `tarjetas.crear` sobre la unidad que la custodiará (RN-18). Editarla exige `tarjetas.editar`, y ajustar su monto `tarjetas.ajustar_monto`, sobre la unidad que la custodia (T2.4). Exportar el listado exige `reportes.exportar` y `tarjetas.ver`, y el archivo trae solo las tarjetas que el usuario ve: su encabezado no nombra una unidad ni un lote de carga fuera de su alcance (supuesto de T2.4). En la cadena de custodia (T3.5), cada comprobante muestra siempre su título y su folio, como la trazabilidad; enlaza al traspaso o a la asignación solo con `asignaciones.ver`, y ofrece su PDF solo con `documentos.descargar`, sobre la unidad de origen o la de destino del registro |
| Lote de carga masiva | La unidad común más baja de las unidades que custodian sus tarjetas al cargarlo (supuesto de T2.3). Cargar exige `tarjetas.cargar_masivo` sobre la unidad de cada fila: una fila de una unidad fuera de alcance tiene el mismo error que una unidad que no existe. Ver los lotes y anular uno exigen `tarjetas.cargar_masivo` sobre la unidad del lote, y la máquina de estados exige además `tarjetas.cambiar_estado` sobre la unidad que custodia cada tarjeta |
| Asignación | Unidad de origen y unidad de destino. Verla exige `asignaciones.ver` sobre una de las dos. Crearla exige `asignaciones.crear` sobre la unidad de origen, la que custodia las tarjetas; el centro de responsabilidad es de esa unidad o de una que depende de ella, y el responsable se elige entre los usuarios activos cuya unidad principal está en el alcance de `asignaciones.crear`. Anularla exige `asignaciones.anular` sobre la unidad de origen, adonde vuelven las tarjetas (supuestos de T3.2). Registrar la entrega exige `asignaciones.registrar_entrega` sobre la unidad de destino, que custodia las tarjetas, y quién entrega se elige entre los usuarios activos cuya unidad principal está en el alcance de ese permiso. Confirmar la recepción exige `asignaciones.confirmar_recepcion` sobre la unidad de destino y ser quien recibió las tarjetas: nadie la confirma por otra persona (supuestos de T3.3) |
| Beneficiario | Su unidad: la residencia o el programa. Se ve solo dentro de las asignaciones y de las fichas de sus tarjetas, que tienen su propio alcance (T3.2). Su código es único dentro de la unidad: la asignación lo busca y lo registra en la unidad de destino, y nunca enlaza el beneficiario de otra unidad (corrección de la revisión de T3.2) |
| Traspaso de custodia | Unidad de origen y unidad de destino. Verlo exige `asignaciones.ver` sobre una de las dos; registrarlo, `asignaciones.traspasar` sobre las dos. Quién entrega y quién recibe se eligen entre los usuarios activos cuya unidad principal está en el alcance de `asignaciones.traspasar` (supuestos de T3.1) |
| Rendición, gasto | Unidad del responsable que rinde. Desde T4.2, la unidad que custodia la tarjeta al crear la rendición, que es la de destino de su asignación vigente, y no la unidad principal del responsable, que puede ser una superior (T3.2). El gasto es de la unidad de su rendición. Verla exige `rendiciones.ver` sobre esa unidad; fuera de alcance, «no encontrado». Crearla y agregar, editar o quitar sus gastos exige `rendiciones.crear` sobre esa unidad y ser la persona a cargo de la tarjeta desde la entrega: nadie rinde por otra persona. Anular un borrador exige `rendiciones.anular` sobre esa unidad, y lo puede hacer otra persona con ese permiso, para que un borrador no quede abierto si quien rinde ya no está. La rendición enlaza a la tarjeta solo con `tarjetas.ver`, y a la asignación solo con `asignaciones.ver`, sobre esa unidad (supuestos de T4.2). Enviarla a revisión exige `rendiciones.enviar` sobre esa unidad y ser quien rinde (T4.4). Su comprobante de rendición enviada se ve y se descarga con `documentos.ver` y `documentos.descargar` sobre esa unidad. La pestaña «Gastos» de la ficha de la tarjeta (T4.5) exige `tarjetas.ver` y `rendiciones.ver`, y trae solo los gastos de las rendiciones de las unidades del alcance de `rendiciones.ver`: una unidad que custodió antes la tarjeta la sigue viendo, pero no los gastos que rindió otra unidad (supuesto de T4.5) |
| Documento | Unidad del registro al que está vinculado. Desde T3.4, el documento de una asignación o de un traspaso se consulta y se verifica con `documentos.ver`, y se descarga con `documentos.descargar`, sobre la unidad de origen o la de destino del registro, como el registro mismo. Fuera de alcance, «no encontrado», también al verificar un código. Desde T4.1, cargar un documento en una tarjeta exige `documentos.cargar` sobre la unidad que la custodia; el documento de una tarjeta se ve (vista previa) con `documentos.ver` y se descarga con `documentos.descargar` sobre una unidad que ve la tarjeta, y el archivo original de un lote, sobre la unidad del lote. Desde T8.1, el repositorio (`/documentos`) y las pestañas «Documentos» de la tarjeta y de la asignación listan, con `documentos.ver`, los documentos de ese mismo alcance, filtrados dentro de la consulta, y ofrecen «Descargar» solo en los que el usuario puede descargar; todo documento de una rendición, con la unidad de la rendición. Desde T4.3, un respaldo de una rendición o de uno de sus gastos es de la unidad de la rendición: lo carga solo quien rinde, con `documentos.cargar` sobre esa unidad, mientras la rendición está en borrador y el gasto, registrado; se ve con `documentos.ver` y se descarga con `documentos.descargar` sobre esa unidad. La página del gasto y la pestaña «Documentos» de la rendición exigen `rendiciones.ver`, y muestran los respaldos solo con `documentos.ver` sobre la unidad de la rendición (supuestos de T4.3) |
| Movimiento de saldo | Unidad que custodia o custodió la tarjeta |
| Alerta | Unidad del registro que la origina. El centro de alertas muestra las de las unidades en el alcance de `alertas.ver` (RN-96). Cada notificación es de su destinatario: la ve y la marca como leída solo esa persona, con `alertas.ver`; la de otra persona responde «no encontrado». Las reglas de alerta valen para toda la institución: se consultan y se editan con `alertas.configurar` de alcance nacional, y sin ese alcance responden «sin permiso» (supuestos de T7.2) |
| Ticket | Unidad de quien lo creó. Desde T10.1, la unidad principal de quien lo registra, al registrarlo. Quien lo registró lo ve y lo comenta con `soporte.crear_ticket`, con cualquier alcance. Soporte lo ve con `soporte.ver_todos` y lo atiende con `soporte.gestionar`, cada uno sobre la unidad del ticket; el responsable se elige entre las personas activas con `soporte.gestionar` sobre esa unidad. Para los demás, «no encontrado» (supuestos de T10.1). Desde K.4, sus adjuntos: los adjuntan quien registró el ticket y soporte con `soporte.gestionar` sobre su unidad, mientras el ticket no está cerrado, y los ven y descargan quienes ven el ticket, siempre con `soporte.crear_ticket` y sin los permisos de documentos; para los demás, «no encontrado». Los adjuntos no se entregan con `documentos.ver` ni `documentos.descargar`, y no están en el repositorio (supuestos de K.4) |
| Aviso de mantención e informe de disponibilidad | Toda la institución. Publicar, autorizar, cancelar y finalizar un aviso, y generar un informe, exigen `soporte.publicar_avisos` de alcance nacional; sin ese alcance, «sin permiso». La disponibilidad, las mantenciones programadas y los informes los ve y los descarga todo usuario con `soporte.crear_ticket`, con cualquier alcance. La franja de los avisos vigentes se muestra a todos los usuarios, también antes de ingresar (supuestos de T10.3) |
| Nivel de servicio y feriado | Toda la institución, como los parámetros: la tabla de niveles de servicio y los feriados se consultan y se cambian con `admin.parametros` de alcance nacional. Sin ese alcance, la pantalla y las acciones responden «sin permiso». El cálculo de los vencimientos de un ticket los lee sin filtro, porque rigen para todos los tickets (supuestos de T10.2) |
| Bitácora y accesos | Sin filtro de unidad: se controla solo por permiso. Exportarlos exige `auditoria.exportar` y además el permiso para consultarlos. El historial de una ficha (`docs/06`, regla 8) lo ve quien puede ver la ficha (supuesto de T1.6) |
| Unidad organizacional, centro de responsabilidad | La propia unidad; la del centro, en su caso |
| Rol y su matriz de permisos | Toda la institución: se consultan, crean, editan y desactivan con `admin.roles` de alcance nacional. Sin ese alcance, la pantalla y las acciones responden «sin permiso» |
| Flujo de aprobación | Toda la institución, como los roles: se consultan, crean, editan, desactivan y reactivan con `admin.flujos` de alcance nacional. Sin ese alcance, la pantalla y las acciones responden «sin permiso» (T5.1). Desactivar un rol que usa un nivel de un flujo activo no se impide: la ficha y el listado del flujo avisan que nadie puede resolver ese nivel |
| Asignación de un rol a un usuario | Su unidad de alcance. Asignar y quitar exigen `admin.usuarios` sobre esa unidad. Un rol que da algún permiso de administración (`admin.*`) solo lo asigna o lo quita quien además tiene `admin.roles` con alcance nacional: así nadie con alcance regional crea otros administradores |
| Usuario | Su unidad principal. Verlo y administrarlo exige `admin.usuarios` sobre esa unidad; cambiarle la unidad exige el permiso también sobre la nueva |
| Catálogo, estado, transición y parámetro | Toda la institución, como los roles: los catálogos (desde T2.1, también proveedores, orígenes de adquisición, imputaciones presupuestarias y cuentas contables), los estados y las transiciones se administran con `admin.catalogos`, y los parámetros con `admin.parametros`, los dos de alcance nacional. Sin ese alcance, la pantalla y las acciones responden «sin permiso». Las consultas que ofrecen los valores activos de un catálogo o muestran las etiquetas de los estados reciben el usuario y el permiso de la pantalla que los usa, y lo comprueban (decisión de la persona, 07/12). El registro de tarjetas crea en el momento un proveedor o un origen de adquisición con `tarjetas.crear`, con cualquier alcance: valen para toda la institución (supuesto de T2.1) |

- Toda consulta de lectura recibe el contexto del usuario y filtra por alcance. No existe ninguna consulta «sin alcance» accesible desde la interfaz.
- Un registro fuera del alcance se responde como «no encontrado» (404), no como «sin permiso», para no revelar que existe.
- Los reportes y los indicadores aplican el mismo filtro.

## Segregación de funciones

Reglas fijas, que ningún rol puede saltarse:

1. Quien creó o envió una rendición no puede revisarla ni aprobarla.
2. Una misma persona no puede aprobar dos niveles de la misma rendición.
3. Un usuario no puede cambiar sus propios roles, ni los permisos de un rol que tiene vigente, ni desbloquearse a sí mismo. Tampoco puede bloquearse ni desactivarse a sí mismo (supuesto: así nadie deja su propia cuenta fuera por error).
4. Nadie, ni el administrador, puede editar o borrar la bitácora.

La regla 2 se puede relajar con el parámetro `revision.permite_mismo_aprobador_en_niveles`, que por defecto está en falso.

Las reglas 1 a 3 están en `src/server/permisos/segregacion.ts`. La 3 rige desde T1.4 para los roles y desde T1.5 para el bloqueo, el desbloqueo y la desactivación; la 1 y la 2 las aplica la revisión (T5.2); la 4 la garantiza la base de datos (T1.6).

## Ciclo de vida del usuario

| Acción | Quién | Efecto | Requisito |
|---|---|---|---|
| Crear | Administrador | Queda activo, con una contraseña temporal que define el administrador, y debe cambiarla en el primer ingreso | B.1 |
| Carga masiva de usuarios | Administrador | Archivo Excel o CSV con vista previa: nombre, correo, cargo, código de la unidad principal y, si se quiere, un rol con alcance en esa unidad. Se guardan todos o ninguno. El archivo no lleva contraseñas: cada persona define la suya con el enlace de recuperación | L.5, J.9 |
| Editar datos y roles | Administrador | Queda en la bitácora con valores anterior y nuevo | B.1, B.2 |
| Bloquear | Administrador, con motivo | No puede ingresar y sus sesiones se cierran en el acto | B.8 |
| Desbloquear | Administrador | Vuelve a poder ingresar. Levanta también el bloqueo automático | B.8 |
| Bloqueo automático | Sistema | Tras 5 intentos fallidos, por 15 minutos (parámetros) | B.3, B.8 |
| Desactivar | Administrador, con motivo | Baja lógica: conserva su historia, no puede ingresar y sus sesiones se cierran | B.1 |
| Reactivar | Administrador | Vuelve a quedar activo (supuesto: las bases no lo piden, pero sin él una baja por error no tendría vuelta) | B.1 |
| Forzar el cambio de contraseña | Administrador | Debe cambiarla en el próximo ingreso | B.7 |
| Restablecer contraseña | Administrador o el propio usuario | Enlace de un solo uso por correo | B.7 |
| Cerrar sesiones | Administrador | Revoca las sesiones abiertas del usuario | B.3 |

No existe registro público de usuarios. No existe borrado de usuarios.

Las cuentas de demostración (`esCuentaDemo`, `docs/09-datos-demo.md`) no se editan, no se bloquean ni se desactivan, y nadie les cambia la contraseña, el correo ni los roles, ni les fuerza el cambio de contraseña, ni les cierra las sesiones desde la administración. Tampoco reciben el enlace de recuperación (`docs/08-seguridad.md`, sección 12).

## Cómo se implementa

- `src/server/permisos/catalogo.ts`: lista de permisos con su clave, módulo y descripción. Al iniciar, el servidor la copia a la tabla `permiso`, y también la semilla: agrega las claves nuevas y actualiza el módulo y la descripción de las que existen. Una clave nueva que se separa de otra (`PERMISOS_DE_ORIGEN`) se da a los roles que tienen la de origen (ver «Matriz inicial de roles y permisos»).
- `src/server/sesion.ts`: devuelve el contexto del usuario (identidad, permisos efectivos y unidades de alcance por permiso). Se calcula una vez por petición, con los roles vigentes y activos del usuario: sus permisos se suman, y el alcance de cada permiso son las unidades de las asignaciones cuyo rol lo da. El alcance de cada permiso es la lista de rutas materializadas de sus unidades raíz (`/nac/r08/`): el rol guarda la unidad, y su ruta se lee al armar el contexto, porque cambia si cambia un código. El contexto lleva también los nombres de esos roles, para la bitácora.
- `src/server/permisos/verificar.ts`: funciones `exigirPermiso(ctx, clave)` y `exigirAlcance(ctx, clave, ruta)`, que exige que la ruta de la unidad del registro empiece con alguna ruta del alcance. Lanzan un error tipificado que el cliente de acciones convierte en respuesta y en evento de bitácora con resultado «Denegado». `unidadesEnAlcance(ctx, clave)` entrega el mismo filtro para aplicarlo dentro de las consultas. `exigirPermisoNacional(ctx, clave)` exige el permiso con alcance en la Dirección Nacional, para lo que vale en toda la institución, como los roles.
- Una pantalla que exige un permiso que el usuario no tiene responde 403 con `forbidden()` de Next.js y muestra «No tiene permiso para esta acción».
- El menú lateral muestra solo las entradas cuyo permiso tiene el usuario (`admin.*` es cualquier permiso de administración), y los botones se muestran según los permisos. Eso es solo comodidad: la comprobación real está en el servidor.
- El archivo `src/proxy.ts` solo redirige a `/ingresar` cuando no hay cookie de sesión. No autoriza nada.

## Pruebas obligatorias

1. Por cada acción de servidor, una prueba que la ejecuta sin el permiso y espera el rechazo.
2. Por cada consulta de listado, una prueba con dos usuarios de regiones distintas que confirma que ninguno ve datos del otro.
3. Acceso directo por URL a un registro de otra región: responde 404.
4. Las cuatro reglas de segregación de funciones.
