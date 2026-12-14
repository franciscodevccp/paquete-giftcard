# Reglas de negocio

Este documento define cómo se comporta la plataforma: estados, transiciones, cálculos, validaciones y plazos. Cada regla lleva un código (`RN-nn`) para citarla en el código y en las pruebas.

Las bases dicen **qué** debe permitir la plataforma. El **cómo** de este documento es nuestro diseño. Donde hay un supuesto sin confirmar por el Servicio se indica su código (`S-nn`), que remite a `docs/13-pendientes-foro.md`. Por eso casi todo es un parámetro o un catálogo y no una constante en el código.

## 1. Ciclo de vida de una tarjeta

```
Adquisición → Registro → [Traspaso de custodia] → Asignación → Entrega → Gastos
→ Rendición → Revisión → Aprobación → Reintegros y devoluciones → Cierre definitivo
```

Cada paso deja un `MovimientoTarjeta` y un evento en la bitácora. La ficha de la tarjeta muestra la secuencia completa (requisito A.2).

### 1.1 Estados (C.8)

| Estado | Significado | Origen |
|---|---|---|
| Disponible | Registrada y en custodia de una unidad, sin asignar | Bases |
| Asignada | Asignada a un centro de responsabilidad y a un responsable | Bases |
| Rendida | Su rendición final fue resuelta | Bases |
| Anulada | Dejada sin efecto por error de registro u otro motivo | Bases |
| Bloqueada | Suspendida temporalmente (extravío, robo, revisión) | Bases |
| Reintegrada | Su saldo no utilizado fue reintegrado | Bases |
| Vencida | Pasó su fecha de vencimiento | Bases |
| Reemitida | Fue reemplazada por una tarjeta nueva | Nuestro («entre otros») |
| Cerrada | Cierre definitivo: sin rendiciones abiertas ni saldos por recuperar | Nuestro («cierre definitivo», A.2) |

Además, cada estado admite **subestados** que el administrador define en un catálogo (por ejemplo «En tránsito» o «Extraviada»). Los subestados clasifican; no cambian la lógica.

### 1.2 Transiciones permitidas

| RN | Desde | Hacia | Acción | Condiciones |
|---|---|---|---|---|
| RN-01 | (nueva) | Disponible | Registro individual o carga masiva | Identificador único |
| RN-02 | Disponible | Asignada | Crear asignación | Sin vencer; en custodia de una unidad del alcance del usuario. Motivo obligatorio: la finalidad de la asignación (D.4) |
| RN-03 | Disponible | Anulada | Anular | Motivo obligatorio |
| RN-04 | Disponible, Asignada | Bloqueada | Bloquear | Motivo obligatorio. Guarda el estado previo |
| RN-05 | Bloqueada | Estado previo | Desbloquear | Motivo obligatorio |
| RN-06 | Bloqueada | Anulada | Anular | Solo si no tiene gastos. Motivo obligatorio |
| RN-07 | Disponible, Asignada, Bloqueada | Vencida | Tarea diaria | Fecha de vencimiento anterior a hoy |
| RN-08 | Asignada | Disponible | Anular asignación | Sin gastos registrados. Motivo obligatorio |
| RN-09 | Asignada, Vencida | Rendida | Resolución de la rendición final | Rendición final aceptada o rechazada |
| RN-10 | Asignada, Bloqueada, Vencida | Reemitida | Registrar reemisión | Crea la tarjeta nueva con el saldo disponible. Motivo obligatorio (RN-86) |
| RN-11 | Disponible, Asignada, Rendida, Vencida | Reintegrada | Registrar reintegro | Tras el reintegro, el saldo disponible queda en cero y la tarjeta no tiene rendiciones abiertas. Motivo obligatorio (RN-78) |
| RN-12 | Rendida, Reintegrada, Reemitida | Cerrada | Cierre definitivo | Sin rendiciones abiertas y saldo por recuperar igual a cero. Motivo obligatorio |
| RN-13 | Anulada, Cerrada | (ninguna) | | Estados finales |

- Toda transición manual exige el permiso correspondiente y deja usuario, fecha, motivo y estado anterior.
- Una transición que no está en la tabla se rechaza en el servicio, aunque la interfaz no la ofrezca.
- La tabla vive en `TransicionConfig`, una fila por cada par de estados (RN-02 a RN-12; RN-05 son dos filas, de Bloqueada a Disponible y a Asignada). El administrador puede deshabilitar transiciones manuales, pero no crear transiciones que rompan los cálculos de saldo. Toda transición manual exige motivo y el administrador no lo quita (C.8): lo indica quien hace el cambio y, en RN-02, es la finalidad de la asignación (D.4). Las automáticas (RN-07 y RN-09) no se deshabilitan, y la plataforma registra su motivo (`/administracion/estados/transiciones`, T1.7).
- El cambio de estado usa control de versión: si dos usuarios actúan a la vez sobre la misma tarjeta, el segundo recibe un aviso y debe recargar.

Supuestos de T2.2, porque las bases no lo fijan:

- Bloquear y anular piden el motivo de su catálogo («Motivos de bloqueo» y «Motivos de anulación»), y el detalle escrito es obligatorio si el motivo es «Otro». Desbloquear y «Cambiar subestado» piden el motivo escrito. El motivo escrito tiene de 10 a 500 caracteres.
- Desbloquear vuelve al estado previo que guardó el bloqueo (RN-05).
- Al cambiar de estado se puede elegir un subestado del estado nuevo; si no se elige, la tarjeta queda sin subestado. «Cambiar subestado» lo cambia o lo quita sin cambiar el estado, con `tarjetas.cambiar_estado` y motivo, y deja un movimiento.
- La condición de RN-06 («solo si no tiene gastos») se comprueba desde que existen los gastos (T4.2).
- RN-07 la aplica la tarea diaria `tarjetas.vencer` a las 00:10, hora de Chile: una tarjeta que vence el 07-12 pasa a Vencida el 08-12. Si estaba Bloqueada, pierde su estado previo. El motivo que registra la plataforma es «Pasó su fecha de vencimiento».

### 1.3 Registro

| RN | Regla |
|---|---|
| RN-14 | El identificador es obligatorio y único en toda la plataforma. Se normaliza quitando espacios y pasando a mayúsculas antes de comparar (C.7) |
| RN-15 | Son obligatorios: proveedor, origen de la adquisición (orden de compra, convenio o proyecto), monto, imputación presupuestaria, cuenta contable y fecha de adquisición (C.3 a C.6) |
| RN-16 | El monto es un entero mayor que cero. Después de la primera asignación solo cambia con un ajuste que exige motivo y permiso (C.5) |
| RN-17 | Nunca se pide ni se guarda la clave, el PIN o el código de canje |
| RN-18 | La tarjeta nace en custodia de la unidad indicada en el formulario o en el archivo |

Supuestos de T2.1, porque las bases no lo fijan:

- La fecha de adquisición no puede ser posterior a hoy, en hora de Chile.
- No se registra una tarjeta que ya venció: si se indica la fecha de vencimiento, no puede ser anterior a hoy ni a la fecha de adquisición.
- El monto llega hasta $999.999.999.
- Después de registrar, la pantalla lleva a la ficha de la tarjeta (desde T2.4; antes, el formulario quedaba listo para otra tarjeta).

Supuestos y decisiones de T2.4 (edición y ajuste del monto, C.5):

- «Editar» cambia los datos del registro de una tarjeta Disponible o Bloqueada que nunca fue asignada, es decir, sin un movimiento «Asignación»: identificador, proveedor, origen, monto, imputación, cuenta contable y fechas, con las reglas del registro. La unidad que custodia no se edita: cambia con el traspaso de custodia (T3.1). Un proveedor, origen, imputación o cuenta desactivado se conserva si la tarjeta ya lo tenía. Exige `tarjetas.editar`.
- «Ajustar monto» cambia el monto de una tarjeta que ya fue asignada, salvo si está Anulada, Cerrada, Reemitida o Reintegrada. Pide el monto nuevo, distinto del actual, y un motivo escrito de 10 a 500 caracteres. Exige `tarjetas.ajustar_monto` (decisión de la persona, 07/12). Desde la fase 4, el monto nuevo tampoco puede dejar el saldo disponible bajo cero (RN-69).
- Todo cambio del monto, por «Editar» o por «Ajustar monto», deja un movimiento «Ajuste de monto» con el monto anterior y el nuevo (C.9) y su evento en la bitácora.
- Los dos comparan y aumentan la versión de la tarjeta: si otra persona la cambió, se pide recargar.
- Si la tarjeta no se edita, la pantalla explica por qué en lugar del formulario. Si ya fue asignada y su monto todavía se ajusta, remite a «Ajustar monto»; si no, nombra el estado que lo impide.
- Mientras no existan gastos, reintegros ni reemisiones (fases 4 y 6), el saldo disponible es igual al monto asignado: RN-69 con T, G y RI en cero.

### 1.4 Carga masiva (C.2, L.5)

| RN | Regla |
|---|---|
| RN-19 | Acepta `.xlsx` y `.csv` (separador coma o punto y coma, codificación UTF-8). La plantilla se descarga desde la misma pantalla |
| RN-20 | Columnas: identificador, RUT del proveedor, tipo y número de origen, monto, código de imputación, código de cuenta contable, fecha de adquisición, fecha de vencimiento (opcional) y código de la unidad que custodia |
| RN-21 | Primero se valida todo el archivo y se muestra una vista previa con los errores por fila y columna. No se guarda nada todavía |
| RN-22 | Se confirma solo si no hay errores. La confirmación crea todas las tarjetas en una sola transacción: entran todas o ninguna |
| RN-23 | Detecta duplicados dentro del archivo y contra la base |
| RN-24 | Cada carga queda como un `LoteCarga`, con su archivo original guardado. Un lote se puede anular completo mientras ninguna de sus tarjetas haya sido asignada |
| RN-25 | Límite de 5.000 filas por archivo (parámetro) |

Supuestos y decisiones de T2.3:

- Cada fila cumple las reglas del registro individual (RN-14 a RN-18 y los supuestos de T2.1). El proveedor, el origen, la imputación, la cuenta y la unidad deben existir y estar activos: la carga no crea proveedores ni orígenes.
- Las fechas se escriben como `dd-mm-aaaa`, `dd/mm/aaaa` o `aaaa-mm-dd`, o como fecha de Excel.
- Cada error indica su columna, y la vista previa lo muestra en su fila. Una fila que repite el identificador de una fila anterior del archivo tiene error; la primera no.
- Revisar el archivo no guarda nada. El lote se registra al confirmar, con su archivo, en la misma transacción que las tarjetas (decisión de la persona, 07/12).
- Como el archivo original se guarda, se rechaza completo si trae una columna cuyo encabezado nombra la clave, el PIN, el código de canje, la contraseña, el CVV o el CVC, aunque la carga no la lea (C.7). Las demás columnas que no son de la plantilla se ignoran.
- Anular un lote pide un motivo del catálogo de motivos de anulación. Cada tarjeta del lote que no esté anulada pasa a Anulada por la máquina de estados (RN-03 y RN-06), con su movimiento. Se rechaza el lote completo si alguna tarjeta fue asignada alguna vez o está en un estado desde el que no se anula.

## 2. Custodia, asignación y entrega

| RN | Regla |
|---|---|
| RN-26 | **Traspaso de custodia:** mueve tarjetas disponibles de una unidad a otra. Registra quién entrega, quién recibe y la fecha, y genera un comprobante. La tarjeta sigue disponible (D.6) |
| RN-27 | **Asignación:** destina una o varias tarjetas disponibles a un centro de responsabilidad (D.1), con un usuario responsable y, si corresponde, un beneficiario por tarjeta (D.2) |
| RN-28 | La finalidad se elige de un catálogo y admite detalle libre (D.4) |
| RN-29 | Al asignar, la tarjeta pasa a Asignada y se genera el comprobante de asignación con su folio (D.5) |
| RN-30 | **Entrega:** registra fecha, quién entrega y quién recibe (D.3). Desde ese momento el responsable tiene la custodia y empieza a correr el plazo de rendición |
| RN-31 | **Recepción:** el responsable confirma en la plataforma que recibió las tarjetas. No bloquea el flujo; queda como evidencia en la cadena de custodia |
| RN-32 | No se pueden registrar gastos en una tarjeta sin entrega registrada |
| RN-33 | Una asignación se anula solo si ninguna de sus tarjetas tiene gastos. Las tarjetas vuelven a Disponible, en custodia de la unidad de origen |
| RN-34 | La cadena de custodia no tiene vacíos: cada eslabón comienza donde terminó el anterior. Una prueba automática lo verifica para todas las tarjetas de la semilla |

Supuestos y decisiones de T3.1 (traspaso de custodia, RN-26):

- Se traspasan solo tarjetas Disponibles, todas de la misma unidad de origen: la que las custodia. Un traspaso lleva de 1 a 500 tarjetas, para que se registre en una sola transacción breve.
- La unidad de destino es una unidad activa distinta de la de origen. Registrar el traspaso exige `asignaciones.traspasar` con alcance sobre las dos.
- Quién entrega y quién recibe son dos usuarios activos distintos, con su unidad principal dentro del alcance de quien registra. Quien entrega pertenece a la unidad de origen o a una superior; quien recibe, a la de destino o a una superior.
- La fecha del traspaso es la de su registro, para que la cadena de custodia quede en orden. Nace Emitido. Las bases no piden confirmar ni anular un traspaso, así que Recibido y Anulado quedan en el modelo sin uso.
- La tarjeta sigue Disponible y conserva su subestado: cambia solo la unidad que la custodia, comparando y aumentando su versión. Si otra persona la cambió mientras tanto, el traspaso completo se rechaza y se pide recargar.
- Cada tarjeta deja su movimiento «Traspaso de custodia» y su evento en la bitácora, y el traspaso deja el suyo con su folio, todo en la misma transacción.
- El comprobante de traspaso es la ficha del traspaso, con su folio, que se puede imprimir. El PDF con código de verificación llega con el motor de PDF (T3.4, O.4), también para los traspasos ya registrados.
- Después del traspaso, la unidad de origen sigue viendo la tarjeta, sin poder actuar sobre ella (`docs/03-roles-y-permisos.md`, «Reglas de alcance»).

Supuestos y decisiones de T3.2 (asignación: RN-02, RN-08 y RN-27 a RN-29, RN-33):

- Se asignan tarjetas Disponibles y sin vencer, todas de la misma unidad de origen: la que las custodia. Sin vencer quiere decir que su fecha de vencimiento no es anterior a hoy en Chile: una tarjeta que vence hoy todavía se asigna. Una asignación lleva de 1 a 500 tarjetas, como un traspaso.
- Crearla exige `asignaciones.crear` sobre la unidad de origen y que la transición RN-02 esté habilitada.
- El centro de responsabilidad (D.1) es uno activo, de una unidad activa: la de origen o una que depende de ella. Su unidad es la unidad de destino de la asignación. Para llevar tarjetas a otra rama del árbol de unidades, primero se traspasan (RN-26).
- El responsable (D.2) es un usuario activo con su unidad principal en el alcance de `asignaciones.crear`, que pertenece a la unidad de destino o a una superior, como quien recibe un traspaso.
- El beneficiario (D.2, S-02) es opcional y se indica por tarjeta, solo con su código interno: de 2 a 10 letras, un guion y de 1 a 12 dígitos, por ejemplo `NNA-000123`, que se guarda en mayúsculas. Así el campo no admite un nombre ni un RUN. El código es único dentro de cada unidad: la asignación lo busca en la unidad de destino y, si no está, lo registra allí, con su evento en la bitácora; en otra unidad, el mismo código es otro beneficiario (corrección de la revisión de T3.2). Uno desactivado se rechaza.
- La finalidad (D.4, RN-28) es un valor activo de «Finalidades de asignación» y es el motivo de RN-02. Su detalle es libre, hasta 500 caracteres, y obligatorio, de 10 a 500, si la finalidad es «Otro», como el detalle de un motivo (sección 1.2).
- Al asignar, cada tarjeta pasa a Asignada sin subestado, queda en custodia de la unidad de destino y aumenta su versión. Si otra persona la cambió mientras tanto, la asignación completa se rechaza y se pide recargar. La unidad de origen sigue viendo la tarjeta, sin actuar sobre ella, como después de un traspaso.
- La asignación nace «Emitida», con folio `ASG-AAAA-NNNNNN` y la fecha de su registro. Guarda, por tarjeta, el beneficiario y el monto asignado de ese momento, que muestran su detalle y el listado. Cada tarjeta deja su movimiento «Asignación» y su evento, y la asignación el suyo, en la misma transacción.
- La custodia de la persona, la fecha de entrega y el plazo de rendición llegan con la entrega (T3.3, RN-30). El comprobante en PDF llega con T3.4: hasta entonces, el comprobante es el detalle de la asignación, con su folio, y se puede imprimir.
- «Anular asignación» (RN-08, RN-33) exige `asignaciones.anular` sobre la unidad de origen, que la transición RN-08 esté habilitada y un motivo de «Motivos de anulación de asignación»; con «Otro», el detalle es obligatorio. Todas sus tarjetas deben estar Asignadas, o Vencidas, y en custodia de la unidad de destino: una Bloqueada se desbloquea antes. Cada tarjeta Asignada vuelve a Disponible, sin subestado y en custodia de la unidad de origen, con su movimiento «Anulación de la asignación». Una Vencida vuelve también a la unidad de origen, pero sigue Vencida, con su subestado y su movimiento; su reintegro o su reemisión llegan con T6.2 y T6.3 (corrección de la revisión de T3.3: sin esto, una tarjeta que vencía antes de la entrega dejaba la asignación sin entrega ni anulación posibles). La asignación queda «Anulada» con el motivo, quién y cuándo, compara y aumenta su versión, y deja de ser la vigente de sus tarjetas, que se pueden volver a asignar. La condición «sin gastos» se comprueba desde que existen los gastos (T4.2).
- Una tarjeta cuya asignación se anuló «fue asignada»: «Editar» no vuelve, y su monto cambia con «Ajustar monto» (RN-16, supuesto de T2.4).

Supuestos y decisiones de T3.3 (entrega y recepción: RN-30 a RN-32 y S-04):

- «Registrar entrega» se hace una vez por asignación, con todas sus tarjetas, mientras está «Emitida». Exige `asignaciones.registrar_entrega` sobre la unidad de destino, que custodia las tarjetas. Todas deben estar Asignadas y en custodia de esa unidad: una Bloqueada se desbloquea antes, y una Vencida no se entrega. Tampoco una Asignada cuya fecha de vencimiento es anterior a hoy en Chile, aunque la tarea diaria todavía no la venza (entre las 00:00 y las 00:10); una que vence hoy todavía se entrega, como en la asignación. Con una tarjeta Vencida, se anula la asignación y se asignan de nuevo las demás (corrección de la revisión de T3.3). El detalle no ofrece «Registrar entrega» mientras algo lo impida, y dice qué, con el mismo mensaje que el servidor.
- La fecha de entrega (D.3) es un día que indica quien registra: por omisión hoy, nunca posterior a hoy ni anterior al día de la asignación, en Chile. Así se registra una entrega hecha antes de anotarla, y los gastos de esos días no quedan antes de la entrega (RN-36). El movimiento y el evento llevan la fecha y hora del registro, para que la cadena de custodia quede en orden.
- Quién recibe es el responsable de la asignación (RN-30, RN-31): la plataforma lo muestra y no se cambia, y debe tener la cuenta activa. Para entregar a otra persona, se anula la asignación y se asigna de nuevo.
- Quién entrega es un usuario activo, distinto de quien recibe, con su unidad principal en el alcance de `asignaciones.registrar_entrega`, que pertenece a la unidad de destino o a una superior (la de origen lo es). Por omisión, quien registra, si cumple.
- Al registrar la entrega, la asignación pasa a «Entregada» con la fecha, quién entrega, quién recibe y la fecha límite de rendición, y compara y aumenta su versión. Cada tarjeta queda a cargo del responsable, con la fecha de entrega y la fecha límite; sigue Asignada, con su subestado y en la unidad de destino; compara y aumenta su versión, y deja su movimiento «Entrega» y su evento. Si otra persona cambió la asignación o una tarjeta mientras tanto, la entrega completa se rechaza y se pide recargar.
- La entrega no se edita ni se deshace: si tiene un error, se anula la asignación (RN-33) y se asigna de nuevo.
- «Confirmar recepción» (RN-31) la hace solo quien recibió las tarjetas, con `asignaciones.confirmar_recepcion` sobre la unidad de destino, en una asignación «Entregada». Otra persona no la confirma, aunque tenga el permiso. No pide datos: la fecha y hora es la de la confirmación. La asignación pasa a «Recibida» y compara y aumenta su versión, y cada tarjeta deja su movimiento «Recepción» y su evento, sin cambiar sus datos ni su versión.
- La recepción no bloquea el flujo: sin ella, la tarjeta ya está a cargo del responsable y su plazo corre desde la entrega. Si una tarjeta se bloqueó después de la entrega, la recepción igual se confirma: la persona ya la recibió.
- Desde T3.3 también se anula una asignación «Entregada» o «Recibida», sin gastos (RN-33, que se comprueba desde T4.2). Sus tarjetas vuelven a Disponible en la unidad de origen, dejan de estar a cargo del responsable y pierden la fecha de entrega y la fecha límite. La asignación conserva los datos de la entrega y de la recepción.
- Una tarjeta que pasa a Anulada mientras su asignación está vigente (RN-06: una Bloqueada que estaba Asignada) sale de la asignación en la misma transacción: deja de estar a cargo del responsable, pierde la fecha de entrega y la fecha límite, y su evento lo registra. La asignación sigue con sus demás tarjetas, que se entregan, se reciben o se anulan sin ella (corrección de la revisión de T3.2), y aumenta su versión: un diálogo abierto antes (entrega, recepción o anulación) pide recargar en vez de obrar sobre tarjetas que ya no tiene (corrección de la revisión de T3.3). Si se anulan todas, la asignación queda sin tarjetas vigentes y ya no admite acciones: el detalle no las ofrece y dice que no corresponden.
- RN-32 lo aplica el registro de gastos (T4.2): una tarjeta sin fecha de entrega no admite gastos.

**Plazo de rendición (supuesto S-04).** `fechaLimiteRendicion` es la fecha de entrega más `rendicion.plazo_dias` días corridos. Las bases no fijan el plazo: es un parámetro. Se calcula al registrar la entrega, con el valor vigente, y se guarda en la asignación y en cada tarjeta: un cambio posterior del parámetro no mueve las fechas ya calculadas (supuesto de T3.3).

Supuestos y decisiones de T3.5 (cadena de custodia: D.6, RN-31 y RN-34):

- Un eslabón es cada paso en que la tarjeta pasa de un custodio a otro. El custodio es una unidad o, desde la entrega, una unidad y la persona que tiene la tarjeta a su cargo. Son eslabones el registro (del proveedor a la unidad que recibe la tarjeta), el traspaso de custodia, la asignación (de la unidad de origen a la de destino, que puede ser la misma), la entrega (de la unidad a la persona que recibe), la anulación de la asignación (de vuelta a la unidad de origen; sale de la persona solo si la asignación se entregó, según la asignación misma, que conserva su entrega: así, si faltara el eslabón de la entrega, la cadena tendría un vacío) y la anulación de una tarjeta que estaba a cargo de una persona (RN-06 después de la entrega: la tarjeta queda en la unidad, sin persona a cargo).
- Para que ese último eslabón exista, desde T3.5 el movimiento de la anulación registra la unidad y la persona de las que sale la tarjeta (`docs/04-modelo-de-datos.md`, `MovimientoTarjeta`). Las tarjetas anuladas antes de T3.5 en manos de una persona no existen: las fases 2 y 3 no están en la DEMO, y en el equipo solo las crean las pruebas.
- La recepción (RN-31) no es un eslabón: la tarjeta ya está a cargo del responsable desde la entrega. Queda como evidencia en el eslabón de la entrega: «Confirmada el» con su fecha y hora, «Pendiente de confirmar» mientras la tarjeta siga en manos de quien la recibió, o «No se confirmó» si salió de ellas antes.
- Bloquear, desbloquear, cambiar el subestado, editar, ajustar el monto y vencer no mueven la tarjeta: quedan en el historial de movimientos y en la trazabilidad, no en la cadena.
- Sin vacíos (RN-34) quiere decir que el primer eslabón es el registro, y solo ese; que cada eslabón empieza en la unidad y en la persona en que terminó el anterior, y que el último termina en la unidad que hoy custodia la tarjeta y en la persona que hoy la tiene a su cargo. Una tarjeta sin eslabones también tiene un vacío, porque toda tarjeta nace con su registro. La pantalla lo comprueba sobre la cadena completa, aunque muestre una página, y si encuentra un vacío dice en qué eslabón y pide escribir a soporte (corrección de la revisión de la fase 3).
- Cada eslabón muestra su fecha y hora, quién lo registró («Sistema» si lo hizo la plataforma), desde y hacia, sus detalles y su comprobante. Los detalles son quién entregó y quién recibió, el responsable, la recepción, el motivo de una anulación y la observación de un traspaso. El comprobante es el origen de la adquisición en el registro; el traspaso o la asignación, con su folio y su PDF (O.4), en los demás, y el historial de la tarjeta en la anulación de la tarjeta. La anulación de una asignación no tiene un PDF propio: su comprobante es la asignación, con su folio.
- La prueba de RN-34 recorre todas las tarjetas de la base de pruebas después de moverlas por cada camino posible, y confirma que ninguna cadena tiene vacíos. Cuando la semilla registre tarjetas (T14.1), la prueba recorrerá también las de la semilla.

## 3. Rendición de gastos

### 3.1 Estados de la rendición (E.9)

```
Borrador ──► En revisión ──► Aceptada
                │   ▲  └───► Rechazada
                ▼   │
              Observada
```

| Estado | Significado | Quién actúa |
|---|---|---|
| Borrador | Se están registrando gastos y respaldos | Responsable |
| En revisión | Enviada; la tiene el nivel indicado en `nivelActual` | Revisor o aprobador |
| Observada | Devuelta para corrección | Responsable |
| Aceptada | Aprobada en el último nivel | Nadie (final) |
| Rechazada | Rechazada completa | Nadie (final) |
| Anulada | Borrador descartado | Nadie (final) |

Las bases nombran tres estados: aceptada, observada y rechazada. Borrador y En revisión son los pasos previos necesarios.

### 3.2 Registro de gastos

| RN | Regla |
|---|---|
| RN-35 | Un gasto pertenece a una tarjeta y a una rendición. Lleva fecha de utilización, descripción, monto, categoría y tipo de documento (E.1 a E.3, E.5) |
| RN-36 | La fecha de utilización no puede ser futura, ni anterior a la entrega de la tarjeta, ni posterior a su vencimiento |
| RN-37 | **Validación de saldo (E.8):** la suma de los gastos vigentes de la tarjeta no puede superar su saldo disponible. Si lo supera, el gasto no se guarda y el mensaje indica el saldo disponible |
| RN-38 | El formulario muestra en todo momento el monto de la tarjeta, el total de gastos y el saldo disponible, calculados por el servidor |
| RN-39 | Cada gasto admite varios respaldos y la rendición admite respaldos generales (E.4, E.6) |
| RN-40 | Un gasto en borrador se puede editar o quitar. Quitar es una anulación lógica |
| RN-41 | Si el OCR leyó un monto distinto al declarado, se guarda la diferencia y el revisor la ve como advertencia. No bloquea |
| RN-42 | Si ya existe otro gasto con el mismo RUT de emisor, número de documento y monto, o un respaldo con la misma huella, se muestra una advertencia de posible duplicado. No bloquea |

Supuestos y decisiones de T4.2 (rendición y gastos: E.1 a E.3, RN-32, RN-35, RN-36, RN-40 y RN-47):

- «Crear rendición» (E.1) la hace solo la persona a cargo de la tarjeta, la que la recibió en la entrega (T3.3), con `rendiciones.crear` sobre la unidad que la custodia. La tarjeta debe tener la entrega registrada (RN-32) y una asignación vigente, estar Asignada, Bloqueada o Vencida, y no tener otra rendición abierta (RN-47; si dos se crean a la vez, el índice único rechaza la segunda y se pide recargar). Una tarjeta Bloqueada o Vencida se rinde igual, porque sus gastos ya ocurrieron. La rendición nace «Borrador», con folio `REN-AAAA-NNNNNN`, de la unidad que custodia la tarjeta y con su asignación vigente, y no cambia la tarjeta.
- El gasto (RN-35) lleva fecha de utilización, descripción de 3 a 500 caracteres, categoría (un valor activo de «Categorías de gasto»), monto en pesos mayor que cero, tipo de documento («Boleta» por omisión) y, opcional, su número, de hasta 30 caracteres en una línea. La descripción advierte que no se escriben nombres ni RUN de niños, niñas o adolescentes.
- RN-36, con días de Chile: la fecha de utilización no es posterior a hoy ni al vencimiento de la tarjeta, ni anterior a su entrega. El servidor lo comprueba siempre, y el mensaje, junto al campo, dice la fecha que limita.
- RN-40: los gastos los agregan, los editan y los quitan solo quien rinde y solo en borrador. «Editar» aplica las reglas de agregar, compara la versión del gasto y guarda solo si algo cambió; conserva la categoría que el gasto ya tenía aunque se haya desactivado. «Quitar» pide un motivo de 10 a 500 caracteres: el gasto queda «Anulado» en la lista, con su motivo, y deja de sumar. Cada gasto que se agrega, se edita o se quita aumenta la versión de la rendición, para que un envío o una anulación pedidos antes pidan recargar.
- «Anular» un borrador exige `rendiciones.anular` sobre la unidad de la rendición y un motivo de 10 a 500 caracteres, y compara su versión. Sus gastos registrados quedan anulados con el mismo motivo, cada uno con su evento, y la tarjeta admite otra rendición (RN-47). Una rendición enviada no se anula.
- RN-06 y RN-33: una tarjeta con gastos no anulados, en cualquier rendición, no se anula, ni se anula la asignación que la entregó; tampoco si tiene una rendición enviada. Una rendición en borrador sin gastos se anula sola en la misma transacción, con el motivo «Se anuló la tarjeta …» o «Se anuló la asignación …» y su evento, para que no quede abierta sobre una tarjeta que ya no está a cargo de esa persona.
- El saldo disponible (RN-37, RN-38, RN-69) y su validación llegan con T4.4 (E.8). Hasta entonces, el detalle muestra el monto de la tarjeta y el total de los gastos no anulados, que se suma al leer, y un gasto no se limita por el saldo.

Supuestos y decisiones de T4.4 (saldo disponible: E.8, F.1, RN-37, RN-38 y RN-69):

- Los totales de los gastos de la tarjeta (`totalGastado`, `totalEnRevision`, `totalAceptado`, `totalRechazado`) se guardan en la tarjeta y los recalcula `recalcularTotalesTarjeta` desde sus gastos, en la misma transacción de cada gasto que se agrega, se edita, se quita, se anula o se envía. El saldo disponible es RN-69 con esos totales: hasta la fase 6, lo traspasado por reemisión (T) y los reintegros (RI) valen cero.
- RN-37: al agregar o editar un gasto, con la rendición y la tarjeta tomadas, si el monto supera el saldo disponible no se guarda, y el mensaje, junto al monto, dice el saldo: «El monto supera el saldo disponible de la tarjeta, $5.000.». Al editar, el saldo que admite el gasto suma su monto anterior. La base sostiene además que los gastos vigentes no superan el monto de la tarjeta (`CHECK`).
- RN-38: el detalle de la rendición muestra fijos el monto de la tarjeta, el total de gastos de la rendición y el saldo disponible, y los gastos de otras rendiciones de la tarjeta si los hay. El diálogo del gasto muestra el saldo que admite y cuánto quedaría, y avisa en línea si el monto lo supera; el servidor lo comprueba igual.
- «Ajustar monto» (RN-16) rechaza un monto menor que el total de gastos vigentes de la tarjeta, porque dejaría el saldo disponible bajo cero.

### 3.3 Envío

| RN | Regla |
|---|---|
| RN-43 | Para enviar: al menos un gasto, y cada gasto con al menos un respaldo (parámetro `rendicion.exige_respaldo_por_gasto`) |
| RN-44 | El responsable indica si la rendición es **parcial** o **final**. La final declara que no habrá más gastos con esa tarjeta (supuesto S-06) |
| RN-45 | Al enviar se elige el flujo de aprobación que corresponde y se copian sus niveles a la rendición |
| RN-46 | Al enviar, los gastos pasan a En revisión y la rendición deja de ser editable |
| RN-47 | Una tarjeta tiene como máximo una rendición abierta a la vez |
| RN-48 | El envío genera un comprobante de rendición enviada |

Supuestos y decisiones de T4.4 (envío a revisión: RN-43 a RN-46 y RN-48):

- «Enviar a revisión» lo hace solo quien rinde, con `rendiciones.enviar` sobre la unidad de la rendición, mientras está en borrador, y compara su versión: un gasto o un respaldo agregados mientras tanto piden recargar. El reenvío de una rendición observada llega con T5.3.
- RN-43: la rendición tiene al menos un gasto registrado y, con `rendicion.exige_respaldo_por_gasto`, cada uno tiene al menos un respaldo vigente. El detalle dice qué falta antes de enviar, con el mismo mensaje que da el servidor (`impedimentoParaEnviar`).
- RN-44: la persona elige «Parcial» o «Final». Con `rendicion.permite_parcial` apagado, solo «Final» (S-06). La final exige confirmar que no habrá más gastos con esa tarjeta, y guarda como saldo no utilizado declarado el saldo disponible del momento. Una tarjeta con una rendición final enviada no admite otra rendición (S-06).
- RN-45: el flujo es el que elige la regla de T5.1 con la unidad de la rendición y el total declarado, que es la suma de los gastos que se envían. Sus niveles se copian a la rendición (`RendicionNivel`), todos «Pendiente», y la rendición queda «En revisión» en el nivel 1, con el envío número 1 y su fecha. Si ningún flujo corresponde, no se envía y el mensaje pide revisar los flujos.
- RN-46: los gastos registrados pasan a «En revisión», cada uno con su evento, y la rendición ya no se edita ni se anula: sus gastos y respaldos se cambian solo en la corrección (T5.3).
- RN-48: el comprobante de rendición enviada (O.4) se genera apenas se confirma el envío, fuera de su transacción, como los demás documentos (sección 7). Hay uno por rendición; T5.3 decide si el reenvío emite otro.

## 4. Revisión y aprobación

### 4.1 Flujos multinivel (G.1, L.3)

| RN | Regla |
|---|---|
| RN-49 | Un flujo tiene dos o más niveles ordenados. Cada nivel indica el rol que lo resuelve, su alcance y si exige firma |
| RN-50 | Cada flujo puede limitarse por tipo de unidad, región y rango de monto. Al enviar se aplica el flujo activo de mayor prioridad cuyas condiciones se cumplen. Debe existir siempre un flujo general sin condiciones |
| RN-51 | Cambiar un flujo no afecta a las rendiciones ya enviadas |

Flujos de la semilla (supuesto S-07):

- **General:** nivel 1, Revisor de la Dirección Regional; nivel 2, Aprobador de la Dirección Regional.
- **Monto alto:** para rendiciones sobre un monto configurable, agrega un nivel 3 con Aprobador nacional.

Desde T5.1, «General» tiene la prioridad 1 y no tiene condiciones: «Revisión regional» y «Aprobación regional», esta con firma. «Monto alto» tiene la prioridad 10 y rige desde $500.000 de total declarado: los mismos dos niveles, el segundo sin firma, y «Aprobación nacional», con firma. Todos los niveles tienen 5 días hábiles. La semilla los crea solo si no hay flujos, para no pisar los cambios del administrador.

Supuestos de T5.1 (regla 13):

- Las condiciones miran la unidad del responsable que rinde, su tipo y su región, y el total declarado de la rendición. El rango de montos incluye sus dos extremos. Un flujo se aplica si la rendición cumple todas sus condiciones; sin condiciones, es general.
- Gana la prioridad mayor. Dos flujos activos no comparten la prioridad, y la base lo sostiene. Un flujo general de mayor prioridad deja sin efecto a los activos de menor prioridad: la pantalla lo avisa.
- RN-50, «siempre un flujo general»: no se crea un flujo con condiciones si no hay un general activo, y al único general activo no se le ponen condiciones ni se desactiva. Si al enviar no corresponde ningún flujo, la rendición no se envía y el mensaje pide revisar los flujos.
- El alcance de un nivel dice dónde tiene el rol quien lo resuelve, respecto de la unidad de la rendición: «Misma unidad», en esa unidad; «Dirección Regional», en su dirección regional; «Nacional», con alcance nacional. T5.2 lo aplica a la bandeja.
- El límite de $500.000 de «Monto alto» es un supuesto: deja los casos de la DEMO, con tarjetas de $50.000 y $100.000, en el flujo general de dos niveles. El administrador lo cambia editando el flujo.
- Desactivar un flujo no cambia las rendiciones que ya lo usan. Para reactivarlo, su prioridad debe estar libre entre los activos y los roles de sus niveles, activos.

### 4.2 Acciones de quien revisa

| RN | Acción | Efecto | Requisito |
|---|---|---|---|
| RN-52 | Aceptar un gasto | El gasto queda aceptado en ese nivel | G.5 |
| RN-53 | Observar un gasto | Exige motivo y comentario. El gasto queda observado | G.3 |
| RN-54 | Rechazar un gasto | Exige motivo. El gasto queda rechazado y su monto pasa a saldo pendiente de devolución | G.4 |
| RN-55 | Devolver para corrección | Requiere al menos un gasto observado o una observación general. La rendición pasa a Observada | G.6 |
| RN-56 | Aprobar | Requiere que ningún gasto esté observado ni sin decisión. Pasa al nivel siguiente; si es el último, la rendición queda Aceptada | G.5 |
| RN-57 | Rechazar la rendición | Exige motivo. Todos los gastos quedan rechazados y la rendición, Rechazada | G.4 |

| RN | Regla |
|---|---|
| RN-58 | Un nivel superior puede cambiar la decisión que un nivel anterior tomó sobre un gasto. El cambio queda en el historial |
| RN-59 | Una rendición puede quedar Aceptada con algunos gastos rechazados. El total aceptado y el total rechazado se muestran por separado |
| RN-60 | Quien creó o envió la rendición no puede revisarla. Una misma persona no aprueba dos niveles |

### 4.3 Corrección

| RN | Regla |
|---|---|
| RN-61 | En una rendición Observada, el responsable puede editar los gastos observados, agregar o reemplazar respaldos y responder cada observación |
| RN-62 | Los gastos ya aceptados no se pueden modificar durante la corrección |
| RN-63 | Al reenviar, la rendición vuelve al nivel que la devolvió y aumenta su número de envío |

### 4.4 Evidencia e historial

| RN | Regla |
|---|---|
| RN-64 | Cada acción de revisión guarda usuario, nombre, cargo, rol, nivel, fecha y hora, IP, comentario y la huella SHA-256 del contenido revisado: gastos, montos y huellas de los respaldos (G.7) |
| RN-65 | Al aprobarse el último nivel se genera el acta de aprobación en PDF, con todas las aprobaciones de todos los niveles |
| RN-66 | El historial de revisión muestra cada envío, observación, respuesta, devolución, rechazo y aprobación en orden cronológico (G.8). No se edita ni se borra |

### 4.5 Efecto sobre la tarjeta

| RN | Regla |
|---|---|
| RN-67 | Al resolverse una rendición **final** (Aceptada o Rechazada), la tarjeta pasa a Rendida y su saldo no utilizado se vuelve exigible |
| RN-68 | Al resolverse una rendición **parcial**, la tarjeta sigue Asignada y puede recibir nuevos gastos en otra rendición |

## 5. Saldos

Todos los montos se calculan en el servidor a partir de las filas de origen. Para una tarjeta:

| Símbolo | Definición |
|---|---|
| M | Monto inicial de la tarjeta |
| T | Monto traspasado a otra tarjeta por reemisión |
| G | Suma de los gastos vigentes (todos menos los anulados) |
| A | Suma de los gastos aceptados |
| R | Suma de los gastos rechazados |
| RI | Suma de los reintegros vigentes |
| DV | Suma de las devoluciones de fondos vigentes |

| RN | Concepto | Fórmula | Requisito |
|---|---|---|---|
| RN-69 | Saldo disponible | M − T − G − RI | E.8 |
| RN-70 | Saldo no utilizado | Igual al saldo disponible. Se le llama así cuando la tarjeta ya no se va a usar | F.1 |
| RN-71 | Saldo pendiente de rendición | M − T − (gastos incluidos en rendiciones enviadas). Vale cero si ya se envió la rendición final. Solo aplica a tarjetas con entrega registrada | F.2 |
| RN-72 | Saldo por reintegrar | El saldo no utilizado, cuando es exigible. Si no lo es, cero | F.7 |
| RN-73 | Saldo pendiente de devolución | R − DV | I.3 |
| RN-74 | Saldo por recuperar | Saldo por reintegrar + saldo pendiente de devolución | F.7 |
| RN-75 | Exigibilidad del saldo no utilizado | Es exigible desde que se resuelve la rendición final, desde que la tarjeta vence o desde que se anula su asignación después de la entrega. El momento queda en `saldoExigibleDesde` | F.1, F.7 |

**Ejemplo.** Tarjeta de $50.000. Gastos: $18.990, $12.500 y $9.990, que suman $41.480. Saldo disponible: $8.520. En la rendición final, el revisor rechaza el gasto de $9.990.

| Concepto | Monto |
|---|---|
| Total aceptado | $31.490 |
| Total rechazado | $9.990 |
| Saldo no utilizado (exigible) | $8.520 |
| Saldo por reintegrar | $8.520 |
| Saldo pendiente de devolución | $9.990 |
| Saldo por recuperar | $18.510 |

Se registra un reintegro por $8.520: la tarjeta pasa a Reintegrada. Se registra una devolución de fondos por $9.990: el saldo por recuperar queda en cero y la tarjeta se puede cerrar.

Este ejemplo debe existir como prueba automática.

Desde T4.4, `src/lib/saldos.ts` calcula RN-69, RN-70 y RN-72 a RN-74 desde los totales de la tarjeta, y el ejemplo es su prueba (`tests/unitarias/saldos.test.ts`). La prueba de integración recorre con los servicios reales lo que ya existe: los tres gastos dejan el saldo disponible en $8.520. El rechazo (fase 5) y el reintegro y la devolución (T6.2) se suman a esa prueba con su tarea.

### 5.1 Reintegros y devoluciones (F.3, F.4)

Las bases piden registrar «reintegros» y «devoluciones de fondos» sin definirlos. Interpretación de trabajo (supuesto S-05):

- **Reintegro:** recuperación del saldo que no se usó de la tarjeta.
- **Devolución de fondos:** restitución en dinero de un gasto que fue rechazado.

Los nombres visibles, los motivos y los medios son catálogos, por si el Servicio usa otra terminología.

| RN | Regla |
|---|---|
| RN-76 | Un reintegro no puede superar el saldo disponible de la tarjeta |
| RN-77 | Una devolución no puede superar el saldo pendiente de devolución |
| RN-78 | Ambos exigen monto, fecha, motivo y medio. El respaldo es obligatorio según el parámetro `saldos.exige_respaldo` |
| RN-79 | Cada movimiento genera su comprobante en PDF |
| RN-80 | Un movimiento registrado por error se anula con motivo. No se edita ni se borra. Al anularlo, los saldos se recalculan |

### 5.2 Reemisión (F.5)

| RN | Regla |
|---|---|
| RN-81 | Se registra una tarjeta nueva, con identificador propio, que reemplaza a la original |
| RN-82 | El monto de la nueva es el saldo disponible de la original en ese momento. Ese monto queda en la original como traspasado |
| RN-83 | La original pasa a Reemitida y conserva sus gastos, rendiciones y documentos |
| RN-84 | Si la original tenía una asignación activa, la nueva hereda el centro de responsabilidad, el responsable y la fecha límite, y queda Asignada. Si no, queda Disponible |
| RN-85 | Ambas tarjetas quedan vinculadas y cada ficha muestra el enlace a la otra |
| RN-86 | Exige motivo y genera un acta de reemisión |

### 5.3 Cierre definitivo (A.2)

| RN | Regla |
|---|---|
| RN-87 | Una tarjeta se puede cerrar cuando no tiene rendiciones abiertas y su saldo por recuperar es cero |
| RN-88 | El cierre genera un acta con el resumen: monto, gastos aceptados, gastos rechazados, reintegros y devoluciones |
| RN-89 | Una tarjeta cerrada no admite ningún movimiento más. Sigue disponible para consulta y reportes |
| RN-90 | El cierre puede hacerse para varias tarjetas a la vez. Las que no cumplen se informan y no se cierran |

## 6. Alertas (F.6, F.7, I.1 a I.4)

Una tarea programada evalúa las reglas cada hora. No depende de que alguien entre a la plataforma.

| Tipo | Se genera cuando | Parámetro (valor inicial) | Destinatarios | Requisito |
|---|---|---|---|---|
| Rendición pendiente | Hay una tarjeta entregada sin rendición enviada hace más de N días | `alerta.rendicion_pendiente_dias` (15) | Responsable y encargado regional | F.6, I.1 |
| Plazo por vencer | Faltan N días o menos para la fecha límite y no se ha enviado la rendición final | `rendicion.aviso_anticipacion_dias` (5) | Responsable | I.2 |
| Plazo vencido | Pasó la fecha límite sin rendición final enviada | | Responsable y encargado regional | I.2 |
| Saldo por recuperar | El saldo por recuperar es mayor que cero hace más de N días | `alerta.saldo_por_recuperar_dias` (10) | Encargado regional y gestión nacional | F.7 |
| Saldo pendiente de devolución | Un gasto rechazado lleva más de N días sin devolución | `alerta.devolucion_pendiente_dias` (10) | Responsable y encargado regional | I.3 |
| Observación sin subsanar | Una rendición lleva más de N días Observada | `alerta.observacion_sin_subsanar_dias` (5) | Responsable | I.4 |
| Tarjeta por vencer (adicional) | Faltan N días o menos para el vencimiento y queda saldo | `tarjeta.aviso_vencimiento_dias` (30) | Responsable y encargado regional | |
| Revisión pendiente (adicional) | Una rendición lleva más de N días en un nivel | `alerta.revision_pendiente_dias` (5) | Revisores de ese nivel | |

| RN | Regla |
|---|---|
| RN-91 | No se duplican: existe una sola alerta activa por tipo y registro |
| RN-92 | Se resuelven solas cuando la condición deja de cumplirse. Nadie las cierra a mano |
| RN-93 | Mientras siguen activas, se recuerdan cada `alerta.recordatorio_cada_dias` días (3) |
| RN-94 | Cada alerta crea una notificación en la plataforma para sus destinatarios y, si el canal está activo, un correo |
| RN-95 | Las reglas, los umbrales, los canales y los roles destinatarios se editan en `/administracion/alertas` |
| RN-96 | El centro de alertas muestra solo las alertas del alcance del usuario |

Supuestos y decisiones de T7.1 (motor de alertas):

- Los umbrales en días son los parámetros de la tabla (sección 11): hay una sola fuente, y un cambio rige desde la evaluación siguiente. La regla de cada tipo guarda si está activa, sus dos canales, si avisa al responsable y sus roles destinatarios (RN-95).
- La tarea `alertas.evaluar` corre al comienzo de cada hora. Los días son días de Chile: «hace más de N días» es una entrega anterior a hoy menos N días; el plazo «por vencer» incluye el día de la fecha límite, que vence al terminar ese día, y una tarjeta «por vencer» incluye el día de su vencimiento.
- Una tarjeta entregada es una Asignada, Bloqueada o Vencida con persona a cargo, fecha de entrega y fecha límite de rendición (T3.3). Hasta T4.4 ninguna tiene rendiciones, así que todas están «sin rendición enviada»: con el envío, «Rendición pendiente» excluye las que tienen una rendición enviada, y los dos plazos, las que tienen la rendición final enviada. «Tarjeta por vencer» considera las Disponibles, Asignadas y Bloqueadas, y hasta T4.2 y T6.1 toda tarjeta tiene saldo (el saldo disponible es el monto asignado); después se excluyen las de saldo cero.
- Severidad (supuesto): crítica para «Plazo vencido» y «Bitácora alterada», y advertencia para las demás.
- RN-91: cada alerta lleva una clave con su tipo, el registro, la unidad que lo custodia, la persona a cargo y la fecha que define el caso, y la base admite una sola alerta activa por clave. Si la tarjeta cambia de unidad o de persona, el caso es otro: la alerta anterior se resuelve y la nueva avisa a quienes ahora están a cargo.
- RN-92: una alerta activa cuyo caso ya no se cumple se resuelve en la evaluación siguiente, también si se desactiva su regla. Una alerta resuelta no se reabre: si el caso vuelve, nace otra.
- RN-93: el recordatorio se cuenta desde el último aviso (la generación o el recordatorio anterior), con el valor vigente del parámetro, y llega a los destinatarios de ese momento, con «Recordatorio:» antes del título.
- RN-94: los destinatarios son el responsable del registro, si la regla lo pide, y las personas con un rol destinatario vigente que da `alertas.ver` en la unidad de la alerta o en una superior. Solo reciben avisos las cuentas activas. Sin el canal de la plataforma, la alerta se genera y se ve en el centro de alertas, pero no crea notificaciones. El correo, desde T7.3 (abajo).
- Al crearse, la regla de «Rendición pendiente», «Plazo vencido» y «Tarjeta por vencer» avisa al responsable y al rol «Encargado regional», y la de «Plazo por vencer», solo al responsable. Lo que cambie el administrador no se pisa al iniciar el servidor.
- Generar, recordar y resolver alertas no deja eventos en la bitácora: la alerta guarda cuándo ocurrió cada cosa, y cada ejecución de la tarea queda en `ejecucion_tarea` con sus totales. Los cambios a las reglas, que hace una persona, sí quedan en la bitácora (T7.2).
- Alerta adicional «Bitácora alterada» (aviso de T1.6, RN-110): de la Dirección Nacional, para los roles «Administrador de plataforma» y «Auditor». Se genera cuando la última verificación diaria encuentra alterada la cadena de huellas, y se resuelve cuando una posterior la encuentra íntegra. Su regla no se desactiva: es un control de seguridad.
- Los tipos que dependen de las rendiciones, los gastos y los saldos («Saldo por recuperar», «Saldo pendiente de devolución», «Observación sin subsanar» y «Revisión pendiente») se definen, con su regla, cuando existan sus modelos (fases 4 a 6).

Supuestos y decisiones de T7.2 (centro de alertas y notificaciones):

- RN-96: el centro de alertas muestra las alertas de las unidades en el alcance de `alertas.ver` del usuario. Nadie cierra una alerta a mano: se resuelve sola cuando su caso deja de cumplirse (RN-92), y la pestaña «Resueltas» la muestra con la fecha de resolución.
- Cada alerta enlaza a su registro: la de una tarjeta, a su ficha, y «Bitácora alterada», a la bitácora. La página de destino comprueba su propio permiso y su alcance.
- Filtro «Antigüedad» (supuesto): generadas hoy (día de Chile), en los últimos 7 días, hace más de 7 días y hace más de 30 días.
- Las notificaciones son personales: cada persona ve, en la campana y en «Mis notificaciones», solo las suyas, y las marca como leídas, una o todas. La de otra persona responde «no encontrado». Abrir una notificación sin leer la marca como leída antes de llevar a su registro. Marcarlas queda en la bitácora, como toda acción.
- La campana muestra el contador de las no leídas y las seis últimas (supuesto). Se actualiza al navegar y al abrirla, con `GET /api/notificaciones`, que exige sesión y `alertas.ver` y responde sin guardarse en el navegador.
- RN-95: editar una regla exige `alertas.configurar` con alcance nacional, porque vale para toda la institución. Compara y aumenta su versión: si otra persona la cambió, pide recargar. Los roles destinatarios deben estar activos y dar `alertas.ver`; uno sin ese permiso no recibiría avisos. «Bitácora alterada» no se desactiva. El cambio rige desde la evaluación siguiente y queda en la bitácora con los valores anteriores y los nuevos.
- Los umbrales y el recordatorio son parámetros (sección 11): la regla y la lista de reglas los muestran, y quien tiene `admin.parametros` los cambia ahí mismo, con la acción de los parámetros y su historial. Un cambio rige desde la evaluación siguiente.
- Inicio muestra las alertas activas por tipo a quien tiene `alertas.ver`, con el enlace al centro de alertas.

Supuestos y decisiones de T7.3 (alertas por correo: O.14):

- RN-94 por correo: cada destinatario de un aviso, al generarse la alerta o al recordarla, recibe su propio correo si la regla tiene el canal de correo y su preferencia lo pide al momento. Va a la dirección de su cuenta, y solo las cuentas activas reciben avisos. El correo indica el tipo de alerta, el registro afectado, la unidad, el plazo (la fecha límite de rendición o la de vencimiento de la tarjeta) y el enlace directo al registro. No trae datos de niños, niñas o adolescentes, tampoco el código del beneficiario.
- Preferencias: cada persona elige en «Mi cuenta», «Notificaciones», por tipo de alerta, si la recibe en la plataforma, por correo, y si el correo llega al momento o en el resumen diario de las 08:00. Sin elegir, rige la inicial (supuesto): en la plataforma y por correo, al momento. La regla manda: sin su canal, el aviso no llega por ese medio aunque la persona lo pida. «Bitácora alterada» llega siempre en la plataforma, porque es un control de seguridad; su correo sí se puede desactivar. Quien desactiva los avisos sigue viendo la alerta en el centro de alertas (O.14, criterio 3).
- La página muestra los tipos que le llegan a la persona: los que avisan al responsable, los de sus roles vigentes y los que ya configuró, con lo que la regla cambie. Guardar exige `alertas.ver`, cambia solo las preferencias propias y queda en la bitácora con las anteriores y las nuevas. Rige desde la evaluación siguiente.
- Bandeja de salida: cada correo queda en `CorreoEnviado` en la misma transacción que la alerta o la acción que lo pide, y se envía apenas se confirma: en la misma ejecución de la tarea de cada hora, o en la misma petición (O.14, criterio 1). La tarea `correo.enviar` revisa cada cinco minutos los que quedaron en cola.
- Reintentos (supuesto): un error pasajero del proveedor (límite de envíos, falla de red o del servicio) se reintenta, con al menos un minuto entre intentos, hasta 3 intentos. Un error definitivo, como una dirección rechazada, o el tercer intento fallido dejan el correo con «Error» y su motivo, sin detalles técnicos. Cada correo viaja con su identificador como clave de idempotencia (Resend la recuerda 24 horas), y un solo proceso lo toma a la vez: dos procesos no repiten un correo.
- Resumen diario (supuesto de hora): la tarea `correo.resumen_diario` corre a las 08:00 de Chile y envía un correo por persona con sus alertas activas de los tipos que eligió en resumen: hasta 50 en la lista, más el total. Repetirla el mismo día no duplica el resumen.
- Alerta de prueba: «Enviar alerta de prueba a mi correo», en `/administracion/correos`, exige `admin.correos` nacional. Va a la dirección de la cuenta o a otra que se escriba, sin datos reales, y se envía en el acto. Queda en la bandeja de salida y en la bitácora. Hasta 10 por persona y hora (supuesto; `docs/08-seguridad.md`, sección 9).
- DEMO (O.14, criterio 4): solo se envía a los dominios de `DEMO_DOMINIOS_CORREO_PERMITIDOS`, exactos (un subdominio no cuenta), y hasta `DEMO_TOPE_CORREOS_DIA` correos por día de Chile, sin contar los bloqueados. Un correo fuera de esos límites no se envía: queda «Bloqueado en la DEMO» con su motivo, y la alerta sigue en la plataforma. El tope se revisa al dejar el correo en la bandeja, así que dos operaciones simultáneas pueden pasarlo por pocos correos (supuesto: el tope protege contra el abuso, no es una cuota exacta).
- Recuperación de acceso (B.7): su correo también pasa por la bandeja, pero sin guardar el contenido, porque el enlace vale como una contraseña. Se envía sin que la respuesta lo espere, para que la demora no delate qué cuentas existen. Como no se guarda, no se reintenta: si falla, o si el proceso se detiene y sigue en cola a los 10 minutos, queda con «Error», y la persona lo pide de nuevo.
- Sin un proveedor configurado (`CORREO_PROVEEDOR=consola`), en desarrollo los correos se escriben en la consola del servidor y quedan «Enviado»; en otro ambiente quedan con «Error»: la plataforma no tiene un proveedor de correo configurado.

## 7. Documentos (I.5 a I.8)

| RN | Regla |
|---|---|
| RN-97 | Formatos aceptados: JPEG, PNG, WebP y PDF. Tamaño máximo: `documento.tamano_max_mb` (10). El formato HEIC no se acepta porque la biblioteca de imágenes no lo decodifica; al tomar la foto desde el navegador, el teléfono entrega JPEG |
| RN-98 | El tipo se valida por el contenido del archivo, no por su extensión ni por lo que declara el navegador |
| RN-99 | Las imágenes se recomprimen y se les quitan los metadatos antes de guardarlas |
| RN-100 | De cada archivo se guarda la huella SHA-256 |
| RN-101 | No existe borrado físico. Un documento se anula con motivo o se reemplaza con una nueva versión; la anterior se conserva |
| RN-102 | Todo documento queda vinculado al menos a un registro: rendición, gasto, asignación, traspaso de custodia, tarjeta, movimiento de saldo, ticket o lote de carga |
| RN-103 | Ver y descargar un documento exige permiso y alcance, y deja un evento en la bitácora |
| RN-104 | La ficha del documento muestra quién lo subió, cuándo, sus versiones y quién lo ha consultado |
| RN-105 | Los documentos de rendiciones resueltas no admiten nuevas versiones |

Supuestos y decisiones de T3.4 (documentos generados: D.5, O.4):

- La plataforma genera sola tres documentos en PDF: el comprobante de asignación al registrar una asignación, el acta de entrega al registrar su entrega y el comprobante de traspaso de custodia al registrar un traspaso. Los demás documentos de O.4 llegan con su módulo: desde T4.4, el comprobante de rendición enviada al enviar una rendición, con su folio, la tarjeta, quien rinde, el tipo, el flujo y sus niveles, los gastos enviados con su total, y el saldo no utilizado declarado si es final. Se ve con el alcance de la unidad de la rendición.
- Se generan apenas se confirma la operación, fuera de su transacción: un error del almacén o del motor de PDF no deshace la asignación, la entrega ni el traspaso. El error queda en el registro del servidor y en la bitácora (resultado «Error»), el detalle del registro muestra el documento como pendiente, y la plataforma lo vuelve a intentar sola cada 10 minutos (tarea `documentos.emitir_pendientes`, hasta 50 de cada clase por ejecución) y al iniciar el servidor. Al iniciar genera también los de los registros anteriores a T3.4.
- Hay un documento por registro y plantilla, y nunca se sobrescribe: la base no deja modificar sus filas. El comprobante describe la asignación como se registró, con todas sus tarjetas y el monto asignado de ese momento; el acta, las tarjetas que se entregaron (sus movimientos «Entrega»), y el comprobante de traspaso, las de sus movimientos «Traspaso de custodia». Una anulación posterior no cambia el documento: la verificación muestra además el estado actual del registro.
- Cada documento lleva el folio del registro, la fecha y hora de emisión, quién registró el hecho (el usuario emisor), los datos del registro, la huella del contenido y el código de verificación, en texto y en QR. La huella del contenido es el SHA-256 del JSON canónico de los textos del documento, que se guardan con él (`contenido`); del archivo se guarda además su SHA-256, como de todo archivo (RN-100). El acta de entrega y el comprobante de traspaso dejan espacio para la firma de quien entrega y de quien recibe.
- El código de verificación tiene 12 caracteres al azar del alfabeto base 32 de Crockford (sin I, L, O ni U), en tres grupos: `7KQ2-M9XD-4TRA`. Al verificarlo, la plataforma ignora espacios, guiones y mayúsculas, y lee la O como 0, y la I y la L como 1. El QR abre `/documentos/verificar` en la plataforma con el código.
- Verificar exige ingresar a la plataforma y `documentos.ver` sobre el registro (RN-103): el código de un documento fuera del alcance responde igual que uno que no existe. La plataforma confirma que el documento es auténtico si la huella de su contenido y la del archivo guardado coinciden con las que se registraron al emitirlo, y avisa si no. Cada verificación y cada descarga dejan su evento (RN-103). Una persona verifica hasta 60 códigos por hora (`docs/08-seguridad.md`, sección 9).
- Descargar exige `documentos.descargar` sobre el registro. Si el archivo guardado ya no coincide con su huella, la descarga se rechaza y el error queda en el registro del servidor.
- En la DEMO, cada documento dice que es del ambiente de demostración, con datos ficticios.

Supuestos y decisiones de T4.1 (almacén de documentos: E.4, E.5, I.5, I.7):

- Se aceptan JPEG, PNG, WebP y PDF según el contenido del archivo (RN-98). Un ejecutable, una página web o un SVG renombrados como imagen se rechazan, igual que un archivo vacío o uno mayor que `documento.tamano_max_mb`. Una foto HEIC recibe un mensaje propio (RN-97).
- Las imágenes se vuelven a codificar en su mismo formato, con la orientación de la foto aplicada y sin metadatos: sin ubicación, fecha ni datos del teléfono (RN-99). No se cambia su tamaño, para no perder legibilidad. Supuesto: se aceptan imágenes de hasta 64 megapíxeles, para que una imagen liviana pero enorme en píxeles no agote la memoria del servidor. Un PDF se guarda tal como llega, después de comprobar su cabecera.
- La huella SHA-256 es la del archivo guardado (RN-100), y la clave en el almacén es aleatoria. El nombre original se guarda como dato, sin caracteres de control ni separadores de carpetas, hasta 200 caracteres (supuesto). Al descargarlo, el nombre lleva la extensión de su tipo real.
- Supuesto (RN-102): hasta que existan las rendiciones (T4.2), un documento se carga en una tarjeta. Exige `documentos.cargar` sobre la unidad que la custodia, como toda acción sobre una tarjeta, y un tipo de documento activo que no sea «Archivo de carga», reservado a los lotes. La pantalla para cargarlo llega con los respaldos de la rendición (T4.3) y con la pestaña «Documentos» (T8.1). Un documento recién cargado es la versión 1 de sí mismo y queda «Vigente».
- Ver un documento (vista previa) exige `documentos.ver`, y descargarlo, `documentos.descargar`, con alcance sobre su registro (RN-103). El de una tarjeta lo ve quien ve la tarjeta: la unidad que la custodia o una que la custodió antes. El archivo original de un lote, la unidad del lote, y el de una asignación o un traspaso, su unidad de origen o la de destino. Fuera de alcance, «no encontrado», aunque se conozca la dirección. Cada vista previa y cada descarga dejan su evento, y la plataforma compara el archivo con su huella antes de entregarlo.
- Si la operación que guardaba un archivo no se confirma, el archivo se borra del almacén, porque nunca llegó a ser un documento (RN-101 rige para los documentos guardados). Vale para la carga de un documento, el archivo original de un lote y los documentos generados.

Supuestos y decisiones de T4.3 (respaldos y captura con el teléfono: E.4, E.5, E.6, O.5, RN-39 y RN-97 a RN-103):

- Un respaldo se adjunta a un gasto o a la rendición, como respaldo general (RN-39, E.4). Lo adjunta solo quien rinde, la persona a cargo de la tarjeta, con `documentos.cargar` sobre la unidad de la rendición, mientras la rendición está en borrador; a un gasto, mientras está registrado: uno quitado ya no admite respaldos. Cada respaldo que se adjunta aumenta la versión de la rendición, como un gasto, para que un envío o una anulación pedidos antes pidan recargar.
- El tipo de documento (E.5) es un valor activo de «Tipos de documento», salvo «Archivo de carga», reservado a los lotes: boleta, factura, comprobante u otro antecedente. El respaldo de un gasto parte con el tipo del gasto («Otro» pasa a «Otro antecedente»), y el de la rendición, con «Otro antecedente»; la persona lo cambia antes de guardar.
- «Tomar foto» (O.5) se ofrece en una pantalla táctil y abre la cámara trasera, de a una foto; «Adjuntar archivo» elige fotos o PDF del equipo, varios a la vez; y «Continuar en el teléfono» se ofrece en un computador, con el código QR de la misma pantalla, que lleva la dirección de la plataforma (`APP_URL`). Sin sesión, el teléfono pide ingresar y vuelve después a esa pantalla.
- Antes de guardar, la persona revisa cada foto: la gira de a un cuarto de vuelta, la repite o la descarta. El giro se aplica en el servidor, después de la orientación que trae la foto, y la foto se guarda sin metadatos (RN-99). Un PDF no se gira. El navegador revisa el tipo y el tamaño antes de enviar, con los mensajes del servidor, que lo comprueba igual.
- Los archivos se envían de a uno, cada uno con su resultado: uno rechazado queda en la lista con su mensaje, para corregirlo o descartarlo, y los demás se guardan.
- La vista previa (E.6) pide el archivo recién al abrirse, así que cada vista deja un evento (RN-103). Los respaldos se listan en la página de cada gasto y, todos juntos, en la pestaña «Documentos» de la rendición, con búsqueda por nombre, orden y paginación; la lista de gastos dice cuántos tiene cada uno. Sin `documentos.ver` sobre la unidad de la rendición, la rendición se ve sin sus respaldos.
- Supuesto: un documento cargado en la tarjeta (T4.1) sigue en la tarjeta y no pasa al gasto. Quitar o reemplazar un respaldo es anularlo o darle una nueva versión (RN-101), y llega con T8.2.
- El evento de cada carga dice de qué es el respaldo (el gasto, con su monto, o la rendición), su tipo, su origen («Archivo del equipo» o «Cámara del teléfono») y el giro de la foto; lleva el folio de la rendición y aparece en su historial.

Supuestos y decisiones de T8.1 (repositorio y consulta histórica: I.5, I.6, I.7):

- El repositorio (`/documentos`) muestra la versión vigente de cada documento: las anteriores se verán en su ficha (T8.2). Un documento anulado sigue en el repositorio, con su estado.
- Cada documento se lista con el mismo alcance con que se ve (RN-103), y el filtro va dentro de la consulta: el que genera la plataforma, con la unidad de origen o la de destino de su asignación o su traspaso; el de una tarjeta, con una unidad que ve la tarjeta; todo documento de una rendición (sus respaldos y los de sus gastos), con la unidad de la rendición, y el archivo original de un lote, con la unidad del lote. «Descargar» se ofrece solo en los que el usuario puede descargar.
- El período filtra por la fecha de carga, que en un documento generado es la de emisión, con los días en hora de Chile. Supuesto: la búsqueda es por el nombre del archivo, sin distinguir mayúsculas, o por el código de verificación completo de un documento generado.
- Supuesto: el filtro «Unidad» es la unidad del documento, la del registro al que está vinculado (la de destino, si tiene dos), igual que el filtro de unidad del listado de tarjetas. El filtro «Tarjeta» recibe su identificador y trae su expediente: los documentos cargados en la tarjeta, los de sus asignaciones y traspasos, los respaldos de sus rendiciones y el archivo original de su lote, lo mismo que muestra la pestaña «Documentos» de la tarjeta.
- La pestaña «Documentos» de la asignación muestra los documentos vinculados a ella: el comprobante de asignación y el acta de entrega.
- Desde que T4.3 está en `main` (09/12), el filtro «Rendición» recibe el folio de la rendición, escrito como sea, y trae sus respaldos: los generales y los de sus gastos, como la pestaña «Documentos» de la rendición. El registro de un respaldo es «Rendición <folio>» si es general, o «Gasto de $<monto> de la rendición <folio>» si es de un gasto, con el enlace a la rendición o a la página del gasto para quien ve la rendición (`rendiciones.ver` sobre su unidad). La pestaña de la rendición enlaza al repositorio filtrado por su folio.
- «Vista previa» muestra la imagen o el PDF dentro de la página, con la ruta de T4.1 (`?vista`), y ofrece abrirlo en otra pestaña, porque algunos teléfonos no muestran un PDF dentro de una página. Cada vista previa deja su evento (RN-103). El archivo original de una carga masiva (CSV o Excel) no se muestra en la página: se descarga. El repositorio, las pestañas «Documentos» y los respaldos de la rendición y de cada gasto usan la misma vista previa, con el tipo, el formato, el tamaño, quién lo cargó y cuándo, la huella SHA-256 y «Descargar» para quien puede descargarlo.

## 8. Bitácora y accesos (B.3, B.4)

| RN | Regla |
|---|---|
| RN-106 | Se registra toda acción que crea, modifica, cambia de estado, anula, exporta o descarga, y también los intentos denegados |
| RN-107 | Cada evento guarda usuario, rol, fecha y hora, módulo, acción, registro afectado, valores anterior y nuevo de los campos que cambiaron, IP y resultado |
| RN-108 | Nunca se guardan contraseñas, secretos, códigos de un solo uso ni el contenido de los archivos |
| RN-109 | La bitácora solo admite inserciones, también a nivel de base de datos |
| RN-110 | Cada evento lleva la huella del anterior. Una tarea diaria verifica que la cadena esté íntegra |
| RN-111 | El registro de accesos guarda ingresos, intentos fallidos, cierres de sesión, bloqueos, desbloqueos y recuperaciones |
| RN-112 | Tras `seguridad.intentos_fallidos_max` (5) intentos fallidos, la cuenta se bloquea por `seguridad.bloqueo_minutos` (15) |
| RN-113 | La sesión expira tras `seguridad.sesion_inactividad_minutos` (30) de inactividad |
| RN-114 | Las fichas de tarjeta, rendición y documento muestran su propio historial, tomado de la bitácora |

## 9. Soporte y niveles de servicio (K.3 a K.16)

| RN | Regla |
|---|---|
| RN-115 | Todo ticket tiene nivel: crítico, alto, medio o bajo. Lo propone quien lo crea y soporte puede reclasificarlo con motivo (K.9) |
| RN-116 | Al crear el ticket se calculan los vencimientos de respuesta y de solución según la tabla de niveles (K.10 a K.13) |
| RN-117 | Las horas hábiles van de `soporte.horario_inicio` (09:00) a `soporte.horario_fin` (18:00), de lunes a viernes, sin contar los días de la tabla `Feriado` (K.8, supuesto S-08) |
| RN-118 | Un plazo en horas hábiles cuenta solo el tiempo dentro del horario. Un plazo en días hábiles vence a la misma hora, N días hábiles después. Si el ticket se crea fuera de horario, el plazo empieza al abrir el siguiente día hábil |
| RN-119 | La primera respuesta de soporte fija `primeraRespuestaEn`. El paso a Resuelto fija `resueltoEn`. Con eso se calcula si se cumplió cada plazo |
| RN-120 | Estados: Abierto, En atención, En espera del usuario, Resuelto y Cerrado. El usuario puede reabrir un ticket resuelto (K.5) |
| RN-121 | Cada ticket muestra su responsable (K.6) y su historial completo (K.7) |
| RN-122 | Un aviso de mantención debe publicarse al menos 48 horas antes de su inicio (K.16). Si se publica con menos plazo, queda marcado como «Fuera de plazo» |
| RN-123 | El aviso vigente se muestra a todos los usuarios en una franja superior |

Tabla de niveles de servicio (valores de las bases, editables en `SlaNivel`):

| Nivel | Respuesta máxima | Solución máxima |
|---|---|---|
| Crítico | 4 horas hábiles | 24 horas hábiles |
| Alto | 8 horas hábiles | 3 días hábiles |
| Medio | 1 día hábil | 5 días hábiles |
| Bajo | 2 días hábiles | 10 días hábiles |

Supuestos y decisiones de T10.1 (tickets: RN-115, RN-119 a RN-121):

- Registra un ticket todo usuario con `soporte.crear_ticket`, que tienen todos los roles. Título de 5 a 150 caracteres y descripción de 10 a 4.000; el formulario advierte que no se escriben contraseñas, claves de tarjetas ni nombres o RUN de niños, niñas o adolescentes. Quien lo registra propone el nivel, con la definición de cada nivel a la vista, y elige una categoría activa de «Categorías de ticket». El ticket nace «Abierto», sin responsable, con folio `TKT-AAAA-NNNNNN`, en la unidad principal de quien lo registra.
- Quien registró un ticket lo ve en «Mis tickets». Soporte, con `soporte.ver_todos`, ve en «Gestión de tickets» los de las unidades de su alcance: con alcance nacional, todos. Para cualquier otra persona el ticket no existe («no encontrado»).
- Quien registró el ticket «Agrega comentario» mientras está Abierto, En atención o En espera del usuario: un comentario a un ticket «En espera del usuario» lo devuelve a «En atención». «Reabre» uno Resuelto, con motivo: vuelve a «En atención» y pierde la fecha de solución y su indicador de cumplimiento (RN-120).
- Soporte, con `soporte.gestionar` sobre la unidad del ticket, lo atiende mientras está Abierto, En atención o En espera del usuario. «Asignar responsable» elige a otra persona activa con ese mismo permiso sobre la unidad del ticket, y un ticket Abierto pasa a «En atención». «Responder» deja el ticket «En atención» o «En espera del usuario», a elección de quien responde, y la primera respuesta fija `primeraRespuestaEn` (RN-119). «Reclasificar» cambia el nivel con motivo (K.9). «Resolver» deja el ticket «Resuelto» con la solución y `resueltoEn`; si nadie había respondido, la solución es también la primera respuesta. Quien responde o resuelve un ticket sin responsable queda como su responsable. «Cerrar» cierra un ticket Resuelto: queda «Cerrado» y ya no admite comentarios ni cambios.
- «Asignar responsable», «Reclasificar», «Resolver», «Cerrar» y «Reabrir» comparan y aumentan la versión del ticket: si otra persona lo cambió mientras tanto, se pide recargar. «Agregar comentario» y «Responder» no la comparan, para no perder lo escrito: se agregan al historial si el estado del ticket todavía los admite.
- Cada acción deja su evento en el historial de atención y cierre del ticket (K.7) y en la bitácora, en la misma transacción.
- Correo (K.2): después de cada cambio confirmado, la plataforma escribe a quien registró el ticket y a su responsable, una vez a cada uno y nunca a una cuenta inactiva. El correo dice qué cambió, el estado, el nivel y el responsable, y enlaza al ticket, sin el texto de la conversación. Cada correo queda en la bandeja de salida (sección 6) en la misma transacción que el cambio, con la plantilla «Cambio de ticket», y se envía apenas se confirma. Si el envío falla, el cambio se mantiene y la tarea `correo.enviar` lo reintenta, con las reglas de los demás correos. En la DEMO rigen los dominios permitidos y el tope diario: lo que los excede queda «Bloqueado en la DEMO» y el ticket cambia igual.
- La pantalla «Soporte» muestra la casilla de correo de soporte (`CORREO_SOPORTE`) y el horario de atención, que sale de `soporte.horario_inicio` y `soporte.horario_fin` (K.2, K.8).
- Los adjuntos del ticket (K.4) llegaron con el almacén de documentos (más abajo, «Supuestos y decisiones de los adjuntos de los tickets»). Los vencimientos y su cumplimiento llegaron con los niveles de servicio (T10.2, a continuación).

Supuestos y decisiones de T10.2 (niveles de servicio y feriados: RN-116 a RN-119, K.8, K.10 a K.13):

- La tabla de niveles se edita en «Administración > Niveles de servicio» con `admin.parametros` de alcance nacional, como los parámetros: vale para toda la institución. Cada plazo es un número entero de 1 a 999 horas o días hábiles. La solución no puede vencer antes que la respuesta: para compararlas, un día hábil vale las horas del horario de atención vigente. Cada cambio compara y aumenta la versión, y queda en la bitácora (módulo de los parámetros) y en el historial del nivel.
- Feriados (S-08): la plataforma trae los feriados nacionales de Chile de 2026 y 2027, y el administrador agrega otros, cambia su nombre, los desactiva y los reactiva en «Administración > Feriados», con `admin.parametros` nacional. Ninguno se borra. El nombre tiene de 3 a 100 caracteres. La fecha de un feriado no cambia: si quedó mal, se desactiva y se agrega el día correcto. Un día que ya está en la lista no se agrega otra vez; si está desactivado, se reactiva. Cada cambio queda en la bitácora y en el historial del feriado.
- Al registrar un ticket se calculan sus dos vencimientos con la tabla, el horario y los feriados vigentes (RN-116 a RN-118), y el ticket guarda también los plazos con que se calcularon. Un cambio posterior de la tabla, del horario o de los feriados no mueve los vencimientos ya calculados. Si la respuesta se mide en días y la solución en horas, y la solución terminaría antes en el reloj (por ejemplo, al cierre del día anterior a la apertura en que vence la respuesta), vence junto con la respuesta.
- «Reclasificar» recalcula con el nivel nuevo, desde el registro del ticket, los plazos que siguen pendientes: el de solución siempre, y el de respuesta mientras soporte no responde. Un plazo de respuesta ya medido conserva su vencimiento y su indicador.
- Cumplimiento (RN-119): la primera respuesta, o la resolución si nadie había respondido, fija si se cumplió la respuesta; la resolución fija si se cumplió la solución. Un plazo se cumple si la respuesta o la solución llegan a más tardar a su vencimiento. Reabrir borra el cumplimiento de la solución, que se mide otra vez al resolver.
- Indicadores: «En plazo» o «Vencido» mientras el plazo corre, y «Cumplido» o «No cumplido» cuando se midió. El detalle del ticket muestra los dos plazos con su máximo, su vencimiento y su indicador. «Mis tickets» y «Gestión de tickets» muestran el de respuesta mientras soporte no responde y, después, el de solución. «Gestión de tickets» filtra por «Plazo»: «Vencidos» son los tickets sin resolver con la respuesta pendiente vencida o con la solución vencida, y «En plazo» los demás sin resolver.
- Un ticket registrado antes de T10.2 no tiene vencimientos: su detalle lo dice y los listados no le muestran plazo. Si se reclasifica, recibe los dos, calculados desde su registro y con lo que ya ocurrió.

Supuestos y decisiones de T10.3 (avisos de mantención y disponibilidad: RN-122, RN-123, K.14 a K.18):

- Publica, autoriza, cancela y finaliza los avisos soporte con `soporte.publicar_avisos` de alcance nacional, en «Administración > Avisos de mantención». El aviso lleva título (5 a 150 caracteres), mensaje (10 a 500), inicio y fin en hora de Chile. El inicio es posterior a la publicación y llega hasta un año después; el fin es posterior al inicio y llega hasta 72 horas después. Una mantención más larga se avisa por partes.
- RN-122 y K.16: con menos de 48 horas entre la publicación y el inicio, el aviso queda «Fuera de plazo» y exige una justificación de 10 a 500 caracteres, que es la constancia. K.17: si la ventana toca el horario de atención de soporte (de lunes a viernes, de `soporte.horario_inicio` a `soporte.horario_fin`, sin los feriados), el aviso queda marcado «En horario laboral» y también exige justificación.
- «Registrar autorización» guarda quién autorizó la mantención en el Servicio y cómo (5 a 300 caracteres), antes de su inicio. También se indica al publicar. Sin autorización, el tiempo de la mantención cuenta como no disponible.
- Estados, que salen de las fechas: «Programada» hasta el inicio, «En curso» hasta el fin, «Finalizada» al pasar el fin o cuando soporte la finaliza antes con «Finalizar mantención», y «Cancelada» si soporte la cancela antes del inicio, con un motivo de 10 a 500 caracteres. La ventana avisada no cambia: para moverla, se cancela el aviso y se publica otro. Cada cambio compara y aumenta la versión, y queda en la bitácora (módulo Soporte) y en el historial del aviso.
- RN-123: la franja superior muestra a todos los usuarios, también en las pantallas de acceso, los avisos programados y en curso, hasta tres, por su inicio, con su título, su ventana y su mensaje; si hay más, lo dice. `/mantencion` muestra la hora estimada de término de la mantención en curso.
- K.14, K.15 y S-17: el monitor externo consulta `/api/salud` cada minuto con su token (`MONITOR_TOKEN`), y la plataforma guarda cada minuto en que respondió con la base disponible. La disponibilidad del mes es el tiempo con respuesta sobre el tiempo medido, sin contar las mantenciones avisadas y autorizadas (`docs/00`). Un hueco de hasta 2 minutos entre dos respuestas no es caída, porque el monitor varía algunos segundos; uno mayor es caída desde el minuto siguiente a la última respuesta. Se mide desde el inicio del mes si el monitor respondió en los 7 días anteriores; si no, desde su primera respuesta en el mes. Sin ninguna respuesta en el mes, el informe dice «Sin medición». La cifra se trunca a dos decimales y se compara con la meta de 99 % sin redondear. El tiempo en que el monitor no consultó cuenta como no disponible: el informe se contrasta con el historial del servicio de monitoreo.
- El informe mensual lo genera la tarea `disponibilidad.informe` el día 1 a las 00:30 de Chile, para el mes anterior, una sola vez. Soporte, con `soporte.publicar_avisos` nacional, genera con «Generar informe» el de un mes ya terminado que no lo tenga, desde enero de 2000. Un informe no se rehace ni se borra.
- `/soporte/disponibilidad` la ve todo usuario con `soporte.crear_ticket`, que tienen todos los roles, con cualquier alcance: la disponibilidad vale para toda la institución. Muestra el mes en curso hasta ese momento, las mantenciones programadas y en curso, y los informes, que se descargan en PDF con su evento en la bitácora.

Supuestos y decisiones de los adjuntos de los tickets (K.4):

- Quien registró el ticket y soporte con `soporte.gestionar` sobre su unidad le adjuntan imágenes JPEG, PNG o WebP y PDF, varios a la vez, al registrarlo y desde su detalle, mientras el ticket no está Cerrado. Basta `soporte.crear_ticket`, que tienen todos los roles: no hacen falta los permisos de documentos. Un ticket Resuelto todavía los admite, porque quien lo registró puede reabrirlo con una captura nueva. Quien solo ve el ticket (`soporte.ver_todos`) no adjunta.
- Cada archivo pasa las comprobaciones de un documento (sección 7): se reconoce por su contenido, pesa hasta `documento.tamano_max_mb`, las imágenes se guardan sin metadatos, con su huella SHA-256, y en la DEMO cuenta para el tope diario de subidas. Queda como documento del tipo «Adjunto de ticket», que pone la plataforma, con la unidad del ticket y sin otro vínculo. Ese tipo no se elige para otro documento.
- Quien ve el ticket ve y descarga sus adjuntos desde el detalle, con `soporte.crear_ticket`; para los demás, «no encontrado». Los adjuntos no están en el repositorio de documentos, y la vista previa y la descarga de los documentos no los entregan: se abren solo desde su ticket. El detalle advierte que no se adjunten documentos con datos de niños, niñas o adolescentes.
- Adjuntar aumenta la versión del ticket, como un comentario: una acción que soporte pensó antes pide recargar. El adjunto no es un evento del historial de atención y cierre: queda en la sección «Adjuntos» del detalle, con quién lo adjuntó y cuándo, y en la bitácora, que la pestaña «Historial» del ticket muestra junto con cada vista previa y cada descarga.
- Un adjunto no se quita ni se reemplaza, porque no hay borrado físico de documentos: uno equivocado se aclara con un comentario o una respuesta.
- El formulario de registro adjunta los archivos después de registrar el ticket, uno tras otro. Si uno no se adjunta, el ticket queda registrado, la pantalla dice cuál falló y por qué, y la persona lo adjunta desde el detalle.

## 10. Reportes (H.1 a H.13)

| RN | Regla |
|---|---|
| RN-124 | Los 11 reportes existen como entradas separadas del menú, con el nombre exacto de las bases |
| RN-125 | Todos tienen filtros de período, región y unidad, y respetan el alcance del usuario |
| RN-126 | Todos muestran totales y se exportan a Excel y a PDF con los mismos datos y filtros de la pantalla |
| RN-127 | El archivo exportado indica título, filtros, fecha y hora de emisión y usuario |
| RN-128 | Cada exportación deja un evento en la bitácora |
| RN-129 | Las cifras de un reporte coinciden con las del listado equivalente. Hay pruebas que lo comparan |

Definición de cada reporte:

| Reporte | Incluye | Fecha de referencia |
|---|---|---|
| Reporte de tarjetas adquiridas | Todas las tarjetas registradas | Fecha de adquisición |
| Reporte de tarjetas disponibles | Tarjetas en estado Disponible hoy | Fecha de adquisición. Supuesto (T9.2): RN-125 pide período en todos los reportes |
| Reporte de tarjetas asignadas | Tarjetas con asignación | Fecha de asignación |
| Reporte de tarjetas rendidas | Tarjetas con rendición final resuelta | Fecha de resolución |
| Reporte de tarjetas pendientes de rendición | Tarjetas entregadas sin rendición final resuelta, con días de atraso | Fecha de entrega |
| Reporte de saldos no utilizados | Tarjetas con saldo no utilizado mayor que cero | Fecha en que se hizo exigible |
| Reporte de observaciones | Gastos y rendiciones observados o rechazados, con motivo y estado | Fecha de la observación |
| Reporte por período | Resumen de cantidades y montos entre dos fechas, mes a mes | Según el movimiento |
| Reporte por región | El mismo resumen, por cada una de las 16 regiones | Según el movimiento |
| Reporte por residencia familiar o programa de familias de acogida | El mismo resumen, por unidad | Según el movimiento |
| Reporte presupuestario contable | Montos adquiridos, asignados, rendidos, rechazados y reintegrados por imputación presupuestaria y cuenta contable | Según el movimiento |

## 11. Parámetros iniciales

Todos se ven en `/administracion/parametros`, agrupados por módulo, y se editan ahí salvo `beneficiario.modo`. Cada cambio queda en la bitácora con el valor anterior y el nuevo, y rige desde la operación siguiente, sin desplegar (L.1, L.4, J.12). Los nombres y los rangos son supuestos de T1.7: los rangos impiden valores que dejen la plataforma sin funcionar o menos segura que `docs/08-seguridad.md`.

| Clave | Nombre | Valor inicial | Tipo y rango | Descripción |
|---|---|---|---|---|
| `rendicion.plazo_dias` | Plazo para rendir | 30 | Entero, de 1 a 365 días | Días corridos para rendir desde la entrega (S-04) |
| `rendicion.aviso_anticipacion_dias` | Aviso antes del plazo | 5 | Entero, de 1 a 90 días, menor que el plazo para rendir | Días antes de la fecha límite en que se avisa que el plazo vence |
| `rendicion.permite_parcial` | Rendiciones parciales | sí | Sí o no | Permite rendir una tarjeta en varias rendiciones (S-06) |
| `rendicion.exige_respaldo_por_gasto` | Respaldo por gasto | sí | Sí o no | Cada gasto debe tener al menos un respaldo para enviar la rendición (RN-43) |
| `revision.permite_mismo_aprobador_en_niveles` | Mismo aprobador en dos niveles | no | Sí o no | Una misma persona puede aprobar dos niveles de una rendición |
| `saldos.exige_respaldo` | Respaldo de reintegros y devoluciones | sí | Sí o no | Los reintegros y las devoluciones de fondos exigen un respaldo |
| `alerta.rendicion_pendiente_dias` | Rendición pendiente | 15 | Entero, de 1 a 90 días | Días desde la entrega sin rendición enviada que generan la alerta |
| `alerta.saldo_por_recuperar_dias` | Saldo por recuperar | 10 | Entero, de 1 a 90 días | Días con saldo por recuperar que generan la alerta |
| `alerta.devolucion_pendiente_dias` | Devolución pendiente | 10 | Entero, de 1 a 90 días | Días de un gasto rechazado sin devolución que generan la alerta |
| `alerta.observacion_sin_subsanar_dias` | Observación sin subsanar | 5 | Entero, de 1 a 90 días | Días de una rendición observada que generan la alerta |
| `alerta.revision_pendiente_dias` | Revisión pendiente | 5 | Entero, de 1 a 90 días | Días de una rendición en un mismo nivel que generan la alerta |
| `alerta.recordatorio_cada_dias` | Recordatorio de alertas | 3 | Entero, de 1 a 30 días | Cada cuántos días se recuerda una alerta activa (RN-93) |
| `tarjeta.aviso_vencimiento_dias` | Aviso de vencimiento de tarjeta | 30 | Entero, de 1 a 365 días | Días antes del vencimiento de una tarjeta con saldo en que se avisa |
| `carga.max_filas` | Filas por carga masiva | 5000 | Entero, de 1 a 5.000 filas | Filas por archivo de carga masiva (RN-25). El tope es el volumen medido dentro del plazo de la transacción (`docs/07`) |
| `documento.tamano_max_mb` | Tamaño máximo de un documento | 10 | Entero, de 1 a 20 MB | Tamaño máximo de cada archivo de respaldo (RN-97) |
| `seguridad.intentos_fallidos_max` | Intentos fallidos antes del bloqueo | 5 | Entero, de 3 a 10 intentos | Ingresos fallidos seguidos que bloquean la cuenta (B.3) |
| `seguridad.bloqueo_minutos` | Duración del bloqueo | 15 | Entero, de 5 a 1.440 minutos | Minutos que dura el bloqueo por intentos fallidos |
| `seguridad.sesion_inactividad_minutos` | Cierre por inactividad | 30 | Entero, de 5 a 480 minutos | Minutos sin actividad que cierran la sesión |
| `seguridad.clave_largo_minimo` | Largo mínimo de la contraseña | 12 | Entero, de 12 a 64 caracteres | Largo mínimo de una contraseña nueva. No baja de 12 (`docs/08`, sección 1) |
| `soporte.horario_inicio` | Inicio del horario de soporte | 09:00 | Hora, anterior al fin | Inicio de las horas hábiles de soporte (RN-117, S-08) |
| `soporte.horario_fin` | Fin del horario de soporte | 18:00 | Hora, posterior al inicio | Fin de las horas hábiles de soporte (RN-117, S-08) |
| `panel.refresco_segundos` | Actualización del panel | 30 | Entero, de 10 a 300 segundos | Cada cuántos segundos se actualizan los indicadores del panel |
| `beneficiario.modo` | Datos del beneficiario | código | Opción: solo código | Qué datos del beneficiario se guardan. Se muestra y no se edita: guardar más datos exige cambiar el modelo y los permisos (S-02) |

`seguridad.mfa_obligatorio_roles` (roles que deben usar segundo factor, ninguno al inicio) se agrega con la autenticación multifactor (T13.1), con su pantalla en `/administracion/autenticacion`.

## 12. Formatos

| Dato | Formato |
|---|---|
| Montos | `$1.234.567`, sin decimales |
| Fechas | `dd-mm-aaaa` |
| Fecha y hora | `dd-mm-aaaa hh:mm`, hora de Chile continental |
| RUT | `12.345.678-5`, validado con dígito verificador |
| Folios | `ASG`, `TRA`, `REN`, `MOV`, `TKT` y `DOC`, seguidos del año y un correlativo de seis dígitos |
