# Supuestos vigentes y dudas abiertas

Las bases dejan varios puntos sin definir. Este documento registra qué se asumió en cada uno, dónde quedó configurable y qué habría que cambiar si el Servicio responde otra cosa.

**Regla:** cuando Claude Code encuentra una ambigüedad, busca aquí primero. Si el punto no está, aplica la opción más configurable, lo anota en `PROGRESO.md` y sigue. Después se pasa a este documento.

## Fechas del foro

| Hito | Fecha |
|---|---|
| Cierre de preguntas | Jueves 3/12/2026, 15:00 (tercer día hábil desde la publicación). Confirmar en la ficha de Mercado Público |
| Publicación de respuestas | Entre el 10 y el 11/12/2026, aproximadamente. Confirmar en la ficha |
| Revisión de este documento con las respuestas | Punto de control 2 del plan |

Cuando se publiquen las respuestas:

1. Leer todas, no solo las propias.
2. Por cada supuesto de la tabla, anotar «Confirmado» o «Cambia», con la respuesta textual.
3. Si algo cambia, corregir primero el documento de `docs/` afectado y después pedir el cambio de código.
4. Si una respuesta agrega un requisito, crear su tarea en `docs/10-plan-de-trabajo.md` y su fila en `docs/14-matriz-de-acreditacion.md`.

## Supuestos

| Código | Tema | Supuesto vigente | Dónde queda configurable | Si la respuesta es distinta | Estado |
|---|---|---|---|---|---|
| S-01 | Integración con emisores de tarjetas o con sistemas del Servicio | No hay integración. Las tarjetas entran por registro individual o por archivo | Carga masiva (C.2) | Evaluar el alcance. Una integración obligatoria no está en el plan | Abierto |
| S-02 | Datos de niños, niñas y adolescentes | Del beneficiario solo se guarda un código interno. Sin nombre ni RUN | Parámetro `beneficiario.modo` | Agregar campos al beneficiario y reforzar los permisos de consulta | Abierto |
| S-03 | Migración de datos históricos | No hay migración. La carga inicial se hace con archivos Excel o CSV (L.5 dice «cuando corresponda») | Cargas masivas | Estimar el volumen y el formato de origen | Abierto |
| S-04 | Plazo para rendir | 30 días corridos desde la entrega | Parámetro `rendicion.plazo_dias` | Cambiar el valor. Si es en días hábiles, usar el calendario de `dias-habiles.ts` | Abierto |
| S-05 | Diferencia entre reintegro y devolución de fondos | Reintegro: recuperación del saldo no usado. Devolución: restitución de un gasto rechazado | Catálogos de motivos y medios; etiquetas | Renombrar etiquetas o unificar los dos movimientos | Abierto |
| S-06 | Rendiciones parciales | Se permiten. La rendición final cierra el uso de la tarjeta | Parámetro `rendicion.permite_parcial` | Desactivar el parámetro: una sola rendición por tarjeta | Abierto |
| S-07 | Niveles del flujo de aprobación | Dos niveles regionales por defecto y un tercero nacional para montos altos | `/administracion/flujos` | Reconfigurar los flujos desde la pantalla. Sin cambio de código | Abierto |
| S-08 | Horario hábil de soporte | Lunes a viernes, de 09:00 a 18:00, sin feriados de Chile | Parámetros `soporte.horario_*` y tabla `Feriado` | Cambiar los parámetros | Abierto |
| S-09 | Formato de las credenciales DEMO | Un documento PDF con la dirección, las cuentas por perfil y los casos preparados | Tarea T16.4 | Ajustar el documento | Abierto |
| S-10 | «Sistema corporativo equivalente» a Entra ID | Cualquier proveedor OpenID Connect o SAML 2.0. La DEMO usa un directorio Entra de prueba propio | `/administracion/autenticacion` | Registrar el proveedor que indique el Servicio | Abierto |
| S-11 | Firma electrónica en la DEMO | Se usa el ambiente de pruebas oficial de FirmaGob. En producción, las credenciales las entrega el Servicio | Variables `FIRMAGOB_*` | Si se exige otra forma de demostrarlo, revisar la opcional O.3 | Abierto |
| S-12 | Aplicación móvil | No se ofrece (O.6). No se construye una aplicación instalable | — | Si se acepta una aplicación web instalable (PWA) como aplicación móvil, decidir si se agrega: son 7 puntos por un trabajo menor | Abierto |
| S-13 | Dónde se procesan los datos | Base y documentos en Chile en producción. El OCR de Google procesa fuera de Chile y se puede reemplazar por el motor local | Variable `OCR_PROVEEDOR` | Usar Tesseract en producción si se exige que nada salga de Chile | Abierto |
| S-14 | Estados adicionales de la tarjeta | Se agregan Reemitida y Cerrada a los siete de las bases | `/administracion/estados` | Renombrar etiquetas o desactivar transiciones | Abierto |
| S-15 | Imputación presupuestaria y contable | Dos catálogos: imputación (subtítulo, ítem, asignación) y cuenta contable. Valores ficticios en la DEMO | `/administracion/catalogos` | Ajustar la estructura del catálogo | Abierto |
| S-16 | Cómo se acreditan los requisitos de las letras J, K y L | Con la propuesta técnica y, donde es posible, con una evidencia visible en la plataforma | `docs/14-matriz-de-acreditacion.md` | Agregar la evidencia que pidan | Abierto |
| S-17 | Cómo se mide la disponibilidad de 99% | Monitor externo que consulta la plataforma cada minuto, con informe mensual | `/soporte/disponibilidad` | Ajustar el método del informe | Abierto |
| S-18 | Alcance de «gestión documental avanzada» y diferencia entre reportes paramétricos y personalizados | La interpretación de `docs/02-funcionalidades-opcionales.md` | — | Ajustar la funcionalidad para calzar con la definición | Abierto |
| S-19 | Identificador de la tarjeta | Número de serie o código del emisor. Nunca la clave ni el código de canje | — | Si se exige guardar el código de canje, exigir cifrado y control de acceso estrictos, y dejar constancia del riesgo | Abierto |
| S-20 | Monto de la tarjeta | Un monto fijo en pesos, sin recargas | — | Agregar el movimiento de recarga | Abierto |
| S-21 | Plazo de las multas y forma de pago | No afectan al desarrollo | — | — | Abierto |

## Preguntas enviadas al foro

Completar con el texto de cada pregunta propia y su respuesta. Las preguntas se redactan cortas, directas y con signos de interrogación.

| N.º | Pregunta | Supuesto relacionado | Respuesta | Fecha |
|---|---|---|---|---|
| | | | | |

Temas que ya tenían preguntas publicadas en el foro al 30/11/2026, según la revisión de ese día: integración con emisores de tarjetas y sistemas financieros, datos personales de niños, niñas y adolescentes, migración histórica, inicio de los pagos, base de cálculo de las multas, formato de las credenciales, segundo video, alcance de «equivalente» a Entra ID, ambiente de pruebas de FirmaGob, aplicación web instalable frente a aplicaciones de tienda, programa de integridad y contenido de la propuesta técnica.

## Pruebas de viabilidad de los servicios externos (tarea T0.7)

Completar con el resultado de cada prueba.

| Servicio | Qué se prueba | Resultado | Fecha | Decisión |
|---|---|---|---|---|
| Microsoft Entra ID | Un usuario de prueba ingresa a una aplicación registrada sin que se le exija un segundo factor | Pendiente | | |
| FirmaGob | Desde el servidor de la DEMO se firma un PDF en el ambiente de pruebas y vuelve con firma embebida | Pendiente | | |
| Google Cloud Storage | Subir, leer y versionar un archivo en un bucket privado de Santiago | Pendiente | | |
| Google Cloud Vision | Leer una boleta ficticia y obtener su texto | Pendiente | | |
| Resend | Dominio verificado y correo de prueba recibido | Pendiente | | |

### Lo que se sabe de cada uno al 30/11/2026

**Microsoft Entra ID**

- Los directorios nuevos traen activada una configuración de seguridad que obliga a todos los usuarios a registrar un segundo factor en su primer ingreso.
- Las reglas para exceptuar a un usuario exigen una licencia de pago. En un directorio gratuito la opción es desactivar esa configuración para todo el directorio.
- Como el directorio de prueba no contiene datos reales, desactivarla ahí es aceptable. La cuenta administradora del directorio conserva su segundo factor.
- Hay que comprobar que la contraseña del usuario de prueba no venza y que no se le pida cambiarla en el primer ingreso.

**FirmaGob**

- El manual oficial se llama *Manual de integración. Protocolo de conexión a repositorio de firmas* y está en `wikiguias.digital.gob.cl/Manuales/integracion-api-firma`. Publica datos genéricos para el ambiente de pruebas. La página solo se lee bien en un navegador.
- Gobierno Digital publica ejemplos en GitHub: `digital-gob-cl/firma-pdf-ejemplo` y `digital-gob-cl/firma-xml-ejemplo`. Sus archivos LEEME indican los valores del ambiente de pruebas.
- Una integración de terceros publicada en GitHub informa que el 21/10/2026 firmó un PDF en el ambiente de pruebas, en modo desatendido, desde fuera de la red del Estado. No es una fuente oficial: hay que repetir la prueba.
- Las firmas del ambiente de pruebas no tienen validez legal.
- No se pudo leer el cuerpo del manual ni el LEEME de los ejemplos al preparar este documento. La dirección exacta del servicio y los valores de prueba se toman de esas dos fuentes al hacer la tarea T0.7.

**Google Cloud Vision**

- No tiene un punto de procesamiento en Chile. Por eso el motor es intercambiable (S-13).

## Decisiones tomadas

| Fecha | Decisión | Motivo |
|---|---|---|
| 30/11/2026 | Stack y versiones de `docs/07-arquitectura-y-stack.md` | Versiones estables y sin vulnerabilidades conocidas a esa fecha |
| 30/11/2026 | La DEMO va en el VPS actual, detrás de Cloudflare. El servidor en Chile se contrata solo si se adjudica | Costo |
| 30/11/2026 | OCR con Google Cloud Vision y alternativa local | Calidad de lectura, con salida si se exige procesar en Chile |
| 30/11/2026 | Correo con Resend. Tickets como módulo propio | Costo y control |
| 30/11/2026 | Se ofrecen 15 opcionales (93 puntos). No se ofrece la aplicación móvil | La aplicación móvil agrega costo y riesgo por 0,7 puntos finales |
| 30/11/2026 | Se ofrecen Entra ID y FirmaGob, sujetas a la prueba de viabilidad | Son 18 de los 93 puntos |
