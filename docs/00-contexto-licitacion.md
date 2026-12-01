# Contexto de la licitación

Resumen de las bases para quien construye la plataforma. Todo lo que aparece aquí proviene de la Resolución Exenta N° 00126/2026 del Servicio, que aprueba las bases administrativas, las bases técnicas y los anexos.

## Ficha

| Dato | Valor |
|---|---|
| ID en Mercado Público | 1177296-26-LE26 |
| Comprador | Servicio Nacional de Protección Especializada a la Niñez y Adolescencia, Dirección Nacional |
| Nombre | Servicio de Plataforma de Asignación, Rendición de Gastos, Control y Trazabilidad de Tarjetas Gift Card |
| Contraparte técnica | Unidad de Tesorería de la Dirección Nacional |
| Modalidad exigida | Plataforma web bajo modalidad de servicio (SaaS) |
| Duración | 24 meses desde el acta de inicio, renovable una vez por igual período |
| Cierre de ofertas | 21/12/2026 a las 15:00 |

## Para qué sirve la plataforma

El Servicio usa tarjetas Gift Card para cubrir con rapidez necesidades de niños, niñas y adolescentes en Residencias Familiares y Programas de Familias de Acogida de Administración Directa: alimentación, vestuario, calzado y artículos de aseo personal.

Las Direcciones Regionales reciben, custodian, distribuyen, controlan y rinden las tarjetas, gestionan sus saldos y deben mantener la trazabilidad y la documentación de respaldo para supervisión, control interno y fiscalización.

**Objetivo de la contratación (texto de las bases):** contratar una plataforma web especializada que permita administrar integralmente el ciclo de vida de las tarjetas Gift Card utilizadas por el Servicio, incluyendo su registro, asignación, rendición electrónica de gastos, control documental, gestión de saldos, flujos de revisión y aprobación, auditoría y reportabilidad, asegurando trazabilidad completa desde la adquisición hasta el cierre definitivo de cada operación.

**Público objetivo:** funcionarios y unidades del Servicio que administren, asignen, rindan, revisen o aprueben operaciones asociadas al uso de las tarjetas. Los niños, niñas y adolescentes no usan la plataforma.

## Lo que la plataforma no hace

- No emite tarjetas ni procesa pagos.
- No se conecta con el emisor de las tarjetas ni con sistemas financieros del Servicio, salvo que una respuesta del foro diga lo contrario (ver `docs/13-pendientes-foro.md`).
- No guarda claves ni códigos de canje de las tarjetas.

## Volúmenes de referencia

| Concepto | Cantidad |
|---|---|
| Usuarios | Aproximadamente 500 |
| Direcciones Regionales | 16 |
| Residencias Familiares | 40 |
| Programas de Familias de Acogida de Administración Directa | 9 |
| Tarjetas | 25.000 al año |
| Rendiciones | 1.500 a 2.500 al mes, es decir 18.000 a 30.000 al año |
| Crecimiento que debe soportar sin costo ni cambio de arquitectura | 30% sobre lo anterior |

## Cómo se evalúa

| Criterio | Peso |
|---|---|
| Precio | 86% |
| Funcionalidades adicionales (las 16 opcionales) | 10% |
| Cumplimiento de requisitos formales | 2% |
| Programa de integridad y ética empresarial | 2% |

Antes de puntuar, la comisión verifica la admisibilidad técnica: el 100% de los requisitos del Anexo 1 debe quedar acreditado con el propio anexo, el video y las credenciales DEMO. Un requisito sin acreditar deja la oferta inadmisible.

**Consecuencia para el desarrollo:** los 130 requisitos obligatorios no se negocian. Las opcionales suman, pero nunca a costa de un obligatorio.

### Meta de puntaje (decisión del 30/11/2026)

El objetivo es obtener el máximo puntaje posible en todo lo que no depende del precio.

| Criterio | Meta | Cómo se logra |
|---|---|---|
| Admisibilidad técnica | 130 de 130 requisitos | Plataforma completa en la DEMO, video con los 13 flujos y Anexo 1 |
| Funcionalidades adicionales | 93 de 100 puntos | 15 de las 16 opcionales. No se ofrece la aplicación móvil Android/iOS |
| Requisitos formales | 100 puntos | Todos los antecedentes completos al cierre, sin nada que corregir después |
| Programa de integridad | 100 puntos | Anexo 7 firmado, programa y medio de verificación |

Con eso se obtienen 13,3 de los 14 puntos finales que no dependen del precio. El precio se decide por separado y no afecta al desarrollo.

Una opcional solo se declara en el Anexo 2 si funciona en la DEMO el día del cierre. El detalle de cada una está en `docs/02-funcionalidades-opcionales.md`.

## Quién evalúa

La comisión titular tiene tres integrantes: dos jefaturas de Administración y Soporte de Direcciones Regionales y un analista de la Unidad de Desarrollo de Sistemas de la Dirección Nacional.

**Consecuencia para el desarrollo:**

- Los flujos deben resultar naturales para quien administra tarjetas en una Dirección Regional.
- Un desarrollador va a revisar la demo: los errores visibles, las pantallas rotas y los permisos mal aplicados se notarán.

## Lo que hay que entregar el 21/12

| Entregable | Regla de las bases |
|---|---|
| Ambiente DEMO con credenciales | Ver más abajo |
| Video demostrativo | Ver más abajo |
| Anexo 1 | Los 130 requisitos marcados «Sí» y los datos del jefe de proyecto |
| Anexo 2 | Las funcionalidades opcionales que se ofrecen |
| Propuesta técnica | Formato libre; debe contemplar la puesta en producción y las capacitaciones |
| Anexo 3 | Oferta económica |
| Antecedentes administrativos | Declaración jurada en línea, Anexo 7 con el programa de integridad y su medio de verificación, y Anexo 9. La lista completa está en `docs/12-guion-video-y-verificacion.md` |

La propuesta técnica, el video, las credenciales DEMO, el Anexo 1 y el Anexo 3 no se pueden corregir ni agregar después del cierre.

### Reglas del ambiente DEMO (bases técnicas, 5.2)

Las credenciales deben:

- Permitir acceso, como mínimo, a las funcionalidades necesarias para comprobar los requisitos técnicos mínimos.
- Estar operativas desde la fecha de cierre de recepción de ofertas.
- Mantenerse vigentes hasta la adjudicación del proceso.
- Permitir el acceso de la comisión sin requerir habilitaciones posteriores del oferente.
- Incorporar información ficticia o anonimizada suficiente para ejecutar las verificaciones.

Una indisponibilidad del DEMO por causas imputables al oferente se considera falta de acreditación cuando impide verificar uno o más requisitos.

Las ofertas técnicas son públicas, así que las credenciales pueden quedar a la vista de terceros. El ambiente DEMO debe resistir un uso descuidado o malintencionado (ver `docs/09-datos-demo.md`).

### Reglas del video (bases técnicas, 5.1)

- Duración máxima de 30 minutos, como archivo o enlace.
- Debe identificar claramente la plataforma ofertada.
- Debe mostrar funcionalidades efectivamente disponibles. No sirven imágenes estáticas, prototipos, maquetas ni presentaciones.
- Debe demostrar, como mínimo:
  1. Inicio de sesión y administración de usuarios, perfiles y roles.
  2. Registro individual y carga masiva de tarjetas Gift Card.
  3. Asignación de tarjetas por centro de responsabilidad y a beneficiarios o usuarios responsables.
  4. Registro de entrega y trazabilidad de la tarjeta.
  5. Registro y rendición electrónica de gastos.
  6. Incorporación de boletas, facturas y demás documentos de respaldo.
  7. Validación de montos rendidos y saldos disponibles.
  8. Gestión de saldos, reintegros, devoluciones y/o reemisiones.
  9. Flujo de revisión, observación, rechazo y aprobación de rendiciones.
  10. Consulta de historial y bitácora de auditoría.
  11. Generación de reportes y exportación de información.
  12. Gestión de alertas y notificaciones.
  13. Gestión y consulta de documentación asociada a las rendiciones.
  14. Las funcionalidades adicionales que se declaren para el puntaje.

## Obligaciones del servicio que condicionan el diseño

| Obligación | Valor |
|---|---|
| Disponibilidad mensual mínima | 99%, sin contar mantenciones avisadas y autorizadas |
| Soporte | Correo y plataforma de tickets, de lunes a viernes en horario hábil |
| Puesta en producción | 30 días hábiles desde el acta de inicio |
| Capacitaciones | Dos, remotas, de 4 horas como mínimo, dentro de los 10 días hábiles siguientes |
| Término del contrato | Entrega de toda la información, base de datos en formato interoperable, documentos, reportes y bitácoras |

Las multas por atraso, por disponibilidad bajo 99% y por incumplimientos de seguridad o confidencialidad se calculan como porcentaje del valor del contrato. Por eso importan la estabilidad, los respaldos y la protección de datos desde el primer día.

## Glosario

| Término | Significado en este proyecto |
|---|---|
| Tarjeta Gift Card | Tarjeta de compra prepagada que el Servicio adquiere a un proveedor emisor |
| Residencia Familiar | Establecimiento de cuidado residencial de administración directa del Servicio |
| Programa de Familias de Acogida | Programa de cuidado alternativo en familias, de administración directa |
| Dirección Regional | Unidad regional responsable de las tarjetas de su región |
| Centro de responsabilidad | Unidad de gestión a la que se imputa una asignación |
| Asignación | Acto de destinar una tarjeta a un centro de responsabilidad y a un responsable |
| Entrega | Traspaso físico de la tarjeta, con fecha, quien entrega y quien recibe |
| Rendición | Declaración de los gastos hechos con una tarjeta, con sus respaldos |
| Gasto aceptado, observado, rechazado | Resultado de la revisión de cada gasto |
| Saldo no utilizado | Parte del monto de la tarjeta que no se gastó |
| Reintegro | Recuperación de un saldo no utilizado o de un gasto rechazado |
| Devolución de fondos | Restitución de dinero asociada a una tarjeta o a un gasto |
| Reemisión | Reemplazo de una tarjeta por otra que conserva su saldo |
| Imputación presupuestaria y contable | Clasificación del gasto en el presupuesto y en la contabilidad |
