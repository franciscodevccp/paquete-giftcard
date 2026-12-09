# Propuesta técnica

> **Borrador para revisión (tarea T16.2).** Lo preparó Claude Code el 09/12/2026 a partir de `docs/`. Las marcas `[PENDIENTE: …]` señalan datos que faltan, y la sección final, «Notas para la revisión», lista lo que debe decidir la persona. Antes de enviarlo se completan las marcas, se borran esta nota y esa sección, y se exporta a PDF.

| | |
|---|---|
| Licitación | 1177296-26-LE26 |
| Nombre | Servicio de Plataforma de Asignación, Rendición de Gastos, Control y Trazabilidad de Tarjetas Gift Card |
| Comprador | Servicio Nacional de Protección Especializada a la Niñez y Adolescencia, Dirección Nacional |
| Oferente | [PENDIENTE: razón social y RUT, como en el Anexo 1] |
| Fecha | [PENDIENTE: fecha de envío] |

## Contenido

1. Resumen de la solución
2. Cumplimiento de requisitos
3. Arquitectura y capacidad
4. Seguridad
5. Soporte y niveles de servicio
6. Mantenciones, respaldo y recuperación
7. Entrega de información al término del contrato
8. Plan de implementación
9. Plan de capacitación
10. Funcionalidades adicionales
11. Equipo y jefe de proyecto
- Anexo A. Resultados de la prueba de volumen
- Anexo B. Ensayos de restauración

## 1. Resumen de la solución

Se ofrece una plataforma web especializada que administra integralmente el ciclo de vida de las tarjetas Gift Card del Servicio: registro, asignación, rendición electrónica de gastos, control documental, gestión de saldos, flujos de revisión y aprobación, auditoría y reportabilidad, con trazabilidad completa desde la adquisición hasta el cierre definitivo de cada operación.

- **La plataforma opera íntegramente en modalidad web (A.1).** Todas sus funciones se usan desde un navegador actual, en computador, tableta o teléfono, sin instalar programas ni complementos.
- **La plataforma opera bajo modalidad de servicio (SaaS) (A.3).** El oferente la entrega alojada, operada, mantenida, respaldada y monitoreada durante todo el contrato. El Servicio solo necesita un navegador y las credenciales de sus usuarios.
- **Un solo ambiente para todo el Servicio.** La Dirección Nacional, las 16 Direcciones Regionales, las Residencias Familiares y los Programas de Familias de Acogida trabajan en la misma plataforma. Cada usuario ve y opera solo lo que permiten su rol y su unidad organizacional.
- **Protección de datos desde el diseño.** La plataforma nunca guarda la clave, el PIN ni el código de canje de una tarjeta. De los niños, niñas y adolescentes solo registra un código interno, sin nombre ni RUN.

| Antecedente | Dónde |
|---|---|
| Ambiente DEMO | https://demo-giftcard.aeroconce.cl, con las cuentas del documento de credenciales |
| Video demostrativo | [PENDIENTE: archivo o enlace del video (T16.1)] |

Módulos de la plataforma:

| Módulo | Qué permite | Requisitos |
|---|---|---|
| Tarjetas | Registro individual y carga masiva, estados, historial de movimientos y trazabilidad de cada tarjeta | A.2, C.1 a C.9 |
| Asignación y entrega | Traspaso de custodia, asignación a centros de responsabilidad, responsables y beneficiarios, entrega y recepción, y comprobantes en PDF | D.1 a D.6 |
| Rendición de gastos | Rendiciones con sus gastos y documentos de respaldo, y validación de montos y saldos | E.1 a E.9 |
| Revisión y aprobación | Flujos multinivel, bandeja de revisión, observación, rechazo, devolución para corrección y aprobación | G.1 a G.8 |
| Saldos y reintegros | Saldos, reintegros, devoluciones de fondos, reemisiones y cierre definitivo | F.1 a F.7 |
| Reportes | Reportes con filtros y exportación a Excel y PDF | H.1 a H.13 |
| Alertas y documentos | Alertas, notificaciones y repositorio documental con trazabilidad | I.1 a I.9 |
| Auditoría | Bitácora de auditoría y registro de accesos | B.3, B.4, J.13 |
| Soporte | Mesa de ayuda, tickets, niveles de servicio, disponibilidad y avisos de mantención | K.2 a K.16 |
| Administración | Usuarios, roles, unidades organizacionales, catálogos, estados, parámetros y flujos | B.1, B.2, B.8, J.9, J.12, L.1 a L.5 |

## 2. Cumplimiento de requisitos

La plataforma cumple los 130 requisitos técnicos mínimos del Anexo 1. Los requisitos de tipo funcional se comprueban en el ambiente DEMO y en el video. Los de servicio se comprometen en esta propuesta, y los mixtos tienen además una evidencia visible en la plataforma.

### 2.1 Requisitos de las letras A a I

[PENDIENTE: tabla de los requisitos A.1 a I.9, con la pantalla del ambiente DEMO y el minuto del video de cada uno, tomada de `docs/14-matriz-de-acreditacion.md` al editar el video (T16.1).]

### 2.2 Requisitos de las letras J, K y L

| ID | Requisito | Tipo | Dónde se acredita |
|---|---|---|---|
| J.1 | Capacidad para soportar aproximadamente 500 usuarios | Servicio | Sección 3.3 y anexo A |
| J.2 | Capacidad para gestionar aproximadamente 25.000 tarjetas Gift Card anuales | Servicio | Sección 3.3 y anexo A |
| J.3 | Capacidad para procesar entre 1.500 y 2.500 rendiciones mensuales | Servicio | Sección 3.3 y anexo A |
| J.4 | Capacidad para procesar aproximadamente 18.000 a 30.000 rendiciones anuales | Servicio | Sección 3.3 y anexo A |
| J.5 | Capacidad para soportar un crecimiento mínimo de 30% sobre los volúmenes referenciales | Servicio | Secciones 3.3 y 3.4, y anexo A |
| J.6 | Crecimiento de 30% sin costos adicionales para el Servicio | Servicio | Sección 3.4 |
| J.7 | Escalabilidad sin requerir reemplazos de infraestructura o cambios de arquitectura | Servicio | Secciones 3.1 y 3.4 |
| J.8 | Escalabilidad sin interrupciones relevantes del servicio | Servicio | Secciones 3.4 y 6.1 |
| J.9 | Incorporación de nuevos usuarios, perfiles y unidades organizacionales | Mixto | Sección 3.5. DEMO: `/administracion/usuarios`, `/administracion/roles` y `/administracion/unidades`. Video: bloque 1 |
| J.10 | Incremento de la cantidad de tarjetas administradas y rendiciones procesadas | Mixto | Sección 3.3. DEMO: listados paginados, como `/tarjetas` y `/rendiciones`. Video: bloque 3 |
| J.11 | Incremento de la capacidad de almacenamiento documental | Servicio | Sección 3.4 |
| J.12 | Incorporación de nuevas reglas de negocio, flujos de aprobación y parametrizaciones | Mixto | Sección 3.5. DEMO: `/administracion/flujos`, `/administracion/parametros` y `/administracion/catalogos`. Video: bloque 21 |
| J.13 | Mantención de la trazabilidad histórica e integridad de los registros | Mixto | Secciones 3.6 y 4.4. DEMO: `/auditoria/bitacora` y la ficha de cada tarjeta. Video: bloque 13 |
| K.1 | Servicio formal de soporte técnico durante toda la vigencia contractual | Servicio | Sección 5.1 |
| K.2 | Mesa de ayuda mediante correo electrónico | Mixto | Sección 5.1. DEMO: `/soporte` y el pie de página. Video: bloque 21 |
| K.3 | Plataforma de tickets | Mixto | Sección 5.2. DEMO: `/soporte`. Video: bloque 21 |
| K.4 | Registro de incidencias | Mixto | Sección 5.2. DEMO: `/soporte/nuevo`. Video: bloque 21 |
| K.5 | Seguimiento del estado de cada caso | Mixto | Sección 5.2. DEMO: `/soporte`. Video: bloque 21 |
| K.6 | Identificación del responsable asignado a cada caso | Mixto | Sección 5.2. DEMO: detalle del ticket. Video: bloque 21 |
| K.7 | Historial de atención y cierre de incidentes | Mixto | Sección 5.2. DEMO: detalle del ticket. Video: bloque 21 |
| K.8 | Soporte mínimo de lunes a viernes, en horario hábil, excluidos festivos | Servicio | Sección 5.3. DEMO: `/administracion/parametros`. Video: bloque 21 |
| K.9 | Clasificación de incidentes en crítico, alto, medio y bajo | Mixto | Sección 5.3. DEMO: formulario y detalle del ticket. Video: bloque 21 |
| K.10 | Incidente crítico: respuesta máxima 4 horas hábiles y solución máxima 24 horas hábiles | Mixto | Sección 5.3. DEMO: detalle del ticket. Video: bloque 21 |
| K.11 | Incidente alto: respuesta máxima 8 horas hábiles y solución máxima 3 días hábiles | Mixto | Sección 5.3. DEMO: detalle del ticket. Video: bloque 21 |
| K.12 | Incidente medio: respuesta máxima 1 día hábil y solución máxima 5 días hábiles | Mixto | Sección 5.3. DEMO: detalle del ticket. Video: bloque 21 |
| K.13 | Incidente bajo: respuesta máxima 2 días hábiles y solución máxima 10 días hábiles | Mixto | Sección 5.3. DEMO: detalle del ticket. Video: bloque 21 |
| K.14 | Disponibilidad mensual mínima de 99% | Servicio | Sección 5.4 |
| K.15 | Entrega de informe mensual de disponibilidad | Servicio | Sección 5.4. DEMO: `/soporte/disponibilidad`. Video: bloque 21 |
| K.16 | Comunicación de mantenciones programadas con mínimo 48 horas de anticipación | Mixto | Sección 6.1. DEMO: `/administracion/avisos`. Video: bloque 21 |
| K.17 | Mantenciones realizadas preferentemente fuera del horario laboral | Servicio | Sección 6.1 |
| K.18 | Mantenciones sin afectar la integridad de la información | Servicio | Sección 6.2 |
| K.19 | Mecanismos de respaldo y recuperación ante contingencias | Servicio | Secciones 6.3 y 6.4, y anexo B |
| K.20 | Respaldos periódicos de la información | Servicio | Sección 6.3 |
| K.21 | Procedimientos documentados de recuperación ante fallas | Servicio | Sección 6.4 y anexo B |
| K.22 | Mecanismos que aseguren integridad, disponibilidad y trazabilidad de los datos | Servicio | Secciones 4.4 y 6.5 |
| K.23 | Entrega íntegra de la información al término del contrato, sin costo adicional | Servicio | Sección 7 |
| K.24 | Entrega de base de datos en formato interoperable | Servicio | Sección 7 |
| K.25 | Entrega de documentación asociada a rendiciones y respaldos | Servicio | Sección 7 |
| K.26 | Entrega de reportes históricos | Servicio | Sección 7 |
| K.27 | Entrega de bitácoras de auditoría y trazabilidad | Servicio | Sección 7 |
| L.1 | Configuración y parametrización inicial de la plataforma | Mixto | Sección 8.2. DEMO: `/administracion/parametros`. Video: bloque 21 |
| L.2 | Creación de perfiles de usuario y roles | Mixto | Sección 8.2. DEMO: `/administracion/roles`. Video: bloque 1 |
| L.3 | Configuración de flujos de aprobación | Mixto | Sección 8.2. DEMO: `/administracion/flujos`. Video: bloque 11 |
| L.4 | Parametrización de catálogos, estados y reglas de negocio | Mixto | Sección 8.2. DEMO: `/administracion/catalogos`, `/administracion/estados` y `/administracion/parametros`. Video: bloque 21 |
| L.5 | Carga inicial de datos, cuando corresponda | Mixto | Sección 8.2. DEMO: cargas masivas de tarjetas, usuarios y unidades. Video: bloque 3 |
| L.6 | Ejecución de pruebas funcionales | Servicio | Sección 8.3 |
| L.7 | Puesta en producción de la plataforma | Servicio | Sección 8.4 |
| L.8 | Entrega de manual de usuario | Servicio | Sección 8.5. DEMO: `/ayuda` |
| L.9 | Entrega de manual de administrador | Servicio | Sección 8.5. DEMO: `/ayuda` |
| L.10 | Puesta en producción en plazo máximo de 30 días hábiles desde la fecha establecida en el Acta de Inicio | Servicio | Secciones 8.1 y 8.2 (carta Gantt) |
| L.11 | Capacitación remota para administradores | Servicio | Sección 9 |
| L.12 | Capacitación de administradores con duración mínima de 4 horas | Servicio | Sección 9 |
| L.13 | Capacitación remota para usuarios finales | Servicio | Sección 9 |
| L.14 | Capacitación de usuarios finales con duración mínima de 4 horas | Servicio | Sección 9 |
| L.15 | Capacitación orientada a usuarios de asignación, rendición, revisión y aprobación | Servicio | Sección 9 |
| L.16 | Entrega de presentación utilizada en las capacitaciones | Servicio | Sección 9 |
| L.17 | Entrega de grabación de las sesiones remotas | Servicio | Sección 9 |
| L.18 | Ejecución de capacitaciones dentro de los 10 días hábiles posteriores a la puesta en producción | Servicio | Secciones 8.2 y 9 |

## 3. Arquitectura y capacidad

### 3.1 Componentes

```
Navegador (computador, tableta o teléfono)
        │ HTTPS
   Proxy inverso con TLS
        │
   ┌────┴──────────────────────────────┐      ┌──────────────────────────────┐
   │ Aplicación web                    │      │ Proceso de tareas            │
   │  · pantallas generadas en el      │      │  · alertas y notificaciones  │
   │    servidor                       │      │  · correos y lectura de      │
   │  · acciones con permiso, alcance, │      │    documentos                │
   │    validación y bitácora          │      │  · vencimientos y            │
   │  · descargas y consulta de salud  │      │    verificación de bitácora  │
   └────┬───────────────┬──────────────┘      └───────────┬──────────────────┘
        │               │                                 │
   Base de datos ◄──────┼─────────────────────────────────┘
   PostgreSQL           ├── Almacén de documentos (bucket privado con versionado)
                        ├── Correo electrónico
                        ├── Lectura automática de documentos (OCR)
                        ├── Directorio institucional (inicio de sesión único)
                        └── FirmaGob (firma electrónica avanzada)
```

- **Aplicación web.** Una sola aplicación (Next.js y React) entrega las pantallas y ejecuta las operaciones en el servidor. Toda operación que cambia datos pasa por la misma vía: comprueba la sesión, el permiso y el alcance del usuario, valida los datos, aplica la regla de negocio y registra el evento en la bitácora, todo en una transacción.
- **Base de datos.** PostgreSQL guarda los datos, la cola de tareas y el índice de búsqueda de texto. No tiene puertos expuestos a internet.
- **Proceso de tareas.** Un proceso aparte ejecuta las tareas programadas y en segundo plano: alertas, correos, lectura de documentos, vencimientos y la verificación diaria de la bitácora.
- **Almacén de documentos.** Los documentos de respaldo y los generados por la plataforma se guardan en un bucket privado con versionado de objetos, separado del servidor de la aplicación.
- **Operación.** Los componentes corren en contenedores descritos en un solo archivo de configuración, con usuarios sin privilegios. Un monitor externo consulta la plataforma cada minuto.

### 3.2 Ubicación de los datos

La base de datos y los documentos se alojan en Chile: la aplicación y la base en un servidor en un centro de datos en Chile, y los documentos y los respaldos en un bucket de la región de Santiago.

### 3.3 Capacidad para los volúmenes de referencia (J.1 a J.5, J.10)

| Concepto | Volumen de referencia | Con 30% de crecimiento | Volumen de la prueba |
|---|---|---|---|
| Usuarios | Aproximadamente 500 | 650 | 650 usuarios |
| Tarjetas | Aproximadamente 25.000 al año | 32.500 al año | 32.500 tarjetas |
| Rendiciones | 1.500 a 2.500 al mes; 18.000 a 30.000 al año | 3.250 al mes; 39.000 al año | 39.000 rendiciones |

La plataforma tiene **capacidad para soportar aproximadamente 500 usuarios (J.1)**, **para gestionar aproximadamente 25.000 tarjetas Gift Card anuales (J.2)**, **para procesar entre 1.500 y 2.500 rendiciones mensuales (J.3)** y **aproximadamente 18.000 a 30.000 rendiciones anuales (J.4)**, y **para soportar un crecimiento mínimo de 30% sobre esos volúmenes referenciales (J.5)**.

La capacidad se sostiene con el diseño, no con límites:

- **No existen límites fijos** de usuarios, tarjetas, rendiciones ni documentos (J.10).
- **Todos los listados paginan en el servidor** y filtran en la base de datos, con índices para cada filtro y orden. El tiempo de respuesta no depende de cuántos registros haya.
- **Los reportes se calculan en la base de datos**, y las exportaciones grandes se generan sin cargar todo en el navegador.
- **Las tareas pesadas** (alertas, correos, lectura de documentos) corren en el proceso de tareas, sin demorar a los usuarios.

La prueba de volumen carga 650 usuarios, 32.500 tarjetas y 39.000 rendiciones, y mide estas metas:

| Operación | Meta |
|---|---|
| Abrir un listado paginado | Menos de 1,5 segundos |
| Guardar un gasto | Menos de 1 segundo |
| Indicadores del panel | Menos de 1 segundo |
| Búsqueda de documentos | Menos de 2 segundos |
| Reporte en pantalla | Menos de 5 segundos |
| Exportar 30.000 filas a Excel | Menos de 30 segundos |

Los resultados están en el anexo A.

### 3.4 Crecimiento sin costo, sin cambios de arquitectura y sin interrupciones (J.5 a J.8, J.11)

- **Crecimiento de 30% sin costos adicionales para el Servicio (J.5, J.6).** El precio ofertado incluye la infraestructura, el almacenamiento, los respaldos y el soporte necesarios para operar con los volúmenes de referencia más un 30%. Ese crecimiento no genera cobros adicionales.
- **Escalabilidad sin requerir reemplazos de infraestructura o cambios de arquitectura (J.7).** Los documentos viven en un almacén separado del servidor, de modo que crecer en almacenamiento no toca el servidor. La base de datos usa índices y paginación, y la aplicación y la base crecen aumentando los recursos del mismo servidor (procesador, memoria y disco), con la misma arquitectura.
- **Escalabilidad sin interrupciones relevantes del servicio (J.8).** Ampliar el almacenamiento de documentos no requiere detener el servicio. Ampliar los recursos del servidor se hace en una ventana de mantención avisada con 48 horas de anticipación y fuera del horario laboral (sección 6.1).
- **Incremento de la capacidad de almacenamiento documental (J.11).** El bucket de documentos se amplía según el uso, sin tope fijo, y conserva cada versión de cada archivo.

### 3.5 Incorporación de usuarios, unidades, reglas y flujos (J.9, J.12)

Sin intervención del oferente, el administrador de la plataforma:

- **Incorpora usuarios, perfiles y unidades organizacionales (J.9):** crea usuarios uno a uno o por carga masiva desde Excel o CSV, define perfiles y roles con su matriz de permisos y el alcance de cada uno, y crea unidades organizacionales y centros de responsabilidad.
- **Incorpora reglas de negocio, flujos de aprobación y parametrizaciones (J.12):** configura los flujos de aprobación por niveles, los catálogos, las etiquetas, subestados y transiciones de los estados, y los parámetros de las reglas de negocio (plazos, umbrales de alerta, política de contraseñas, horario de soporte, entre otros). Cada cambio rige desde la operación siguiente y queda en la bitácora.

### 3.6 Trazabilidad histórica e integridad de los registros (J.13)

- **Nada se borra.** Las tarjetas, rendiciones, gastos, documentos, movimientos y eventos no se eliminan: se anulan con motivo o se versionan, y su historia completa queda a la vista.
- **Línea de tiempo de cada tarjeta (A.2).** La ficha de la tarjeta muestra en orden su adquisición, custodia, asignación, entrega, gastos, rendición, revisión, saldos y cierre, con usuario, fecha y motivo de cada paso.
- **Bitácora inalterable también en la base de datos.** El usuario de la aplicación no tiene permiso para modificar ni borrar eventos, un disparador de la base rechaza cualquier intento, y cada evento lleva la huella del anterior (sección 4.4).

## 4. Seguridad

La plataforma sigue cuatro principios: se niega lo que no está permitido de forma expresa, el servidor decide (la interfaz solo oculta), se guarda el mínimo de datos y todo deja rastro.

### 4.1 Autenticación y contraseñas (B.5, B.7, B.8)

- Ingreso con usuario (correo) y contraseña. No hay registro público: las cuentas las crea el administrador.
- Contraseñas guardadas con hash Argon2id, con largo mínimo configurable (12 caracteres al inicio). Se rechaza una contraseña igual al correo o al nombre, y el primer ingreso exige cambiarla.
- Recuperación de acceso con un enlace de un solo uso que vence a los 30 minutos. La respuesta es la misma exista o no la cuenta.
- Bloqueo automático tras 5 intentos fallidos (parámetro) y límite de intentos por dirección IP. El administrador bloquea y desbloquea usuarios, y un usuario bloqueado pierde sus sesiones en el acto.
- Autenticación multifactor e inicio de sesión único con el directorio institucional, según la sección 10.

### 4.2 Sesiones y registro de accesos (B.3)

- La sesión vence por inactividad a los 30 minutos (parámetro) y, en cualquier caso, a las 12 horas. Se revoca al cerrar sesión, al bloquear al usuario y al cambiar la contraseña.
- Cada ingreso, intento fallido, cierre de sesión, bloqueo y recuperación de acceso queda en el registro de accesos, con usuario, fecha, hora, IP y resultado.
- El administrador puede ver y cerrar las sesiones activas de un usuario.

### 4.3 Permisos y alcance (B.1, B.2)

- Cada rol tiene permisos por módulo y acción, y cada asignación de un rol tiene un alcance: la Dirección Nacional, una Dirección Regional o una unidad.
- El permiso y el alcance se comprueban en el servidor en cada operación, consulta, reporte, exportación y descarga. Un registro fuera del alcance del usuario no se muestra, aunque se pida por su dirección.
- Segregación de funciones: quien rinde no revisa su rendición, y nadie cambia sus propios roles.

### 4.4 Bitácora de auditoría (B.4, J.13, K.22)

- Cada creación, edición, cambio de estado, exportación y descarga queda registrada con usuario, fecha, entidad afectada y valores anterior y nuevo, en la misma transacción que el cambio.
- Ningún perfil puede editar ni borrar la bitácora: no existe pantalla ni operación para hacerlo, el usuario de la aplicación no tiene esos permisos en la base de datos y un disparador lo rechaza.
- Cada evento incluye la huella del anterior. Una tarea diaria recorre la bitácora, recalcula las huellas y deja el resultado a la vista: un evento alterado, borrado o insertado fuera de la plataforma se detecta.

### 4.5 Conexión segura y protección de la aplicación (B.6)

- Todo el tráfico va por HTTPS, una petición HTTP se redirige a HTTPS, y la cabecera HSTS está activa por un año.
- Política de seguridad de contenido restrictiva, protección contra la inclusión en marcos ajenos y contra peticiones falsificadas desde otros sitios, y páginas con sesión que no se guardan en cachés compartidas.
- Toda entrada se valida en el servidor contra un esquema, las consultas a la base de datos siempre van parametrizadas, y las exportaciones a Excel neutralizan las fórmulas.
- Ante un error, el usuario ve un mensaje breve con un código de referencia, sin detalles técnicos.

### 4.6 Documentos

- Se aceptan JPEG, PNG, WebP y PDF, comprobando el contenido real del archivo y no su extensión, con un tamaño máximo configurable. Las imágenes se vuelven a codificar, lo que elimina sus metadatos.
- Cada documento se guarda con una clave aleatoria en un bucket privado, con su huella SHA-256, y se entrega solo a través de la plataforma, después de comprobar permiso y alcance. Cada consulta y descarga queda en la bitácora.

### 4.7 Datos personales y confidencialidad

- La información se trata conforme a la Ley N° 19.628 y sus modificaciones, y con la confidencialidad que exigen las bases.
- De los niños, niñas y adolescentes solo se registra un código interno del beneficiario, sin nombre, RUN ni fecha de nacimiento.
- De las tarjetas solo se registra su identificador. Nunca la clave, el PIN ni el código de canje.
- Los correos de alerta no incluyen datos de beneficiarios ni adjuntos: solo el tipo de alerta, el folio y un enlace a la plataforma.
- Los registros del servidor no contienen contraseñas, secretos, contenido de documentos ni texto leído de los documentos.
- Los datos de producción nunca se copian a los ambientes de desarrollo ni de demostración.

### 4.8 Infraestructura y secretos

- Las claves y secretos viven solo en el servidor, distintos para cada ambiente, y nunca en el código, en la base de datos ni en la bitácora.
- Acceso al servidor solo con llave SSH, cortafuegos con solo los puertos web abiertos y actualizaciones de seguridad al día.
- Contenedores con usuario sin privilegios y sistema de archivos de solo lectura. Base de datos sin puerto público y con un usuario de aplicación de permisos mínimos.
- Dependencias de software en versiones exactas y auditadas antes de cada despliegue.

## 5. Soporte y niveles de servicio

### 5.1 Servicio de soporte y mesa de ayuda (K.1, K.2)

- **Servicio formal de soporte técnico durante toda la vigencia contractual (K.1).** El oferente presta soporte técnico durante los 24 meses del contrato desde el Acta de Inicio, y durante su renovación si la hubiera, por correo electrónico y por la plataforma de tickets.
- **Mesa de ayuda mediante correo electrónico (K.2).** La casilla de soporte [PENDIENTE: dirección de la casilla] se publica en la pantalla de soporte y en el pie de página de la plataforma. Cada consulta recibida por correo se registra como ticket, y cada ticket notifica por correo a quien lo creó y a su responsable.

### 5.2 Plataforma de tickets (K.3 a K.7)

La plataforma incluye un módulo de tickets (K.3):

- **Registro de incidencias (K.4):** cualquier usuario registra una incidencia con título, descripción, nivel propuesto y archivos adjuntos.
- **Seguimiento del estado de cada caso (K.5):** abierto, en atención, en espera del usuario, resuelto o cerrado. El usuario puede reabrir un caso resuelto.
- **Identificación del responsable asignado a cada caso (K.6).**
- **Historial de atención y cierre de incidentes (K.7):** cada caso conserva la línea de tiempo de su atención, sus comentarios y su cierre.

### 5.3 Horario, clasificación y tiempos de atención (K.8 a K.13)

- **Horario (K.8).** Soporte de lunes a viernes en horario hábil, de 09:00 a 18:00, excluidos los festivos de Chile. El horario y el calendario de festivos son parámetros de la plataforma y se ajustan al horario que defina el Servicio.
- **Clasificación (K.9).** Todo incidente se clasifica como crítico, alto, medio o bajo. Quien lo registra propone el nivel, con la definición de cada nivel a la vista, y el soporte puede reclasificarlo dejando el motivo.
- **Tiempos máximos (K.10 a K.13).** Al registrar el incidente, la plataforma calcula sus vencimientos en horas y días hábiles, y el detalle del caso muestra si se cumplieron:

| Nivel | Respuesta máxima | Solución máxima | Requisito |
|---|---|---|---|
| Crítico | 4 horas hábiles | 24 horas hábiles | K.10 |
| Alto | 8 horas hábiles | 3 días hábiles | K.11 |
| Medio | 1 día hábil | 5 días hábiles | K.12 |
| Bajo | 2 días hábiles | 10 días hábiles | K.13 |

### 5.4 Disponibilidad e informe mensual (K.14, K.15)

- **Disponibilidad mensual mínima de 99% (K.14).** La plataforma mantiene una disponibilidad de al menos 99% cada mes. Un monitor externo, alojado fuera del servidor de la plataforma, consulta cada minuto el estado de la aplicación y de la base de datos, y avisa al equipo de soporte ante una falla.
- **Informe mensual de disponibilidad (K.15).** Cada mes se publica en la plataforma (`/soporte/disponibilidad`) el informe de disponibilidad generado desde el monitor, con el porcentaje de disponibilidad del mes y las mantenciones programadas.
- La plataforma se protege de las caídas con comprobación automática de salud, reinicio automático de sus componentes y vuelta automática a la versión anterior si una versión nueva no queda operativa (sección 6.2).

## 6. Mantenciones, respaldo y recuperación

### 6.1 Mantenciones programadas (K.16, K.17, J.8)

- **Comunicación de mantenciones programadas con mínimo 48 horas de anticipación (K.16).** El aviso se publica en la plataforma con su inicio, su término y su descripción, y se muestra a todos los usuarios en una franja superior. La plataforma valida la anticipación: un aviso publicado con menos de 48 horas queda marcado «Fuera de plazo».
- **Mantenciones realizadas fuera del horario laboral (K.17).** Las mantenciones programadas se ejecutan fuera del horario laboral del Servicio.

### 6.2 Mantenciones sin afectar la integridad de la información (K.18)

Cada actualización de la plataforma se hace con un solo comando documentado, que:

1. Toma un respaldo completo de la base de datos, cifrado y verificado, antes de aplicar cualquier cambio. Si no puede respaldar, la actualización no se ejecuta.
2. Aplica las migraciones de la base de datos, probadas antes con la batería de pruebas automatizadas y en un ambiente de pruebas.
3. Levanta la versión nueva y comprueba que la aplicación y la base de datos respondan.
4. Si la versión nueva no queda operativa, vuelve sola a la versión anterior.

### 6.3 Respaldos periódicos (K.20, I.9)

| Qué | Cuándo | Dónde | Cuánto tiempo |
|---|---|---|---|
| Base de datos completa | Cada día, a las 02:00, de forma automática | Bucket privado en Santiago, fuera del servidor, cifrado | Los respaldos diarios de los últimos 35 días, y uno mensual durante todo el plazo contractual |
| Base de datos antes de cada mantención | En cada actualización | El mismo almacén | Igual que los diarios |
| Documentos | Al subirse o generarse | Bucket privado en Santiago, con versionado de objetos | Todo el plazo contractual, con cada versión |

- **Cifrado.** Cada respaldo se cifra con AES-256-GCM, que además lo autentica: un respaldo alterado, incompleto o leído con otra clave no se descifra.
- **Verificación.** Cada respaldo se vuelve a leer desde el almacén y se descifra, y su huella SHA-256 se compara con la del original. Solo un respaldo verificado cuenta como válido.
- **Respaldo de información durante el plazo contractual definido (I.9).** Los respaldos de la base de datos y los documentos con sus versiones se conservan durante todo el contrato.

### 6.4 Recuperación ante fallas (K.19, K.21)

- **Mecanismos de respaldo y recuperación (K.19).** El respaldo y la restauración se hacen con scripts propios, probados con pruebas automatizadas y con ensayos de restauración (anexo B).
- **Procedimientos documentados de recuperación ante fallas (K.21).** El procedimiento escrito cubre la versión nueva que no arranca, la actualización que falla, los datos dañados o borrados por error, y la pérdida del servidor. La restauración:
  1. Descifra el respaldo elegido y verifica su huella antes de tocar la base de datos.
  2. Respalda el estado actual, para no perder nada que se necesite de él.
  3. Detiene la plataforma, restaura la base de datos completa, con sus permisos, y aplica las migraciones de la versión vigente.
  4. Levanta la plataforma y comprueba que responda con los datos del respaldo.

### 6.5 Integridad, disponibilidad y trazabilidad de los datos (K.22)

- **Integridad.** Cada documento guarda su huella SHA-256, que la plataforma comprueba al entregarlo. Los documentos que genera la plataforma llevan un código de verificación. La bitácora es inalterable y se verifica cada día (sección 4.4), y los respaldos se verifican al guardarse (sección 6.3).
- **Disponibilidad.** Monitoreo externo cada minuto, respaldos diarios fuera del servidor y un procedimiento de recuperación ensayado.
- **Trazabilidad.** Línea de tiempo de cada tarjeta, trazabilidad de cada documento, bitácora de auditoría y registro de accesos.

## 7. Entrega de información al término del contrato (K.23 a K.27)

Al término del contrato, el oferente entrega al Servicio, sin costo adicional, toda la información de la plataforma (K.23), generada por un script de exportación total:

| Qué se entrega | Formato | Requisito |
|---|---|---|
| Base de datos | SQL estándar y archivos CSV por tabla | K.24 |
| Documentos de las rendiciones y de sus respaldos | Carpetas, con un índice que vincula cada documento a su rendición | K.25 |
| Reportes históricos | Excel y PDF | K.26 |
| Bitácoras de auditoría y trazabilidad | Bitácora completa en CSV, junto con el registro de accesos y el historial de movimientos de las tarjetas | K.27 |

La entrega se hace en el medio que indique el Servicio. Una vez que el Servicio confirme la recepción conforme, el oferente elimina la información de sus servidores y respaldos, deja constancia escrita de ello y mantiene la confidencialidad de la información.

## 8. Plan de implementación

### 8.1 Plazo (L.10)

La puesta en producción se realiza en un plazo máximo de 30 días hábiles desde la fecha establecida en el Acta de Inicio. El plan la ubica en el día hábil 25, de modo que queda dentro del plazo aun si una actividad se extiende.

### 8.2 Actividades y carta Gantt (L.1 a L.5, L.10, L.18)

Días hábiles contados desde la fecha del Acta de Inicio. PP es la puesta en producción.

| N.º | Actividad | Requisitos | Días hábiles | S1 (1-5) | S2 (6-10) | S3 (11-15) | S4 (16-20) | S5 (21-25) | S6 (26-30) | S7 (31-35) |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Reunión de inicio con la contraparte técnica y plan de trabajo detallado | | 1 a 2 | ■ | | | | | | |
| 2 | Habilitación del ambiente productivo en Chile: servidor, base de datos, almacén de documentos con versionado, dominio y certificado, correo, monitor de disponibilidad y respaldo diario | L.7, K.14, K.20 | 1 a 8 | ■ | ■ | | | | | |
| 3 | Configuración y parametrización inicial: parámetros, horario hábil y festivos | L.1 | 3 a 10 | ■ | ■ | | | | | |
| 4 | Unidades organizacionales y centros de responsabilidad | L.1, L.5 | 3 a 10 | ■ | ■ | | | | | |
| 5 | Creación de perfiles de usuario y roles | L.2 | 6 a 12 | | ■ | ■ | | | | |
| 6 | Parametrización de catálogos, estados y reglas de negocio | L.4 | 6 a 12 | | ■ | ■ | | | | |
| 7 | Configuración de flujos de aprobación | L.3 | 8 a 15 | | ■ | ■ | | | | |
| 8 | Carga inicial de datos: usuarios y tarjetas, cuando corresponda | L.5 | 11 a 18 | | | ■ | ■ | | | |
| 9 | Configuración de las integraciones declaradas: inicio de sesión con el directorio institucional, firma electrónica con FirmaGob y correo | | 8 a 20 | | ■ | ■ | ■ | | | |
| 10 | Ejecución de pruebas funcionales y pruebas de aceptación con la contraparte técnica | L.6 | 16 a 23 | | | | ■ | ■ | | |
| 11 | Entrega de los manuales de usuario y de administrador | L.8, L.9 | 20 a 24 | | | | ■ | ■ | | |
| 12 | Respaldo previo, ensayo de restauración y puesta en producción | L.7, L.10, K.18, K.21 | 24 a 25 | | | | | ■ | | |
| 13 | Acompañamiento posterior a la puesta en producción | K.1 | 26 a 35 | | | | | | ■ | ■ |
| 14 | Capacitación de administradores y capacitación de usuarios finales | L.11 a L.18 | PP + 2 y PP + 4 | | | | | | ■ | |

Hitos:

| Hito | Día hábil |
|---|---|
| Plan de trabajo detallado entregado | 2 |
| Ambiente productivo habilitado y respaldado | 8 |
| Configuración y carga inicial terminadas | 18 |
| Pruebas de aceptación terminadas | 23 |
| Puesta en producción | 25 (plazo máximo: 30) |
| Capacitaciones realizadas | A más tardar 10 días hábiles después de la puesta en producción |

- **Configuración y parametrización inicial de la plataforma (L.1)**, **creación de perfiles de usuario y roles (L.2)**, **configuración de flujos de aprobación (L.3)** y **parametrización de catálogos, estados y reglas de negocio (L.4)** se hacen desde las pantallas de administración de la plataforma, con la información que se reúne en la reunión de inicio.
- **Carga inicial de datos, cuando corresponda (L.5)**: usuarios, unidades y tarjetas se cargan con archivos Excel o CSV desde las plantillas de la plataforma, que revisan cada fila e informan los errores antes de guardar.

### 8.3 Ejecución de pruebas funcionales (L.6)

- La plataforma cuenta con una batería de pruebas automatizadas: pruebas unitarias, pruebas de integración contra una base de datos real y pruebas de extremo a extremo que recorren los 13 flujos de las bases en un computador y en dos teléfonos simulados. Se ejecutan antes de cada versión.
- Durante la implementación, el oferente conduce pruebas de aceptación de esos 13 flujos con la configuración y los datos del Servicio, en sesiones con la contraparte técnica, y deja sus resultados en un acta.

### 8.4 Puesta en producción de la plataforma (L.7)

- El despliegue es reproducible con un solo comando documentado: construye la versión, respalda la base de datos, aplica las migraciones, levanta la plataforma, comprueba que responda y, si no queda operativa, vuelve a la versión anterior. Es el mismo procedimiento con que se opera el ambiente DEMO.
- El oferente deja constancia de la puesta en producción en un acta.

### 8.5 Manuales (L.8, L.9)

- **Manual de usuario (L.8):** cubre todos los módulos de uso diario: tarjetas, asignación y entrega, rendición de gastos, revisión y aprobación, saldos y reintegros, reportes, alertas, documentos y soporte.
- **Manual de administrador (L.9):** cubre usuarios, roles, unidades, catálogos, estados, parámetros y flujos de aprobación, además de avisos de mantención y auditoría.
- Ambos se entregan en PDF, se descargan desde la pantalla de ayuda de la plataforma (`/ayuda`) y se actualizan con cada versión.

## 9. Plan de capacitación (L.11 a L.18)

| | Capacitación de administradores | Capacitación de usuarios finales |
|---|---|---|
| Modalidad | Remota, por videoconferencia (L.11) | Remota, por videoconferencia (L.13) |
| Duración | 4 horas como mínimo (L.12) | 4 horas como mínimo (L.14) |
| Participantes | Administradores de la plataforma de la Dirección Nacional y de las Direcciones Regionales | Usuarios de asignación, rendición, revisión y aprobación (L.15), y quienes consultan reportes, alertas y documentos |
| Fecha | Dentro de los 10 días hábiles posteriores a la puesta en producción (L.18); planificada para PP + 2 | Dentro de los 10 días hábiles posteriores a la puesta en producción (L.18); planificada para PP + 4 |

- Las sesiones se realizan en la plataforma de videoconferencia que indique el Servicio, con demostración en vivo sobre un ambiente con datos ficticios.
- **Entrega de presentación utilizada en las capacitaciones (L.16):** la presentación de cada sesión se entrega en PDF.
- **Entrega de grabación de las sesiones remotas (L.17):** cada sesión se graba completa y la grabación se entrega al Servicio.
- La presentación y la grabación se entregan a más tardar dos días hábiles después de cada sesión, junto con los manuales vigentes.

Temario de la capacitación de administradores:

1. Acceso, contraseñas y seguridad de las cuentas.
2. Usuarios: creación individual y carga masiva, bloqueo y desbloqueo.
3. Perfiles y roles: matriz de permisos y alcance por unidad.
4. Unidades organizacionales y centros de responsabilidad.
5. Catálogos, estados y transiciones.
6. Parámetros y reglas de negocio.
7. Flujos de aprobación.
8. Carga masiva de tarjetas.
9. Alertas y notificaciones por correo.
10. Bitácora de auditoría y registro de accesos.
11. Soporte, avisos de mantención y disponibilidad.
12. Preguntas y cierre.

Temario de la capacitación de usuarios finales:

1. Ingreso, contraseña y panel de inicio.
2. Tarjetas: consulta, ficha y trazabilidad.
3. Asignación y entrega: asignar tarjetas, registrar la entrega, confirmar la recepción y obtener los comprobantes.
4. Rendición: crear la rendición, registrar los gastos, adjuntar las boletas y facturas (también con la cámara del teléfono), validar los saldos y enviar.
5. Revisión: bandeja de revisión, aceptar, observar o rechazar gastos y devolver para corrección.
6. Aprobación: aprobar rendiciones, firmar y descargar las actas.
7. Saldos, reintegros, devoluciones de fondos y reemisiones.
8. Alertas y notificaciones.
9. Documentos y búsqueda.
10. Reportes y exportación.
11. Soporte: registrar y seguir un ticket.
12. Preguntas y cierre.

## 10. Funcionalidades adicionales

[PENDIENTE: dejar solo las funcionalidades declaradas en el Anexo 2, que funcionen en el ambiente DEMO al cierre, y agregar el minuto del video de cada una.]

| ID | Funcionalidad | Cómo se comprueba en el ambiente DEMO | Video |
|---|---|---|---|
| O.1 | Integración con Microsoft Entra ID (Azure AD) o sistema corporativo equivalente | «Ingresar con Microsoft» con el usuario de prueba de Entra del documento de credenciales | Bloque 2 |
| O.2 | Autenticación Multifactor (MFA) | Ingreso con la cuenta con segundo factor del documento de credenciales, o activación del segundo factor a un usuario nuevo | Bloque 2 |
| O.3 | Firma electrónica avanzada. El Servicio actualmente cuenta con FirmaGob. | Con el perfil aprobador, «Firmar con FirmaGob» en una rendición aprobada y descarga del acta firmada | Bloque 12 |
| O.4 | Generación automática de actas o comprobantes en PDF | Al crear una asignación, su comprobante en PDF aparece en la pantalla de la asignación, con un código de verificación | Bloque 4 |
| O.5 | Captura de documentos mediante dispositivo móvil | Desde un teléfono, adjuntar una foto a una rendición en borrador | Bloque 7 |
| O.7 | Plataforma responsive para dispositivos móviles | Abrir la plataforma en un teléfono o reducir el ancho de la ventana | Bloque 7 |
| O.8 | OCR para lectura automática de boletas y comprobantes | Adjuntar una de las boletas de ejemplo de `/ayuda` y ver el formulario completarse | Bloque 7 |
| O.9 | Dashboard ejecutivo configurable | «Personalizar panel» en el inicio: agregar, mover y guardar componentes | Bloque 20 |
| O.10 | Indicadores de gestión en tiempo real | Con el panel abierto, registrar una operación con otro perfil y ver cambiar la cifra | Bloque 20 |
| O.11 | Gráficos de uso y ejecución | Sección «Gráficos» del inicio, cambiando el período | Bloque 20 |
| O.12 | Reportes paramétricos | Cambiar la agrupación de un reporte, de «por región» a «por proveedor», y exportarlo | Bloque 15 |
| O.13 | Reportes personalizados | Crear un reporte de gastos por categoría y residencia, guardarlo y exportarlo | Bloque 15 |
| O.14 | Alertas automáticas por correo electrónico | Bandeja de salida con el perfil administrador y «Enviar alerta de prueba a mi correo» | Bloque 17 |
| O.15 | Gestión documental avanzada | Expediente de una rendición, versiones de un documento y descarga del expediente | Bloque 19 |
| O.16 | Búsqueda avanzada de documentos | Buscar el nombre de un comercio de las boletas de ejemplo y filtrar por monto | Bloque 19 |

## 11. Equipo y jefe de proyecto

[PENDIENTE: jefe de proyecto y equipo, con los mismos datos del Anexo 1: nombre, función en el proyecto, experiencia y datos de contacto.]

## Anexo A. Resultados de la prueba de volumen

[PENDIENTE: resultados de la prueba de volumen (tarea T14.3, `docs/operacion/prueba-de-volumen.md`), medidos con 650 usuarios, 32.500 tarjetas y 39.000 rendiciones.]

| Operación | Meta | Resultado |
|---|---|---|
| Abrir un listado paginado | Menos de 1,5 segundos | [PENDIENTE] |
| Guardar un gasto | Menos de 1 segundo | [PENDIENTE] |
| Indicadores del panel | Menos de 1 segundo | [PENDIENTE] |
| Búsqueda de documentos | Menos de 2 segundos | [PENDIENTE] |
| Reporte en pantalla | Menos de 5 segundos | [PENDIENTE] |
| Exportar 30.000 filas a Excel | Menos de 30 segundos | [PENDIENTE] |

Medición preliminar, en el equipo de desarrollo, el 08/12/2026: el listado de tarjetas, con sus filtros y sus opciones, responde en menos de 1,5 segundos con 32.500 tarjetas cargadas.

## Anexo B. Ensayos de restauración

| Fecha | Ambiente | Qué se respaldó y restauró | Duración | Resultado |
|---|---|---|---|---|
| 09/12/2026 | Desarrollo | Base de datos de 46 tablas, con tarjetas, asignaciones, documentos, bitácora y colas de tareas | Respaldo: 11 segundos. Restauración: 43 segundos de trabajo (descifrar y verificar, leer el respaldo, restaurar y aplicar migraciones), más una espera de 8 minutos de la base de datos de desarrollo, que compartían otras pruebas | La base restaurada quedó idéntica a la original, con la cadena de la bitácora íntegra. La plataforma respondió con los datos del respaldo y pasaron las pruebas automatizadas de acceso y de auditoría |
| [PENDIENTE] | Servidor del ambiente DEMO | [PENDIENTE: ensayo en el servidor, `docs/operacion/recuperacion.md`, «Ensayo en el servidor»] | [PENDIENTE] | [PENDIENTE] |

## Notas para la revisión (borrar antes de enviar)

1. **Datos que faltan:** oferente, fecha, casilla de soporte (sección 5.1), video (sección 1), equipo (sección 11), tabla de los requisitos A a I con los minutos del video (sección 2.1), minutos de las opcionales (sección 10), y los resultados de la prueba de volumen (anexo A) y del ensayo en el servidor (anexo B). Buscar `[PENDIENTE`.
2. **Opcionales (sección 10):** dejar solo las que se declaren en el Anexo 2 y funcionen en la DEMO al cierre. Si se recorta O.3, O.13 u O.15 (`docs/02`, regla 4), quitarla también de la actividad 9 de la carta Gantt y del temario (firma de actas).
3. **K.14:** `docs/00` dice que la disponibilidad de 99% no cuenta las mantenciones avisadas y autorizadas. La propuesta no lo menciona, para no agregar una condición: decidir si se cita el texto de las bases.
4. **I.9 y K.20:** la propuesta compromete respaldos fuera del servidor, en un bucket de Santiago, y un respaldo mensual durante todo el plazo contractual. Hoy el bucket no existe (T8.3 `[~]`, persona y T4.1) y la retención mensual es de 24 meses (`RETENCION_DE_RESPALDOS`): si el contrato se renueva, hay que ampliarla.
5. **Sección 7:** confirmar el compromiso de eliminar la información después de la entrega, y el plazo de la entrega si las bases o el foro lo fijan.
6. **Sección 9:** confirmar el ambiente con datos ficticios para las capacitaciones (puede ser el mismo DEMO) y el plazo de dos días hábiles para entregar la presentación y la grabación.
7. **Sección 3.2 y supuesto S-13:** la lectura automática de documentos (O.8) con Google Cloud Vision se procesa fuera de Chile. Decidir si se declara, o si en producción se usa el motor local, según la respuesta del foro.
8. **Respuestas del foro (`docs/13`):** revisar los supuestos que la propuesta afirma, en especial S-02 (datos de niños, niñas y adolescentes), S-08 (horario de soporte de 09:00 a 18:00), S-16 (cómo se acreditan J, K y L) y S-17 (medición de la disponibilidad).
9. **Precauciones de `docs/12`, sección 10:** no agregar condiciones que las bases no contienen, no prometer menos que las bases, usar las palabras del Anexo 1 y afirmar solo lo que se compruebe en la DEMO o se comprometa de forma expresa. Al cierre, comprobar en la DEMO cada ruta de la tabla de la sección 2.2: varias pertenecen a módulos que se construyen después de este borrador.
10. **Formato:** exportar a PDF. La carta Gantt de la sección 8.2 puede pasarse a un gráfico.
