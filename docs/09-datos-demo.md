# Datos y ambiente DEMO

## Qué exigen las bases (numeral 5.2)

Las credenciales del ambiente DEMO deben:

- Permitir acceso, como mínimo, a las funcionalidades necesarias para comprobar los requisitos técnicos mínimos.
- Estar operativas desde la fecha de cierre de recepción de ofertas (21/12/2026).
- Mantenerse vigentes hasta la adjudicación del proceso.
- Permitir el acceso de la comisión sin requerir habilitaciones posteriores del oferente.
- Incorporar información ficticia o anonimizada suficiente para ejecutar las verificaciones.

Una indisponibilidad atribuible al oferente que impida verificar un requisito equivale a no acreditarlo.

**Consecuencia:** la DEMO es parte de la oferta. Sus datos deben permitir que un evaluador compruebe cada requisito por sí solo, sin tener que crear antes veinte registros.

## Principios de los datos

1. **Todo es ficticio.** Ningún nombre, RUN, RUT, número de tarjeta ni documento corresponde a una persona o empresa real.
2. **Se nota que es ficticio.** Los nombres de comercios y unidades llevan la palabra «Demo» o son claramente inventados.
3. **Hay un caso listo para cada requisito.** Cada estado, cada alerta y cada tipo de movimiento tiene al menos un registro.
4. **El volumen es realista.** Los listados y los reportes se ven poblados, con fechas repartidas en los últimos seis meses.
5. **La semilla es determinista.** Ejecutarla dos veces produce los mismos datos, con los mismos folios.
6. **Las fechas son relativas al día de la carga**, para que las alertas y los plazos sigan teniendo sentido aunque la DEMO se evalúe en enero.

## Estructura organizacional

| Nivel | Cantidad | Nombres |
|---|---|---|
| Dirección Nacional | 1 | Dirección Nacional |
| Direcciones Regionales | 16 | Una por cada región de Chile, con el nombre real de la región |
| Residencias Familiares | 40 | «Residencia Familiar Demo 01» a «40», repartidas entre las regiones |
| Programas de Familias de Acogida | 9 | «Programa FAE Demo 01» a «09» |
| Centros de responsabilidad | 66 | Uno por unidad |

Las cantidades son las de las bases. Los nombres y la distribución de residencias y programas son inventados: no representan a los establecimientos reales del Servicio.

## Flujos de aprobación

La semilla crea los dos flujos de `docs/05`, sección 4.1 (supuesto S-07), solo si todavía no hay flujos: «General», de dos niveles, y «Monto alto», de tres, desde $500.000 de total declarado. Las rendiciones de los casos preparados, con tarjetas de $50.000 y $100.000, siguen el flujo general.

## Cuentas de demostración

Una cuenta por perfil, más las cuentas especiales. Son las que se entregan a la comisión.

| Cuenta | Rol | Alcance | Para comprobar |
|---|---|---|---|
| `administrador` | Administrador de plataforma | Nacional | Usuarios, roles, unidades, catálogos, parámetros y flujos |
| `nacional` | Gestión nacional | Nacional | Registro y carga masiva de tarjetas, traspasos, reportes nacionales y cierre |
| `regional` | Encargado regional | Dirección Regional del Biobío | Asignación, entrega, saldos, reintegros y reemisión |
| `responsable` | Responsable de rendición | Una residencia del Biobío | Registro de gastos, respaldos, captura con el teléfono, OCR y envío |
| `revisor` | Revisor | Dirección Regional del Biobío | Revisión, observación, rechazo y devolución |
| `aprobador` | Aprobador | Dirección Regional del Biobío | Aprobación final, evidencia y firma |
| `auditor` | Auditor | Nacional | Bitácora, accesos, reportes y documentos |
| `soporte` | Soporte del proveedor | Nacional | Tickets, avisos de mantención y disponibilidad |
| `demo.mfa` | Auditor | Nacional | Ingreso con segundo factor (clave del autenticador publicada) |
| Usuario de Entra | Revisor | Dirección Regional del Biobío | Ingreso con Microsoft |

- El dominio de los correos y las contraseñas se definen en la tarea T14.1. Las contraseñas no se escriben en el repositorio: la semilla las lee de variables de entorno.
- Desde T1.1, `pnpm db:sembrar` crea la cuenta `administrador` con `SEMILLA_ADMINISTRADOR_CORREO` y `SEMILLA_ADMINISTRADOR_CLAVE`. Desde T1.4 crea además los ocho roles de sistema con la matriz de `docs/03-roles-y-permisos.md` y le asigna a esa cuenta «Administrador de plataforma» con alcance nacional. Desde T1.5 la cuenta tiene la Dirección Nacional como unidad principal y queda marcada como cuenta de demostración. Desde T1.7 copia además los catálogos con sus valores iniciales, las etiquetas y los colores de los estados, las transiciones de la tarjeta y los parámetros con sus valores iniciales (`docs/04-modelo-de-datos.md`, sección 10, y `docs/05-reglas-de-negocio.md`, sección 11), lo mismo que hace el servidor al iniciar. En el equipo usa los valores de `.env.example`; fuera de desarrollo no acepta la contraseña de ejemplo. En la DEMO la ejecuta cada despliegue, después de las migraciones. El correo y la contraseña del administrador los genera el servidor la primera vez y quedan solo allí (`docs/operacion/despliegue.md`, «Semilla»).
- El documento de credenciales que va en la oferta se arma en la tarea T16.4.
- Las cuentas de demostración llevan `esCuentaDemo = verdadero`: no se les puede cambiar la contraseña, el correo ni los roles, y no se pueden bloquear ni desactivar.
- Tampoco se bloquean por intentos fallidos (T14.2): sus contraseñas se publican con la oferta, así que el bloqueo no protege nada, y bastaría escribir mal la contraseña cinco veces para dejar una cuenta inutilizable durante 15 minutos para toda la comisión. Sus intentos fallidos cuentan igual para el límite por IP y quedan en el registro de accesos. El bloqueo automático (B.8) se comprueba con los usuarios ficticios comunes.
- Cada contraseña de una cuenta de demostración llega a la semilla en un par de variables `SEMILLA_<CUENTA>_CORREO` y `SEMILLA_<CUENTA>_CLAVE`, como las del administrador: el reinicio diario usa los mismos pares para comprobar que cada cuenta ingresa.

Además, la semilla crea unos 60 usuarios ficticios comunes, repartidos por regiones y roles. Sirven para que la comisión pruebe sin restricciones la edición, el bloqueo, el desbloqueo y la asignación de roles (B.1, B.8).

## Volumen de la semilla

| Dato | Cantidad aproximada |
|---|---|
| Proveedores de tarjetas | 4 |
| Órdenes de compra, convenios y proyectos | 12 |
| Imputaciones presupuestarias y cuentas contables | 6 y 6 |
| Tarjetas | 3.000 |
| Lotes de carga masiva | 8 |
| Asignaciones | 900 |
| Rendiciones | 1.800 |
| Gastos | 6.000 |
| Documentos | 6.500 |
| Reintegros y devoluciones | 300 |
| Reemisiones | 25 |
| Alertas activas | 150 |
| Tickets | 40 |
| Eventos de bitácora | Los que genere la propia semilla |

La semilla crea los datos llamando a los **servicios** de la aplicación, no insertando filas directamente. Así todo registro tiene sus movimientos, su bitácora, sus comprobantes y sus saldos coherentes.

Los documentos reutilizan un conjunto pequeño de archivos ficticios (ver más abajo) para no llenar el almacén.

## Distribución por estado

Debe existir al menos la cantidad indicada, dentro del alcance de las cuentas del Biobío.

| Estado de tarjeta | Mínimo en el Biobío |
|---|---|
| Disponible | 40 |
| Asignada, sin entrega | 5 |
| Asignada y entregada, sin gastos | 10 |
| Asignada, con rendición en borrador | 8 |
| Asignada, con rendición en revisión | 10 |
| Asignada, con rendición observada | 6 |
| Rendida, con saldo por recuperar | 8 |
| Reintegrada | 5 |
| Bloqueada | 3 |
| Vencida | 3 |
| Reemitida, con su tarjeta nueva | 2 |
| Anulada | 2 |
| Cerrada | 15 |

| Estado de rendición | Mínimo en el Biobío |
|---|---|
| Borrador | 8 |
| En revisión, nivel 1 | 6 |
| En revisión, nivel 2 | 4 |
| Observada | 6 |
| Aceptada | 30 |
| Aceptada con gastos rechazados | 5 |
| Rechazada | 3 |
| Aceptada con acta firmada | 3 |

Debe haber al menos dos alertas activas de cada uno de los seis tipos obligatorios.

## Casos preparados para el video y la comisión

Registros con identificador fijo, que el guion del video y el documento de credenciales citan por nombre.

| Caso | Registro | Estado inicial | Sirve para |
|---|---|---|---|
| C-01 | Archivo `carga-demo-50-tarjetas.xlsx` | Listo para subir, sin errores: tarjetas `GC-LOTE-0001` a `0050` para la Dirección Regional del Biobío | Carga masiva correcta (C.2) |
| C-02 | Archivo `carga-demo-con-errores.csv` | Ocho filas separadas por punto y coma: tres sin errores y cinco con un error distinto cada una | Vista previa de errores (C.2) |
| C-03 | Tarjetas `GC-DEMO-0001` a `0010` | Disponibles en el Biobío | Asignación y entrega (D.1 a D.5) |
| C-04 | Tarjeta `GC-DEMO-0100` | Entregada al usuario `responsable`, sin gastos | Rendición desde cero (E.1 a E.8) |
| C-05 | Tarjeta `GC-DEMO-0101` | Con saldo disponible de $5.000 | Validación de saldo: un gasto mayor se rechaza (E.8) |
| C-06 | Rendición sobre `GC-DEMO-0110` | En revisión, nivel 1 | Observar, rechazar un gasto y devolver (G.2 a G.6) |
| C-07 | Rendición sobre `GC-DEMO-0111` | Observada | Corregir y reenviar (G.6, I.4) |
| C-08 | Rendición sobre `GC-DEMO-0112` | En revisión, nivel 2 | Aprobación final, acta y firma (G.5, G.7, O.3) |
| C-09 | Tarjeta `GC-DEMO-0120` | Rendida, con saldo por reintegrar y un gasto rechazado | Reintegro, devolución y cierre (F.3, F.4, A.2) |
| C-10 | Tarjeta `GC-DEMO-0130` | Bloqueada por extravío | Reemisión (F.5) |
| C-11 | Tarjeta `GC-DEMO-0140` | Cerrada, con ciclo completo | Trazabilidad e historial completos (A.2, C.9, D.6) |
| C-12 | Boletas `boleta-demo-01.jpg` a `05` | Descargables en `/ayuda` | OCR y búsqueda (O.8, O.16) |
| C-13 | Boleta `boleta-demo-duplicada.jpg` | Ya usada en otra rendición | Aviso de duplicado (O.15) |
| C-14 | Usuario `usuario.prueba01` | Activo | Bloqueo, desbloqueo y cambio de rol (B.1, B.8) |
| C-15 | Ticket `TKT-DEMO-0001` | En atención, nivel alto | Seguimiento y vencimientos (K.5 a K.11) |

Las pruebas de extremo a extremo usan estos mismos casos. Si un caso deja de servir, la prueba falla antes de que lo note la comisión.

### Archivos de carga masiva (C-01 y C-02)

Están en `tests/datos/cargas/` (T2.3). Usan estos valores, que la semilla debe crear con los mismos datos (T14.1):

| Dato | Valor |
|---|---|
| Proveedor | «Emisora de Tarjetas Demo SpA», RUT 76.543.210-3 |
| Origen de la adquisición | Orden de compra `OC-DEMO-2026-01`, de ese proveedor |
| Imputación presupuestaria | Código `24-01-008` |
| Cuenta contable | Código `5310201` |
| Unidad que custodia | `R08`, Dirección Regional del Biobío |

- C-01: 40 tarjetas de $50.000 y 10 de $100.000, adquiridas el 02-11-2026 y con vencimiento el 31-12-2028.
- C-02: sus cinco errores son un identificador repetido dentro del archivo, un identificador ya registrado (`GC-DEMO-0001`, del caso C-03), un RUT sin proveedor (77.777.777-7), un monto con decimales y un vencimiento anterior a la adquisición.
- La comisión los descarga desde `/ayuda` (T10.5), como las boletas del caso C-12.

## Documentos ficticios

En `tests/datos/boletas/` y cargados por la semilla:

- 20 boletas y facturas generadas por un script, con comercios inventados («Supermercado Demo», «Farmacia Ejemplo», «Tienda de Vestuario Demo»), montos, fechas y números distintos.
- Variedad de formatos: boleta electrónica, factura, comprobante de pago con tarjeta, foto inclinada y PDF.
- Cada una lleva la leyenda «DOCUMENTO FICTICIO – SIN VALOR TRIBUTARIO».
- Un archivo de respuestas esperadas (monto, fecha, número y RUT de cada documento) para la prueba del OCR.

Los RUT de los comercios ficticios tienen dígito verificador válido, para que la validación funcione, pero se eligen de forma que sea evidente que son inventados.

## Reinicio diario

| Tema | Regla |
|---|---|
| Cuándo | Todos los días a las 03:00, hora de Chile, solo en la DEMO (`ENTORNO=demo`). Lo dispara un temporizador del servidor; si a esa hora el servidor estaba apagado, no corre al encenderlo, para no reiniciar en medio de una evaluación |
| Qué hace | Arma una base nueva con las migraciones y la semilla mientras la DEMO sigue atendiendo, comprueba que cada cuenta de demostración puede ingresar y la cambia por la del día: detiene la aplicación, copia lo que se conserva, cambia los nombres de las bases y la vuelve a levantar. Después borra los archivos subidos que la base nueva no usa |
| Qué se conserva | La medición de disponibilidad (`chequeo_monitor`) y los informes mensuales de disponibilidad: son la operación real de la DEMO (K.14, K.15), no datos de demostración. Todo lo demás vuelve a la semilla: usuarios, roles y sus permisos, parámetros, catálogos, tarjetas, tickets, avisos de mantención, alertas, la bitácora y el registro de accesos del día |
| Cuánto demora | Armar la base nueva toma lo que tarde la semilla, sin cortar el servicio. El cambio deja la plataforma sin atender menos de un minuto, y durante ese lapso nginx muestra la página de mantención |
| Fechas | La semilla calcula las fechas respecto del día en que corre (principio 6). Como se vuelve a correr cada noche en una base nueva, los plazos, los vencimientos y las alertas quedan al día sin recalcular nada |
| Si falla | Si algo falla antes del cambio, la DEMO sigue con la base del día y el reinicio termina con error. Si la base nueva no queda sana, vuelve sola a la del día, y la nueva queda como `giftcard_fallida_aaaammdd_hhmm` durante 7 días para revisarla |
| Evidencia | La base nueva registra el evento «Reiniciar la DEMO» en la bitácora, a nombre de la plataforma. El servidor anota cada reinicio, con su resultado y su duración, en `/srv/giftcard/reinicios.log` y en el diario de systemd |
| La base del día | Se conserva como `giftcard_anterior_aaaammdd_hhmm` hasta el reinicio siguiente, sin los archivos que solo ella usaba. Además, el respaldo cifrado de las 02:00 (`docs/operacion/respaldo.md`) la guarda con su retención: la bitácora y los accesos de cada día salen de la base en uso, pero no se pierden |
| Aviso | La pantalla de ingreso de la DEMO indica: «Los datos de demostración se restablecen cada día a las 03:00» |

El procedimiento, la ejecución a mano y qué hacer si falla están en `docs/operacion/reinicio-diario.md`.

Así, lo que un evaluador haga un día (aprobar la rendición del caso C-08, por ejemplo) no impide que otro evaluador repita la prueba al día siguiente.

## Señales visibles de que es una DEMO

- Franja permanente: «Ambiente de demostración con datos ficticios», en la plataforma, en las pantallas de acceso y en la de mantención.
- `noindex` para buscadores: en cada página (`<meta name="robots">` y la cabecera `X-Robots-Tag`) y en `robots.txt`, que no permite nada.
- En `/ingresar`, texto breve con la hora del reinicio diario y el contacto de soporte.
- Aviso junto a la firma: «Ambiente de pruebas de FirmaGob: firma sin validez legal».

## Datos de volumen (J.1 a J.5)

Se generan con `pnpm db:volumen` en una base **separada** de la DEMO. No se cargan en la DEMO pública.

| Dato | Cantidad (volumen de las bases más 30%) |
|---|---|
| Usuarios | 650 |
| Tarjetas | 32.500 |
| Rendiciones | 39.000 |
| Gastos | 120.000 |
| Documentos (filas) | 130.000 |

Con esos datos se miden las metas de rendimiento de `docs/07-arquitectura-y-stack.md`. Los resultados se guardan en `docs/operacion/prueba-de-volumen.md` y se citan en la propuesta técnica.

## Disponibilidad de la DEMO

| Medida | Detalle |
|---|---|
| Monitor externo | Consulta `/api/salud` cada minuto desde otro servidor |
| Prueba funcional diaria | Una prueba automática ingresa con cada cuenta de demostración después del reinicio y confirma que entra |
| Aviso | Mensaje inmediato al teléfono ante una caída o una prueba fallida |
| Respaldo | Copia diaria cifrada de la base a las 02:00, antes del reinicio (`docs/operacion/respaldo.md`). La semilla no necesita copia: el reinicio la arma cada noche con el código desplegado |
| Congelamiento | Desde el 21/12 no se despliegan cambios, salvo correcciones críticas probadas antes en otro ambiente |
| Plan ante caída | Procedimiento escrito para levantar la DEMO en otro servidor en menos de una hora (`docs/operacion/recuperacion.md`) |
| Renovaciones | Revisar que el dominio, el servidor y las cuentas externas no venzan antes de marzo de 2027. La adjudicación está prevista para enero y puede atrasarse |
