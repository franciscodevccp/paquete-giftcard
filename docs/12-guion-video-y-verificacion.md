# Guion del video y verificación final

Este documento cubre las tareas T15.1 a T16.5: qué grabar, cómo comprobar la DEMO y qué revisar antes de enviar la oferta.

## 1. Qué exigen las bases del video (numeral 5.1)

- Duración máxima de 30 minutos.
- Se entrega como archivo adjunto o como enlace que la comisión pueda ver.
- Debe identificar claramente la plataforma ofertada.
- Debe demostrar, como mínimo, 13 flujos, más las funcionalidades adicionales que se declaren.
- Debe mostrar funcionalidades efectivamente disponibles. No bastan imágenes estáticas, prototipos, maquetas ni presentaciones.

El video es uno de los antecedentes que **no se pueden corregir después del cierre**. Si falta un flujo, no hay segunda oportunidad.

## 2. Reglas de grabación

1. **Se graba sobre la DEMO pública**, con la misma dirección que va en el documento de credenciales. La barra de direcciones queda visible.
2. **Sin diapositivas.** La presentación es la pantalla de ingreso real de la plataforma.
3. **La narración usa las palabras de las bases.** Al mostrar cada función se dice su nombre tal como aparece en el Anexo 1: «Registro masivo mediante carga de archivos Excel y CSV».
4. **Cada bloque lleva un rótulo en pantalla** con su nombre y los requisitos que muestra. Así la comisión puede seguir el Anexo 1 mientras mira.
5. **Se usan los casos preparados** de `docs/09-datos-demo.md`. Antes de grabar se ejecuta el reinicio de la DEMO para partir de un estado conocido.
6. **Se graba por bloques**, un archivo por bloque, y después se unen. Si un bloque sale mal, se repite solo ese.
7. **El nombre del usuario conectado queda visible** en la barra superior en todo momento.
8. Resolución de 1.920 × 1.080, navegador con zoom de 110% a 125% y cursor resaltado.
9. Lo que demora (una carga, un correo que llega) se acelera en la edición, pero no se corta: el resultado debe verse.
10. **La duración se mide en el archivo final.** El objetivo es 27:10, lo que deja 2:50 de margen bajo el máximo.

## 3. Bloques

| N.º | Bloque | Duración | Inicio | Cuenta | Requisitos |
|---|---|---|---|---|---|
| 0 | Presentación | 0:20 | 0:00 | — | A.1, A.3 |
| 1 | Inicio de sesión y administración de usuarios, perfiles y roles | 2:00 | 0:20 | `administrador` | B.1, B.2, B.3, B.5, B.6, B.7, B.8, J.9, L.2 |
| 2 | Autenticación multifactor e ingreso con Microsoft Entra ID | 1:40 | 2:20 | Usuario nuevo; usuario de Entra | O.2, O.1 |
| 3 | Registro individual y carga masiva de tarjetas Gift Card | 1:40 | 4:00 | `nacional` | C.1, C.2, C.3, C.4, C.5, C.6, C.7, C.8, C.9, L.5, J.10 |
| 4 | Asignación por centro de responsabilidad y a beneficiarios o usuarios responsables | 1:15 | 5:40 | `regional` | D.1, D.2, D.4, D.5, O.4 |
| 5 | Registro de entrega y trazabilidad de la tarjeta | 1:15 | 6:55 | `regional` y `responsable` | D.3, D.6, A.2 |
| 6 | Registro y rendición electrónica de gastos | 1:45 | 8:10 | `responsable` | E.1, E.2, E.3, E.7, E.9 |
| 7 | Captura con el teléfono y lectura automática (OCR) | 1:15 | 9:55 | `responsable`, desde un teléfono | O.5, O.8, O.7 |
| 8 | Incorporación de boletas, facturas y demás documentos de respaldo | 0:45 | 11:10 | `responsable` | E.4, E.5, E.6 |
| 9 | Validación de montos rendidos y saldos disponibles | 0:45 | 11:55 | `responsable` | E.8, F.1, F.2 |
| 10 | Gestión de saldos, reintegros, devoluciones y reemisiones | 1:45 | 12:40 | `regional` | F.3, F.4, F.5 |
| 11 | Flujo de revisión, observación, rechazo y aprobación de rendiciones | 2:15 | 14:25 | `administrador`, `revisor`, `responsable` y `aprobador` | G.1, G.2, G.3, G.4, G.5, G.6, G.7, G.8, L.3 |
| 12 | Firma electrónica avanzada con FirmaGob | 0:45 | 16:40 | `aprobador` | O.3 |
| 13 | Consulta de historial y bitácora de auditoría | 1:15 | 17:25 | `auditor` | B.4, B.3, J.13 |
| 14 | Generación de reportes y exportación de información | 1:30 | 18:40 | `nacional` | H.1, H.2, H.3, H.4, H.5, H.6, H.7, H.8, H.9, H.10, H.11, H.12, H.13 |
| 15 | Reportes paramétricos y personalizados | 1:15 | 20:10 | `nacional` | O.12, O.13 |
| 16 | Gestión de alertas y notificaciones | 0:50 | 21:25 | `regional` | F.6, F.7, I.1, I.2, I.3, I.4 |
| 17 | Alertas automáticas por correo electrónico | 0:25 | 22:15 | `administrador` | O.14 |
| 18 | Gestión y consulta de documentación asociada a las rendiciones | 0:50 | 22:40 | `auditor` | I.5, I.6, I.7, I.8 |
| 19 | Gestión documental avanzada y búsqueda avanzada de documentos | 1:10 | 23:30 | `auditor` | O.15, O.16 |
| 20 | Dashboard ejecutivo, indicadores en tiempo real y gráficos | 1:15 | 24:40 | `nacional` | O.9, O.10, O.11 |
| 21 | Soporte, niveles de servicio y parametrización | 1:00 | 25:55 | `responsable`, `soporte` y `administrador` | K.2, K.3, K.4, K.5, K.6, K.7, K.8, K.9, K.10, K.11, K.12, K.13, K.15, K.16, L.1, L.4, J.12 |
| 22 | Cierre | 0:15 | 26:55 | — | — |
| | **Total** | **27:10** | | | |

Los bloques 1, 3 a 6, 8 a 11, 13, 14, 16 y 18 son los 13 flujos obligatorios. Los bloques 2, 7, 12, 15, 17, 19 y 20 muestran las funcionalidades adicionales. El bloque 21 muestra la evidencia de los requisitos de soporte y parametrización.

Si al editar sobra tiempo, se alargan los bloques obligatorios, no los opcionales. Si falta tiempo, se acortan primero los bloques 21, 20 y 15.

## 4. Detalle de cada bloque

### Bloque 0. Presentación (0:20)

- **Cuenta:** —
- **Requisitos que deben verse:** A.1, A.3

- Nombre de la plataforma, dirección de la DEMO en la barra del navegador y fecha de la grabación.
- Una frase: plataforma web en modalidad de servicio, sin instalación.

### Bloque 1. Inicio de sesión y administración de usuarios, perfiles y roles (2:00)

- **Cuenta:** `administrador`
- **Requisitos que deben verse:** B.1, B.2, B.3, B.5, B.6, B.7, B.8, J.9, L.2

- Ingreso con usuario y contraseña. Mostrar el candado de HTTPS.
- Crear un usuario, asignarle un rol con alcance y abrir la matriz de permisos de un rol.
- Bloquear y desbloquear al usuario del caso C-14.
- Recuperación de acceso: solicitar el enlace y mostrar el correo recibido.
- Registro de accesos con el ingreso recién hecho.

### Bloque 2. Autenticación multifactor e ingreso con Microsoft Entra ID (1:40)

- **Cuenta:** Usuario nuevo; usuario de Entra
- **Requisitos que deben verse:** O.2, O.1

- Activar el segundo factor con el código QR e ingresar pidiendo el código.
- Pantalla de configuración del proveedor e ingreso con «Ingresar con Microsoft».

### Bloque 3. Registro individual y carga masiva de tarjetas Gift Card (1:40)

- **Cuenta:** `nacional`
- **Requisitos que deben verse:** C.1, C.2, C.3, C.4, C.5, C.6, C.7, C.8, C.9, L.5, J.10

- Registrar una tarjeta con orden de compra, proveedor, monto, imputación y cuenta contable.
- Intentar un identificador repetido y ver el rechazo.
- Carga masiva: archivo con errores (caso C-02) y archivo correcto (caso C-01).
- Listado filtrado por estado e historial de movimientos de una tarjeta.

### Bloque 4. Asignación por centro de responsabilidad y a beneficiarios o usuarios responsables (1:15)

- **Cuenta:** `regional`
- **Requisitos que deben verse:** D.1, D.2, D.4, D.5, O.4

- Asignar tarjetas del caso C-03: centro de responsabilidad, responsable, beneficiario y finalidad.
- Abrir el comprobante de asignación en PDF, generado automáticamente.

### Bloque 5. Registro de entrega y trazabilidad de la tarjeta (1:15)

- **Cuenta:** `regional` y `responsable`
- **Requisitos que deben verse:** D.3, D.6, A.2

- Registrar la entrega con fecha y responsable. Confirmar la recepción con la otra cuenta.
- Cadena de custodia y línea de trazabilidad completa de la tarjeta del caso C-11.

### Bloque 6. Registro y rendición electrónica de gastos (1:45)

- **Cuenta:** `responsable`
- **Requisitos que deben verse:** E.1, E.2, E.3, E.7, E.9

- Crear la rendición del caso C-04 y registrar dos gastos con descripción y fecha de utilización.
- Historial de gastos de la tarjeta y listado de rendiciones filtrado por estado.

### Bloque 7. Captura con el teléfono y lectura automática (OCR) (1:15)

- **Cuenta:** `responsable`, desde un teléfono
- **Requisitos que deben verse:** O.5, O.8, O.7

- Desde el teléfono: tomar la foto de una boleta y ver el formulario completarse con los datos leídos.
- Mostrar la misma pantalla en el teléfono y en el computador.

### Bloque 8. Incorporación de boletas, facturas y demás documentos de respaldo (0:45)

- **Cuenta:** `responsable`
- **Requisitos que deben verse:** E.4, E.5, E.6

- Adjuntar una boleta, una factura y un comprobante a la misma rendición. Vista previa de cada uno.

### Bloque 9. Validación de montos rendidos y saldos disponibles (0:45)

- **Cuenta:** `responsable`
- **Requisitos que deben verse:** E.8, F.1, F.2

- Caso C-05: ingresar un gasto mayor que el saldo y ver el rechazo con el saldo disponible.
- Resumen con monto, total rendido y saldo. Pestañas de saldos no utilizados y pendientes de rendición.

### Bloque 10. Gestión de saldos, reintegros, devoluciones y reemisiones (1:45)

- **Cuenta:** `regional`
- **Requisitos que deben verse:** F.3, F.4, F.5

- Caso C-09: registrar el reintegro y la devolución de fondos, y cerrar la tarjeta.
- Caso C-10: registrar la reemisión y ver ambas tarjetas vinculadas.

### Bloque 11. Flujo de revisión, observación, rechazo y aprobación de rendiciones (2:15)

- **Cuenta:** `administrador`, `revisor`, `responsable` y `aprobador`
- **Requisitos que deben verse:** G.1, G.2, G.3, G.4, G.5, G.6, G.7, G.8, L.3

- Configuración de un flujo multinivel.
- Caso C-06: observar un gasto, rechazar otro y devolver para corrección.
- Caso C-07: corregir y reenviar.
- Caso C-08: aprobar el nivel final. Evidencia de aprobación, acta e historial de revisión.

### Bloque 12. Firma electrónica avanzada con FirmaGob (0:45)

- **Cuenta:** `aprobador`
- **Requisitos que deben verse:** O.3

- Firmar el acta del caso C-08 y descargar el PDF firmado.
- Decir que la DEMO usa el ambiente de pruebas oficial.

### Bloque 13. Consulta de historial y bitácora de auditoría (1:15)

- **Cuenta:** `auditor`
- **Requisitos que deben verse:** B.4, B.3, J.13

- Bitácora filtrada por usuario y por registro. Abrir un evento con los valores anterior y nuevo.
- Mostrar que no existen opciones para editar ni borrar.

### Bloque 14. Generación de reportes y exportación de información (1:30)

- **Cuenta:** `nacional`
- **Requisitos que deben verse:** H.1, H.2, H.3, H.4, H.5, H.6, H.7, H.8, H.9, H.10, H.11, H.12, H.13

- Índice con los once reportes, nombrándolos uno a uno.
- Abrir tres: por región, saldos no utilizados y presupuestario contable.
- Exportar uno a Excel y otro a PDF, y abrir los archivos.

### Bloque 15. Reportes paramétricos y personalizados (1:15)

- **Cuenta:** `nacional`
- **Requisitos que deben verse:** O.12, O.13

- Cambiar la agrupación y los parámetros de un reporte y guardarlos.
- Crear un reporte personalizado, guardarlo y exportarlo.

### Bloque 16. Gestión de alertas y notificaciones (0:50)

- **Cuenta:** `regional`
- **Requisitos que deben verse:** F.6, F.7, I.1, I.2, I.3, I.4

- Centro de alertas con los cuatro tipos exigidos y la campana de notificaciones.
- Reglas de alerta y sus umbrales.

### Bloque 17. Alertas automáticas por correo electrónico (0:25)

- **Cuenta:** `administrador`
- **Requisitos que deben verse:** O.14

- Bandeja de salida y un correo de alerta recibido.

### Bloque 18. Gestión y consulta de documentación asociada a las rendiciones (0:50)

- **Cuenta:** `auditor`
- **Requisitos que deben verse:** I.5, I.6, I.7, I.8

- Repositorio con consulta histórica por período.
- Documentos de una rendición y ficha de un documento con su trazabilidad.

### Bloque 19. Gestión documental avanzada y búsqueda avanzada de documentos (1:10)

- **Cuenta:** `auditor`
- **Requisitos que deben verse:** O.15, O.16

- Versiones de un documento, expediente en ZIP y aviso de duplicado (caso C-13).
- Buscar una palabra que está dentro de la imagen de una boleta y combinar filtros.

### Bloque 20. Dashboard ejecutivo, indicadores en tiempo real y gráficos (1:15)

- **Cuenta:** `nacional`
- **Requisitos que deben verse:** O.9, O.10, O.11

- Personalizar el panel: agregar y mover un componente.
- Con dos ventanas: aprobar una rendición en una y ver cambiar el indicador en la otra.
- Gráficos de uso y de ejecución.

### Bloque 21. Soporte, niveles de servicio y parametrización (1:00)

- **Cuenta:** `responsable`, `soporte` y `administrador`
- **Requisitos que deben verse:** K.2, K.3, K.4, K.5, K.6, K.7, K.8, K.9, K.10, K.11, K.12, K.13, K.15, K.16, L.1, L.4, J.12

- Registrar un ticket y ver su nivel, su responsable, sus vencimientos y su historial.
- Aviso de mantención e informe de disponibilidad.
- Catálogos, estados y parámetros.

### Bloque 22. Cierre (0:15)

- **Cuenta:** —

- Resumen de lo mostrado y recordatorio de que las credenciales DEMO permiten comprobarlo todo.

## 5. Correspondencia con los flujos de las bases

| Flujo exigido por las bases (5.1) | Bloque |
|---|---|
| Inicio de sesión y administración de usuarios, perfiles y roles | 1 |
| Registro individual y carga masiva de tarjetas Gift Card | 3 |
| Asignación de tarjetas por centro de responsabilidad y a beneficiarios o usuarios responsables | 4 |
| Registro de entrega y trazabilidad de la tarjeta | 5 |
| Registro y rendición electrónica de gastos | 6 |
| Incorporación de boletas, facturas y demás documentos de respaldo | 8 |
| Validación de montos rendidos y saldos disponibles | 9 |
| Gestión de saldos, reintegros, devoluciones y/o reemisiones | 10 |
| Flujo de revisión, observación, rechazo y aprobación de rendiciones | 11 |
| Consulta de historial y bitácora de auditoría | 13 |
| Generación de reportes y exportación de información | 14 |
| Gestión de alertas y notificaciones | 16 |
| Gestión y consulta de documentación asociada a las rendiciones | 18 |
| Funcionalidades adicionales declaradas | 2, 4, 7, 12, 15, 17, 19 y 20 |

## 6. Lista de control antes de grabar

- [ ] La fase 15 está completa: los 130 requisitos están verificados en la DEMO pública.
- [ ] Se decidió la lista final de opcionales. Los bloques de las que no se declaran se quitan del guion.
- [ ] Se ejecutó el reinicio de la DEMO y los casos C-01 a C-15 están en su estado inicial.
- [ ] Hay un teléfono listo, con la DEMO abierta y la sesión del usuario `responsable`.
- [ ] La aplicación autenticadora tiene cargada la cuenta de prueba del segundo factor.
- [ ] El usuario de prueba de Entra ingresa sin que se le pida un segundo factor.
- [ ] El ambiente de pruebas de FirmaGob responde. Si no responde, el bloque 12 se graba otro día.
- [ ] La casilla que recibirá el correo de alerta y el de recuperación de acceso está abierta.
- [ ] Se ensayó el guion completo una vez, con cronómetro.
- [ ] El navegador no muestra marcadores, extensiones ni pestañas personales.

## 7. Lista de control después de grabar

- [ ] El archivo final dura menos de 30 minutos.
- [ ] Cada uno de los 13 flujos se ve completo, de principio a fin.
- [ ] Cada opcional declarada en el Anexo 2 aparece funcionando.
- [ ] No aparece ninguna contraseña real, ningún dato personal real ni otra licitación.
- [ ] El audio se entiende en todo el video.
- [ ] La columna «Minuto» de `docs/14-matriz-de-acreditacion.md` está completa.
- [ ] El enlace o el archivo se abre desde otro equipo, en una ventana privada, sin iniciar sesión.
- [ ] Hay un segundo enlace de respaldo, en otro servicio, anotado en la propuesta técnica.

Si el video se entrega como enlace, debe seguir disponible hasta la adjudicación. No usar enlaces que venzan.

## 8. Verificación de la DEMO (tareas T15.1, T15.2 y T15.5)

Se hace en la dirección pública, no en el equipo local.

1. Abrir `docs/14-matriz-de-acreditacion.md`.
2. Para cada requisito de tipo Funcional o Mixto: entrar con la cuenta que corresponde, ir a la ruta indicada en `docs/01-requisitos-obligatorios.md` y comprobar su criterio de aceptación.
3. Anotar «Verificado» y la ruta exacta. Si falla, corregir, desplegar y repetir.
4. Para cada opcional: comprobar todos sus criterios de `docs/02-funcionalidades-opcionales.md`, incluido «Cómo la comprueba la comisión».
5. Repetir el recorrido de los 13 flujos desde un teléfono.
6. Pedir a una persona ajena al proyecto que entre con cada cuenta, siguiendo solo el documento de credenciales.

Una opcional que no pasa todos sus criterios no se declara en el Anexo 2.

## 9. Documento de credenciales de la DEMO (tarea T16.4)

Las bases piden credenciales que funcionen sin habilitaciones posteriores. El documento debe permitir que un evaluador llegue a cada comprobación sin preguntar nada.

Contenido:

1. Dirección de la DEMO y nombre de la plataforma.
2. Tabla de cuentas: usuario, contraseña, perfil, alcance y qué se comprueba con ella.
3. Cuenta con segundo factor: usuario, contraseña, clave del autenticador en texto y en código QR, y los pasos para agregarla a una aplicación autenticadora.
4. Cuenta de Microsoft Entra de prueba y sus pasos.
5. Tabla de casos preparados (C-01 a C-15): qué registro abrir para comprobar cada flujo.
6. Tabla «requisito → cuenta → ruta», tomada de `docs/14-matriz-de-acreditacion.md`.
7. Avisos: los datos son ficticios; se restablecen cada día a las 03:00; la firma usa el ambiente de pruebas de FirmaGob.
8. Contacto de soporte durante la evaluación.

Como la oferta técnica es pública, este documento no debe contener ninguna credencial que dé acceso a algo distinto de la DEMO.

## 10. Propuesta técnica (tarea T16.2)

Las bases la piden en formato libre y dicen que debe contemplar la puesta en producción y las capacitaciones, con los mínimos y los plazos del numeral 3.11. Es además el lugar donde se acreditan los requisitos de las letras J, K y L que no se pueden mostrar en una pantalla.

Estructura sugerida:

| Sección | Contenido | Requisitos que acredita |
|---|---|---|
| 1. Resumen de la solución | Qué es la plataforma, modalidad de servicio, dirección de la DEMO y del video | A.1, A.3 |
| 2. Cumplimiento de requisitos | Tabla de los 130 requisitos con la evidencia de cada uno (pantalla, minuto del video o sección de este documento) | Todos |
| 3. Arquitectura y capacidad | Componentes, crecimiento de 30% sin costo ni cambio de arquitectura, resultados de la prueba de volumen | J.1 a J.13 |
| 4. Seguridad | Autenticación, permisos, bitácora inalterable, cifrado, protección de datos | B.3 a B.8, K.22 |
| 5. Soporte y niveles de servicio | Mesa de ayuda por correo y tickets, horario, clasificación, tiempos, disponibilidad de 99% e informe mensual | K.1 a K.15 |
| 6. Mantenciones, respaldo y recuperación | Aviso de 48 horas, horario, respaldos diarios, procedimiento y ensayo de restauración | K.16 a K.22, I.9 |
| 7. Entrega de información al término | Qué se entrega y en qué formato, sin costo | K.23 a K.27 |
| 8. Plan de implementación | Actividades y carta Gantt en 30 días hábiles desde el acta de inicio; manuales | L.1 a L.10 |
| 9. Plan de capacitación | Dos capacitaciones remotas de 4 horas o más, temario, materiales, grabación y plazo de 10 días hábiles | L.11 a L.18 |
| 10. Funcionalidades adicionales | Las opcionales declaradas, con su minuto en el video y cómo comprobarlas | Las 15 opcionales ofrecidas |
| 11. Equipo y jefe de proyecto | Los datos del Anexo 1 | |

Precauciones:

- **No agregar condiciones que las bases no contienen.** Las bases declaran inadmisible la oferta que incorpore disposiciones no contenidas en ellas. La propuesta describe cómo se cumple; no pone límites, exclusiones ni supuestos comerciales.
- **No prometer menos que las bases** en ningún plazo ni nivel de servicio. Se pueden igualar o mejorar.
- **No incluir documentos que no se pidieron.** No se consideran en la evaluación.
- **Usar las mismas palabras del Anexo 1** al afirmar cada cumplimiento.
- Todo lo que se afirme debe poder comprobarse en la DEMO o estar comprometido de forma expresa.

## 11. Revisión final de la oferta (tarea T16.5)

### Antecedentes que deben subirse

| Grupo | Documento | Si falta |
|---|---|---|
| Administrativo | Declaración jurada de requisitos para ofertar, generada en línea en Mercado Público | |
| Administrativo | Anexo 7: declaración jurada sobre el programa de integridad y ética empresarial, completo y firmado | Cero puntos en ese criterio |
| Administrativo | Programa de integridad y ética empresarial del proveedor | Cero puntos en ese criterio |
| Administrativo | Medio de verificación de que los trabajadores conocen el programa (capacitación, taller o reunión) | Cero puntos en ese criterio |
| Administrativo | Anexo 9: declaración jurada de independencia de la oferta | |
| Técnico | Anexo 1: identificación del oferente y requisitos obligatorios | Inadmisible |
| Técnico | Anexo 2: requisitos deseables | Sin puntaje técnico |
| Técnico | Video demostrativo de la plataforma | Inadmisible |
| Técnico | Credenciales de acceso a la DEMO, vigentes hasta la adjudicación | Inadmisible |
| Técnico | Propuesta técnica | Inadmisible |
| Económico | Anexo 3: oferta económica | Inadmisible |

Los anexos 4, 5 y 6 son solo para uniones temporales de proveedores y no aplican.

### Los cuatro criterios de puntaje

| Criterio | Peso | Qué asegura el puntaje máximo |
|---|---|---|
| Precio | 86% | Se decide aparte. El valor total del Anexo 3 no puede superar el presupuesto disponible |
| Funcionalidades adicionales | 10% | Las 15 opcionales declaradas, visibles en el video y comprobables en la DEMO: 93 de 100 puntos |
| Requisitos formales | 2% | Todos los antecedentes completos al cierre. Si la comisión tiene que pedir algo después, el puntaje es cero |
| Programa de integridad | 2% | Anexo 7 firmado, programa adjunto y medio de verificación |

### Lista de control del envío

- [ ] Los anexos se completaron sobre los archivos originales de la entidad, sin cambiarles el formato ni el texto.
- [ ] El Anexo 1 tiene los 130 requisitos marcados «Sí» y los datos del jefe de proyecto.
- [ ] El Anexo 2 marca solo las opcionales verificadas, y los dos medios de verificación.
- [ ] El valor del Anexo 3 coincide con el digitado en Mercado Público. Si difieren, las bases dicen que prima el anexo.
- [ ] Todos los documentos que llevan firma están firmados por el representante legal.
- [ ] Cada archivo subido se abrió después de subirlo y contiene lo que debe.
- [ ] El comprobante de envío de la oferta se descargó y lista todos los adjuntos.
- [ ] La oferta se envió antes de las 12:00 del lunes 21/12/2026.
- [ ] Si se editó la oferta después de enviarla, se volvió a enviar y se descargó un comprobante nuevo.
- [ ] La DEMO quedó congelada y el monitor está activo.
