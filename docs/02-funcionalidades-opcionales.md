# Funcionalidades adicionales deseables (Anexo 2)

Fuente: bases técnicas, numeral 4, y criterio de evaluación a.1. El nombre de cada funcionalidad está copiado de las bases sin cambios.

Estas funcionalidades no son obligatorias. Cada una suma el puntaje indicado y el total (100 puntos) pesa 10% de la nota final. Se acreditan con el Anexo 2, el video y las credenciales DEMO.

## Decisión de alcance (30/11/2026)

**Se ofrecen 15 de las 16 funcionalidades: 93 de 100 puntos.** No se ofrece la aplicación móvil Android/iOS.

| ID | Funcionalidad (texto de las bases) | Puntos | Se ofrece | Cuándo se construye |
|---|---|---|---|---|
| O.1 | Integración con Microsoft Entra ID (Azure AD) o sistema corporativo equivalente | 10 | Sí | Fase 13 |
| O.2 | Autenticación Multifactor (MFA) | 8 | Sí | Fase 13 |
| O.3 | Firma electrónica avanzada. El Servicio actualmente cuenta con FirmaGob. | 8 | Sí | Fase 13 |
| O.4 | Generación automática de actas o comprobantes en PDF | 4 | Sí | Integrada (fases 3, 5 y 6) |
| O.5 | Captura de documentos mediante dispositivo móvil | 4 | Sí | Integrada (fase 4) |
| O.6 | Aplicación móvil Android/iOS | 7 | **No** | Fuera de alcance |
| O.7 | Plataforma responsive para dispositivos móviles | 3 | Sí | Integrada (desde la fase 0) |
| O.8 | OCR para lectura automática de boletas y comprobantes | 8 | Sí | Fase 11 |
| O.9 | Dashboard ejecutivo configurable | 8 | Sí | Fase 12 |
| O.10 | Indicadores de gestión en tiempo real | 6 | Sí | Fase 12 |
| O.11 | Gráficos de uso y ejecución | 4 | Sí | Fase 12 |
| O.12 | Reportes paramétricos | 6 | Sí | Fase 12 |
| O.13 | Reportes personalizados | 6 | Sí | Fase 12 |
| O.14 | Alertas automáticas por correo electrónico | 4 | Sí | Integrada (fase 7) |
| O.15 | Gestión documental avanzada | 7 | Sí | Fase 11 |
| O.16 | Búsqueda avanzada de documentos | 7 | Sí | Fase 11 |
| | **Total ofrecido** | **93** | | |

## Reglas

1. **Un opcional nunca le quita tiempo a un obligatorio.** Las funcionalidades marcadas «Integrada» se construyen junto con el módulo obligatorio del que forman parte, porque agregarlas después cuesta más. Las demás empiezan después del Hito 1 (todos los obligatorios funcionando en la demo).
2. **En el Anexo 2 se marca solo lo que funciona en la DEMO el día del cierre.** Una funcionalidad a medias no se declara.
3. **Cada opcional debe poder comprobarla un evaluador solo**, con las credenciales compartidas y sin ayuda. La columna «Cómo la comprueba la comisión» de cada ficha es parte del criterio de aceptación.
4. **Si el calendario se atrasa**, se recorta en este orden: O.3, O.13, O.15. La decisión se toma en el punto de control del 17/12 (ver `docs/10-plan-de-trabajo.md`).
5. Las bases no definen el detalle de varias de estas funcionalidades. Lo que sigue es nuestra interpretación, pensada para que no quede duda de que la funcionalidad existe. Las dudas abiertas están en `docs/13-pendientes-foro.md`.

---

## O.1 Integración con Microsoft Entra ID (Azure AD) o sistema corporativo equivalente (10 puntos)

**Qué se construye.** Inicio de sesión único con el directorio corporativo, usando OpenID Connect. El administrador registra el proveedor desde `/administracion/autenticacion` (emisor del directorio, identificador de la aplicación, secreto y dominio de correo). En `/ingresar` aparece el botón «Ingresar con Microsoft». El mismo mecanismo acepta cualquier proveedor OpenID Connect o SAML 2.0, que es lo que cubre la frase «sistema corporativo equivalente».

**Reglas.**

- El usuario debe existir antes en la plataforma, con el mismo correo institucional. No hay alta automática: una cuenta de Entra sin usuario en la plataforma se rechaza con un mensaje claro.
- Los roles y el alcance se siguen administrando en la plataforma. Entra ID solo autentica.
- El ingreso queda en el registro de accesos con método «SSO».
- Solo el administrador puede registrar o cambiar proveedores.
- El emisor se fija a un directorio específico (un solo tenant). No se aceptan cuentas personales de Microsoft.

**Biblioteca.** `@better-auth/sso` 1.7.29. Antes de programar, leer la documentación oficial del plugin (`better-auth.com/docs/plugins/sso`). Puntos ya confirmados en esa documentación:

- El proveedor se registra con `providerId`, `issuer`, `domain` y `oidcConfig` (`clientId`, `clientSecret`).
- El origen del proveedor de identidad debe estar en `trustedOrigins`; si falta, el registro falla.
- El registro devuelve la URL de redirección que hay que copiar en la aplicación registrada en Entra.
- Por defecto cualquier usuario autenticado puede registrar proveedores: hay que limitarlo con `providersLimit` para que solo pueda el administrador.
- `disableImplicitSignUp` evita el alta automática.
- Entra no entrega el dato `email` por defecto en cuentas administradas: hay que configurar la aplicación en Entra para que lo emita, o vincular por `preferred_username`. Resolverlo al implementar.

**Ambiente DEMO.**

- Directorio de prueba propio en Microsoft Entra (gratuito), con una aplicación registrada y un usuario de prueba vinculado a un usuario de la plataforma.
- Los directorios nuevos obligan a todos los usuarios a registrar un segundo factor en su primer ingreso. Hay que decidir entre desactivar esa configuración en el directorio de prueba (no contiene datos reales) o publicar la clave del autenticador junto con las credenciales. **Probarlo el primer día** (tarea T0.7).
- Como las ofertas técnicas son públicas, un tercero podría cambiar la contraseña del usuario de prueba de Entra. La tarea nocturna de reinicio de la demo debe restablecerla, o como mínimo verificar cada día que el ingreso funciona y avisar si falla.

**Criterio de aceptación.**

1. El administrador registra el proveedor desde la pantalla y ve la URL de redirección.
2. Un usuario existente ingresa con Microsoft y queda con sus roles y su alcance.
3. Una cuenta de Entra sin usuario en la plataforma es rechazada y el intento queda registrado.
4. El ingreso aparece en `/auditoria/accesos` con método «SSO».
5. El flujo completo funciona en una ventana privada, desde otra red y sin pedir un segundo factor que la comisión no tenga.

**Cómo la comprueba la comisión.** Con el usuario de prueba de Entra incluido en el documento de credenciales: pulsa «Ingresar con Microsoft», escribe la cuenta y entra.

---

## O.2 Autenticación Multifactor (MFA) (8 puntos)

**Qué se construye.** Segundo factor con código temporal (TOTP) de una aplicación autenticadora, más códigos de respaldo de un solo uso.

- Cada usuario lo activa en `/mi-cuenta/seguridad`: escanea un código QR, confirma con un código y descarga sus códigos de respaldo.
- El administrador puede hacerlo obligatorio por rol (parámetro `seguridad.mfa_obligatorio_roles`) y puede restablecer el segundo factor de un usuario.
- Tras la contraseña, el ingreso pasa a `/verificar` y pide el código.
- Cada verificación correcta o fallida queda en el registro de accesos.

**Biblioteca.** Plugin `twoFactor` de Better Auth 1.7.29.

**Ambiente DEMO.** Las cuentas de demostración no llevan segundo factor, para que la comisión pueda entrar sin trabas. Existe una cuenta adicional, `demo.mfa`, con el segundo factor activo: su clave del autenticador (texto y QR) se publica en el documento de credenciales para que el evaluador la agregue a su aplicación. El video muestra la activación desde cero.

**Criterio de aceptación.**

1. Un usuario activa el segundo factor y, en el ingreso siguiente, no entra sin el código.
2. Un código incorrecto se rechaza y queda registrado; hay límite de intentos.
3. Un código de respaldo sirve una sola vez.
4. Con el rol marcado como obligatorio, el usuario no puede usar la plataforma hasta activar el segundo factor.
5. El administrador restablece el segundo factor de un usuario y el hecho queda en la bitácora.

**Cómo la comprueba la comisión.** Entra con `demo.mfa` usando la clave publicada, o crea un usuario nuevo con la cuenta de administrador y le activa el segundo factor.

---

## O.3 Firma electrónica avanzada. El Servicio actualmente cuenta con FirmaGob. (8 puntos)

**Qué se construye.** Firma del acta de aprobación de una rendición con FirmaGob, la plataforma de firma del Estado. La integración es real: el servidor envía el PDF a la API de FirmaGob y recibe el PDF firmado.

**Flujo.**

1. El aprobador del último nivel aprueba la rendición. La aprobación queda registrada (requisito obligatorio G.5) y se genera el acta en PDF.
2. Pulsa «Firmar con FirmaGob». Si la firma es atendida, ingresa el código de su aplicación de firma.
3. El servidor envía el acta a FirmaGob, recibe el PDF firmado y lo guarda como una nueva versión del documento, con su huella SHA-256.
4. La rendición muestra «Firmada con FirmaGob», con firmante, fecha y botón de descarga.

**Reglas.**

- La aprobación y la firma son pasos separados. Si FirmaGob no responde, la rendición sigue aprobada y la firma queda pendiente, con opción de reintentar.
- Nunca se guardan el secreto de la aplicación ni los códigos de un solo uso. El secreto vive solo en variables de entorno.
- El adaptador admite firma atendida (con código) y desatendida (sin código), según configuración.
- Cada solicitud de firma queda en la bitácora.
- La pantalla dice con claridad qué ambiente de FirmaGob está en uso.

**Lo que se sabe de la API (verificar antes de programar).**

- Manual oficial: *Manual de integración. Protocolo de conexión a repositorio de firmas*, en `wikiguias.digital.gob.cl/Manuales/integracion-api-firma`. El manual publica datos genéricos para firmar en el ambiente de pruebas. La página solo se ve bien en un navegador: guardar su contenido en `docs/referencias/firmagob-manual.md` antes de empezar la tarea.
- Ejemplos oficiales de Gobierno Digital: repositorios `digital-gob-cl/firma-pdf-ejemplo` y `digital-gob-cl/firma-xml-ejemplo` en GitHub. Sus archivos LEEME indican las variables del ambiente de pruebas (clave de aplicación, secreto, entidad y RUN de prueba).
- La petición lleva una clave de aplicación, un token JWT firmado con HS256 (entidad, RUN sin dígito verificador, propósito y expiración en hora de Chile) y la lista de archivos en base64.
- Hay dos propósitos: «Propósito General» (atendida, con código) y «Desatendido».
- Las firmas del ambiente de pruebas no tienen validez legal.
- En producción, las firmas son las de los funcionarios del Servicio, de modo que las credenciales reales las entrega el Servicio después de adjudicar.

**Ambiente DEMO.** Conectado al ambiente de pruebas oficial, en modo desatendido. La pantalla muestra el aviso «Ambiente de pruebas de FirmaGob: firma sin validez legal». La semilla incluye rendiciones con su acta ya firmada, para que haya evidencia aunque el ambiente de pruebas no responda el día de la evaluación.

**Criterio de aceptación.**

1. Prueba de humo: desde el servidor de la demo se firma un PDF de ejemplo y el archivo recibido contiene una firma digital embebida.
2. Desde la pantalla de una rendición aprobada se firma el acta y queda guardada como versión firmada.
3. Si FirmaGob falla, el usuario ve un mensaje claro, la rendición sigue aprobada y puede reintentar.
4. El secreto no aparece en la base de datos, en la bitácora ni en los registros del servidor.

**Cómo la comprueba la comisión.** Con el perfil aprobador: abre una rendición aprobada, pulsa «Firmar con FirmaGob» y descarga el acta firmada. También puede descargar las actas ya firmadas de la semilla.

**Riesgo.** Depende de un servicio externo. Si la prueba de humo de la tarea T0.7 falla, esta funcionalidad se descarta y no se declara.

---

## O.4 Generación automática de actas o comprobantes en PDF (4 puntos)

**Qué se construye.** El sistema genera el documento en el momento del hecho, sin que nadie lo pida, lo guarda en el repositorio y lo deja vinculado a su registro.

| Documento | Se genera cuando |
|---|---|
| Comprobante de asignación (obligatorio D.5) | Se crea una asignación |
| Acta de entrega | Se registra la entrega |
| Comprobante de traspaso de custodia | Se traspasan tarjetas entre unidades |
| Comprobante de rendición enviada | Se envía una rendición |
| Acta de aprobación (obligatorio G.7) | Se aprueba el último nivel |
| Comprobante de reintegro o de devolución de fondos | Se registra el movimiento |
| Acta de reemisión | Se reemite una tarjeta |
| Acta de cierre | Se cierra una tarjeta |

Todos llevan folio, fecha y hora, usuario emisor, datos del registro, huella del contenido y un código de verificación (texto y QR) que permite comprobar en la plataforma que el documento es auténtico.

**Biblioteca.** `pdfmake` 0.3.15 en el servidor, que dibuja también el QR del documento (decisión de T3.4: el QR queda como dibujo vectorial dentro del PDF, sin otra biblioteca). `qrcode` 1.5.4 queda para los QR en pantalla (O.2, O.5).

**Avance.** T3.4 construye el motor, el comprobante de asignación, el acta de entrega, el comprobante de traspaso de custodia y la verificación del código (`docs/05-reglas-de-negocio.md`, sección 7). T4.4 suma el comprobante de rendición enviada. Los demás documentos llegan con su módulo, y el repositorio `/documentos`, con T8.1.

**Criterio de aceptación.**

1. Cada hecho de la tabla produce su PDF sin intervención del usuario.
2. El PDF queda en `/documentos`, vinculado a su tarjeta, asignación o rendición.
3. El código de verificación abre el registro correcto y confirma que la huella coincide.
4. Un documento emitido no se sobrescribe: si los datos cambian, se emite una nueva versión.

**Cómo la comprueba la comisión.** Crea una asignación y encuentra el comprobante ya generado en la pantalla de la asignación.

---

## O.5 Captura de documentos mediante dispositivo móvil (4 puntos)

**Qué se construye.** En el formulario de gasto, desde el navegador del teléfono, el botón «Tomar foto» abre la cámara trasera. La persona fotografía la boleta, la revisa, puede girarla o repetirla, y la adjunta. Admite varias fotos por gasto.

Desde un computador, el formulario ofrece «Continuar en el teléfono»: muestra un código QR que abre ese mismo gasto en el teléfono para tomar la foto ahí.

Desde T4.3, la captura está en la página de cada gasto (`/rendiciones/[id]/gastos/[gastoId]`), que se abre al guardar un gasto nuevo y desde «Respaldos» en la lista de gastos, porque el respaldo se vincula a un gasto ya registrado. El código QR lleva la dirección de esa página. La rendición admite además respaldos generales, en su pestaña «Documentos», con los mismos botones.

**Reglas.** La imagen se valida por contenido, se recomprime y se le quitan los metadatos (incluida la ubicación) antes de guardarla. No requiere instalar nada.

**Criterio de aceptación.**

1. En Chrome para Android y en Safari para iOS, la foto tomada queda adjunta al gasto.
2. La imagen guardada no conserva metadatos de ubicación.
3. El código QR abre el gasto correcto después de iniciar sesión en el teléfono.

**Cómo la comprueba la comisión.** Entra a la DEMO desde su teléfono con el perfil que rinde, abre una rendición en borrador y adjunta una foto.

---

## O.6 Aplicación móvil Android/iOS (7 puntos) — no se ofrece

Decisión del 30/11/2026. Publicar o distribuir una aplicación en ambas plataformas dentro del plazo agrega costo y un riesgo que no compensa 0,7 puntos de la nota final.

No se marca en el Anexo 2 y no se construye nada para ella. Si la respuesta del foro acepta una aplicación web instalable (PWA) como aplicación móvil, la decisión se revisa (ver `docs/13-pendientes-foro.md`, supuesto S-12).

---

## O.7 Plataforma responsive para dispositivos móviles (3 puntos)

**Qué se construye.** Todas las pantallas se usan bien desde 360 píxeles de ancho.

- El menú lateral se pliega en un panel deslizable.
- Las tablas pasan a tarjetas, o a desplazamiento horizontal con la primera columna fija.
- Los formularios quedan en una columna, con controles de al menos 44 píxeles de alto.
- Los gráficos y los paneles se reordenan en una columna.

**Criterio de aceptación.**

1. Las pruebas de extremo a extremo de los 13 flujos del video pasan también en los perfiles móviles de Playwright (un Android y un iPhone).
2. Ninguna pantalla requiere desplazamiento horizontal de la página completa.

**Cómo la comprueba la comisión.** Abre la DEMO en un teléfono o reduce el ancho de la ventana del navegador.

---

## O.8 OCR para lectura automática de boletas y comprobantes (8 puntos)

**Qué se construye.** Al adjuntar o fotografiar una boleta, factura o comprobante, el sistema lee el documento y propone los datos del gasto: monto total, fecha, número de documento, RUT y nombre del emisor, y tipo de documento. La persona confirma o corrige. Nada se guarda sin su confirmación.

**Reglas.**

- La lectura corre en segundo plano y no bloquea el ingreso manual. Si falla, el formulario funciona igual.
- Los campos propuestos se distinguen a la vista y muestran el nivel de confianza.
- Si el monto declarado difiere del leído, el revisor ve una advertencia en la pantalla de revisión.
- El texto completo leído se guarda con el documento y alimenta la búsqueda avanzada (O.16).
- El RUT se valida con su dígito verificador.

**Motor.** Google Cloud Vision (`@google-cloud/vision` 6.2.0), con Tesseract (`tesseract.js` 7.0.0) como alternativa local. Se elige con la variable `OCR_PROVEEDOR`. Vision no procesa en Chile; por eso existe la alternativa (ver supuesto S-13).

**Criterio de aceptación.**

1. Con el conjunto de 20 documentos ficticios de `tests/datos/boletas/`, el monto, la fecha y el número se extraen bien en al menos 18.
2. La propuesta aparece en el formulario en menos de 15 segundos.
3. El texto leído queda guardado y se puede buscar.
4. Con el motor apagado o fallando, el gasto se registra a mano sin errores.

**Cómo la comprueba la comisión.** Adjunta una de las boletas de ejemplo que se descargan desde la propia DEMO (`/ayuda`) y ve el formulario completarse.

---

## O.9 Dashboard ejecutivo configurable (8 puntos)

**Qué se construye.** La pantalla `/inicio` es un panel de componentes. Con «Personalizar panel», cada usuario:

- Agrega o quita componentes desde un catálogo.
- Los reordena y les cambia el ancho.
- Ajusta cada uno (período, región, unidad).
- Guarda su configuración o vuelve al panel por defecto.

El administrador define el panel por defecto de cada rol.

**Catálogo mínimo (12 componentes).** Tarjetas por estado; monto asignado, rendido y saldo; rendiciones pendientes de revisión; alertas activas; rendiciones dentro de plazo; tiempo promedio de revisión; ejecución por región; evolución mensual; estados de rendición; gastos por categoría; unidades con mayor saldo por recuperar; mis pendientes.

**Reglas.** Todos los datos respetan el alcance del usuario. No se agregan bibliotecas para arrastrar y soltar: el orden se cambia con botones accesibles por teclado.

**Criterio de aceptación.**

1. Un usuario cambia su panel, cierra sesión, vuelve a entrar y lo encuentra igual.
2. Dos usuarios tienen paneles distintos.
3. «Restablecer» devuelve el panel por defecto del rol.
4. Un encargado regional solo ve cifras de su región.

**Cómo la comprueba la comisión.** Pulsa «Personalizar panel», agrega un componente, lo mueve y guarda.

---

## O.10 Indicadores de gestión en tiempo real (6 puntos)

**Qué se construye.** Los indicadores se calculan sobre los datos vivos de la plataforma, no sobre un proceso nocturno, y se actualizan solos cada 30 segundos (parámetro `panel.refresco_segundos`). Cada indicador muestra «Actualizado hace N segundos».

**Indicadores mínimos (10).** Tarjetas disponibles; tarjetas asignadas; tarjetas pendientes de rendición; monto asignado; monto rendido; saldo por recuperar; rendiciones en revisión; rendiciones observadas sin subsanar; porcentaje de rendiciones dentro de plazo; tiempo promedio de revisión.

**Criterio de aceptación.**

1. Con dos ventanas abiertas, al aprobar una rendición en una, el indicador cambia en la otra en 30 segundos o menos, sin recargar la página.
2. Cada indicador lleva a su listado filtrado al hacer clic.
3. Las consultas de indicadores responden en menos de un segundo con los datos de volumen.

**Cómo la comprueba la comisión.** Abre el panel con un perfil, registra una operación con otro y ve cambiar la cifra.

---

## O.11 Gráficos de uso y ejecución (4 puntos)

**Qué se construye.**

- **Gráficos de uso:** ingresos por día, usuarios activos, rendiciones enviadas por día, documentos cargados y tiempo de revisión.
- **Gráficos de ejecución:** monto adquirido, asignado, rendido y saldo por región, por unidad y por mes; ejecución por imputación presupuestaria; gasto por categoría.

Cada gráfico tiene filtros de período y unidad, la opción «Ver datos» con la tabla equivalente y la exportación de esos datos a Excel.

**Biblioteca.** `recharts` 3.11.3.

**Criterio de aceptación.**

1. Existen al menos cuatro gráficos de uso y cuatro de ejecución.
2. Las cifras del gráfico coinciden con las del reporte equivalente.
3. Cada gráfico se entiende sin depender solo del color.

**Cómo la comprueba la comisión.** Entra a `/inicio` o a la sección «Gráficos» y cambia el período.

---

## O.12 Reportes paramétricos (6 puntos)

**Interpretación.** Son reportes predefinidos cuyo resultado cambia según los parámetros que elige el usuario.

**Qué se construye.** Cada uno de los 11 reportes obligatorios tiene un panel de parámetros: período, región, unidad, proveedor, estado, imputación presupuestaria, cuenta contable, centro de responsabilidad, responsable, categoría de gasto, agrupación y nivel de detalle (resumen o detalle). El usuario puede guardar una combinación de parámetros con nombre y volver a usarla.

**Criterio de aceptación.**

1. Cambiar un parámetro cambia el resultado y los totales.
2. El archivo exportado indica en su encabezado los parámetros usados.
3. Una combinación guardada se recupera en otra sesión.

**Cómo la comprueba la comisión.** Abre un reporte, cambia la agrupación de «por región» a «por proveedor» y exporta.

---

## O.13 Reportes personalizados (6 puntos)

**Interpretación.** El usuario define un reporte que no existía: qué datos, qué columnas, qué filtros y cómo se agrupan. Lo guarda y lo reutiliza.

**Qué se construye.** Un constructor en `/reportes/personalizados`:

1. Elegir el conjunto de datos: tarjetas, asignaciones, rendiciones, gastos, movimientos de saldo, documentos, alertas o tickets.
2. Elegir columnas.
3. Agregar filtros (campo, operador, valor).
4. Agrupar y totalizar (contar, sumar, promedio, mínimo, máximo).
5. Ordenar, ver la vista previa y guardar con nombre.
6. Compartir con uno o más roles, duplicar, editar, eliminar y exportar a Excel y PDF.

**Reglas de seguridad.** Los campos y operadores salen de una lista cerrada definida en el código. La consulta se arma con Prisma, nunca con texto del usuario. Se aplica siempre el alcance del usuario, un límite de filas y un tiempo máximo.

**Criterio de aceptación.**

1. Un usuario crea un reporte nuevo, lo guarda y lo encuentra en su lista.
2. Otro usuario, de un rol con el que se compartió, lo ve y lo ejecuta con su propio alcance.
3. Ningún valor ingresado por el usuario llega a la base de datos como texto de consulta.

**Cómo la comprueba la comisión.** Crea un reporte de gastos por categoría y residencia, lo guarda y lo exporta.

---

## O.14 Alertas automáticas por correo electrónico (4 puntos)

**Qué se construye.** El motor de alertas obligatorio (fase 7) envía además cada alerta por correo.

- Cada usuario elige en `/mi-cuenta/notificaciones` si recibe cada alerta al momento o un resumen diario.
- El correo indica el tipo de alerta, el registro afectado, el plazo y un enlace directo. No incluye datos de niños, niñas o adolescentes.
- `/administracion/correos` muestra la bandeja de salida: destinatario, asunto, estado y fecha.

**Servicio.** Resend (`resend` 6.41.0), con plantillas HTML propias.

**Ambiente DEMO.** El envío está limitado a los dominios de la lista `DEMO_DOMINIOS_CORREO_PERMITIDOS` (el del Servicio, `servicioproteccion.gob.cl`, y el nuestro), con tope diario. Así un tercero con las credenciales públicas no puede usar la demo para enviar correo a cualquiera.

**Criterio de aceptación.**

1. Una alerta nueva produce un correo en menos de un minuto.
2. El correo queda en la bandeja de salida con su estado.
3. Un usuario que desactiva el correo deja de recibirlo y sigue viendo la alerta en la plataforma.
4. En la DEMO, un destinatario fuera de la lista permitida no recibe nada y el intento queda registrado.

**Cómo la comprueba la comisión.** Ve la bandeja de salida con el perfil administrador. Con «Enviar alerta de prueba a mi correo» recibe una alerta real en su casilla institucional.

**Avance.** T7.3 construye la bandeja de salida, el adaptador de Resend, las plantillas, las preferencias en «Mi cuenta», el resumen diario de las 08:00, la alerta de prueba y los límites de la DEMO (`docs/05-reglas-de-negocio.md`, sección 6). Cada correo se envía apenas se confirma la alerta, y la tarea `correo.enviar` reintenta los que quedaron en cola. El envío real espera la clave de Resend y el dominio verificado (T0.7): sin ellos, la DEMO deja cada correo con «Error» en la bandeja.

---

## O.15 Gestión documental avanzada (7 puntos)

**Interpretación.** Va más allá de guardar y consultar archivos (requisitos I.5 a I.8).

**Qué se construye.**

- **Tipos documentales** administrables, cada uno con sus metadatos (número, fecha, emisor, RUT, monto).
- **Versiones:** subir una nueva versión conserva las anteriores y deja registro de quién y cuándo.
- **Expediente digital** por rendición y por tarjeta: todos sus respaldos, comprobantes y actas en una sola vista, con descarga completa en un archivo ZIP que incluye un índice.
- **Vista previa** en línea de imágenes y PDF.
- **Integridad:** huella SHA-256 por archivo y botón «Verificar integridad», que la recalcula.
- **Detección de duplicados:** aviso cuando el mismo archivo, o la misma combinación de RUT, número y monto, ya se usó en otra rendición.
- **Etiquetas** libres y estados (vigente, reemplazado, anulado con motivo). No hay borrado físico.
- **Registro de consultas y descargas** por documento.

**Biblioteca.** `fflate` 0.8.3 para el archivo ZIP (sin dependencias; versión verificada el 30/11/2026).

**Criterio de aceptación.**

1. Subir una segunda versión deja visibles ambas, con sus autores y fechas.
2. El expediente de una rendición se descarga en un ZIP con índice.
3. Subir dos veces la misma boleta en rendiciones distintas muestra la advertencia de duplicado al que rinde y al revisor.
4. «Verificar integridad» confirma la huella de un documento intacto.

**Cómo la comprueba la comisión.** Abre el expediente de una rendición de la semilla, revisa las versiones de un documento y descarga el ZIP.

---

## O.16 Búsqueda avanzada de documentos (7 puntos)

**Qué se construye.** En `/documentos/busqueda`:

- **Búsqueda por contenido:** busca dentro del texto leído por el OCR y en los metadatos, sin distinguir mayúsculas ni tildes. Admite frase exacta entre comillas y exclusión con signo menos.
- **Filtros combinables:** tipo documental, fecha de carga, fecha del documento, rango de montos, RUT o nombre del emisor, número de documento, región, unidad, tarjeta, rendición, estado de la rendición, usuario que cargó y etiquetas.
- **Resultados:** fragmento con el término resaltado, orden por relevancia o fecha, y paginación.
- **Búsquedas guardadas** y exportación de resultados a Excel.

**Tecnología.** Búsqueda de texto completo de PostgreSQL en español, con las extensiones `unaccent` y `pg_trgm` e índices GIN. Es el único lugar donde se permite SQL directo, siempre con parámetros.

**Criterio de aceptación.**

1. Buscar una palabra que solo aparece dentro de la imagen de una boleta encuentra ese documento.
2. La búsqueda encuentra «farmacia» aunque el texto diga «FARMACIA» o «Farmácia».
3. Combinar texto, rango de montos y región devuelve solo los documentos que cumplen todo.
4. Los resultados respetan el alcance del usuario.
5. Con los datos de volumen, la búsqueda responde en menos de dos segundos.

**Cómo la comprueba la comisión.** Busca el nombre de un comercio que aparece en las boletas de ejemplo y aplica un filtro de monto.
