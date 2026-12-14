# Modelo de datos

Este documento define las entidades, sus campos principales y sus relaciones. El esquema de Prisma (`prisma/schema.prisma`) se escribe a partir de aquí. Si al programar hace falta un campo que no está, se agrega al esquema y a este documento en el mismo commit.

Las reglas de comportamiento (transiciones, cálculos, validaciones) están en `docs/05-reglas-de-negocio.md`.

## Convenciones

| Tema | Regla |
|---|---|
| Nombres | Modelos en singular y sin tildes (`Tarjeta`, `Rendicion`). Campos en `camelCase`. Tablas y columnas en `snake_case` con `@@map` y `@map` |
| Identificadores | UUID versión 7: `String @id @default(uuid(7)) @db.Uuid` |
| Folios visibles | Texto legible con secuencia de PostgreSQL: `ASG-2026-000123`. Nunca se muestra el UUID al usuario. Desde T3.2, el año es el de la fecha del propio registro en Chile (disparador `folio_con_el_anio_de_su_fecha`), y el correlativo no se reinicia cada año ni se corta después de 999.999: crece de largo |
| Dinero | `Int`, pesos chilenos sin decimales. Nunca `Float` ni `Decimal` |
| Fecha y hora | `DateTime @db.Timestamptz(3)`, guardada en UTC y mostrada en `America/Santiago` |
| Fecha sin hora | `DateTime @db.Date` (fecha de adquisición, de utilización, de vencimiento) |
| Enumeraciones | `enum` de Prisma para estados con lógica. Catálogo en tabla para listas que el administrador edita |
| Borrado | No existe borrado físico en entidades de negocio. Se usa estado `ANULADO` o `activo = false`, con motivo, usuario y fecha |
| Auditoría de fila | Toda entidad de negocio lleva `creadoEn`, `creadoPorId`, `actualizadoEn` |
| Concurrencia | Entidades con estado llevan `version Int`. Cada cambio de estado compara y aumenta la versión dentro de la transacción |
| Integridad | Claves foráneas reales, sin relaciones «sueltas». Restricciones `CHECK` en SQL para montos mayores o iguales a cero |
| Índices | Uno por cada clave foránea usada en filtros y por cada combinación de filtros de listados y reportes |

Las tablas de Better Auth (`user`, `session`, `account`, `verification`, `twoFactor`, `ssoProvider`) se generan con su herramienta y **no se renombran**. Las entidades de negocio referencian `user.id`. Los datos propios del usuario (cargo, estado, unidad principal) van como campos adicionales de `user`.

Las escribe la CLI de Better Auth con `pnpm auth:esquema`, a partir de las opciones de `src/server/auth-opciones.ts`, y conservan lo que ella genera (T1.1): columnas con el nombre de Better Auth (`emailVerified`, `userId`), fechas `timestamp` sin zona, que Prisma guarda siempre en UTC, e identificadores UUID que genera la base. Las demás convenciones de esta tabla rigen para las entidades propias.

## Mapa de entidades

```
UnidadOrganizacional ─┬─ CentroResponsabilidad
                      ├─ UsuarioRol ── Rol ── RolPermiso ── Permiso
                      └─ Beneficiario

Proveedor ─┐
OrigenAdquisicion ─┤
ImputacionPresupuestaria ─┼─ Tarjeta ─┬─ MovimientoTarjeta
CuentaContable ─┤                    ├─ AsignacionTarjeta ── Asignacion
LoteCarga ─┘                         ├─ TraspasoTarjeta ── Traspaso
                                     ├─ Rendicion ─┬─ Gasto ── RevisionGasto
                                     │             ├─ RendicionNivel
                                     │             └─ RevisionRendicion ── SolicitudFirma
                                     ├─ MovimientoSaldo
                                     └─ Documento (también de Rendicion, Gasto, Asignacion, Ticket)

FlujoAprobacion ── NivelFlujo
ReglaAlerta ── Alerta ── Notificacion ── CorreoEnviado
Ticket ── TicketEvento          AvisoMantencion          InformeDisponibilidad
EventoAuditoria ── CadenaAuditoria    RegistroAcceso
Catalogo ── ItemCatalogo        Parametro                Feriado
ReportePersonalizado            ParametrosGuardados      PanelUsuario     BusquedaGuardada
```

---

## 1. Organización y acceso

### UnidadOrganizacional

| Campo | Tipo | Notas |
|---|---|---|
| `tipo` | enum | `NACIONAL`, `DIRECCION_REGIONAL`, `RESIDENCIA_FAMILIAR`, `PROGRAMA_FAE`, `OTRA` |
| `codigo` | texto único | Código corto, usado en cargas masivas: hasta 20 letras mayúsculas, números o guiones (`RF-041`) |
| `nombre` | texto | De 3 a 150 caracteres |
| `padreId` | FK a sí misma | Nulo solo en la unidad nacional |
| `regionCodigo` | texto | Código de una de las 16 regiones (`01` a `16`). Nulo en la nacional. Las residencias y los programas toman la de su unidad superior |
| `ruta` | texto | Ruta materializada del árbol (`/nac/r08/rf-012/`), para filtrar descendientes con un índice. Se arma con los códigos en minúsculas: cambiar un código cambia la ruta de la unidad y de todas las que dependen de ella |
| `activa` | booleano | Una unidad desactivada no recibe unidades, centros, tarjetas ni asignaciones nuevas. No se desactiva mientras custodie tarjetas que no están Anuladas ni Cerradas (T2.2) |
| `version` | entero | Concurrencia: cada edición y cada cambio de estado la compara y la aumenta |

Lleva la auditoría de fila (`creadoEn`, `creadoPorId`, `actualizadoEn`). Árbol: la Dirección Nacional es la raíz; de ella dependen las direcciones regionales y las unidades `OTRA`; de una dirección regional, las residencias, los programas y otras unidades `OTRA`. Hay una sola Dirección Nacional y una dirección regional por región. La semilla crea la nacional (`NAC`) y las 16 regionales (`R01` a `R16`).

### CentroResponsabilidad

`codigo` único (mismo formato que el de las unidades), `nombre`, `unidadId`, `activo`, `version` y la auditoría de fila. Requisito D.1. Se crea solo en una unidad activa, y para reactivarlo su unidad debe estar activa.

### Rol, Permiso, RolPermiso, UsuarioRol

| Entidad | Campos |
|---|---|
| `Rol` | `nombre` único, `descripcion`, `esSistema`, `activo`, `version` y la auditoría de fila |
| `Permiso` | `clave` única, `modulo`, `descripcion`. Se sincroniza desde el catálogo del código al desplegar: el servidor la copia al iniciar, y también la semilla |
| `RolPermiso` | `rolId`, `permisoId`, que juntos son la clave primaria |
| `UsuarioRol` | `usuarioId`, `rolId`, `unidadId` (alcance), `vigenteDesde`, `vigenteHasta`, `creadoEn`, `creadoPorId` |

- El nombre de un rol es único sin distinguir mayúsculas: lo revisa el servicio y lo garantiza un índice único sobre `lower(nombre)`. Tiene de 3 a 60 caracteres, y la descripción hasta 300 (supuestos: las bases no lo fijan).
- Una clave que sale del catálogo del código conserva su fila en `permiso`, pero deja de contar al armar el contexto.
- `rol_permiso` es la única tabla de este grupo donde la aplicación borra filas: quitar una casilla de la matriz borra la suya. El cambio queda en la bitácora con los permisos anteriores y los nuevos.
- Una asignación está vigente si `vigenteDesde` ya pasó y `vigenteHasta` es nulo o futuro. Quitar un rol fija `vigenteHasta` en ese momento: la fila no se borra y queda la historia de quién tuvo qué rol. Un usuario puede tener el mismo rol en varias unidades, pero no dos veces vigente en la misma.
- `CHECK`: `vigenteHasta` no es anterior a `vigenteDesde`.

### Campos adicionales de `user`

`cargo`, `unidadPrincipalId`, `estado` (`ACTIVO`, `BLOQUEADO`, `INACTIVO`), `debeCambiarClave`, `intentosFallidos`, `bloqueadoHasta`, `ultimoAccesoEn`, `esCuentaDemo`, `version`.

Se declaran en `src/server/auth-opciones.ts` con `input: false`: Better Auth nunca los acepta desde una petición. T1.1 agregó `estado` (texto con restricción `CHECK`), `intentosFallidos`, `bloqueadoHasta` y `ultimoAccesoEn`; T1.2, `debeCambiarClave`; T1.5, `cargo`, `unidadPrincipalId`, `esCuentaDemo` y `version` (concurrencia, como en las entidades con estado). El correo se guarda en minúsculas (`CHECK`), como lo busca Better Auth al ingresar.

- `name`: de 3 a 150 caracteres. `cargo`: opcional, hasta 100 (supuestos: las bases no los fijan).
- `unidadPrincipalId`: obligatoria. Ver y administrar al usuario exige `admin.usuarios` sobre ella (`docs/03-roles-y-permisos.md`, «Reglas de alcance»); lo que el usuario puede hacer, y dónde, lo dan sus roles. Es la unidad que muestra la barra superior. La CLI de Better Auth la declara como texto; el tipo UUID, la relación con `UnidadOrganizacional` y su índice se agregan en el esquema, y la CLI conserva los campos que ya existen. Los usuarios creados antes de T1.5 quedaron en la Dirección Nacional.
- `esCuentaDemo`: solo la marca la semilla. Protege la cuenta como lo dice `docs/03-roles-y-permisos.md`, «Ciclo de vida del usuario».
- Un bloqueo manual deja `estado = BLOQUEADO`; el automático usa `bloqueadoHasta` y no cambia el estado. Desbloquear limpia los dos.

En `session`, `updatedAt` es la última actividad: la validación de cada petición lo adelanta como mucho una vez por minuto, y de él se mide la inactividad (`docs/08-seguridad.md`, sección 2).

El RUN del funcionario **no se guarda**, salvo que la firma electrónica atendida lo requiera. En ese caso se agrega `runFirma`, visible solo para el propio usuario y el administrador.

### Beneficiario

| Campo | Tipo | Notas |
|---|---|---|
| `codigo` | texto, único en su unidad | Identificador interno, por ejemplo `NNA-000123`: de 2 a 10 letras, un guion y de 1 a 12 dígitos, en mayúsculas (`CHECK`, supuesto de T3.2). Así no admite un nombre ni un RUN. Cada residencia o programa numera a los suyos: en otra unidad, el mismo código es otro beneficiario (índice único de `unidadId` y `codigo`, corrección de la revisión de T3.2) |
| `unidadId` | FK | Residencia o programa: la unidad de destino de la asignación que lo registró |
| `activo` | booleano | |

Lleva además la auditoría de fila. Se registra al asignar una tarjeta con un código nuevo (T3.2), y todavía no tiene pantalla propia.

Por defecto **no se guardan nombres, RUN ni otros datos personales** de niños, niñas y adolescentes (supuesto S-02). El parámetro `beneficiario.modo` permite ampliar esto si el Servicio lo pide.

---

## 2. Tarjetas

### Proveedor

`rut`, `razonSocial`, `nombreFantasia`, `activo`, `version` y la auditoría de fila. Es el emisor de la tarjeta. Requisito C.4.

- `rut`: único. Se guarda sin puntos y con guion (`76123456-0`), con su dígito verificador comprobado, y se muestra con puntos (`docs/05-reglas-de-negocio.md`, sección 12). `CHECK` del formato.
- `razonSocial`: de 3 a 150 caracteres. `nombreFantasia`: opcional, hasta 100 (supuestos de T2.1).

### OrigenAdquisicion

| Campo | Tipo | Notas |
|---|---|---|
| `tipo` | enum | `ORDEN_COMPRA`, `CONVENIO`, `PROYECTO` |
| `numero` | texto | Único por tipo. Se guarda como el identificador de la tarjeta, sin espacios y en mayúsculas: de 1 a 40 letras, números, puntos, guiones o barras (supuesto de T2.1) |
| `descripcion`, `fecha`, `proveedorId`, `montoTotal` | | Opcionales. Descripción de hasta 300 caracteres; monto total entero mayor que cero |
| `activo` | booleano | Agregado en T2.1, como en los demás catálogos de esta sección |

Lleva `version` y la auditoría de fila. Requisito C.3.

### ImputacionPresupuestaria y CuentaContable

- `ImputacionPresupuestaria`: `codigo` único, `subtitulo`, `item`, `asignacion`, `denominacion`, `activa`.
- `CuentaContable`: `codigo` único, `nombre`, `activa`.

Ambas llevan `version` y la auditoría de fila. Requisito C.6. Los valores reales los define el Servicio en la implementación. La demo usa valores ficticios.

Supuestos de T2.1, que el Servicio puede ajustar (S-15): el código tiene de 2 a 20 letras, números, puntos o guiones, se guarda en mayúsculas y es el que usa la carga masiva (RN-20); subtítulo, ítem y asignación tienen de 1 a 3 dígitos; la denominación y el nombre, de 3 a 150 caracteres.

### Reglas comunes a proveedores, orígenes, imputaciones y cuentas contables

- Valen para toda la institución. Se administran en `/administracion/catalogos` con `admin.catalogos` de alcance nacional: crear, editar, desactivar y reactivar (T2.1). El formulario de registro de tarjetas crea además en el momento un proveedor o un origen (`docs/03-roles-y-permisos.md`, «Reglas de alcance»).
- No se borran: se desactivan. Uno desactivado deja de ofrecerse al registrar tarjetas y se sigue viendo en las que ya lo usan. El servidor rechaza un valor desactivado en una tarjeta nueva.
- Las tarjetas guardan su identificador: editar un código, un RUT o un nombre no cambia a qué valor apunta cada tarjeta.

### LoteCarga

| Campo | Tipo | Notas |
|---|---|---|
| `tipo` | enum | `TARJETAS`, `USUARIOS`, `UNIDADES` |
| `totalFilas` | entero | Filas del archivo: una tarjeta por fila |
| `estado` | enum | `CONFIRMADO`, `ANULADO` |
| `unidadId` | FK | Unidad común más baja de las unidades que custodian sus tarjetas al cargarlo. Da el alcance del lote (`docs/03-roles-y-permisos.md`) |
| `motivoAnulacionId`, `detalleAnulacion` | FK a catálogo, texto | Motivo de la anulación, del catálogo `MOTIVO_ANULACION`, y su detalle |
| `anuladoPorId`, `anuladoEn` | | Quién y cuándo lo anuló |
| `version` | entero | Control de concurrencia |
| `creadoPorId`, `creadoEn` | | |

Requisitos C.2 y L.5.

- El lote nace «Confirmado» al cargar el archivo: revisar el archivo no guarda nada (RN-21; decisión de la persona, 07/12). Por eso no guarda errores ni filas con error.
- Su archivo original es el `Documento` del lote, de tipo «Archivo de carga» (RN-24).
- Desde T2.3 registra lotes la carga de tarjetas. Las cargas de usuarios y de unidades (T1.3 y T1.5) todavía no los registran.
- `CHECK`: un lote «Anulado» tiene motivo y fecha de anulación, y uno «Confirmado» no los tiene.

### Tarjeta

| Campo | Tipo | Notas |
|---|---|---|
| `identificador` | texto único | Número de serie o código del emisor. Requisito C.7 |
| `proveedorId` | FK | C.4 |
| `origenId` | FK | C.3 |
| `imputacionId`, `cuentaContableId` | FK | C.6 |
| `montoInicial` | entero | Monto asignado a la tarjeta. C.5. Después de la primera asignación solo cambia con «Ajustar monto» (RN-16) |
| `fechaAdquisicion` | fecha | |
| `fechaVencimiento` | fecha | Opcional |
| `estado` | enum | Ver abajo. C.8 |
| `estadoPrevio` | enum | Para volver desde `BLOQUEADA` |
| `subestadoId` | FK a catálogo | Clasificación adicional parametrizable. L.4 |
| `unidadCustodiaId` | FK | Unidad que la custodia hoy |
| `responsableCustodiaId` | FK a `user` | Persona que la tiene hoy. Nulo si está en bóveda de la unidad. Desde T3.3, el responsable de la asignación vigente desde su entrega |
| `loteCargaId` | FK | Nulo en el registro individual |
| `tarjetaOrigenId` | FK a sí misma | Tarjeta que reemplaza, en una reemisión |
| `montoTraspasadoReemision` | entero | Saldo que pasó a la tarjeta nueva |
| `asignadaEn`, `rendidaEn`, `saldoExigibleDesde`, `cerradaEn` | fecha y hora | Hitos del ciclo de vida, para reportes y alertas |
| `fechaEntrega` | fecha | Día de la entrega vigente (RN-30), el que indicó quien la registró. Reemplaza al hito `entregadaEn` (supuesto de T3.3). Sostiene RN-32 y RN-36 |
| `fechaLimiteRendicion` | fecha | Fecha de entrega más el plazo vigente al registrarla |
| `totalGastado`, `totalEnRevision`, `totalAceptado`, `totalRechazado`, `totalReintegrado`, `totalDevuelto` | enteros | Totales derivados. Ver la regla de recálculo |
| `version` | entero | Control de concurrencia |

`estado`: `DISPONIBLE`, `ASIGNADA`, `RENDIDA`, `ANULADA`, `BLOQUEADA`, `REINTEGRADA`, `VENCIDA`, `REEMITIDA`, `CERRADA`.

**Nunca existe un campo para la clave, el PIN o el código de canje.**

- `identificador`: se guarda normalizado, sin espacios y en mayúsculas (RN-14), y es único con esa forma: `gc 0001` y `GC0001` son el mismo. Tiene de 3 a 50 letras, números, puntos, guiones o barras (supuesto de T2.1). `CHECK` del formato.
- `CHECK`: `montoInicial` mayor que cero (C.5) y `fechaVencimiento` no anterior a `fechaAdquisicion`.
- `estadoPrevio`: solo en una tarjeta Bloqueada, con el estado al que vuelve al desbloquearla (Disponible o Asignada). `CHECK`.
- `subestadoId`: un valor de `SUBESTADO_TARJETA` del estado de la tarjeta, o vacío. Un cambio de estado lo quita, salvo que se elija uno del estado nuevo (`docs/05-reglas-de-negocio.md`, sección 1.2).
- `responsableCustodiaId`, `fechaEntrega` y `fechaLimiteRendicion`: los tres los pone la entrega de la asignación y los quita su anulación (T3.3). `CHECK`: están los tres o ninguno, y la fecha límite es posterior a la de entrega.
- T2.1 crea la tabla con los campos del registro: `identificador`, `proveedorId`, `origenId`, `imputacionId`, `cuentaContableId`, `montoInicial`, `fechaAdquisicion`, `fechaVencimiento`, `estado`, `unidadCustodiaId`, `version` y la auditoría de fila. T2.2 agrega `estadoPrevio` y `subestadoId`. Los demás llegan con la tarea que los usa: `loteCargaId` con la carga masiva (T2.3), la custodia de la persona, la fecha de entrega y la fecha límite con la entrega (T3.3), los hitos con las tareas que los usan, los totales de los gastos (`totalGastado`, `totalEnRevision`, `totalAceptado` y `totalRechazado`) con el saldo disponible (T4.4), `totalReintegrado` y `totalDevuelto` con T6.2, y la reemisión con T6.3. La asignación (T3.2) no agrega campos: cambia el estado y la unidad que custodia, y la asignación vigente se lee de `AsignacionTarjeta`.

**Regla de recálculo.** Los totales derivados no se suman ni se restan a mano. Una sola función, `recalcularTotalesTarjeta(tarjetaId)`, los vuelve a calcular desde las filas de `Gasto` y `MovimientoSaldo` dentro de la misma transacción que hizo el cambio. Una tarea diaria compara los totales guardados con el cálculo desde cero y avisa si difieren.

Desde T4.4, `recalcularTotalesTarjeta` (`src/server/servicios/saldos-de-tarjeta.ts`) toma la fila de la tarjeta antes de sumar sus gastos, para que dos cambios a la vez no se pisen. `CHECK`: los cuatro totales no son negativos, y los gastos vigentes no superan el monto de la tarjeta (`tarjeta_saldo_disponible`: el saldo disponible de RN-69 no queda bajo cero; la fase 6 le suma lo traspasado y los reintegros). La migración calculó los totales de los gastos ya registrados. La tarea diaria que los compara llega con T6.1.

### MovimientoTarjeta

Historial de movimientos (C.9) y cadena de custodia (D.6). Solo se inserta.

| Campo | Tipo | Notas |
|---|---|---|
| `tarjetaId` | FK | |
| `tipo` | enum | `REGISTRO`, `CAMBIO_ESTADO`, `CAMBIO_SUBESTADO`, `TRASPASO_CUSTODIA`, `ASIGNACION`, `ENTREGA`, `RECEPCION`, `ANULACION_ASIGNACION`, `GASTO`, `RENDICION_ENVIADA`, `RENDICION_RESUELTA`, `REINTEGRO`, `DEVOLUCION`, `REEMISION`, `AJUSTE_MONTO`, `VENCIMIENTO`, `CIERRE` |
| `estadoAnterior`, `estadoNuevo` | enum | Estado antes y después del movimiento. En el registro no hay anterior; si el estado no cambia, los dos son el mismo |
| `subestadoId` | FK a catálogo | Subestado con que quedó la tarjeta. Vacío si quedó sin subestado (T2.2) |
| `unidadOrigenId`, `unidadDestinoId` | FK | Para custodia |
| `responsableOrigenId`, `responsableDestinoId` | FK | Para custodia |
| `monto` | entero | Cuando aplica |
| `montoAnterior` | entero | En un ajuste de monto, el monto asignado antes del ajuste (T2.4) |
| `motivoId`, `detalle` | | Motivo de catálogo y texto libre |
| `referenciaTipo`, `referenciaId` | | Registro que originó el movimiento |
| `documentoId` | FK | Comprobante asociado |
| `usuarioId`, `fecha` | | `usuarioId` vacío: lo hizo la plataforma, como el vencimiento, y se muestra como «Sistema» |

- Solo de inserción, como la bitácora: la aplicación no puede modificar ni borrar filas, y un disparador lo rechaza.
- `motivoId` es un valor del catálogo de la acción (`MOTIVO_BLOQUEO`, `MOTIVO_ANULACION`). `detalle`, hasta 500 caracteres.
- El movimiento `REGISTRO` lleva la unidad que recibe la tarjeta en custodia (`unidadDestinoId`) y el monto asignado (`monto`).
- El movimiento `AJUSTE_MONTO` lleva el monto asignado nuevo (`monto`) y el anterior (`montoAnterior`), mayores que cero y distintos. Lo dejan «Ajustar monto», con su motivo en `detalle`, y «Editar» cuando cambia el monto (T2.4). `CHECK`: `montoAnterior` existe solo en ese movimiento, y ese movimiento siempre lo tiene.
- El movimiento `TRASPASO_CUSTODIA` (T3.1) lleva la unidad de origen y la de destino, quién entrega (`responsableOrigenId`) y quién recibe (`responsableDestinoId`), el estado Disponible antes y después, el subestado que la tarjeta conserva, el monto asignado al momento del traspaso (`monto`, que muestra el comprobante), la observación del traspaso en `detalle` y el traspaso como referencia (`referenciaTipo` `Traspaso`). `CHECK`: siempre tiene las dos unidades, distintas, y las dos personas. Un índice por `unidadOrigenId` sostiene la consulta de las tarjetas que una unidad custodió antes (docs/03, «Reglas de alcance»).
- El movimiento `ASIGNACION` (T3.2) lleva la unidad de origen y la de destino, que pueden ser la misma, el responsable (`responsableDestinoId`), Disponible antes y Asignada después, el monto asignado de ese momento (`monto`), la finalidad (`motivoId`) y su detalle, y la asignación como referencia (`referenciaTipo` `Asignacion`). El movimiento `ANULACION_ASIGNACION` lleva la custodia de vuelta, de la unidad de destino a la de origen, el responsable que deja de serlo (`responsableOrigenId`), Asignada antes y Disponible después, el motivo de la anulación y su detalle, y la misma referencia. `CHECK`: los dos llevan siempre las dos unidades, la persona y el motivo.
- El movimiento `ENTREGA` (T3.3) lleva la unidad que custodia la tarjeta como origen y destino, porque la unidad no cambia, quién entrega (`responsableOrigenId`) y quién recibe (`responsableDestinoId`), Asignada antes y después, el subestado que conserva, el monto asignado de ese momento (`monto`) y la asignación como referencia. Su `fecha` es la del registro; el día de la entrega está en la asignación. El movimiento `RECEPCION` lleva la misma unidad, quién recibió (`responsableDestinoId`), el estado de la tarjeta antes y después, que es el mismo, y la misma referencia. `CHECK`: los dos llevan siempre la unidad, quien recibe y la asignación; la entrega, además, quien entrega, distinto de quien recibe.
- El movimiento `CAMBIO_ESTADO` no lleva unidades ni personas, salvo cuando anula una tarjeta que estaba a cargo de una persona (RN-06 después de la entrega): entonces lleva la unidad que la custodia (`unidadOrigenId`) y la persona que deja de tenerla a su cargo (`responsableOrigenId`), porque la tarjeta sale de sus manos y ese paso es un eslabón de la cadena de custodia (T3.5). `CHECK` `movimiento_tarjeta_cambio_de_estado`: nunca lleva unidad ni persona de destino, y la unidad y la persona de origen van juntas, solo en una anulación.
- T2.2 crea la tabla con todos sus campos, salvo `documentoId`, que llega con el almacén de documentos (T4.1), y `montoAnterior`, que agrega T2.4. Su migración crea el movimiento `REGISTRO` de las tarjetas registradas antes.

---

## 3. Asignación y entrega

### Traspaso y TraspasoTarjeta

Mueve tarjetas disponibles entre unidades (por ejemplo, de la Dirección Nacional a una Dirección Regional).

| Campo | Tipo | Notas |
|---|---|---|
| `folio` | texto único | `TRA-AAAA-NNNNNN`. Lo pone la base al insertar, con la función `folio_traspaso()` y la secuencia `folio_traspaso_seq`. El año es el de su `fecha` en Chile, y el correlativo no se reinicia cada año (supuesto de T3.1) ni se corta después de 999.999 (T3.2) |
| `unidadOrigenId`, `unidadDestinoId` | FK | La de origen es la que custodiaba las tarjetas. Distintas (`CHECK`) |
| `entregadoPorId`, `recibidoPorId` | FK a `user` | Quién entrega y quién recibe. Distintos (`CHECK`) |
| `fecha` | fecha y hora | La del registro del traspaso (supuesto de T3.1) |
| `observacion` | texto | Opcional, hasta 500 caracteres (`CHECK`) |
| `estado` | enum | `EMITIDO`, `RECIBIDO`, `ANULADO`. Nace Emitido |
| `version` | entero | |

Lleva además la auditoría de fila. Su comprobante en PDF (O.4) no es una columna: es un `Documento` con `traspasoId` y la plantilla `COMPROBANTE_TRASPASO` (T3.4). La tabla `TraspasoTarjeta` (`traspasoId`, `tarjetaId`, clave compuesta) relaciona el traspaso con sus tarjetas; sus filas no se modifican. Cada tarjeta deja también su movimiento `TRASPASO_CUSTODIA` (ver `MovimientoTarjeta`). Índices por unidad de origen y fecha, por unidad de destino y fecha, y por tarjeta en `TraspasoTarjeta`.

### Asignacion

Destina tarjetas Disponibles a un centro de responsabilidad, con un responsable (RN-27 a RN-29).

| Campo | Tipo | Notas |
|---|---|---|
| `folio` | texto único | `ASG-AAAA-NNNNNN`. Lo pone la base al insertar, con la función `folio_asignacion()` y la secuencia `folio_asignacion_seq`, como el traspaso: el año es el de su `fechaAsignacion` en Chile, y el correlativo no se reinicia cada año ni se corta después de 999.999 (supuesto de T3.2) |
| `centroResponsabilidadId` | FK | D.1 |
| `unidadOrigenId`, `unidadDestinoId` | FK | La de origen custodiaba las tarjetas. La de destino es la del centro de responsabilidad: la misma o una que depende de ella (supuesto de T3.2) |
| `responsableId` | FK a `user` | Usuario responsable. D.2 |
| `finalidadId` | FK a catálogo | `FINALIDAD_ASIGNACION`. D.4 |
| `finalidadDetalle` | texto | Opcional, hasta 500 caracteres (`CHECK`). Obligatorio con la finalidad «Otro» |
| `estado` | enum | `EMITIDA`, `ENTREGADA`, `RECIBIDA`, `ANULADA`. Nace Emitida |
| `fechaAsignacion` | fecha y hora | La de su registro |
| `fechaEntrega` | fecha | D.3. Día de la entrega, que indica quien la registra: no posterior a hoy ni anterior al día de la asignación, en Chile (supuesto de T3.3) |
| `entregadoPorId`, `recibidoPorId` | FK a `user` | D.3. Quién recibe es el responsable de la asignación (supuesto de T3.3) |
| `fechaLimiteRendicion` | fecha | Fecha de entrega más `rendicion.plazo_dias` al registrarla (S-04). La copian sus tarjetas |
| `recepcionConfirmadaEn` | fecha y hora | Cuándo quien recibió confirmó la recepción (RN-31) |
| `motivoAnulacionId`, `detalleAnulacion`, `anuladaEn`, `anuladaPorId` | | Motivo de `MOTIVO_ANULACION_ASIGNACION`, su detalle (hasta 500), cuándo y quién. Solo en una asignación Anulada, y en ella siempre, salvo el detalle (`CHECK`) |
| `version` | entero | Control de concurrencia |

Lleva además la auditoría de fila. T3.2 crea la tabla con el folio, el centro, las unidades, el responsable, la finalidad, el estado, la fecha de asignación, la anulación y la versión; la entrega y la recepción llegan con T3.3. El comprobante de asignación y el acta de entrega en PDF (D.5, O.4) no son columnas: son `Documento` con `asignacionId` y su plantilla (T3.4).

`CHECK` de la entrega y la recepción (T3.3): la fecha de entrega, quién entrega, quién recibe y la fecha límite están los cuatro o ninguno; quién entrega y quién recibe son distintos; la fecha límite es posterior a la de entrega, y esta no es anterior al día de la asignación en Chile. Una asignación Emitida no tiene entrega ni recepción; una Entregada tiene entrega y no recepción; una Recibida tiene las dos, y en una Anulada la recepción exige la entrega. Índices por unidad de origen y fecha, por unidad de destino y fecha, por fecha, por centro y por responsable.

### AsignacionTarjeta

| Campo | Tipo | Notas |
|---|---|---|
| `asignacionId`, `tarjetaId` | FK | Clave compuesta |
| `beneficiarioId` | FK | Opcional. D.2 |
| `monto` | entero | Monto asignado de la tarjeta al asignarla, mayor que cero (`CHECK`). Lo muestran el detalle y el listado (supuesto de T3.2) |
| `activa` | booleano | Es la asignación vigente de la tarjeta. Pasa a falso al anular la asignación |

Una tarjeta tiene como máximo una fila activa. Se asegura con un índice único parcial en SQL. La aplicación solo puede cambiar `activa`: las demás columnas no se modifican (privilegio por columna, T3.2). Índice por tarjeta.

---

## 4. Rendición y revisión

### Rendicion

| Campo | Tipo | Notas |
|---|---|---|
| `folio` | texto único | `REN-AAAA-NNNNNN`. Lo pone la base con `folio_rendicion()` y la secuencia `folio_rendicion_seq`, con el año de su creación en Chile (disparador `rendicion_folio_con_el_anio_de_su_fecha`, T4.2) |
| `tarjetaId`, `asignacionId` | FK | La tarjeta y la asignación vigente con que se entregó, al crear la rendición (T4.2) |
| `unidadId`, `responsableId` | FK | La unidad que custodia la tarjeta al crear la rendición y la persona a cargo de la tarjeta, que es quien rinde (T4.2, `docs/03`) |
| `tipo` | enum | `PARCIAL`, `FINAL`. Nulo en borrador: se elige al enviar (RN-44, T4.4) |
| `estado` | enum | `BORRADOR`, `EN_REVISION`, `OBSERVADA`, `ACEPTADA`, `RECHAZADA`, `ANULADA`. E.9 |
| `motivoAnulacion`, `anuladaEn`, `anuladaPorId` | texto, fecha y hora, FK | Anulación de un borrador: motivo escrito de 10 a 500 caracteres, cuándo y quién (T4.2) |
| `nivelActual` | entero | Nivel del flujo en que está (T4.4 y fase 5) |
| `flujoId` | FK | Flujo que se aplicó al enviar (T4.4) |
| `numeroEnvio` | entero | Aumenta en cada reenvío (T5.3) |
| `enviadaEn`, `observadaEn`, `resueltaEn` | fecha y hora | (T4.4 y fase 5) |
| `totalDeclarado`, `totalAceptado`, `totalObservado`, `totalRechazado` | enteros | Derivados de sus gastos (T4.4 y fase 5). Hasta T4.4, el total de los gastos vigentes se suma al leer |
| `saldoNoUtilizadoDeclarado` | entero | Solo en rendición final (T4.4) |
| `observacionGeneral` | texto | (fase 5) |
| `actaDocumentoId` | FK | Acta de aprobación (T5.4) |
| `version` | entero | Aumenta con cada cambio de la rendición y con cada gasto que se agrega, se edita o se quita (T4.2) |
| `creadoEn`, `creadoPorId` | fecha y hora, FK | |

Una tarjeta tiene como máximo una rendición abierta (`BORRADOR`, `EN_REVISION` u `OBSERVADA`). Se asegura con el índice único parcial `rendicion_una_abierta_por_tarjeta` (RN-47). Desde T4.2, `CHECK`: la anulación (estado «Anulada», motivo, fecha y persona) va completa o ausente, y el motivo tiene de 10 a 500 caracteres. La aplicación solo puede cambiar `estado`, los datos de la anulación, `version` y `actualizado_en`: nunca la tarjeta, la asignación, la unidad, el responsable, el folio ni quién y cuándo la creó (privilegio por columna). Cada tarea que agregue un cambio (el envío de T4.4, la revisión de la fase 5) concede sus columnas. Índices: (`unidad_id`, `creado_en`), (`responsable_id`), (`tarjeta_id`) y (`asignacion_id`), y único en (`id`, `tarjeta_id`), que usa la clave foránea compuesta de `gasto`.

Desde T4.4, el envío pone `tipo`, `nivelActual` (1), `flujoId`, `numeroEnvio` (1), `enviadaEn` y `totalDeclarado`, y en la final, `saldoNoUtilizadoDeclarado`; la aplicación puede cambiar esas columnas. `CHECK`: una rendición en borrador o anulada no tiene ninguno de esos datos, y una enviada los tiene todos, con el nivel y el envío desde 1 y el total mayor que cero; el saldo no utilizado declarado está solo en una final y no es negativo. Índices (`estado`, `unidad_id`) y (`enviada_en`), y (`flujo_id`). `totalAceptado`, `totalObservado`, `totalRechazado`, `observadaEn`, `resueltaEn`, `observacionGeneral` y `actaDocumentoId` llegan con la fase 5.

### Gasto

| Campo | Tipo | Notas |
|---|---|---|
| `rendicionId`, `tarjetaId` | FK | E.1. La clave foránea compuesta (`rendicion_id`, `tarjeta_id`) hacia (`id`, `tarjeta_id`) de `rendicion` asegura que el gasto es de la tarjeta de su rendición (T4.2) |
| `fechaUtilizacion` | fecha | E.3, RN-36. Día de Chile |
| `descripcion` | texto | E.2. De 3 a 500 caracteres (T4.2) |
| `categoriaId` | FK a catálogo | Alimentación, vestuario, calzado, aseo personal, otro |
| `monto` | entero | Mayor que cero |
| `tipoDocumento` | enum | `BOLETA`, `FACTURA`, `COMPROBANTE`, `OTRO`. E.5 |
| `numeroDocumento` | texto | Opcional, de 1 a 30 caracteres en una línea (T4.2) |
| `rutEmisor`, `nombreEmisor` | texto | Opcionales; los propone el OCR (T11.1) |
| `beneficiarioId` | FK | Opcional. No se creó en T4.2: el formulario de gasto (`docs/06`) no lo pide |
| `estado` | enum | `REGISTRADO`, `EN_REVISION`, `ACEPTADO`, `OBSERVADO`, `RECHAZADO`, `ANULADO` |
| `motivoAnulacion`, `anuladoEn`, `anuladoPorId` | texto, fecha y hora, FK | Un gasto quitado de un borrador (RN-40) o anulado con su rendición: motivo de 10 a 500 caracteres, cuándo y quién (T4.2) |
| `montoLeidoOcr` | entero | Para advertir diferencias (T11.1) |
| `posibleDuplicadoDeId` | FK a `Gasto` | Aviso de duplicado (T11.2) |
| `version` | entero | Aumenta con cada cambio del gasto (T4.2) |
| `creadoEn`, `creadoPorId` | fecha y hora, FK | |

Desde T4.2, `CHECK`: monto mayor que cero, descripción de 3 a 500 caracteres sin contar los espacios de los extremos, número de documento de 1 a 30, y la anulación (estado «Anulado», motivo, fecha y persona) completa o ausente, con el motivo de 10 a 500 caracteres. La aplicación solo puede cambiar los datos del gasto (fecha, descripción, categoría, monto, tipo y número de documento), su estado, los datos de la anulación, `version` y `actualizado_en`: nunca su rendición, su tarjeta ni quién y cuándo lo creó (privilegio por columna). Ninguna fila se borra. Índices: (`rendicion_id`, `fecha_utilizacion`), (`tarjeta_id`, `estado`) y (`categoria_id`).

### FlujoAprobacion y NivelFlujo

| Entidad | Campos |
|---|---|
| `FlujoAprobacion` | `nombre`, `activo`, `prioridad`, `tipoUnidad` (opcional), `regionCodigo` (opcional), `montoDesde` (opcional), `montoHasta` (opcional), `version`, `creadoPorId` (vacío si lo creó la semilla), `creadoEn`, `actualizadoEn` |
| `NivelFlujo` | `flujoId`, `orden`, `nombre`, `rolId`, `alcance` (`MISMA_UNIDAD`, `DIRECCION_REGIONAL`, `NACIONAL`), `plazoDiasHabiles`, `requiereFirma` |

Requisitos G.1, L.3 y J.12. Reglas y supuestos de T5.1 (las reglas de la elección están en `docs/05`, sección 4.1):

- Supuestos de formato: el nombre del flujo y el de cada nivel, de 3 a 80 caracteres, y el del flujo, único sin distinguir mayúsculas (índice sobre `lower(nombre)`). Prioridad de 1 a 999, única entre los flujos activos (índice único parcial). De 2 a 10 niveles, cada uno con un plazo de 1 a 60 días hábiles. Montos en pesos, mayores que cero, y `montoHasta` no menor que `montoDesde`.
- La base sostiene con `CHECK` la prioridad, la región (de `01` a `16`), los montos, el orden desde 1 y el plazo positivo. Un disparador diferido hasta confirmar la transacción exige que todo flujo tenga dos o más niveles, numerados desde 1 y sin saltos (RN-49).
- Un flujo no se borra: se desactiva y se reactiva. Al editarlo, sus niveles se reemplazan completos (la aplicación tiene `DELETE` solo sobre `nivel_flujo`): cada rendición enviada guarda su copia en `RendicionNivel` (RN-51).
- Un nivel conserva su rol aunque el rol se desactive después. La ficha del flujo lo avisa, y para reactivar el flujo hay que cambiar ese rol.

### RendicionNivel

Copia de los niveles del flujo tomada al enviar la rendición: `rendicionId`, `orden`, `nombre`, `rolId`, `alcance`, `requiereFirma`, `estado` (`PENDIENTE`, `APROBADO`, `DEVUELTO`, `RECHAZADO`). Así un cambio posterior en la configuración no altera las revisiones en curso.

T4.4 crea la tabla al enviar: copia también `plazoDiasHabiles`, que usarán la bandeja y la alerta «Revisión pendiente» (fase 5), y cada nivel nace «Pendiente». Único en (`rendicion_id`, `orden`); (`rol_id`). `CHECK`: orden desde 1, plazo positivo y nombre de 3 a 80 caracteres, como en el flujo. La aplicación solo inserta: la fase 5 concede el cambio de `estado`.

### RevisionRendicion

Evidencia de aprobación (G.7) e historial del proceso (G.8). Solo se inserta.

| Campo | Tipo | Notas |
|---|---|---|
| `rendicionId`, `nivel`, `numeroEnvio` | | |
| `accion` | enum | `ENVIO`, `APROBACION_NIVEL`, `APROBACION_FINAL`, `DEVOLUCION`, `RECHAZO`, `REENVIO`, `ANULACION` |
| `usuarioId`, `usuarioNombre`, `cargo`, `rolNombre` | | Copia de los datos al momento del hecho |
| `comentario` | texto | |
| `fecha`, `ip` | | |
| `hashContenido` | texto | SHA-256 del contenido revisado |

### RevisionGasto

`revisionId`, `gastoId`, `decision` (`ACEPTADO`, `OBSERVADO`, `RECHAZADO`), `motivoId`, `comentario`, `respuestaResponsable`, `subsanadoEn`.

### SolicitudFirma

`documentoId`, `revisionId`, `firmanteId`, `proveedor` (`FIRMAGOB`), `ambiente` (`PRUEBAS`, `PRODUCCION`), `modo` (`ATENDIDA`, `DESATENDIDA`), `estado` (`PENDIENTE`, `FIRMADO`, `ERROR`), `documentoFirmadoId`, `detalleError`, `creadoEn`, `firmadoEn`. No guarda secretos ni códigos.

---

## 5. Saldos

### MovimientoSaldo

| Campo | Tipo | Notas |
|---|---|---|
| `folio` | texto único | `MOV-AAAA-NNNNNN` |
| `tarjetaId` | FK | |
| `tipo` | enum | `REINTEGRO`, `DEVOLUCION`. F.3 y F.4 |
| `monto` | entero | Mayor que cero |
| `fecha` | fecha | |
| `motivoId` | FK a catálogo | |
| `medioId` | FK a catálogo | Depósito, transferencia, devolución de tarjeta, otro |
| `numeroComprobante` | texto | |
| `documentoId` | FK | Respaldo |
| `comprobanteDocumentoId` | FK | Comprobante generado |
| `estado` | enum | `REGISTRADO`, `ANULADO` |
| `motivoAnulacion`, `anuladoPorId`, `anuladoEn` | | |

La reemisión (F.5) no es un movimiento de saldo: se registra con la tarjeta nueva (`tarjetaOrigenId`), el campo `montoTraspasadoReemision` de la original y un `MovimientoTarjeta` de tipo `REEMISION` en cada una.

---

## 6. Documentos

### Documento

| Campo | Tipo | Notas |
|---|---|---|
| `tipoDocumentalId` | FK a catálogo | Boleta, factura, comprobante, acta, archivo de carga y otros |
| `origen` | enum | `CARGA`, `CAMARA`, `GENERADO`, `FIRMADO` |
| `nombreOriginal`, `mime`, `tamanoBytes` | | |
| `sha256` | texto | Huella del archivo guardado |
| `claveAlmacen` | texto | Ruta dentro del bucket. Aleatoria, sin datos personales |
| `raizId`, `numeroVersion`, `esVersionVigente` | | Todas las versiones comparten `raizId`. I.8 |
| `estado` | enum | `VIGENTE`, `REEMPLAZADO`, `ANULADO` |
| `rendicionId`, `gastoId`, `asignacionId`, `traspasoId`, `tarjetaId`, `movimientoSaldoId`, `ticketId`, `loteCargaId` | FK opcionales | Al menos uno debe tener valor (`CHECK`). I.7 |
| `unidadId` | FK | Para el alcance |
| `numeroDocumento`, `fechaDocumento`, `rutEmisor`, `nombreEmisor`, `monto` | | Metadatos |
| `etiquetas` | lista de texto | |
| `ocrEstado` | enum | `NO_APLICA`, `PENDIENTE`, `LISTO`, `ERROR` |
| `ocrTexto` | texto | Texto leído |
| `ocrDatos` | JSON | Campos extraídos y confianza |
| `busqueda` | `tsvector` | Columna generada en SQL, con índice GIN |
| `plantilla` | enum | Documento que genera la plataforma (O.4): `COMPROBANTE_ASIGNACION`, `ACTA_ENTREGA`, `COMPROBANTE_TRASPASO` (T3.4), `COMPROBANTE_RENDICION` (T4.4); cada módulo suma los suyos. Vacía en un documento cargado |
| `codigoVerificacion` | texto único | En documentos generados: 12 caracteres del alfabeto base 32 de Crockford, `XXXX-XXXX-XXXX` (`CHECK`) |
| `contenido` | JSON | En documentos generados: sus textos tal como se imprimieron (título, datos, tabla y firmas) |
| `huellaContenido` | texto | SHA-256 del JSON canónico de `contenido`: la «huella del contenido» que lleva el PDF (`CHECK` de formato) |
| `subidoPorId`, `subidoEn` | | |

Las consultas y descargas de cada documento se registran en `EventoAuditoria`.

T2.3 crea la tabla con los campos del archivo original de un lote de carga: `tipoDocumentalId`, `origen`, `nombreOriginal`, `mime`, `tamanoBytes`, `sha256`, `claveAlmacen`, `loteCargaId`, `unidadId`, `subidoPorId` y `subidoEn`, con el `CHECK` de vínculo solo sobre `loteCargaId`.

T4.1 agrega `estado`, `raizId`, `numeroVersion`, `esVersionVigente` y `tarjetaId`, y amplía el `CHECK` de vínculo a la tarjeta. En la primera versión, la base pone `raizId` igual al `id` del documento. La base sostiene con `CHECK` que una versión reemplazada no es la vigente y que solo la versión 1 es su propia raíz, y un índice único deja una sola versión vigente por raíz. Los demás vínculos (`rendicionId`, `gastoId`, `movimientoSaldoId` y `ticketId`) llegan con la tabla de su registro. Los metadatos (`numeroDocumento`, `fechaDocumento`, `rutEmisor`, `nombreEmisor`, `monto` y `etiquetas`) llegan con O.15 (T11.2), los campos del OCR con O.8 (T11.1) y `busqueda` con O.16 (T11.3).

T3.4 agrega `plantilla`, `asignacionId`, `traspasoId`, `codigoVerificacion`, `contenido` y `huellaContenido`, y amplía el `CHECK` de vínculo a los tres registros. Un documento generado tiene los cuatro datos de la plantilla, su origen es `GENERADO` y su plantilla corresponde a su vínculo (`CHECK`). Hay uno por registro y plantilla (índices únicos de `asignacionId` con `plantilla` y de `traspasoId` con `plantilla`). `unidadId` es la unidad de destino del registro, y `subidoPorId` quien registró el hecho. Desde T3.4 la aplicación no modifica las filas de `documento` (sin privilegio `UPDATE`): un documento emitido no se sobrescribe (O.4, criterio 4). T8.2, con la nueva versión y la anulación, concederá `UPDATE` solo en las columnas que cambian, como el estado y la versión vigente.

T4.3 agrega `rendicionId`, `gastoId` y `ticketId` (este, para los adjuntos de un ticket de K.4, que carga el módulo de soporte), con sus índices, y amplía el `CHECK` de vínculo a los tres. El respaldo de un gasto lleva también su rendición (`CHECK` `documento_gasto_con_su_rendicion`), y una clave foránea compuesta, de (`gastoId`, `rendicionId`) a (`id`, `rendicionId`) de `Gasto`, exige que el gasto sea de esa rendición. Un respaldo de la rendición o de un gasto no tiene otro vínculo (`documento_respaldo_solo_de_su_rendicion`), ni un adjunto de un ticket (`documento_adjunto_solo_de_su_ticket`), ni un documento generado. `unidadId` es la unidad de la rendición. La aplicación sigue sin modificar las filas de `documento`: un respaldo se agrega, y su anulación y sus versiones llegan con T8.2.

T4.4 suma la plantilla `COMPROBANTE_RENDICION`, el comprobante de rendición enviada (RN-48), vinculado solo a su rendición (`CHECK` `documento_plantilla_de_su_registro`), uno por rendición (índice único de `rendicionId` con `plantilla`). Su `unidadId` es la de la rendición.

---

## 7. Alertas y correo

| Entidad | Campos principales |
|---|---|
| `ReglaAlerta` | `tipo` único, `activa`, `canalPlataforma`, `canalCorreo`, `alResponsable`, `version`, `actualizadoPorId`, `actualizadoEn` |
| `ReglaAlertaRol` | `reglaId`, `rolId` (clave compuesta): los roles destinatarios de la regla |
| `Alerta` | `tipo`, `severidad` (`INFORMATIVA`, `ADVERTENCIA`, `CRITICA`), `clave`, `estado` (`ACTIVA`, `RESUELTA`), `unidadId`, `tarjetaId` (opcional), `responsableId` (opcional), `titulo`, `detalle`, `generadaEn`, `ultimoRecordatorioEn`, `resueltaEn` |
| `Notificacion` | `usuarioId`, `alertaId` (opcional), `titulo`, `cuerpo`, `url`, `leidaEn`, `creadaEn` |
| `PreferenciaNotificacion` | `usuarioId`, `tipoAlerta` (únicos juntos), `plataforma`, `correo`, `modoCorreo` (`INMEDIATO`, `RESUMEN_DIARIO`), `actualizadoEn` |
| `CorreoEnviado` | `destinatario`, `usuarioId` (opcional), `asunto`, `plantilla` (`ALERTA`, `RESUMEN_DIARIO`, `ALERTA_DE_PRUEBA`, `RECUPERACION_DE_ACCESO`, `CAMBIO_DE_TICKET`), `texto`, `html`, `estado` (`EN_COLA`, `ENVIADO`, `ERROR`, `BLOQUEADO_DEMO`), `idProveedor`, `error`, `intentos`, `alertaId`, `creadoEn`, `ultimoIntentoEn`, `enviadoEn` |

Tipos de alerta: `RENDICION_PENDIENTE`, `PLAZO_POR_VENCER`, `PLAZO_VENCIDO`, `SALDO_POR_RECUPERAR`, `SALDO_PENDIENTE_DEVOLUCION`, `OBSERVACION_SIN_SUBSANAR`, `TARJETA_POR_VENCER`, `REVISION_PENDIENTE` y `BITACORA_ALTERADA` (adicional de T7.1: la verificación diaria encontró alterada la cadena de la bitácora).

T7.1 crea `ReglaAlerta`, `ReglaAlertaRol`, `Alerta` y `Notificacion`:

- Los umbrales en días no están en la regla: son los parámetros de `docs/05-reglas-de-negocio.md`, sección 11, una sola fuente. La regla de un tipo se crea al copiar la configuración (al iniciar el servidor y en la semilla), solo si falta.
- La `clave` de una alerta lleva su tipo, el registro, la unidad que lo custodia, la persona a cargo y la fecha que define el caso (`docs/05`, sección 6). Es única entre las alertas activas (índice único parcial): una alerta resuelta conserva la suya, y si el caso vuelve nace otra.
- `responsableId` es la persona a cargo del registro cuando se generó la alerta. `rendicionId` se agrega con las alertas de las rendiciones (fase 4).
- La base sostiene con `CHECK` que la clave empiece con su tipo, el largo de los textos, que una alerta de tarjeta traiga su tarjeta, la fecha de resolución según el estado y las fechas en orden; que la regla de la bitácora alterada siga activa, y que una notificación enlace dentro de la plataforma (una ruta que empieza con una sola `/` y no tiene `\`).
- La aplicación solo cambia el estado, la resolución y el último recordatorio de una alerta, la fecha de lectura de una notificación y los campos editables de una regla (privilegios por columna). Un rol deja de ser destinatario de una regla borrando su fila de `ReglaAlertaRol`, como los permisos de un rol en `RolPermiso`.

T7.3 crea `PreferenciaNotificacion` y `CorreoEnviado` (O.14):

- Una persona tiene a lo más una preferencia por tipo de alerta. Sin fila rige la inicial: en la plataforma y por correo, al momento. La de «Bitácora alterada» siempre lleva `plataforma` (`CHECK`). La aplicación solo cambia `plataforma`, `correo`, `modoCorreo` y `actualizadoEn` (privilegio por columna): una preferencia no cambia de dueño ni de tipo, y no se borra.
- `CorreoEnviado` es la bandeja de salida: cada correo que la plataforma envía o intenta enviar, con su estado. `usuarioId` es la cuenta destinataria, si la hay (no la tiene la alerta de prueba a otra casilla). `alertaId` va solo en los correos de alerta (`CHECK`). `texto` y `html` guardan el contenido para enviarlo y reintentarlo, salvo en la recuperación de acceso, que no lo guarda porque su enlace vale como una contraseña (`CHECK`).
- La base sostiene con `CHECK` el largo del destinatario (con `@`), del asunto y del error; que `enviadoEn` y `idProveedor` vayan solo en un correo «Enviado»; que un correo con «Error» o «Bloqueado en la DEMO» traiga su motivo, y que uno bloqueado no tenga intentos; de 0 a 10 intentos, con `ultimoIntentoEn` si hubo alguno, y las fechas en orden.
- La aplicación solo cambia `estado`, `idProveedor`, `error`, `intentos`, `ultimoIntentoEn` y `enviadoEn` (privilegio por columna), y ningún correo se borra. Un índice parcial sobre los correos «En cola» sirve a la tarea que los envía.

---

## 8. Auditoría

### EventoAuditoria

Bitácora (B.4). **Solo inserción.** Un disparador de PostgreSQL rechaza `UPDATE` y `DELETE` sobre la tabla, y el usuario de base de datos de la aplicación no tiene esos permisos. Se agregó en T1.6.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | `BigInt` autoincremental | Orden total. Es también el orden de la cadena de huellas |
| `fecha` | fecha y hora | |
| `usuarioId`, `usuarioNombre`, `rolNombre` | | Copia al momento del hecho. Nulo si es el sistema. `rolNombre` lleva los roles vigentes del usuario, separados por comas |
| `modulo`, `accion` | texto | Por ejemplo `tarjetas`, `CAMBIO_ESTADO` |
| `entidadTipo`, `entidadId`, `entidadFolio` | texto | |
| `descripcion` | texto | Frase legible |
| `datosAntes`, `datosDespues` | JSON | Solo los campos que cambiaron. Sin contraseñas ni secretos |
| `resultado` | enum | `OK`, `DENEGADO`, `ERROR` |
| `ip`, `agenteUsuario` | texto | `agenteUsuario` recortado a 500 caracteres |
| `hashAnterior`, `hash` | texto | Cadena de huellas: cada evento incluye la huella del anterior. `hash` es el SHA-256, en hexadecimal, del JSON canónico (claves en orden, sin espacios, los campos vacíos como `null`) de todos los campos del evento salvo `id` y `hash`, con `hashAnterior` incluido y la fecha en formato ISO. `hashAnterior` es nulo solo en el primer evento |

### CadenaAuditoria

Punta de la cadena de huellas de la bitácora (T1.6). Una sola fila, con `id = 1`:

| Campo | Tipo | Notas |
|---|---|---|
| `id` | `Int` | Siempre 1 |
| `ultimoHash` | texto, opcional | Huella del último evento. Nulo mientras la bitácora está vacía |
| `eventos` | `BigInt` | Cantidad de eventos de la cadena |
| `actualizadaEn` | fecha y hora | |

Quien escribe en la bitácora toma primero esta fila con un `upsert`, que la bloquea hasta el fin de su transacción: así dos transacciones no encadenan sus eventos al mismo anterior. La verificación diaria compara el final de la cadena con esta fila, para notar si se borraron los últimos eventos. La aplicación la lee, la crea y la actualiza; no la borra.

### RegistroAcceso

Registro y control de accesos (B.3). Solo inserción: la aplicación no tiene permiso de `UPDATE` ni `DELETE`, y el disparador `solo_insercion` rechaza cualquier cambio o borrado, también del dueño de la tabla. Se agregó en T1.1.

`fecha`, `usuarioId` (opcional), `correoIntentado`, `evento` (`INGRESO_OK`, `INGRESO_FALLIDO`, `CIERRE_SESION`, `SESION_EXPIRADA`, `BLOQUEO_AUTOMATICO`, `BLOQUEO_MANUAL`, `DESBLOQUEO`, `RECUPERACION_SOLICITADA`, `CLAVE_CAMBIADA`, `MFA_OK`, `MFA_FALLIDO`, `SSO_OK`, `SSO_RECHAZADO`, `SESIONES_REVOCADAS`), `metodo` (`CLAVE`, `SSO`), `ip`, `agenteUsuario`, `detalle`.

| Campo | Notas |
|---|---|
| `id` | UUID v7 |
| `usuarioId` | Nulo si el correo intentado no corresponde a ningún usuario |
| `correoIntentado` | Correo escrito en un intento de ingreso. Nunca la contraseña |
| `metodo` | Opcional: no aplica a cierres ni expiraciones |
| `agenteUsuario` | Recortado a 500 caracteres |
| `detalle` | JSON breve, por ejemplo `{"motivo": "CREDENCIALES", "intento": 3}`. Motivos de rechazo: `CREDENCIALES`, `BLOQUEO_TEMPORAL`, `CUENTA_INACTIVO`, `CUENTA_BLOQUEADO`, `LIMITE_POR_IP`. Motivos de expiración: `INACTIVIDAD`, `VIDA_MAXIMA`. Medio del cambio de contraseña: `CAMBIO`, `CAMBIO_OBLIGATORIO`, `RECUPERACION` |

Los enlaces de recuperación de acceso son filas de `verification` (de Better Auth): `identifier` es `reset-password:` y el código del enlace, `value` es el usuario. Se borran al usarse, así que la aplicación tiene `DELETE` en esa tabla (T1.2).

---

## 9. Soporte

| Entidad | Campos principales |
|---|---|
| `Ticket` | `folio` (`TKT-AAAA-NNNNNN`), `titulo`, `descripcion`, `nivel` (`CRITICO`, `ALTO`, `MEDIO`, `BAJO`), `categoriaId`, `estado` (`ABIERTO`, `EN_ATENCION`, `EN_ESPERA_USUARIO`, `RESUELTO`, `CERRADO`), `creadoPorId`, `unidadId`, `responsableId`, `creadoEn`, `respuestaVenceEn`, `respuestaPlazoCantidad`, `respuestaPlazoUnidad`, `solucionVenceEn`, `solucionPlazoCantidad`, `solucionPlazoUnidad`, `primeraRespuestaEn`, `resueltoEn`, `cerradoEn`, `cumplioRespuesta`, `cumplioSolucion`, `version` |
| `TicketEvento` | `ticketId`, `tipo` (`CREACION`, `COMENTARIO`, `RESPUESTA`, `ASIGNACION`, `CAMBIO_NIVEL`, `RESOLUCION`, `CIERRE`, `REAPERTURA`), `autorId`, `contenido`, `estadoAnterior`, `estadoNuevo`, `valorAnterior`, `valorNuevo`, `fecha` |
| `SlaNivel` | `nivel` (clave), `respuestaCantidad`, `respuestaUnidad` (`HORAS_HABILES`, `DIAS_HABILES`), `solucionCantidad`, `solucionUnidad`, `version`, `actualizadoPorId`, `actualizadoEn` |
| `Feriado` | `fecha` única, `nombre`, `activo`, `version`, `creadoEn`, `actualizadoEn` |
| `AvisoMantencion` | `titulo`, `mensaje`, `inicio`, `fin`, `publicadoEn`, `publicadoPorId`, `fueraDePlazo`, `enHorarioLaboral`, `justificacion`, `autorizadaPor`, `autorizacionRegistradaEn`, `finalizadaEn`, `canceladoEn`, `motivoCancelacion`, `version`, `actualizadoEn`. El estado (`PROGRAMADO`, `EN_CURSO`, `FINALIZADO`, `CANCELADO`) no se guarda: sale de las fechas |
| `ChequeoMonitor` | `minuto` (clave) |
| `InformeDisponibilidad` | `anio` y `mes` únicos, `minutosDelMes`, `medidoDesde`, `minutosMedidos`, `minutosMantencion`, `minutosCaida`, `porcentajeCentesimas`, `cumpleMeta`, `contenido` (JSON), `huellaContenido`, `generadoEn`, `generadoPorId` |

Requisitos K.3 a K.18.

### Ticket y TicketEvento (T10.1)

- **Folio:** `TKT-AAAA-NNNNNN`, con secuencia y el año de su fecha, como los de asignación. El caso C-15 de la DEMO tiene el folio fijo `TKT-DEMO-0001` (`docs/09`), que el disparador del año no toca; la base acepta solo esas dos formas (`CHECK`).
- **Unidad:** la unidad principal de quien lo registra, en ese momento. Es el alcance del ticket (`docs/03`).
- **Responsable:** nulo solo mientras el ticket está Abierto (`CHECK`): soporte lo toma al asignarlo, al responder o al resolver.
- **Fechas:** `resueltoEn` existe solo en un ticket Resuelto o Cerrado, y `cerradoEn` solo en uno Cerrado (`CHECK`); reabrir borra `resueltoEn` y `cumplioSolucion`. La primera respuesta, la solución y el cierre no son anteriores al registro (`CHECK`). Los vencimientos y los indicadores de cumplimiento llegan con la tabla de niveles (T10.2, más abajo).
- **Largos (supuestos):** título de 5 a 150 caracteres, descripción de 10 a 4.000, y comentarios, respuestas, soluciones y motivos hasta 4.000 (`CHECK`).
- **Cambios:** la aplicación cambia solo la atención del ticket: estado, nivel, responsable, vencimientos, primera respuesta, solución, cierre, indicadores de cumplimiento y versión (privilegio por columna). Lo registrado (folio, quién, cuándo, unidad, título, descripción y categoría) no cambia. Cada cambio compara y aumenta `version`, salvo el comentario y la respuesta, que no deben perder lo escrito (`docs/05`, sección 9).
- **Historial:** un `TicketEvento` por acción, solo de inserción (la aplicación no tiene `UPDATE` sobre la tabla). El comentario es de quien registró el ticket y la respuesta es de soporte. Si la acción cambió el estado, el evento guarda el anterior y el nuevo; la asignación guarda el nombre del responsable anterior y el del nuevo, la respuesta y la solución que toman un ticket sin responsable guardan el nombre de quien queda a cargo, y la reclasificación el código del nivel anterior y el del nuevo (`CHECK`). El comentario, la respuesta, la reclasificación, la solución y la reapertura llevan su texto (`CHECK`).
- **Correos (K.2):** el aviso de cada cambio queda en `CorreoEnviado`, la bandeja de salida de T7.3, con la plantilla `CAMBIO_DE_TICKET` y la cuenta destinataria, sin `alertaId`.
- **Adjuntos (K.4):** son documentos con `ticketId` (columna que agregó T4.3), sin otro vínculo (`CHECK` `documento_adjunto_solo_de_su_ticket`), del tipo «Adjunto de ticket», que pone la plataforma, y con la unidad del ticket como `unidadId`. Adjuntar aumenta la `version` del ticket, como un comentario, y no deja un `TicketEvento`: el adjunto queda en el detalle y en la bitácora.

### Niveles de servicio y feriados (T10.2)

- **SlaNivel:** una fila por nivel, con su nivel como clave. La copia de lo que define el código (al iniciar y en la semilla) la crea con los valores de las bases (`docs/05`, sección 9) si falta, sin pisar lo que cambió el administrador. Cada plazo es un entero de 1 a 999 (`CHECK`). La aplicación no borra filas y solo cambia los plazos, la versión y quién y cuándo los cambió (privilegio por columna).
- **Feriado:** un día de Chile por fila (`fecha` única, guardada como fecha sin hora). La copia agrega los feriados nacionales iniciales que faltan. El nombre tiene de 3 a 100 caracteres, sin espacios al inicio ni al final (`CHECK`). La aplicación no borra filas ni cambia la fecha: solo el nombre, `activo`, la versión y `actualizadoEn` (privilegio por columna). Desactivado, el día vuelve a contar como hábil.
- **Vencimientos del ticket:** `respuestaVenceEn` y `solucionVenceEn`, con la cantidad y la unidad del plazo con que se calcularon (`respuestaPlazoCantidad`, `respuestaPlazoUnidad`, `solucionPlazoCantidad`, `solucionPlazoUnidad`). Los seis van juntos o faltan juntos, vencen después del registro y sus cantidades van de 1 a 999 (`CHECK`). Faltan solo en un ticket registrado antes de T10.2, hasta que se reclasifique.
- **Cumplimiento:** `cumplioRespuesta` dice si `primeraRespuestaEn` llegó a más tardar a `respuestaVenceEn`, y `cumplioSolucion` si `resueltoEn` llegó a más tardar a `solucionVenceEn`. Son nulos mientras falta alguna de las dos fechas, y la base exige que coincidan con ellas (`CHECK`).

### Avisos de mantención y disponibilidad (T10.3)

- **AvisoMantencion:** lo publica soporte con `soporte.publicar_avisos` de alcance nacional. La ventana (`inicio` y `fin`) empieza después de la publicación y dura hasta 72 horas (supuesto), y no cambia (privilegio por columna): para moverla, se cancela el aviso y se publica otro. `fueraDePlazo` dice si se publicó con menos de 48 horas de anticipación (RN-122), y la base lo comprueba con `publicadoEn` e `inicio`. `enHorarioLaboral` dice si la ventana toca el horario de atención de soporte (K.17). Con cualquiera de las dos marcas, la justificación es obligatoria (`CHECK`). `autorizadaPor` guarda quién autorizó la mantención en el Servicio y cómo, y se registra antes del inicio (`CHECK`). El estado sale de las fechas: Cancelada si tiene `canceladoEn`, Finalizada si tiene `finalizadaEn` o ya pasó su fin, En curso desde su inicio y Programada antes. Se cancela antes del inicio, con motivo, y se finaliza mientras está en curso, no las dos cosas (`CHECK`). La aplicación cambia solo la autorización, la cancelación, el fin real, la versión y `actualizadoEn`, y no borra avisos.
- **ChequeoMonitor:** un minuto por fila, sin segundos (`CHECK`). `/api/salud` lo inserta cuando la consulta trae el token del monitor y la base responde. Solo de inserción.
- **InformeDisponibilidad:** uno por mes de Chile, que no cambia ni se borra. Guarda los minutos del mes, desde cuándo hubo medición, los minutos medidos, los de mantención avisada y autorizada y los de caída; la disponibilidad en centésimas de punto truncadas y si cumple la meta de 99 %, que la base comprueba con esos minutos (`CHECK`); y el `contenido` del informe tal como se imprime, con su huella SHA-256. El PDF se arma con ese contenido al descargarlo: no ocupa el almacén de documentos. `generadoPorId` es nulo cuando lo generó la plataforma.

---

## 10. Configuración

| Entidad | Campos principales | Para qué |
|---|---|---|
| `Catalogo` | `clave` única, `nombre`, `descripcion` | Agrupa listas editables |
| `ItemCatalogo` | `catalogoId`, `codigo`, `nombre`, `orden`, `activo`, `esSistema`, `datos` (JSON), `version` | Valores de cada lista |
| `Parametro` | `clave` única, `valor` (JSON), `tipo`, `modulo`, `nombre`, `descripcion`, `version`, `actualizadoPorId`, `actualizadoEn` | Reglas de negocio: números, sí o no, horas y opciones |
| `EstadoConfig` | `entidad`, `codigo`, `etiqueta`, `color`, `descripcion`, `version`, `actualizadoPorId`, `actualizadoEn` | Etiqueta y color de cada estado |
| `TransicionConfig` | `entidad`, `regla`, `desde`, `hacia`, `accion`, `permisoClave`, `automatica`, `motivoObligatorio`, `requiereMotivo`, `activa`, `version`, `actualizadoPorId`, `actualizadoEn` | Qué transiciones están habilitadas y cuáles exigen motivo |
| `ReportePersonalizado` | `nombre`, `descripcion`, `propietarioId`, `rolesCompartidos`, `definicion` (JSON) | O.13 |
| `ParametrosGuardados` | `usuarioId`, `reporteClave`, `nombre`, `valores` (JSON) | O.12 |
| `PanelUsuario` | `usuarioId` único, `disposicion` (JSON) | O.9 |
| `PanelRol` | `rolId` único, `disposicion` (JSON) | Panel por defecto |
| `BusquedaGuardada` | `usuarioId`, `nombre`, `criterios` (JSON) | O.16 |

### Catálogos, estados, transiciones y parámetros (T1.7)

El código define qué catálogos, estados, transiciones y parámetros existen, con sus valores iniciales (`src/server/configuracion/`). El servidor los copia a la base al iniciar, y también la semilla, como el catálogo de permisos: agrega lo que falta y no pisa lo que cambió el administrador. Lo que es del código se actualiza en cada copia: el nombre y la descripción de un catálogo; el tipo, el módulo, el nombre y la descripción de un parámetro; la regla, la acción, el permiso y si una transición es automática o exige motivo por regla. La copia repone un campo del administrador solo cuando una regla del código lo exige: reactiva un valor que la plataforma pasa a usar, habilita una transición que pasa a ser automática y exige motivo en una que pasa a exigirlo por regla. Cada reposición sube la versión de la fila y deja un evento de la plataforma en la bitácora, con el valor anterior y el nuevo, en la misma transacción que la copia. Ninguna fila se borra.

- **Catálogo:** el administrador no crea catálogos, porque cada uno lo usa un módulo. Sí agrega valores, los renombra, los ordena, los desactiva y los reactiva (supuesto).
- **Valor de catálogo:** `codigo` único en su catálogo, de 2 a 40 letras, números, guiones o guiones bajos, en mayúsculas, y no cambia después de crearlo. `nombre` único en su catálogo sin distinguir mayúsculas, de 2 a 100 caracteres. `orden` de 1 a 999 (supuestos). Los registros guardan el identificador del valor: uno desactivado deja de ofrecerse, pero se sigue viendo en los registros que lo usan. `esSistema` marca un valor que la plataforma usa por su código, como los tipos documentales «Acta» y, desde T3.4, «Comprobante»: se renombra, pero no se desactiva. Un catálogo conserva siempre un valor activo, salvo el de subestados, que puede quedar vacío. En `SUBESTADO_TARJETA`, `datos.estado` es el estado de la tarjeta al que pertenece el subestado, y tampoco cambia después de crearlo.
- **Parámetro:** `valor` guarda un número entero, un sí o no, una hora `HH:MM` o una opción, según `tipo` (`ENTERO`, `BOOLEANO`, `HORA`, `OPCION`). Los rangos están en `docs/05-reglas-de-negocio.md`, sección 11. `actualizadoPorId` y `actualizadoEn` dicen quién cambió el valor y cuándo; quedan vacíos mientras rige el valor inicial. Quien usa un parámetro lo lee de la base en cada uso, sin guardarlo en memoria: un cambio rige desde la operación siguiente, sin desplegar. Si la fila falta o su valor no es válido, rige el valor inicial.
- **Estado:** una fila por cada estado de `Tarjeta`, `Asignacion`, `Rendicion`, `Gasto` y `Ticket` (`entidad`: `TARJETA`, `ASIGNACION`, `RENDICION`, `GASTO`, `TICKET`), con los códigos de los `enum` de este documento, que no se editan. `etiqueta` de 2 a 40 caracteres, única en su entidad sin distinguir mayúsculas; `color` es uno de los cinco tonos de la etiqueta de estado (`neutro`, `informacion`, `exito`, `advertencia`, `peligro`); `descripcion` de hasta 300 caracteres (supuestos).
- **Transición:** las de la tarjeta (`docs/05-reglas-de-negocio.md`, sección 1.2), una fila por cada par de estados, única en (`entidad`, `desde`, `hacia`). `automatica` marca las que hace la plataforma (RN-07 y RN-09): siempre están habilitadas y la plataforma registra su motivo. `motivoObligatorio` marca las que exigen motivo por regla, que son todas las manuales (C.8): en ellas `requiereMotivo` es siempre verdadero. El administrador solo habilita o deshabilita las manuales (`activa`). El servicio de la tarjeta las aplica desde T2.2.

Catálogos iniciales. Los valores salen de las bases donde las bases los nombran (D.4, E.5) y del resto de este documento; los demás son una propuesta que el administrador cambia desde la plataforma (supuesto):

| `Catalogo.clave` | Nombre | Valores iniciales |
|---|---|---|
| `FINALIDAD_ASIGNACION` | Finalidades de asignación | Alimentación, Vestuario, Calzado, Aseo personal, Otro (D.4) |
| `CATEGORIA_GASTO` | Categorías de gasto | Alimentación, Vestuario, Calzado, Aseo personal, Otro |
| `MOTIVO_OBSERVACION` | Motivos de observación | Respaldo ilegible, Falta el respaldo, El monto no coincide con el respaldo, Fecha fuera del período, El gasto no corresponde a la finalidad, Otro |
| `MOTIVO_RECHAZO` | Motivos de rechazo | El gasto no corresponde a la finalidad, Documento no válido, Gasto duplicado, Sin respaldo, Otro |
| `MOTIVO_REINTEGRO` | Motivos de reintegro | Saldo no utilizado, Término de la finalidad, Otro |
| `MOTIVO_DEVOLUCION` | Motivos de devolución de fondos | Gasto rechazado, Gasto sin respaldo, Otro |
| `MOTIVO_REEMISION` | Motivos de reemisión | Extravío, Robo, Deterioro, Vencimiento, Otro |
| `MOTIVO_ANULACION` | Motivos de anulación | Error de registro, Tarjeta defectuosa, Otro |
| `MOTIVO_ANULACION_ASIGNACION` | Motivos de anulación de asignación | Error en la asignación, Cambio de responsable, Cambio de finalidad, Otro (T3.2) |
| `MOTIVO_BLOQUEO` | Motivos de bloqueo | Extravío, Robo, Revisión administrativa, Otro |
| `MEDIO_REINTEGRO` | Medios de reintegro | Depósito, Transferencia, Devolución de la tarjeta, Otro |
| `TIPO_DOCUMENTAL` | Tipos de documento | Boleta, Factura (E.5); Comprobante (E.5), que usa la plataforma; Otro antecedente (E.5); Acta, Archivo de carga y Adjunto de ticket, que usa la plataforma |
| `SUBESTADO_TARJETA` | Subestados de tarjeta | En tránsito (Disponible); Extraviada, Robada y Dañada (Bloqueada) |
| `CATEGORIA_TICKET` | Categorías de ticket | Problema de acceso, Error de la plataforma, Consulta de uso, Solicitud de cambio, Otro |

Los parámetros, sus valores iniciales y sus rangos están en `docs/05-reglas-de-negocio.md`, sección 11.

---

## 11. Tareas en segundo plano

### EjecucionTarea

Registro de las tareas programadas (I.1; `docs/07-arquitectura-y-stack.md`, «Tareas en segundo plano»). Una fila por tarea y franja: la clave única impide que una tarea que corre dos veces duplique sus efectos. Se agregó en T0.6.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | UUID v7 | |
| `tarea` | texto | Nombre de la tarea, por ejemplo `sistema.latido` |
| `franja` | fecha y hora | Inicio de la franja que la ejecución cubre, en UTC. Único junto con `tarea` |
| `iniciadaEn` | fecha y hora | |
| `detalle` | JSON, opcional | Resultado breve, sin datos personales |

Las colas de pg-boss viven en el esquema `pgboss`, que administra pg-boss y no forma parte de este modelo.

---

## Índices y restricciones que no se pueden olvidar

| Tabla | Índice o restricción | Motivo |
|---|---|---|
| `tarjeta` | Único en `identificador` | C.7 |
| `tarjeta` | (`estado`, `unidad_custodia_id`), (`proveedor_id`), (`origen_id`), (`fecha_adquisicion`), (`fecha_limite_rendicion`) | Listados, reportes y alertas |
| `tarjeta` | `CHECK` del formato de `identificador`, de `monto_inicial > 0` y de `fecha_vencimiento >= fecha_adquisicion` | C.5, C.7 |
| `proveedor` | Único en `rut`; `CHECK` del formato del RUT | C.4 |
| `origen_adquisicion` | Único en (`tipo`, `numero`); (`proveedor_id`); `CHECK` del formato de `numero` y de `monto_total > 0` | C.3 |
| `imputacion_presupuestaria`, `cuenta_contable` | Único en `codigo`; `CHECK` del formato de `codigo` y, en la imputación, de subtítulo, ítem y asignación | C.6 |
| `asignacion` | Único en `folio`; (`unidad_origen_id`, `fecha_asignacion`), (`unidad_destino_id`, `fecha_asignacion`), (`fecha_asignacion`), (`centro_responsabilidad_id`), (`responsable_id`); `CHECK` del detalle de la finalidad y de la anulación | Listado y alcance (D.1) |
| `asignacion_tarjeta` | Único parcial en `tarjeta_id` donde `activa`; (`tarjeta_id`); `CHECK (monto > 0)` | Una asignación activa por tarjeta |
| `beneficiario` | Único en `codigo`; (`unidad_id`); `CHECK` del formato de `codigo` | D.2, S-02 |
| `rendicion` | Único parcial en `tarjeta_id` donde el estado es abierto | Una rendición abierta por tarjeta |
| `rendicion` | (`estado`, `unidad_id`), (`enviada_en`) | Bandejas y reportes. Desde T4.2: (`unidad_id`, `creado_en`), (`responsable_id`), (`tarjeta_id`), (`asignacion_id`); único en `folio` y en (`id`, `tarjeta_id`); `CHECK` de la anulación. Desde T4.4, los dos índices de las bandejas, (`flujo_id`) y el `CHECK` del envío |
| `gasto` | (`tarjeta_id`), (`rendicion_id`), (`rut_emisor`, `numero_documento`, `monto`) | Historial y duplicados. Desde T4.2: (`rendicion_id`, `fecha_utilizacion`), (`tarjeta_id`, `estado`), (`categoria_id`); clave foránea compuesta con `rendicion`; `CHECK` del monto, de los largos y de la anulación. El de duplicados llega con el OCR (T11.1) |
| `documento` | GIN en `busqueda`; (`sha256`); (`rendicion_id`); (`raiz_id`) | Búsqueda, duplicados y versiones |
| `evento_auditoria` | (`fecha`), (`usuario_id`, `fecha`), (`entidad_tipo`, `entidad_id`); disparador `solo_insercion` | Consulta de la bitácora; inalterable |
| `cadena_auditoria` | `CHECK (id = 1)` y `CHECK (eventos >= 0)` | Una sola punta de la cadena |
| `registro_acceso` | (`fecha`), (`usuario_id`, `fecha`); disparador `solo_insercion` | Consulta del registro de accesos; inalterable |
| `user` | Único en `email`; `CHECK` de correo en minúsculas y de `estado` válido | Ingreso (B.5) |
| `alerta` | Único parcial en `clave` donde `estado` = `ACTIVA`; (`estado`, `unidad_id`), (`tipo`, `estado`), (`tarjeta_id`), (`responsable_id`) | Sin duplicados (RN-91); centro de alertas |
| `regla_alerta` | Único en `tipo`; `CHECK`: la regla de `BITACORA_ALTERADA` está activa | Una regla por tipo (RN-95) |
| `notificacion` | (`usuario_id`, `creada_en`); parcial en (`usuario_id`) donde `leida_en` es nulo; (`alerta_id`); `CHECK` de enlace interno | Campana y notificaciones |
| `unidad_organizacional` | (`ruta`) con intercalación `C`, para que la búsqueda por prefijo (`LIKE '/nac/r08/%'`) use el índice; (`padre_id`) | Alcance por descendientes |
| `unidad_organizacional` | Único parcial: una sola `NACIONAL` y una `DIRECCION_REGIONAL` por `region_codigo`. `CHECK` del formato de `codigo` y `ruta`, de la región y del lugar en el árbol (solo la nacional sin superior ni región) | J.9 |
| `centro_responsabilidad` | Único en `codigo`; (`unidad_id`); `CHECK` del formato de `codigo` | D.1 |
| `item_catalogo` | Único en (`catalogo_id`, `codigo`) y en (`catalogo_id`, `lower(nombre)`); `CHECK` del formato de `codigo` y de `orden` | L.4 |
| `estado_config` | Único en (`entidad`, `codigo`) y en (`entidad`, `lower(etiqueta)`); `CHECK` de `color` | L.4, C.8 |
| `transicion_config` | Único en (`entidad`, `desde`, `hacia`); `CHECK`: una automática está habilitada y una de motivo obligatorio lo exige | L.4, C.8 |
| `parametro` | Único en `clave`; `CHECK` de `tipo` | L.1 |
| `ticket` | Único en `folio`; (`creado_por_id`, `creado_en`), (`unidad_id`, `creado_en`), (`responsable_id`), (`estado`), (`categoria_id`), (`creado_en`); `CHECK` del folio, de los largos, del responsable y de las fechas según el estado | K.3 a K.7 |
| `ticket_evento` | (`ticket_id`, `fecha`), (`autor_id`); `CHECK` del contenido, del cambio de estado y de los valores según el tipo; sin `UPDATE` para la aplicación | K.7 |
| Montos | `CHECK (monto >= 0)` o `> 0` según el caso | Integridad |

## Extensiones de PostgreSQL

`unaccent` y `pg_trgm`, creadas en la primera migración. Se usan en la búsqueda de documentos y en los filtros de texto de los listados.
