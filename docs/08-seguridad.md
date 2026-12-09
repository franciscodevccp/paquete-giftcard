# Seguridad

## Por qué importa aquí

1. **Es un requisito de admisibilidad.** Los requisitos B.3 a B.8 se comprueban en la DEMO. Un analista de sistemas integra la comisión.
2. **Las multas son altas.** Un incumplimiento de seguridad o de confidencialidad cuesta hasta 10% del valor neto del contrato por cada caso, y es causal de término.
3. **Los datos se relacionan con niños, niñas y adolescentes bajo protección del Estado.** Las bases exigen confidencialidad indefinida sobre las bases de datos personales (numeral 9.12, Ley N° 19.628).
4. **La DEMO queda expuesta.** Las ofertas técnicas son públicas, de modo que las credenciales de la DEMO pueden llegar a terceros. Si la DEMO cae o queda inutilizable, se pierde la acreditación.

## Principios

1. **Denegar por defecto.** Lo que no está permitido de forma explícita, está prohibido.
2. **El servidor decide.** La interfaz solo oculta; no protege.
3. **Guardar lo mínimo.** Dato que no se guarda, dato que no se filtra.
4. **Todo deja rastro.** Lo que no está en la bitácora, no ocurrió.
5. **Nada de seguridad casera.** Contraseñas, sesiones y cifrado se resuelven con las bibliotecas elegidas.

## 1. Autenticación (B.5, B.7, B.8)

| Regla | Detalle |
|---|---|
| Método | Correo y contraseña, con Better Auth. No hay registro público |
| Contraseñas | Hash Argon2id (`@node-rs/argon2`), con los mínimos que recomienda OWASP: 19 MiB de memoria, 2 pasadas y un hilo. Nunca se guardan ni se registran en claro |
| Política | Largo mínimo de 12 caracteres (parámetro). Se rechazan las contraseñas iguales al correo o al nombre |
| Primer ingreso | Cambio de contraseña obligatorio |
| Recuperación | Enlace de un solo uso, con vencimiento de 30 minutos. La respuesta es idéntica exista o no el correo. El código va después de `#` en el enlace: el navegador no lo envía al servidor y no queda en los registros. Una cuenta inactiva o bloqueada no recibe enlace. Restablecer la contraseña cierra todas las sesiones del usuario y levanta el bloqueo temporal por intentos fallidos |
| Intentos fallidos | Bloqueo temporal tras 5 intentos (parámetros). Además, límite por IP: de intentos fallidos en el ingreso y de solicitudes en la recuperación |
| Mensajes | «Correo o contraseña incorrectos». Nunca se indica cuál de los dos falló, ni si la cuenta existe o está bloqueada: bajo el formulario hay un aviso fijo con la regla de bloqueo, igual para todos. Una cuenta bloqueada se rechaza sin revisar la contraseña, pero tardando lo mismo |
| Bloqueo | Un usuario bloqueado o inactivo no puede ingresar y sus sesiones se revocan en el acto |
| Cambio de contraseña | Pide la contraseña actual y revoca las demás sesiones del usuario. La de quien la cambia sigue, con una cookie nueva |
| Segundo factor | TOTP con códigos de respaldo (O.2). El secreto se guarda cifrado |
| Inicio de sesión único | Emisor fijo a un directorio. Sin alta automática. Solo el administrador registra proveedores (O.1) |

## 2. Sesiones (B.3)

| Regla | Detalle |
|---|---|
| Cookie | `HttpOnly`, `Secure`, `SameSite=Lax` y prefijo `__Secure-` |
| Expiración | Por inactividad a los 30 minutos (parámetro) y absoluta a las 12 horas. La vida máxima la fija Better Auth al crear la sesión y no se renueva; la inactividad la revisa `src/proxy.ts` en cada petición, también al navegar sin recargar. La tarea `sesiones.cerrar_vencidas` cierra cada 15 minutos las que nadie volvió a usar |
| Revocación | Al cerrar sesión, al bloquear al usuario, al cambiar la contraseña y cuando el administrador lo pide |
| Visibilidad | El usuario ve sus sesiones abiertas y puede cerrarlas |
| Registro | Cada ingreso, fallo, cierre, expiración y bloqueo va a `RegistroAcceso`, con IP y agente de usuario |

## 3. Autorización (B.1, B.2)

| Regla | Detalle |
|---|---|
| Dónde se comprueba | En **cada** acción de servidor, ruta API y consulta. No basta con `proxy.ts` ni con ocultar el botón |
| Dos comprobaciones | Permiso (¿puede hacer esto?) y alcance (¿puede hacerlo sobre este registro?) |
| Referencias directas | Todo acceso por identificador comprueba que el registro esté dentro del alcance. Si no lo está, responde 404 |
| Listados y reportes | El filtro de alcance se aplica en la consulta, nunca después en memoria |
| Exportaciones y descargas | Mismas reglas que la pantalla de la que salen |
| Segregación | Quien rinde no revisa. Nadie cambia sus propios roles. Ver `docs/03-roles-y-permisos.md` |
| Pruebas | Por cada acción, una prueba sin permiso y otra fuera de alcance |

## 4. Validación de entradas

| Regla | Detalle |
|---|---|
| Esquemas | Toda entrada del usuario pasa por un esquema Zod en el servidor: formularios, parámetros de la URL, filtros y archivos |
| Listas cerradas | Los campos de orden, los filtros y las columnas se validan contra una lista definida en el código |
| Consultas | Solo Prisma. El SQL manual existe únicamente en migraciones, en la búsqueda de documentos y en la lectura de la entrega de información al término (`src/server/entrega/base-de-datos.ts`: solo lee, en una transacción de solo lectura, con los nombres del catálogo entre comillas), y siempre con parámetros. Nunca se concatena texto del usuario |
| Salida | React escapa el contenido. No se usa `dangerouslySetInnerHTML`. El fragmento resaltado de la búsqueda se construye de forma segura |
| Archivos de carga masiva | Límite de filas y de tamaño. Al **exportar** a Excel o CSV, las celdas que empiezan con `=`, `+`, `-` o `@` se neutralizan para evitar fórmulas inyectadas |
| Redirecciones | Solo a rutas internas. El parámetro de retorno tras el ingreso se valida |

## 5. Archivos (E.4, I.5)

| Regla | Detalle |
|---|---|
| Tipos | JPEG, PNG, WebP y PDF. Se comprueba el contenido real con `file-type`, no la extensión |
| Tamaño | 10 MB por archivo (parámetro). Límite también en el proxy. Desde T4.1, la subida (`POST /api/documentos`) rechaza una petición cuyo `Content-Length` supera el máximo antes de leerla |
| Imágenes | Se vuelven a codificar con `sharp`, lo que elimina los metadatos y cualquier contenido incrustado. Hasta 64 megapíxeles (supuesto de T4.1), para que una imagen liviana pero enorme en píxeles no agote la memoria |
| PDF | Se comprueba la cabecera. Se sirven siempre con un tipo de contenido fijo y sin ejecutar nada |
| Nombre | El nombre original se guarda como dato. La clave en el almacén es aleatoria |
| Almacén | Bucket privado, sin acceso público. Versionado activo |
| Entrega | Los archivos se sirven a través de la aplicación, tras comprobar permiso y alcance, con `Content-Disposition`, `X-Content-Type-Options: nosniff` y sin caché compartida. Nunca se entrega una URL pública permanente. Desde T4.1, `GET /api/documentos/<id>` entrega la descarga como adjunto y, con `?vista`, la vista previa en la página, con `frame-ancestors 'self'`: otro sitio no puede mostrarla |
| Archivos sueltos | Si la operación que guardaba un archivo no se confirma, la plataforma lo borra del almacén: nunca llegó a ser un documento (T4.1) |
| Registro | Cada consulta y descarga queda en la bitácora |
| Huella | SHA-256 guardado al subir. Permite verificar la integridad y detectar duplicados |
| Archivos de carga masiva | Excel (`.xlsx`) o CSV en UTF-8, de hasta 1 MB y con el máximo de filas del parámetro. El lector comprueba el contenido, no la extensión: un `.xlsx` debe ser un ZIP que se pueda leer y un CSV, texto UTF-8. Desde T2.3, el archivo original de un lote de tarjetas se guarda en el almacén con clave aleatoria, su nombre como dato y su SHA-256, y confirmar la carga cuenta como una subida (sección 9). Por eso se rechaza completo un archivo de tarjetas con una columna cuyo encabezado nombra la clave, el PIN, el código de canje u otro código secreto (C.7, supuesto de T2.3) |
| Documentos generados | Desde T3.4, PDF que arma la plataforma con `pdfmake`, que no carga URL ni archivos locales. Se guardan con clave aleatoria y su SHA-256, y la base no deja modificar sus filas. Al descargarlo, la plataforma compara el archivo con su huella. El código de verificación es aleatorio (60 bits), y verificarlo exige sesión, `documentos.ver` y alcance sobre el registro |

## 6. Datos personales y confidencialidad

| Regla | Detalle |
|---|---|
| Niños, niñas y adolescentes | Por defecto solo se guarda un código interno del beneficiario. Sin nombre, sin RUN, sin fecha de nacimiento (supuesto S-02) |
| Tarjetas | Solo el identificador. Nunca la clave, el PIN ni el código de canje |
| Funcionarios | Nombre, correo institucional, cargo y unidad. El RUN solo si la firma electrónica lo exige |
| Correos de alerta | No incluyen datos de beneficiarios ni adjuntos. Solo el tipo de alerta, el folio y un enlace |
| Registros del servidor | Sin contraseñas, secretos, tokens, contenido de documentos ni texto leído por el OCR |
| Bitácora | Guarda qué campo cambió y sus valores, salvo campos sensibles, que se registran como «modificado» |
| OCR externo | Google Cloud Vision procesa fuera de Chile. Se puede desactivar con `OCR_PROVEEDOR` y usar el motor local (supuesto S-13) |
| Datos de la DEMO | Totalmente ficticios. Prohibido cargar datos reales |
| Ambientes | Los datos de producción nunca se copian a desarrollo ni a la DEMO |

## 7. Bitácora inalterable (B.4, J.13, K.22)

| Regla | Detalle |
|---|---|
| Solo inserción | Ningún código actualiza ni borra `EventoAuditoria` ni `RegistroAcceso` |
| Base de datos | Un disparador rechaza `UPDATE` y `DELETE`, y el usuario de la aplicación no tiene esos permisos |
| Cadena de huellas | Cada evento incluye la huella del anterior (definición en `docs/04`, «EventoAuditoria»). La única función que escribe eventos es `registrarEnBitacora` (`src/server/auditoria/bitacora.ts`): bloquea la punta de la cadena (`cadena_auditoria`), calcula las huellas, inserta los eventos y mueve la punta, todo en la transacción del cambio |
| Verificación | La tarea `auditoria.verificar_cadena` (diaria, 01:30) recorre la bitácora en orden y recalcula cada huella. La cadena queda alterada si un evento no coincide con su huella, si su huella anterior no es la del evento previo o si el final no coincide con la punta. El resultado queda en `ejecucion_tarea`, la pantalla de la bitácora muestra el último, y una cadena alterada escribe un error en el registro del servidor. La alerta en la plataforma llega con T7.1 |
| Alcance | La cadena delata un evento alterado, borrado o insertado a mano. Quien tenga el usuario dueño de la base podría reescribirla entera: eso lo cubren los respaldos verificados (K.22, T8.3), que guardan copias anteriores fuera del servidor |
| Misma transacción | El evento se escribe en la misma transacción que el cambio |
| Sin pantalla de edición | No existe interfaz ni acción para modificar la bitácora, para ningún rol |
| Prueba | Una prueba de integración intenta actualizar y borrar un evento con el usuario de la aplicación, y espera el rechazo. Otra altera un evento con el dueño de la tabla y espera que la verificación lo encuentre |

## 8. Transporte y navegador (B.6)

| Regla | Detalle |
|---|---|
| HTTPS | Obligatorio de punta a punta. HTTP redirige a HTTPS. Cloudflare en modo completo y estricto. En la DEMO, por ahora, el certificado es de Let's Encrypt en el nginx del servidor y Cloudflare solo resuelve el DNS; el proxy de Cloudflare lo activa la persona: desde T14.2, nginx ya toma la IP real del usuario detrás de él (`docs/operacion/despliegue.md`, «Página de mantención e IP real») |
| HSTS | `Strict-Transport-Security` con vigencia de un año |
| Cabeceras | `Content-Security-Policy` restrictiva con `nonce`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `frame-ancestors 'none'` y `Permissions-Policy` que permite la cámara solo al propio sitio. El nonce, nuevo en cada petición, protege los scripts (`strict-dynamic`); los estilos admiten `'unsafe-inline'` porque React, Radix y sonner usan estilos en línea que un nonce no cubre. Por el nonce, todas las páginas se generan en cada petición |
| Caché | Las páginas con sesión y los documentos llevan `Cache-Control: private, no-store` |
| Falsificación de peticiones | Las acciones de servidor comprueban el origen. Las rutas API que cambian datos comprueban el origen y la sesión |
| Buscadores | La DEMO lleva `noindex`: `<meta name="robots" content="noindex, nofollow">` en cada página, la cabecera `X-Robots-Tag` en cada pantalla y un `robots.txt` que no permite nada (T14.2) |

## 9. Límites de uso

| Punto | Límite inicial |
|---|---|
| Ingreso | 10 intentos fallidos por IP cada 15 minutos. Los ingresos correctos no cuentan: así no se bloquea una oficina cuyos funcionarios salen a internet por una sola IP |
| Recuperación de acceso | 5 solicitudes por IP cada hora |
| Subida de archivos | 60 por usuario cada hora |
| Exportaciones | 30 por usuario cada hora |
| Verificación de documentos | 60 códigos por usuario cada hora (T3.4) |
| Subidas en la DEMO | Tope diario de lo que suben todos los usuarios juntos, `DEMO_TOPE_SUBIDAS_MB_DIA` (1.024 MB si no se fija), contado desde el último reinicio de las 03:00 de Chile: los documentos y los archivos originales de los lotes de carga. El reinicio borra lo subido, así que el disco nunca guarda más que un tope (T14.2) |
| OCR | 200 documentos por día en la DEMO |
| Correo en la DEMO | Solo a los dominios de `DEMO_DOMINIOS_CORREO_PERMITIDOS`, exactos, y hasta `DEMO_TOPE_CORREOS_DIA` correos por día de Chile. Lo que excede queda «Bloqueado en la DEMO» en la bandeja de salida (T7.3) |
| Alerta de prueba por correo | 10 por usuario cada hora (T7.3) |
| Búsqueda y reportes personalizados | Tiempo máximo de consulta y límite de filas |

Los límites de ingreso, recuperación, subida, exportación, verificación y alerta de prueba están en `src/server/limites.ts`; los del correo en la DEMO, en `src/server/correo/limites.ts`. Se cuentan en la memoria del proceso: sirven para un servidor con un solo proceso de aplicación, como la DEMO, y vuelven a cero al reiniciarlo.

## 10. Dependencias y cadena de suministro

| Regla | Detalle |
|---|---|
| Versiones exactas | Sin rangos abiertos. El archivo de bloqueo se sube al repositorio |
| Instalación | `pnpm install --frozen-lockfile` en la construcción de la imagen |
| Antigüedad mínima | `minimumReleaseAge` de 7 días: no se instala nada publicado hace menos |
| Degradación de confianza | `trustPolicy: no-downgrade` |
| Scripts de instalación | Bloqueados, salvo una lista explícita en `allowBuilds` |
| Subdependencias | `blockExoticSubdeps` activo |
| Auditoría | `pnpm audit` antes de cada despliegue. Una vulnerabilidad alta sin mitigación bloquea el despliegue |
| Nuevas dependencias | Se consultan antes. Ver `docs/07-arquitectura-y-stack.md` |
| Herramientas remotas | No ejecutar paquetes al vuelo (`pnpm dlx`, `npx`) sin consultarlo |

Estas opciones de pnpm van en `pnpm-workspace.yaml`.

## 11. Secretos e infraestructura

| Regla | Detalle |
|---|---|
| Secretos | Solo en variables de entorno del servidor. Nunca en el repositorio, en el código, en la base, en la bitácora ni en los registros |
| `.env` | Fuera del repositorio. `.env.example` solo lleva valores falsos |
| Claude Code | Tiene denegada la lectura de `.env` (ver `.claude/settings.json`) |
| Separación | Secretos distintos para desarrollo, DEMO y producción |
| Base de datos | Sin puerto público. Usuario de aplicación con permisos mínimos |
| Servidor | Acceso por llave SSH. Cortafuegos con solo los puertos web. Actualizaciones de seguridad al día |
| Contenedores | Usuario sin privilegios y sistema de archivos de solo lectura |
| Respaldos | Cifrados, fuera del servidor, con restauración ensayada |
| Errores | El usuario ve un mensaje breve con un código de referencia. El detalle queda en los registros del servidor |

## 12. Protección de la DEMO

La DEMO debe seguir operativa desde el 21/12 hasta la adjudicación, aunque alguien la use con mala intención.

| Riesgo | Medida |
|---|---|
| Alguien cambia la contraseña de una cuenta de demostración | Las cuentas marcadas `esCuentaDemo` no pueden cambiar su contraseña ni su correo, activar el segundo factor, ni ser bloqueadas, desactivadas o editadas por otro usuario. Tampoco reciben el enlace de recuperación, y desde la administración nadie les cambia los roles, les fuerza el cambio de contraseña ni les cierra las sesiones |
| Alguien escribe mal a propósito la contraseña de una cuenta de demostración para bloquearla | Las cuentas de demostración no se bloquean por intentos fallidos: su contraseña es pública y el bloqueo no protege nada. Los intentos cuentan para el límite por IP y quedan en el registro de accesos (T14.2) |
| Alguien borra o estropea los datos | No hay borrado físico. Además, el reinicio de las 03:00 vuelve a armar la base con la semilla cada noche (`docs/09-datos-demo.md`, «Reinicio diario») |
| Alguien quita permisos al rol de demostración | Los roles de sistema vuelven a la semilla con el reinicio nocturno |
| Alguien cambia la contraseña del usuario de prueba de Entra | El reinicio nocturno la restablece, o un control diario avisa si el ingreso falla |
| Uso de la DEMO para enviar correo no deseado | Destinatarios limitados a dominios permitidos y tope diario. Todo correo de la plataforma pasa por la bandeja de salida, también los avisos de los tickets (K.2), y el intento bloqueado queda registrado en ella (T7.3) |
| Agotar la cuota de OCR o llenar el almacén | Topes diarios de OCR (T11.1) y de subidas (sección 9). El reinicio borra los archivos que la base nueva no usa |
| Caída del servidor | Monitor externo cada minuto con aviso inmediato al teléfono. Reinicio automático de los contenedores |
| Ataque de fuerza bruta o de carga | Límites de peticiones y protección de Cloudflare. Con el proxy de Cloudflare activo, nginx toma la IP del usuario de `CF-Connecting-IP` solo si la petición llega desde las direcciones publicadas por Cloudflare, para que el límite por IP siga contando a cada persona |
| Carga de datos reales por error | Franja permanente «Ambiente de demostración con datos ficticios» |

Las acciones de administración de la DEMO que no deben ser públicas (reinicio manual, cambios de configuración externa) se hacen desde el servidor, no desde la interfaz. Por lo mismo, los topes de la DEMO son variables de entorno del servidor y no parámetros: la cuenta de administración de la DEMO es pública y podría subirlos.

## 13. Lista de control por tarea

Antes de marcar una tarea como terminada, comprobar lo que aplique:

- [ ] Cada acción nueva usa el cliente de acciones y declara su permiso.
- [ ] El servicio comprueba el alcance sobre el registro concreto.
- [ ] Toda entrada tiene esquema Zod.
- [ ] Hay una prueba sin permiso y una prueba fuera de alcance.
- [ ] La operación escribe en la bitácora dentro de la transacción.
- [ ] No se agregó SQL manual fuera de los lugares permitidos (migraciones, búsqueda de documentos y lectura de la entrega de información).
- [ ] Ningún secreto, contraseña ni dato sensible llega a registros, bitácora o respuestas de error.
- [ ] Los listados nuevos paginan en el servidor y filtran por alcance.
- [ ] Los archivos nuevos pasan por la validación de contenido.
- [ ] No se agregó ninguna dependencia sin consultarlo.
- [ ] Las cuentas de demostración siguen protegidas.

## 14. Revisión de seguridad antes de la entrega (tarea T15.4)

1. Recorrer todas las acciones de servidor y rutas API, y confirmar permiso y alcance.
2. Probar con dos usuarios de regiones distintas el acceso cruzado por URL a tarjetas, rendiciones, documentos y exportaciones.
3. Intentar subir un archivo ejecutable renombrado como imagen o como PDF.
4. Revisar las cabeceras de respuesta de la DEMO.
5. Buscar secretos en el repositorio y en su historial.
6. Ejecutar `pnpm audit`.
7. Intentar modificar la bitácora con el usuario de base de datos de la aplicación.
8. Intentar cada acción prohibida con una cuenta de demostración.
9. Confirmar que un error forzado no muestra detalles técnicos.
10. Restaurar el último respaldo en un ambiente limpio.
