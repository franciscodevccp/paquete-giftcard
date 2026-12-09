# Progreso

Claude Code actualiza este archivo al cerrar cada tarea y al terminar cada sesión. Se carga solo al iniciar. Debe mantenerse corto.

## Estado

- **Fase en curso:** 4. Rendición de gastos. Las fases 2 y 3 están cerradas en el equipo y falta desplegarlas; la DEMO tiene la fase 1. De la fase 0 quedan el monitor externo (T0.5) y T0.7, de la persona
- **Próxima tarea:** T4.2
- **Trabajo en paralelo:** desde el 08/12 avanzan cinco carriles: el 1 en esta copia (fases 4 a 6), el 2 con Soporte (fase 10 y T14.2), el 3 con Reportes (fase 9), el 4 con Alertas (fase 7) y el 5 con Respaldo y propuesta (T8.3 y el borrador de T16.2). Ver `.claude/rules/trabajo-en-paralelo.md`
- **Último despliegue en la DEMO:** 07/12/2026 15:56 (hora de Chile), commit «T0.5: la semilla corre en cada despliegue de la DEMO» (46df3d7), con la fase 1 completa, en https://demo-giftcard.aeroconce.cl
- **Bloqueos:** ninguno
- **Alcance:** 130 requisitos obligatorios y 15 opcionales (93 puntos). La aplicación móvil (O.6) está fuera de alcance.

## Tareas

Marcar `[x]` solo cuando la tarea cumple todos sus criterios de `docs/10-plan-de-trabajo.md` y `pnpm verificar` pasa. Marcar `[~]` si quedó a medias, con una nota en la bitácora de sesiones.

### Fase 0. Base del proyecto (mar 1/12)
- [x] T0.1 Repositorio y herramientas · A.1
- [x] T0.2 Base de datos · J.13
- [x] T0.3 Estructura visual · A.1, O.7
- [x] T0.4 Piezas transversales · B.4, B.6
- [~] T0.5 Despliegue de la DEMO · A.3, B.6, K.14, L.7 · ambos
- [x] T0.6 Colas y tareas programadas · I.1
- [ ] T0.7 Pruebas de viabilidad de los servicios externos · O.1, O.3, O.8, O.14 · persona
### Fase 1. Acceso, usuarios y auditoría (mié 2 y jue 3/12)
- [x] T1.1 Inicio de sesión · B.5, B.3
- [x] T1.2 Contraseñas y recuperación de acceso · B.7
- [x] T1.3 Unidades organizacionales y centros de responsabilidad · J.9, D.1, L.5
- [x] T1.4 Roles, permisos y alcance · B.1, B.2, L.2, J.9
- [x] T1.5 Administración de usuarios · B.1, B.8, B.3, J.9, L.5
- [x] T1.6 Bitácora de auditoría y registro de accesos · B.4, B.3, J.13, K.22
- [x] T1.7 Catálogos, estados y parámetros · L.1, L.4, J.12
### Fase 2. Tarjetas (vie 4 y sáb 5/12)
- [x] T2.1 Registro individual · C.1, C.3, C.4, C.5, C.6, C.7
- [x] T2.2 Estados e historial de movimientos · C.8, C.9, L.4
- [x] T2.3 Carga masiva · C.2, L.5
- [x] T2.4 Listado y ficha · A.2, C.5, C.8, C.9, J.10
### Fase 3. Asignación y entrega (dom 6/12)
- [x] T3.1 Traspaso de custodia · D.6, A.2
- [x] T3.2 Asignación · D.1, D.2, D.4
- [x] T3.3 Entrega y recepción · D.3
- [x] T3.4 Comprobante de asignación en PDF · D.5, O.4
- [x] T3.5 Cadena de custodia · D.6, A.2
### Fase 4. Rendición de gastos (lun 7 y mar 8/12)
- [x] T4.1 Almacén de documentos · E.4, E.5, I.5, I.7
- [ ] T4.2 Rendición y gastos · E.1, E.2, E.3
- [ ] T4.3 Respaldos y captura con el teléfono · E.4, E.5, E.6, O.5
- [ ] T4.4 Validación de saldos y envío · E.8, F.1
- [ ] T4.5 Estados, listado e historial de gastos · E.7, E.9
### Fase 5. Revisión y aprobación (mié 9/12)
- [ ] T5.1 Flujos multinivel · G.1, L.3, J.12
- [ ] T5.2 Bandeja y decisiones · G.2, G.3, G.4, G.5
- [ ] T5.3 Devolución y corrección · G.6, I.4
- [ ] T5.4 Evidencia, acta e historial · G.7, G.8, O.4
### Fase 6. Saldos, reintegros y cierre (jue 10/12)
- [ ] T6.1 Vista de saldos · F.1, F.2
- [ ] T6.2 Reintegros y devoluciones de fondos · F.3, F.4, O.4
- [ ] T6.3 Reemisión · F.5, O.4
- [ ] T6.4 Cierre definitivo · A.2, O.4
### Fase 7. Alertas y notificaciones (vie 11/12)
- [ ] T7.1 Motor de alertas · F.6, F.7, I.1, I.2, I.3, I.4
- [ ] T7.2 Centro de alertas y notificaciones · F.6, F.7, I.1, I.2, I.3, I.4
- [ ] T7.3 Alertas por correo · O.14, K.2
### Fase 8. Repositorio documental y respaldos (vie 11/12)
- [ ] T8.1 Repositorio y consulta histórica · I.5, I.6, I.7
- [ ] T8.2 Trazabilidad documental · I.8
- [~] T8.3 Respaldo y recuperación · I.9, K.18, K.19, K.20, K.21, K.22 · ambos
### Fase 9. Reportes (sáb 12/12)
- [ ] T9.1 Motor de reportes · H.8, H.9, H.10
- [ ] T9.2 Los once reportes · H.1, H.2, H.3, H.4, H.5, H.6, H.7, H.8, H.9, H.10, H.11
- [ ] T9.3 Exportación a Excel y PDF · H.12, H.13
### Fase 10. Soporte, entrega de información y ayuda (dom 13/12)
- [ ] T10.1 Plataforma de tickets · K.2, K.3, K.4, K.5, K.6, K.7, K.9
- [ ] T10.2 Niveles de servicio · K.8, K.10, K.11, K.12, K.13
- [ ] T10.3 Avisos de mantención y disponibilidad · K.15, K.16, K.14, K.17, K.18
- [ ] T10.4 Entrega de información al término · K.23, K.24, K.25, K.26, K.27
- [ ] T10.5 Ayuda y manuales · L.8, L.9 · ambos
### Fase 11. Documentos avanzados (lun 14/12)
- [ ] T11.1 OCR de boletas y comprobantes · O.8
- [ ] T11.2 Gestión documental avanzada · O.15
- [ ] T11.3 Búsqueda avanzada de documentos · O.16
### Fase 12. Panel y reportes avanzados (mar 15/12)
- [ ] T12.1 Indicadores en tiempo real · O.10
- [ ] T12.2 Gráficos de uso y ejecución · O.11
- [ ] T12.3 Panel ejecutivo configurable · O.9
- [ ] T12.4 Reportes paramétricos · O.12
- [ ] T12.5 Reportes personalizados · O.13
### Fase 13. Autenticación avanzada y firma (mié 16 y jue 17/12)
- [ ] T13.1 Autenticación multifactor · O.2
- [ ] T13.2 Integración con Microsoft Entra ID · O.1
- [ ] T13.3 Firma electrónica con FirmaGob · O.3
### Fase 14. DEMO lista (vie 18/12)
- [ ] T14.1 Semilla completa y casos preparados
- [ ] T14.2 Protección de la DEMO
- [ ] T14.3 Prueba de volumen · J.1, J.2, J.3, J.4, J.5, J.10
- [ ] T14.4 Disponibilidad de la DEMO · K.14 · ambos
### Fase 15. Verificación (sáb 19/12)
- [ ] T15.1 Verificación de los 130 requisitos · ambos
- [ ] T15.2 Verificación de las opcionales · ambos
- [ ] T15.3 Pruebas de extremo a extremo · L.6
- [ ] T15.4 Revisión de seguridad · ambos
- [ ] T15.5 Prueba de acceso externo · persona
### Fase 16. Oferta (dom 20 y lun 21/12)
- [ ] T16.1 Video demostrativo · persona
- [~] T16.2 Propuesta técnica · J.6, J.7, J.8, J.11, K.1, K.17, L.7, L.10, L.11, L.12, L.13, L.14, L.15, L.16, L.17, L.18 · ambos
- [ ] T16.3 Anexos · persona
- [ ] T16.4 Documento de credenciales de la DEMO · ambos
- [ ] T16.5 Envío de la oferta · persona

## Supuestos y decisiones nuevas

Anotar aquí cualquier decisión tomada durante el trabajo que no esté en `docs/`. Luego pasarla al documento que corresponda.

- 01/12 · La validación del entorno (`src/server/entorno.ts`) también exige las variables del proveedor elegido y los límites de correo con `ENTORNO=demo`. Fuera de desarrollo rechaza la firma simulada y los secretos de `.env.example` (llevan la palabra «ejemplo»). Si falla, `src/server/arranque.ts` termina el proceso.
- 01/12 · Las pruebas de extremo a extremo levantan `pnpm dev` con los valores de `.env.example`. Con `E2E_URL` apuntan a otro servidor, por ejemplo la DEMO.
- 01/12 · Estilo: Prettier con comillas simples y 100 columnas, sin formatear Markdown ni `docs/`. ESLint suma `no-floating-promises` y `no-misused-promises` con información de tipos. `.gitattributes` fija finales de línea LF. `allowBuilds` deja `esbuild: false`: su script solo verifica un binario que pnpm ya instala.
- **Pendiente:** al desplegar la fase 1 (07/12), `pnpm audit` informa 1 vulnerabilidad crítica y 5 altas. Cinco vienen de la CLI de Prisma 7.9.1, que se usa solo en desarrollo y en las migraciones, sin datos de terceros: `cross-spawn` (tres, solo Windows), y `effect` y `deepmerge-ts` (por `@prisma/config`). La sexta es `mysql2`, que Better Auth importa solo en sus utilidades de prueba. La persona las dio por mitigadas para ese despliegue (`docs/07`, trampas de Prisma 7). Sus padres fijan versiones sin la corrección, así que actualizar el archivo de bloqueo no basta: hay que forzar las corregidas con `overrides` y verificar que la CLI de Prisma siga funcionando.
- Observación: npm marca `eslint` 9.39.5 como obsoleta. Se mantiene porque `docs/07` exige ESLint 9.
- 01/12 · Prisma quedó en 7.9.1 por decisión de la persona: la CLI 7.10.x se publicó sin procedencia y pnpm la rechaza (ver trampas en `docs/07`). **Pendiente:** subir a la versión vigente cuando la CLI vuelva a la publicación confiable (issue prisma/orm#30850).
- 01/12 · Avisos para tareas siguientes, derivados de los permisos de T0.2:
  - T0.5: la imagen que aplica migraciones debe traer el motor de Prisma.
- 01/12 · El motivo de una acción que no se puede deshacer pide al menos 10 caracteres (`src/lib/validaciones.ts`). Las bases no fijan un largo: es un supuesto, y cada diálogo puede pedir otro.
- 01/12 · Avisos para tareas siguientes, derivados de la estructura de T0.3:
  - T7.2: la campana de notificaciones de la barra superior.
  - T10.3: la franja de mantención y la hora estimada de término en `/mantencion`.
  - T14.2: la franja de la DEMO ya aparece con `ENTORNO=demo` dentro de la plataforma; faltan `noindex` y las páginas públicas.
  - O.7 sigue «Pendiente» en la matriz: su criterio exige que los 13 flujos del video pasen en los perfiles de teléfono (T15.3).
- 01/12 · Los mensajes de validación de Zod salen en español (`z.config(z.locales.es())` en el cliente de acciones). Los esquemas igual deben traer su propio mensaje para cada campo.
- 01/12 · DEMO (T0.5) en https://demo-giftcard.aeroconce.cl, con el mecanismo del servidor compartido (ver `docs/07`, «Despliegue», y `docs/operacion/despliegue.md`). Avisos:
  - **Pendiente (persona):** configurar el monitor externo cada minuto con aviso al teléfono y comprobar que avisa al detener la aplicación (`docs/operacion/despliegue.md`, «Monitor externo»). Con eso T0.5 queda completa.
  - Desde el 07/12 la DEMO tiene la fase 1 y pide ingresar. La semilla corre en cada despliegue (ver «Despliegue de la fase 1», más abajo).
  - Para T15.4: el nginx del servidor anuncia su versión (`Server: nginx/1.24.0 (Ubuntu)`). `server_tokens off` es global y afecta a todos los sitios del servidor: decidirlo con la persona.
  - La imagen de migraciones pesa unos 3,4 GB porque lleva todas las dependencias de desarrollo; comparte capas entre versiones. Se puede achicar más adelante.
- 01/12 · Proceso de trabajos (T0.6). Avisos:
  - I.1 tiene dos pruebas con su ID (el proceso agenda en hora de Chile, y la tarea corre y deja registro), pero sigue «Pendiente» en la matriz hasta que T7.1 genere las alertas.
  - T7.1: `alertas.evaluar` y `tarjetas.vencer` se registran en `src/server/trabajos/tareas.ts` y escriben con el `tx` que reciben, también la bitácora (`registrarEnBitacora`). Una tarea diaria usa como franja `inicioDelDiaDe` (`src/lib/fechas.ts`), como `auditoria.verificar_cadena`.
  - T10.3 o T14.4: `/api/salud` no informa el proceso de trabajos, así que el monitor externo no ve si se detiene. Se puede sumar al detalle de salud la última fila de `sistema.latido`.
  - El contenedor `worker` no monta el volumen del almacén: sumarlo cuando una tarea lea o escriba documentos.
  - **Pendiente (persona):** el equipo no tiene `.env`. Para usar `pnpm trabajos`, `pnpm db:sembrar` o `pnpm dev` fuera de las pruebas, copiar `.env.example` a `.env`. Claude Code no edita `.env`.
- 02/12 · Inicio de sesión (T1.1). Decisiones:
  - `better-auth` 1.7.28: la 1.7.29 tiene menos de 7 días y no trae arreglos de seguridad (`docs/07`).
  - No se publica la API HTTP de Better Auth: ingreso y cierre por acciones de servidor (`docs/07`, trampas).
  - Supuesto: el límite por IP cuenta solo los ingresos fallidos, para no bloquear una oficina que sale por una sola IP. Las bases no lo precisan (`docs/08`, sección 9).
  - Supuesto: ante cualquier rechazo, «Correo o contraseña incorrectos.» y un aviso fijo de la regla de bloqueo (`docs/08`, sección 1).
  - `src/server/acceso.ts` queda fuera de `servicios/` porque usa las cabeceras de la petición (`docs/07`, estructura).
  - Los parámetros `seguridad.*` salen de `src/server/parametros.ts` con los valores de `docs/05` hasta T1.7.
  - En desarrollo, Next.js ya no escribe en la consola los argumentos de las acciones (`logging.serverFunctions: false`): mostraba la contraseña.
- 02/12 · Avisos para tareas siguientes, derivados de T1.1:
  - T1.3: `unidadPrincipalId` es un campo adicional de `user`: se declara en `src/server/auth-opciones.ts` y se genera con `pnpm auth:esquema`. La barra superior muestra la unidad.
  - T13.2: montar `/api/auth/[...all]` solo con las rutas del inicio de sesión único (`disabledPaths` para el resto).
- 02/12 · Contraseñas y recuperación (T1.2). Decisiones y avisos:
  - T7.3: con Resend, enviar el correo de recuperación sin que el ingreso espere (por ejemplo, `advanced.backgroundTasks` de Better Auth o la cola `correo.enviar`): hoy se espera el envío, y con un proveedor real la demora delataría qué cuentas existen. Hasta T7.3, en la DEMO la recuperación no envía correos.
  - Después de una acción que cambia la cookie de la sesión (como cambiar la contraseña), Next.js vuelve a dibujar la página con las cabeceras viejas: esas acciones terminan con `redirect` para que la pantalla siguiente se pida con la cookie nueva.
  - Para T15.4: el cambio de contraseña en `/mi-cuenta` no limita los intentos con la contraseña actual equivocada (quien lo intente ya tiene una sesión abierta). Evaluar un límite por usuario.
- 02/12 · Unidades y centros de responsabilidad (T1.3). Decisiones y supuestos:
  - Árbol con ruta materializada (`/nac/r08/rf-041/`). El alcance de un permiso es una lista de rutas raíz, y `exigirAlcance` y `unidadesEnAlcance` comparan por prefijo (`docs/03` y `docs/04`).
  - Supuestos, porque las bases no lo fijan: código de hasta 20 letras, números o guiones; nombre de 3 a 150 caracteres; la Dirección Nacional la crea la semilla y no se desactiva; para desactivar una unidad se desactivan antes sus unidades y centros activos, y para reactivarla su superior debe estar activo.
  - Carga masiva de unidades: se guardan todas las filas o ninguna, hasta 5.000 filas (`src/server/parametros.ts`, a la tabla de parámetros en T1.7) y 1 MB. El superior puede venir en el mismo archivo.
  - `leerParametrosDeListado` valida con Zod los parámetros de la URL (`docs/08`, sección 4). Con eso se cierra el pendiente de T0.3.
- 02/12 · Avisos para tareas siguientes, derivados de T1.3:
  - La portada `/administracion` muestra solo las secciones que existen (`SECCIONES` en su página): cada tarea suma la suya.
  - Fases 2 y 3: al desactivar una unidad, comprobar también que no tenga tarjetas ni asignaciones vigentes (`cambiarEstadoDeUnidad`, que desde T1.5 revisa usuarios y roles).
  - T14.1: un archivo de ejemplo de carga masiva de unidades entre los casos preparados.
  - T15.4: `read-excel-file` no limita el tamaño descomprimido de un `.xlsx`, y un archivo de 1 MB puede expandirse mucho al leerse. Evaluar un límite.
  - En la base local quedaron datos de la revisión a mano: RF-041, RF-200, FAE-201 y el centro CR-041.
- 02/12 · Roles, permisos y alcance (T1.4). Decisiones y supuestos, ya pasados a `docs/03` y `docs/04`:
  - Un rol vale para toda la institución: crearlo, editarlo o desactivarlo exige `admin.roles` de alcance nacional; sin él, «sin permiso». Asignar o quitar un rol exige `admin.usuarios` sobre la unidad de la asignación; fuera de alcance, «no encontrado».
  - Segregación (regla 3): nadie cambia sus propios roles ni un rol que tiene vigente. Para cambiar «Administrador de plataforma» hace falta otra persona con `admin.roles` por otro rol.
  - Un rol de sistema no cambia de nombre ni se desactiva. Uno creado en la plataforma se desactiva solo si nadie lo tiene vigente. Quitar un rol cierra su vigencia y conserva la fila.
  - Supuestos: nombre del rol de 3 a 60 caracteres, único sin distinguir mayúsculas (también en la base), y descripción de hasta 300.
  - El catálogo de permisos se copia a la tabla `permiso` al iniciar el servidor (`src/instrumentation.ts`) y en la semilla.
  - Sin permiso, las pantallas responden 403 con `forbidden()`, que es experimental (`docs/07`). `/sin-permiso` también responde 403.
- 02/12 · Avisos para tareas siguientes, derivados de T1.4:
  - Panel de Inicio: `/inicio` exige solo la sesión, no `panel.ver`. Un usuario sin roles entra a Inicio y su menú muestra solo Ayuda.
  - T14.2: en la DEMO, quien use la cuenta de administración puede cambiar la matriz de los roles de sistema. El reinicio diario debe restaurarla (`docs/09`).
  - Las pruebas de extremo a extremo de administración y de roles crean datos en la base local en cada corrida, y con `E2E_URL` se omiten.
  - Los botones de envío (`BotonEnviar`) se activan cuando React ya maneja el formulario (`useFormularioListo`): en el iPhone, un envío anterior perdía lo escrito. Las pruebas de extremo a extremo esperan el botón activo antes de llenar un formulario.
- 02/12 · Administración de usuarios (T1.5). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/06`, `docs/07`, `docs/08` y `docs/09`:
  - Decisión de la persona: un rol que da algún permiso `admin.*` solo lo asigna o lo quita quien tiene además `admin.roles` con alcance nacional.
  - Supuestos: nadie se bloquea, se desbloquea ni se desactiva a sí mismo; nombre de 3 a 150 caracteres y cargo de hasta 100; «Reactivar» existe aunque las bases no lo piden.
  - La carga masiva no lleva contraseñas: los usuarios quedan activos sin contraseña y definen la suya con «¿Olvidó su contraseña?» o con el enlace que envía el administrador (Better Auth crea la cuenta de contraseña al restablecerla). Se guardan todos o ninguno.
  - «Restablecer contraseña» en la ficha envía el enlace de recuperación: el administrador nunca conoce la contraseña nueva.
  - Las cuentas de demostración las comparten varias personas: Mi cuenta y la ficha no muestran las IP de sus sesiones ni permiten cerrarlas. Sí se desbloquean si las bloquearon los intentos fallidos.
  - `SOBRE_SU_PROPIA_CUENTA` reemplaza la clave de permiso en lo que cualquier usuario hace sobre su propia cuenta (cerrar una de sus sesiones). `cambiarMiClave` sigue como acción pública: necesita las cabeceras y devuelve la cookie nueva.
  - El lector de archivos de carga (`src/server/servicios/archivos-de-carga.ts`) y la pantalla de carga (`src/components/comunes/carga-masiva.tsx`) son comunes a unidades y usuarios: T2.3 los reutiliza para las tarjetas.
- 02/12 · Avisos para tareas siguientes, derivados de T1.5:
  - T14.3: la carga masiva de unidades (T1.3) inserta fila por fila dentro de la transacción. Desde T1.6 tiene un plazo de 30 s: medirla con 5.000 filas y, si hace falta, insertar de una vez como la de usuarios.
  - T14.1: las demás cuentas de demostración de `docs/09`, con `esCuentaDemo` y su unidad principal, y un archivo de ejemplo de carga masiva de usuarios.
  - Las pruebas de extremo a extremo de usuarios crean un usuario en la base local en cada corrida, y con `E2E_URL` se omiten.
- 02/12 · Bitácora de auditoría y registro de accesos (T1.6). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/06`, `docs/07` y `docs/08`:
  - La bitácora y el registro de accesos no se filtran por unidad: los controla solo el permiso. El historial de una ficha lo ve quien ve la ficha (supuesto).
  - Exportación a Excel con `write-excel-file` 4.1.1, que aprobó la persona. Llega hasta 30.000 filas (supuesto). El archivo lleva título, filtros, fecha de emisión y usuario (RN-127), y la exportación queda en la bitácora.
  - El listado de la bitácora no muestra la descripción, para que la tabla quepa en 1.280 píxeles. La descripción está en el detalle del evento y en el historial (`docs/06`).
  - Supuesto: «Desde» y «Hasta» usan el selector de fecha del navegador, que muestra la fecha según el idioma del equipo (dd-mm-aaaa en español de Chile).
  - El cliente de acciones acepta un `tiempoMaximo` de transacción, y las cargas masivas tienen 30 s. Con su bitácora, 5.000 usuarios tardan 3,5 s en este equipo, contra el plazo de 5 s de Prisma.
  - La bitácora inserta sus eventos en lotes de 1.000, uno tras otro, para conservar el orden de la cadena: Prisma divide un `createMany` más grande en partes paralelas (`docs/07`, trampas).
  - Un rol con solo `auditoria.exportar` ve «Auditoría» en el menú, pero `/auditoria` le responde 403: exportar exige además el permiso para consultar.
- 02/12 · Avisos para tareas siguientes, derivados de T1.6:
  - T7.1: la alerta en la plataforma cuando la verificación encuentra la cadena alterada. Hoy queda en `ejecucion_tarea`, en la pantalla de la bitácora y en el registro del servidor.
  - T14.2: en la DEMO, la cuenta de auditoría ve las IP de quienes ingresan con las cuentas compartidas. Decidir si se muestran.
  - T14.3: medir la exportación de 30.000 filas y los filtros de texto de la bitácora (`ILIKE` sin índice) con el volumen de la prueba.
  - Pruebas de extremo a extremo: `elegir` espera que la lista se cierre. En el iPhone, al cerrarse, la lista devolvía el foco a su campo y se perdía lo escrito en el campo siguiente.
- 02/12 · Catálogos, estados y parámetros (T1.7). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/05`, `docs/06`, `docs/07` y `docs/09`:
  - El código define qué catálogos, estados, transiciones y parámetros existen (`src/server/configuracion/`). El servidor los copia a la base al iniciar, y la semilla también, sin pisar lo que cambió el administrador. El administrador no crea catálogos: agrega valores, los edita, los desactiva y los reactiva. Ninguna fila se borra.
  - Supuestos de formato: código de un valor de 2 a 40 caracteres, en mayúsculas y fijo; nombre de 2 a 100, único en su catálogo; orden de 1 a 999; etiqueta de un estado de 2 a 40, única en su entidad; descripción de hasta 300. Los nombres y los rangos de los 23 parámetros están en `docs/05`, sección 11.
  - Un valor que usa la plataforma (`esSistema`, como el tipo documental «Acta») se renombra, pero no se desactiva. Un catálogo conserva siempre un valor activo, salvo el de subestados.
  - Transiciones: las automáticas (RN-07 y RN-09) no se editan, y toda transición manual exige motivo siempre (corregido en la revisión del 07/12). Dos restricciones `CHECK` de la base lo sostienen también.
  - Los parámetros se leen de la base en cada uso, sin guardarlos en memoria: un cambio rige desde la operación siguiente. Si la fila falta o su valor no es válido, rige el valor inicial. Con esto `seguridad.*` y `carga.max_filas` salen de la tabla de parámetros (se cierran los avisos de T1.1 y T1.3). `beneficiario.modo` se muestra y no se edita (S-02).
  - Las listas cerradas (catálogos, estados, transiciones y parámetros) se muestran completas con `TablaCompleta` (`src/components/comunes/tabla-completa.tsx`, con ancho por columna). Los valores de un catálogo sí son un listado paginado (`docs/06`, regla 3).
  - El historial de las fichas (T1.6) ahora parte la descripción: con un nombre de 100 caracteres se montaba sobre la columna «Resultado».
- 02/12 · Avisos para tareas siguientes, derivados de T1.7:
  - T2.1: sumar a `/administracion/catalogos` proveedores, orígenes de adquisición, imputaciones y cuentas contables (`docs/06`). Los formularios ofrecen los valores activos con `opcionesDeCatalogo` y muestran los estados con `etiquetasDeEstados`.
  - T2.2: la máquina de estados aplica `TransicionConfig` (`activa` y `requiereMotivo`) y los subestados de cada estado (`subestadosDeTarjeta`). Toda transición manual pide motivo (en RN-02, la finalidad de la asignación), y las automáticas registran el suyo. Entonces L.4 pasa a «Construido». J.12 espera los flujos de T5.1.
  - T13.1: agregar `seguridad.mfa_obligatorio_roles`, con su pantalla en `/administracion/autenticacion` (`docs/05`, sección 11).
  - T14.2: el reinicio diario de la DEMO también restaura los parámetros, los estados, las transiciones y los valores de los catálogos. En la DEMO, la cuenta de administración puede cambiar los parámetros de seguridad dentro de sus rangos.
  - Las pruebas de extremo a extremo de configuración dejan en la base local un valor desactivado en «Categorías de gasto» por corrida. El parámetro, el estado y la transición que cambian vuelven a su valor al terminar, aunque la prueba falle. Con `E2E_URL` se omiten, salvo el recorrido sin cambios.
- 07/12 · Revisión de T1.7 con contexto limpio: sin bloqueantes, un hallazgo importante y cuatro menores. Correcciones, ya pasadas a `docs/04`, `docs/05` y `docs/06`:
  - Toda transición manual exige motivo y el administrador no lo quita (C.8): RN-02, RN-06, RN-10, RN-11 y RN-12 pasan a «Motivo obligatorio». En RN-02, el motivo es la finalidad de la asignación (D.4). La pantalla de transiciones muestra el motivo como texto y solo edita «Habilitada».
  - La copia de la configuración corre en una transacción, al iniciar y en la semilla. Si una regla del código obliga a reponer un campo del administrador (reactivar un valor de sistema, habilitar una automática o exigir motivo), sube la versión y deja un evento de la plataforma en la bitácora, que se ve con el usuario «Sistema».
  - Los servicios que corren en una transacción leen los parámetros con ella: crear un usuario con contraseña, cerrar las sesiones vencidas y leer un archivo de carga.
- 07/12 · Avisos para tareas siguientes, derivados de la revisión de T1.7:
  - T2.1: un valor de catálogo desactivado solo deja de ofrecerse en la lista. El servidor debe rechazar un valor desactivado, salvo el que el registro ya tenía (por ejemplo, `exigirValorDeCatalogo(tx, clave, id, conservar?)`).
  - T2.1: `opcionesDeCatalogo`, `etiquetasDeEstados` y `estadosDeTarjetaParaElegir` no reciben el contexto del usuario. El supuesto de `docs/03` (fila de catálogos y estados) choca con la regla «Toda consulta de lectura recibe el contexto del usuario». Decidir con la persona: escribir la excepción en `docs/03` y en `.claude/rules/servidor.md`, o pasarles `ctx`.
  - T15.4: las reglas entre parámetros (aviso menor que el plazo, inicio del horario antes del fin) y «un catálogo conserva siempre un valor activo» se revisan sin bloquear las filas. Dos administradores que guardan a la vez pueden romperlas. Bloquear las filas en juego antes de revisar, o usar aislamiento serializable con reintento.
- 07/12 · Despliegue de la fase 1. Decisiones y avisos, ya pasados a `docs/07`, `docs/09` y `docs/operacion/despliegue.md`:
  - La construcción falló dos veces en el servidor, sin cambiar nada, por fallas que venían de T1.1. `next build` revisaba los tipos de `playwright.config.ts`, que importa desde `tests/`: ahora la configuración de las pruebas no entra en la imagen. Y esbuild no empaqueta el binario nativo de `@node-rs/argon2`: ahora queda fuera de `trabajos.mjs` y se carga desde la salida autónoma. `pnpm verificar` no compila la imagen ni empaqueta el proceso de trabajos, así que un error así aparece recién al desplegar: evaluar sumarle `pnpm construir:trabajos`.
  - Decisión de la persona: la semilla corre sola en cada despliegue, después de las migraciones, y nadie escribe la contraseña del administrador. La primera vez el servidor genera `/srv/giftcard/semilla.env`, que solo root puede leer, con una contraseña aleatoria de 24 caracteres. Supuesto: el correo es `administrador@aeroconce.cl`, del dominio de correo de la DEMO. La persona lee la contraseña con `ssh vps2 cat /srv/giftcard/semilla.env`; Claude Code no la lee ni ingresa con ella.
  - **Pendiente (persona):** correr las pruebas de extremo a extremo con sesión contra la DEMO (comando en `docs/operacion/despliegue.md`, «Comprobar»). Las públicas pasaron: 15 en tres perfiles.
  - T14.1: `administrador@aeroconce.cl` es provisoria. Si las cuentas definitivas usan otro correo, esta seguirá existiendo, porque una cuenta de demostración no se desactiva desde la plataforma: decidir qué hacer con ella. Las contraseñas de las demás cuentas pueden generarse en `semilla.env` igual que esta.
  - T14.2: el reinicio diario puede reutilizar el servicio `semilla` y `semilla.env`.

- 07/12 · Registro individual (T2.1). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/05`, `docs/06`, `docs/07` y `docs/10`:
  - Decisión de la persona: las consultas que ofrecen valores de catálogo o etiquetas de estado reciben el usuario y el permiso de la pantalla, y lo comprueban (`opcionesDeCatalogo`, `etiquetasDeEstados` y `estadosDeTarjetaParaElegir`). Se cierra el aviso de la revisión de T1.7.
  - Decisión de la persona: «Editar» y «Ajustar monto» (C.5, RN-16) pasan a T2.4, con la ficha. C.5 sigue «Pendiente» hasta entonces.
  - Proveedores, orígenes de adquisición, imputaciones presupuestarias y cuentas contables se administran en `/administracion/catalogos` con `admin.catalogos` nacional, con historial. Supuesto: el registro crea en el momento un proveedor o un origen con `tarjetas.crear` y cualquier alcance, porque valen para toda la institución.
  - Supuestos de formato (`docs/04`): identificador de 3 a 50 caracteres, sin espacios y en mayúsculas; número de origen igual, de 1 a 40 y único por tipo; códigos de imputación y de cuenta de 2 a 20. Supuestos de fechas y monto (`docs/05`, sección 1.3): la adquisición no es posterior a hoy, no se registra una tarjeta vencida y el monto llega a $999.999.999. La base sostiene el formato del identificador, el monto positivo y el orden de las fechas con `CHECK`.
  - Un proveedor, origen, imputación o cuenta desactivado se rechaza en el servidor, y las tarjetas que ya lo usan lo conservan. El aviso de T1.7 sobre `exigirValorDeCatalogo` pasa a la primera tarea que guarde un valor de catálogo (el subestado de T2.2).
  - Dentro de una transacción, las consultas a `ctx.tx` van una tras otra: con `Promise.all`, `pg` avisa que la conexión ya está ocupada (`docs/07`, trampas de Prisma 7).
- 07/12 · Avisos para tareas siguientes, derivados de T2.1:
  - T2.2: el movimiento «Registro» en el historial de cada tarjeta (C.9), también para las registradas antes de T2.2.
  - T2.2: al desactivar una unidad, `cambiarEstadoDeUnidad` debe rechazar la que custodia tarjetas que no están en un estado final (aviso de T1.3). Ya existen tarjetas.
  - T2.3: la carga masiva aplica las mismas reglas que `registrarTarjeta`: valores activos, fechas, alcance sobre la unidad e identificador único, dentro del archivo y contra la base.
  - T2.4: «Registrar tarjeta» en el listado y el enlace de vuelta en `/tarjetas/nueva`, que hoy no lo tiene porque `/tarjetas` todavía no existe. Después de registrar, ir a la ficha. El enlace a la ficha desde la bitácora (`Tarjeta` en `REGISTROS_DE_LA_BITACORA`). «Editar» y «Ajustar monto» (C.5).
  - T14.1: la semilla crea 4 proveedores, 12 orígenes, 6 imputaciones y 6 cuentas contables (`docs/09`) con los servicios de T2.1.
  - T14.3: el formulario de registro carga todos los valores activos de cada catálogo, sin paginar. Medirlo con el volumen de la prueba.
  - Las pruebas de extremo a extremo de tarjetas crean en la base local un usuario, catálogos y tarjetas por corrida, y con `E2E_URL` se omiten, salvo el recorrido de las pantallas.
- 07/12 · Estados e historial de movimientos (T2.2). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/05`, `docs/06` y `docs/07`:
  - Decisión de la persona: el subestado se elige al bloquear, desbloquear o anular, entre los del estado con que queda la tarjeta, y aparte con «Cambiar subestado», que no cambia el estado. Un cambio de estado sin subestado elegido lo borra.
  - Supuestos: bloquear y anular piden un motivo de su catálogo, y con «Otro» el detalle es obligatorio; desbloquear y «Cambiar subestado» piden un motivo escrito de 10 a 500 caracteres. Desbloquear vuelve al estado que tenía (`estadoPrevio`, que solo guarda una Bloqueada: `CHECK` en la base).
  - `MovimientoTarjeta` es solo de inserción, con permiso y disparador como la bitácora, y se creó sin `documentoId`, que llega con T4.1. La migración agregó el movimiento «Registro» a las tarjetas ya registradas.
  - `tarjetas.vencer` corre a las 00:10 de Chile: una tarjeta que vence el 07-12 pasa a Vencida el 08-12, con su movimiento y su evento a nombre de la plataforma. Una Bloqueada que vence pierde el estado al que volvía.
  - Cada cambio compara y aumenta `version` con `updateMany`: si otra persona cambió la tarjeta, se pide recargar. La prueba deja abierta la transacción del primer cambio y comprueba que el segundo espera la fila y se rechaza.
  - `exigirValorDeCatalogo` rechaza un valor desactivado, salvo el que el registro ya tenía (se cierra el aviso de la revisión de T1.7). Una unidad no se desactiva mientras custodie tarjetas que no estén anuladas ni cerradas (se cierra el aviso de T1.3).
  - `DialogoConFormulario` pasó a `src/components/comunes/`, y `TablaDeHistorial` se separó de `HistorialDeFicha` para las fichas que arman su propio encabezado.
- 07/12 · Avisos para tareas siguientes, derivados de T2.2:
  - T2.4: «Resumen» en `/tarjetas/[id]`, que hoy lleva al historial de movimientos, y el enlace de regreso al listado. Con la ficha y el listado, C.8 y C.9 pasan a «Construido».
  - T3.1 y T3.2: los traspasos, asignaciones y entregas dejan su `MovimientoTarjeta`, y los cambios de estado de otros permisos (RN-02, RN-08) pasan por la misma máquina: hoy `cambiarEstado` (`src/server/servicios/estados-de-tarjeta.ts`) es interna y solo la usan bloquear, desbloquear y anular. La ficha muestra todos los movimientos a quien ve la tarjeta, también los de cuando estaba en otra unidad.
  - T4.2: RN-06 exige que la tarjeta no tenga gastos para anularla. Hoy se anula una Disponible o una Bloqueada sin revisarlo.
  - T14.1: las tarjetas de la semilla se registran con `registrarTarjeta`, para que tengan su movimiento «Registro».
  - T14.3: medir `tarjetas.vencer` con el volumen de la prueba (plazo de 5 minutos; inserta movimientos y eventos en lotes de 1.000).
  - Las pruebas de extremo a extremo de estados crean en la base local un usuario, un proveedor, una orden de compra, catálogos y una tarjeta por corrida y perfil, y con `E2E_URL` se omiten.
- 07/12 · Carga masiva (T2.3). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/05`, `docs/06`, `docs/07`, `docs/08` y `docs/09`:
  - Decisiones de la persona: revisar el archivo no guarda nada, y el lote nace «Confirmado» al cargar, en la misma transacción que las tarjetas y con su archivo original. Del almacén de documentos de T4.1 se adelantó lo mínimo: la interfaz con el adaptador de disco (`src/server/almacenamiento/`), que usa también la DEMO, y la tabla `Documento` con los campos del archivo de un lote.
  - Supuestos: cada fila cumple las reglas del registro individual, y la carga no crea proveedores ni orígenes. El alcance de un lote es la unidad común más baja de sus tarjetas. Anularlo pide un motivo del catálogo y anula sus tarjetas vigentes por la máquina de estados; se rechaza completo si una tarjeta fue asignada alguna vez. Exige además `tarjetas.cambiar_estado` sobre cada tarjeta: sin ese permiso, «sin permiso»; con él, pero sin alcance sobre una tarjeta, el mensaje la nombra.
  - Supuesto (C.7): como el original se guarda, se rechaza completo el archivo que trae una columna para la clave, el PIN, el código de canje, la contraseña, el CVV o el CVC. Las demás columnas ajenas a la plantilla se ignoran.
  - La plantilla trae la hoja «Tarjetas», solo con los encabezados, y la hoja «Instrucciones». Su descarga queda en la bitácora.
  - Las pruebas guardan los archivos en una carpeta temporal del equipo (`vitest.config.mts`), y el desarrollo en `almacen-local/`, que Git ignora.
  - Piezas comunes: `CargaMasiva` sin `destino` ofrece «Cargar otro archivo» y vuelve a leer la página para mostrar lo cargado; `BotonExportar` acepta otro texto, como «Descargar plantilla»; `motivosParaElegir` comprueba el permiso de la pantalla, como las demás consultas de opciones.
- 07/12 · Avisos para tareas siguientes, derivados de T2.3:
  - T2.4: «Carga masiva» en el listado de tarjetas y el enlace de regreso en `/tarjetas/carga-masiva`, que hoy no lo tiene. Desde cada lote, sus tarjetas en el listado filtrado por lote. `LoteCarga` no tiene ficha: la bitácora no enlaza a él.
  - T4.1: completar `Documento` con sus demás campos y vínculos, ampliar su `CHECK` de vínculo, el adaptador de Google Cloud Storage y el volumen del almacén en `worker`. Si la transacción falla después de guardar el archivo, el archivo queda en el almacén sin documento: limpiarlo.
  - T10.5: los archivos C-01 y C-02 se descargan desde `/ayuda` (`docs/09`).
  - T14.1: la semilla crea los valores de los archivos C-01 y C-02 y la tarjeta GC-DEMO-0001 (`docs/09`) sin duplicarlos: en la base local ya los crea la preparación de las pruebas de extremo a extremo (`carga-demo`).
  - T14.2: el reinicio diario de la DEMO también vacía el almacén de documentos.
  - T14.3: medir en la pantalla la vista previa de 5.000 filas.
  - T15.4, por comprobar: Next.js acepta hasta 1 MB por acción de servidor, así que un archivo cercano a 1 MB o mayor lo rechazaría Next.js antes que la plataforma, sin el mensaje «El archivo puede pesar hasta 1 MB.». Vale también para las cargas de unidades y usuarios. Comprobar el tamaño en el navegador antes de enviar, o subir `serverActions.bodySizeLimit`.
  - Las cargas de unidades y de usuarios todavía no registran lotes (`docs/04`).
  - Una celda numérica de Excel con tres decimales exactos (1,234) se lee como miles. Es improbable en un monto en pesos.
  - Pruebas de extremo a extremo en el teléfono: un aviso de éxito tapa el botón del menú, y si Playwright pasa el puntero sobre el aviso, el aviso no se cierra. `menuPrincipal` (`tests/e2e/utilidades/plataforma.ts`) falló así una vez en iPhone, con el equipo cargado, y pasó al repetirla. Para T15.3: esperar a que el aviso se cierre antes de abrir el menú, o mostrar los avisos al pie en el teléfono.
  - Las pruebas de extremo a extremo de la carga crean en la base local un usuario y un lote anulado con dos tarjetas por corrida y perfil, y con `E2E_URL` se omiten.
- 08/12 · Listado y ficha (T2.4). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/05` y `docs/06`:
  - Decisión de la persona: «Ajustar monto» tiene su propio permiso, `tarjetas.ajustar_monto`, separado de `tarjetas.editar`. Un permiso que se separa de otro (`PERMISOS_DE_ORIGEN`, `src/server/permisos/catalogo.ts`) se da una sola vez, cuando se crea en la base, a los roles que tienen el de origen, con un evento de la plataforma por rol. Si el administrador lo quita, no vuelve. En la DEMO pasará al desplegar la fase 2.
  - «Editar» cambia los datos del registro solo antes de la primera asignación: una tarjeta «fue asignada» si tiene un movimiento «Asignación». No cambia la unidad que custodia, que cambia con el traspaso (T3.1). Después rige «Ajustar monto», con motivo, salvo en una tarjeta Anulada, Cerrada, Reemitida o Reintegrada. Todo cambio del monto deja un movimiento «Ajuste de monto» con el monto anterior (`montoAnterior`, con `CHECK`) y el nuevo. `impedimentoParaEditar` (`src/lib/tarjetas.ts`) da el mismo mensaje en la pantalla y en el servidor.
  - Supuesto: hasta la fase 4, el saldo disponible es igual al monto asignado (RN-69 con lo transferido, lo gastado y lo reintegrado en cero).
  - Después de registrar una tarjeta, la pantalla lleva a su ficha.
  - Los filtros por proveedor, unidad y lote usan el tipo `identificador` (UUID, `src/lib/listados.ts`): la consulta los busca dentro del alcance, y uno ajeno no devuelve nada. Supuesto: la exportación trae solo las tarjetas que el usuario ve, y su encabezado no nombra una unidad ni un lote fuera de su alcance.
  - La exportación del listado lee cada relación aparte, una tras otra, por la trampa de Prisma 7 con las relaciones dentro de una transacción (`docs/07`).
  - Se agregaron las etiquetas de la bitácora que faltaban desde T2.3: «Anular lote» y «Descargar plantilla».
  - Piezas comunes: `PaginadorDeListado` y `ContadorDeResultados` (`src/components/comunes/tabla-paginada.tsx`) sirven a los listados que no son tabla, como la trazabilidad. `filtrosDeListado` (`src/server/acciones/definiciones/filtros-de-listado.ts`) lee los filtros de una exportación igual que la pantalla. `eventoDeLaPlataforma` pasó a `src/server/auditoria/bitacora.ts`.
  - Se cierran los avisos de T2.1, T2.2 y T2.3 para T2.4.
- 08/12 · Avisos para tareas siguientes, derivados de T2.4:
  - T3.1: una unidad que custodió antes una tarjeta también la ve (`docs/03`, alcance de «Tarjeta»). Hoy el listado, la ficha, la exportación y las acciones la buscan solo por la unidad que la custodia (`tarjetaVisible` en `src/server/consultas/tarjetas.ts` y `condicionDeTarjetas` en `src/server/consultas/listado-de-tarjetas.ts`).
  - T3.2: la asignación deja el movimiento «Asignación». Con él, «Editar» deja de ofrecerse y el monto cambia solo con «Ajustar monto» (`fueAsignada`, en `src/server/servicios/tarjetas.ts` y en `src/server/consultas/tarjetas.ts`). La asignación suma también la columna «Responsable» al listado y la asignación vigente al «Resumen» (`docs/06`). La prueba de extremo a extremo del listado y la ficha simula la asignación (`simularAsignacionDePrueba`): cambiarla por el flujo real.
  - T4.2 y T6.1: el saldo disponible es hoy el monto asignado (`saldoDisponible: tarjeta.montoInicial`), en `src/server/consultas/listado-de-tarjetas.ts`, dos veces en `src/server/consultas/tarjetas.ts` (encabezado y resumen) y en `src/server/servicios/exportaciones.ts`. Pasarlo a RN-69 con los totales, y que «Ajustar monto» rechace un monto que deje el saldo bajo cero (`docs/05`, sección 1.3).
  - T14.3: la prueba J.10 lee el listado, con sus filtros y sus opciones, sobre 32.500 tarjetas en la base de pruebas, bajo 1,5 s cada consulta. Medirlo en la DEMO con el volumen de la prueba, en la pantalla, y también la exportación de 30.000 filas.
  - Las pruebas de extremo a extremo del listado y la ficha crean en la base local un usuario, catálogos, un proveedor, un origen y una tarjeta asignada por corrida y perfil, y con `E2E_URL` se omiten.
  - Pruebas de extremo a extremo: la primera vez que se abre una pantalla, el servidor de desarrollo la compila y puede tardar más que los 5 s de una comprobación. Al abrir una pestaña o un enlace, esperar su dirección (`waitForURL`) antes de comprobar el contenido. Así falló una vez la pestaña «Trazabilidad» en escritorio.
  - Para T15.3: en iPhone (WebKit), con la suite completa, «Registrar tarjeta» falló una vez con «Load failed» en el navegador y «The destination stream errored while writing data» en el servidor de desarrollo, sin guardar nada en la base: la petición de la acción no llegó a ejecutarse. La prueba esperó la ficha hasta su plazo y falló; pasó 3 veces seguidas al repetirla. Posible causa, sin confirmar: WebKit reusa una conexión que el servidor ya cerró. Si se repite contra la DEMO, revisarlo.
- 08/12 · Revisión de T2.4 con contexto limpio: sin bloqueantes ni importantes, y cinco hallazgos menores confirmados en el código. Decisión de la persona: dejarlos anotados. Quedan para la tarea indicada:
  - T15.4: si el servidor no alcanzó a copiar el catálogo de permisos al iniciar, editar un rol con `tarjetas.editar` y marcarle `tarjetas.ajustar_monto` falla con clave repetida. La sincronización (`darPermisosSeparados`) ya inserta la fila, y `marcarPermisos` (`src/server/servicios/roles.ts`) la inserta otra vez sin `skipDuplicates`. Corregir con `skipDuplicates`, con su prueba.
  - T9.3: la exportación del listado de tarjetas filtra solo por el alcance de `tarjetas.ver`. La «Regla central» de `docs/03` pide también el alcance de `reportes.exportar`; con los roles iniciales no cambia nada. Sumar `unidadesEnAlcance(ctx.usuario, 'reportes.exportar')` al `where` de `exportarTarjetas`, con una prueba de dos roles de alcance distinto, y precisarlo en `docs/03`.
  - T15.3 (360 px): en `/tarjetas`, la primera columna no hace saltos de línea, porque `TableCell` lleva `whitespace-nowrap`. Con un identificador de 50 caracteres, la columna fija tapa las demás: darle `whitespace-normal` y un ancho máximo, como a «Proveedor». En la trazabilidad y en el aviso del lote del listado, un nombre de archivo largo sin espacios desborda la página: agregar `break-words`, y `min-w-0` en el aviso.
  - T3.2: «Editar» y «Ajustar monto» no tienen la prueba de dos cambios simultáneos que llega al `updateMany`. Copiar el patrón de «C.8 cambios simultáneos» (`tests/integracion/estados-de-tarjeta.test.ts`).
  - Observaciones sin cambio: la ficha y la trazabilidad muestran el nombre del archivo del lote aunque el lote esté fuera del alcance de quien ve la tarjeta (la exportación y el aviso del listado lo ocultan). Después de «Editar», el paso «Registro» de la trazabilidad muestra los datos corregidos, y la edición queda en «Historial». La exportación de 30.000 filas corre con el plazo de 5 s de la transacción: medirla en T14.3.
- 08/12 · Decisión de la persona: Claude Code avanza tarea tras tarea sin pedir decisiones ni esperar el visto bueno del plan, y verifica siempre (`pnpm verificar` y las pruebas de extremo a extremo). Ante una ambigüedad aplica la regla 13 de `CLAUDE.md`. Siguen pidiendo autorización subir a GitHub, desplegar en la DEMO y agregar dependencias fuera de `docs/07`.
- 08/12 · Traspaso de custodia (T3.1). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/05`, `docs/06` y `docs/10`:
  - Folio `TRA-AAAA-NNNNNN` que pone la base (`folio_traspaso()` y la secuencia `folio_traspaso_seq`), con el año de Chile. Supuesto: el correlativo no se reinicia cada año.
  - Supuestos: solo tarjetas Disponibles de una misma unidad de origen, de 1 a 500 por traspaso, hacia otra unidad activa, con `asignaciones.traspasar` sobre ambas. Entrega y recibe dos personas distintas y activas, con su unidad principal en el alcance: quien entrega es de la unidad de origen o de una superior, y quien recibe, de la de destino o de una superior.
  - La tarjeta sigue Disponible y conserva su subestado: cambian su custodia y su versión. Si otra persona cambió una de las tarjetas mientras tanto, el traspaso completo se rechaza y pide recargar. Cada tarjeta deja un movimiento «Traspaso de custodia» con las dos unidades, las dos personas, el monto asignado de ese momento y la observación, y un evento; el traspaso deja el suyo.
  - El traspaso nace «Emitido». «Recibido» y «Anulado» existen en el modelo, pero todavía nada los usa (supuesto: las bases no piden confirmar la recepción de un traspaso).
  - El comprobante es la página `/asignaciones/traspasos/[id]`, con «Imprimir» e «Historial». El PDF con código de verificación pasa a T3.4 (O.4), también para los traspasos ya registrados.
  - La unidad de origen de cualquier movimiento sigue viendo la tarjeta (listado, ficha, trazabilidad e historiales), pero solo la unidad que la custodia actúa (`tarjetasVisibles`, `src/server/consultas/visibilidad-de-tarjetas.ts`). Se cierra el aviso de T2.4 para T3.1. Un traspaso se ve con `asignaciones.ver` sobre su unidad de origen o la de destino. Hasta T3.2, `/asignaciones` lleva a los traspasos.
  - La selección de tarjetas se conserva al buscar y al cambiar de página con un proveedor en el `layout.tsx` de `/asignaciones/traspasos/nuevo` (`src/components/asignaciones/seleccion-de-tarjetas.tsx`).
  - Piezas comunes: `periodoEnChile` (`src/lib/fechas.ts`) sirve a la bitácora y a los traspasos; `BotonImprimir` (`src/components/comunes/boton-imprimir.tsx`); `sinDesbordeHorizontal` pasó a `tests/e2e/utilidades/plataforma.ts`. `limpiarBase` reinicia también las secuencias de los folios, para que las pruebas los conozcan.
- 08/12 · Avisos para tareas siguientes, derivados de T3.1:
  - T3.2: reutilizar la selección de tarjetas (`ProveedorDeSeleccionDeTarjetas`, `CasillaDeTarjeta` y `SeleccionarPagina`). La asignación la hace solo la unidad que custodia la tarjeta: `accionesPosibles` ya decide con su ruta.
  - T3.4: el comprobante de traspaso en PDF, generado solo, también para los traspasos ya registrados (`docs/10`).
  - T3.5: la pestaña «Cadena de custodia» lee los movimientos «Traspaso de custodia» (quién entrega y quién recibe, y el folio por `referenciaId`). D.6 sigue «Pendiente» hasta entonces, y A.2 hasta T6.4.
  - T14.3: el listado de tarjetas filtra ahora también por la unidad de origen de sus movimientos (`OR` con `movimientos some`, con el índice `movimiento_tarjeta_unidad_origen_id_idx`). La prueba J.10 sigue bajo 1,5 s; medirlo en la DEMO con el volumen. El formulario de traspaso carga todas las personas activas del alcance: con alcance nacional, medirlo y, si hace falta, buscar por nombre en el servidor.
  - Las pruebas de extremo a extremo del traspaso crean en la base local, por corrida y perfil, un usuario, dos unidades bajo el Biobío, dos personas, 27 tarjetas y un traspaso, y con `E2E_URL` se omiten.
- 08/12 · Revisión de T3.1 con contexto limpio: sin bloqueantes, un hallazgo importante y tres menores. Se corrigieron en T3.2 el importante y uno de los menores, y los otros dos quedan para la tarea indicada:
  - Importante, corregido: el año del folio salía del reloj real de PostgreSQL, y las pruebas, que fijan la fecha, habrían fallado desde el 01-01-2027. Ahora un disparador `BEFORE INSERT` (`folio_con_el_anio_de_su_fecha`) toma el año, en Chile, de la fecha del propio registro, y el correlativo ya no se corta después de 999.999. Lo prueban el cambio de año en Chile y un folio de siete cifras, en traspasos y asignaciones (`docs/04`, «Convenciones»).
  - Menor, corregido: el traspaso comparaba el estado y la custodia de cada tarjeta, pero no su versión, como dice `docs/05`. Ahora la compara, con la prueba de un «Cambiar subestado» simultáneo.
  - T15.4: el traspaso y la asignación leen si la unidad de destino está activa sin bloquear su fila, y la desactivación cuenta las tarjetas que custodia sin ver un traspaso o una asignación que aún no se confirma. Si corren a la vez, una unidad desactivada queda custodiando tarjetas. Es improbable, porque una unidad con usuarios activos no se desactiva. Tomar la fila del destino con un `updateMany` que exija `activa: true` y aumente su versión, o usar aislamiento serializable.
  - T15.3 (360 px): `CasillaDeTarjeta` (`src/components/asignaciones/seleccion-de-tarjetas.tsx`) y la tabla del comprobante de traspaso dejan la primera columna fija con `whitespace-nowrap`. Con un identificador de 50 caracteres, la columna tapa el monto. Es el mismo hallazgo de T2.4 en `/tarjetas`, y alcanza también al paso 1 de la asignación. Darles `whitespace-normal` y un ancho máximo, como las tablas de confirmación y de detalle de la asignación.
- 08/12 · Asignación (T3.2). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/05`, `docs/06`, `docs/07` y `docs/10`:
  - Se asignan tarjetas Disponibles y sin vencer de una sola unidad de origen, la que las custodia, de 1 a 500. Una tarjeta que vence hoy todavía se asigna. Exige `asignaciones.crear` sobre la unidad de origen y la transición RN-02 habilitada.
  - El centro de responsabilidad (D.1) es uno activo de la unidad de origen o de una que depende de ella, y su unidad pasa a custodiar las tarjetas. El responsable (D.2) es una persona activa del alcance, de esa unidad o de una superior. Para llevar tarjetas a otra rama del árbol, primero se traspasan.
  - El beneficiario (D.2, S-02) es opcional y va por tarjeta, solo con su código interno (`NNA-000123`: de 2 a 10 letras, un guion y de 1 a 12 dígitos, en mayúsculas, con `CHECK` en la base). Así el campo no admite un nombre ni un RUN. Un código nuevo se registra en la unidad de destino.
  - La finalidad (D.4) es un valor activo de «Finalidades de asignación» y hace de motivo de RN-02. Con «Otro», el detalle es obligatorio, de 10 a 500 caracteres.
  - La asignación nace «Emitida», con folio `ASG-AAAA-NNNNNN` que pone la base, y guarda por tarjeta el beneficiario y el monto asignado de ese momento. Cada tarjeta pasa a Asignada sin subestado, compara y aumenta su versión, y deja su movimiento «Asignación» y su evento. Si otra persona cambió una tarjeta mientras tanto, la asignación completa se rechaza.
  - «Anular asignación» (RN-08, RN-33) exige `asignaciones.anular` sobre la unidad de origen y un motivo del catálogo nuevo «Motivos de anulación de asignación». Las tarjetas vuelven a Disponible en la unidad de origen, con su movimiento, y se pueden asignar de nuevo. Una tarjeta cuya asignación se anuló «fue asignada»: «Editar» no vuelve.
  - La base sostiene una asignación vigente por tarjeta (índice único parcial), el monto positivo y los datos de la anulación. La aplicación solo puede cambiar la columna `activa` de `asignacion_tarjeta` (privilegio por columna).
  - El asistente lleva el paso en la URL y guarda lo elegido y lo escrito en el `layout.tsx` de `/asignaciones/nueva`: recargar la página lo descarta. «Asignar» en la ficha abre el asistente con la tarjeta elegida. `/asignaciones` es ahora el listado de asignaciones, con las pestañas «Asignaciones» y «Traspasos de custodia». La ficha muestra la asignación vigente en «Resumen», y el listado y la exportación de tarjetas suman la columna «Responsable».
  - Trampa nueva (`docs/07`): con el adaptador de Next.js, nuqs pierde un cambio de la URL pedido al montar una pantalla a la que se llegó con un enlace. La tarjeta elegida desde la ficha se quita de la URL con `router.replace` de Next.js. Lo detectó la prueba de extremo a extremo.
  - Se cierran los avisos de T2.4 para T3.2: «Editar» deja de ofrecerse con el movimiento «Asignación», «Editar» y «Ajustar monto» tienen su prueba de dos cambios simultáneos, y las pruebas de extremo a extremo asignan con el servicio real (`asignarTarjetaDePrueba`).
- 08/12 · Avisos para tareas siguientes, derivados de T3.2:
  - T3.3: «Registrar entrega» y «Confirmar recepción» en `/asignaciones/[id]` (los estados «Entregada» y «Recibida» ya existen). Con la entrega llegan la custodia de la persona, la fecha de entrega y el plazo de rendición (RN-30, S-04). Decidir si una asignación Entregada o Recibida se anula: hoy `anularAsignacion` rechaza solo la ya anulada y revisa que sus tarjetas sigan Asignadas en la unidad de destino.
  - T3.4: el comprobante de asignación en PDF, generado solo, también para las asignaciones registradas desde T3.2 (`docs/10`).
  - T3.5: la cadena de custodia suma los movimientos «Asignación» y «Anulación de la asignación», y la custodia de la persona que llega con T3.3.
  - T4.2: «Anular asignación» exige además que sus tarjetas no tengan gastos (RN-08, RN-33).
  - T14.1: el caso C-03 (`GC-DEMO-0001` a `0010`, Disponibles en el Biobío) con un centro de responsabilidad del Biobío y su responsable, para asignarlas en el video. La prueba de integración de C-03 ya las asigna con el servicio real.
  - T14.3: el asistente carga todas las personas activas del alcance para «Responsable» y todas las unidades con tarjetas disponibles para «Unidad de origen». Con alcance nacional, medirlo con el volumen de la prueba, igual que el listado de asignaciones.
  - Pruebas de extremo a extremo: los avisos de éxito se cierran a los 4 s, y la primera vez el servidor de desarrollo puede tardar más en compilar la pantalla siguiente. Las pruebas de traspaso y asignación buscan el aviso apenas se confirma, antes de esperar la pantalla nueva. Las demás que esperan un aviso después de navegar pueden fallar igual: corregirlas si fallan.
  - Las pruebas de extremo a extremo de la asignación crean en la base local, por corrida y perfil, un usuario, una unidad bajo el Biobío con su centro de responsabilidad, una persona, tres tarjetas y una asignación anulada, y con `E2E_URL` se omiten.
  - La base local acumula los datos de cada corrida (219 unidades al cerrar T3.2), y las pruebas largas se vuelven más lentas. La de la bitácora (T1.6) superaba su plazo de 30 s en iPhone con el equipo cargado y ahora usa `test.slow()`. Si otra vuelve a superarlo, revisar si conviene recrear la base local con la semilla (pedir autorización: borra datos).
- 08/12 · Revisión de T3.2 con contexto limpio: sin bloqueantes ni importantes, y seis hallazgos menores. Se corrigieron todos en T3.3, ya pasados a `docs/03`, `docs/04` y `docs/05`:
  - El código de un beneficiario era único en toda la institución, y una asignación podía enlazar el beneficiario de otra unidad. Ahora es único dentro de su unidad (índice de `unidadId` y `codigo`): se busca y se registra en la unidad de destino, con su evento en la bitácora.
  - El evento de cada tarjeta, al asignarla y al anular su asignación, no registraba el subestado que perdía. Ahora lo registra.
  - Una tarjeta que se anulaba (RN-06, desde Bloqueada) seguía en su asignación vigente. Ahora sale de ella en la misma transacción, y la asignación sigue con las demás.
  - A 360 píxeles, una etiqueta o un dato largo sin espacios, como un identificador de 50 caracteres, desbordaba el asistente y los detalles. Ahora se parte (`[overflow-wrap:anywhere]` en las etiquetas de `formulario.tsx` y en los datos de los detalles).
  - «Detalle de la finalidad» advierte que no se escriben nombres ni RUN de niños, niñas o adolescentes.
  - Tres pruebas de la anulación no empezaban con el ID del requisito: ahora llevan D.1.
- 08/12 · Entrega y recepción (T3.3). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/05` y `docs/06`:
  - «Registrar entrega» se hace una vez por asignación, con todas sus tarjetas vigentes, mientras está «Emitida», con `asignaciones.registrar_entrega` sobre la unidad de destino, que custodia las tarjetas; fuera de ella, «no encontrado». Todas deben estar Asignadas: una Bloqueada se desbloquea antes, y una Vencida no se entrega.
  - Supuestos: la fecha de entrega es un día de Chile entre el de la asignación y hoy, así que se puede registrar después; quien entrega es una persona activa del alcance, distinta de quien recibe, de la unidad que custodia las tarjetas o de una superior; quien recibe es el responsable de la asignación, con la cuenta activa (si no la tiene, se anula la asignación y se asigna a otra persona).
  - S-04: la fecha límite de rendición es la fecha de entrega más `rendicion.plazo_dias` días corridos (30 al iniciar), con el valor vigente al registrar la entrega. Se guarda en la asignación y en cada tarjeta, junto con la persona a cargo (`responsableCustodiaId`) y la fecha de entrega: un cambio posterior del parámetro no mueve las fechas ya calculadas.
  - La asignación pasa a «Entregada», y cada tarjeta sigue Asignada en la misma unidad, con su movimiento «Entrega» (de quien entrega a quien recibe) y su evento. Ambas comparan y aumentan su versión: si otra persona cambió algo mientras tanto, la entrega completa se rechaza y pide recargar.
  - «Confirmar recepción» (RN-31) la hace solo quien recibió, con `asignaciones.confirmar_recepcion` sobre la unidad de destino, y deja la asignación «Recibida». No cambia las tarjetas ni su versión: cada una deja un movimiento «Recepción» como evidencia. Se confirma aunque una tarjeta se haya bloqueado después de la entrega.
  - Una asignación «Entregada» o «Recibida» también se anula (RN-33): sus tarjetas vuelven a Disponible sin persona a cargo, fecha de entrega ni plazo, y la asignación conserva los datos de la entrega y de la recepción.
  - La base sostiene con `CHECK` la entrega completa o ausente, dos personas distintas, el plazo posterior a la entrega, la entrega y la recepción según el estado de la asignación, y los datos de los movimientos «Entrega» y «Recepción».
  - Pantallas: el listado de asignaciones suma «Fecha de entrega» y el filtro «Responsable» con «A mi cargo»; el detalle, las secciones «Entrega» y «Recepción» con sus acciones; la ficha de la tarjeta, «A cargo de» y la entrega en la asignación vigente, y la trazabilidad, los pasos «Entrega» y «Recepción».
  - Se cierran los avisos de T3.2 para T3.3.
- 08/12 · Revisión de T3.3 con contexto limpio: sin bloqueantes, dos hallazgos importantes y tres menores, todos corregidos en un commit aparte y ya pasados a `docs/05` y `docs/06`:
  - Importante: una tarjeta que vencía antes de la entrega dejaba la asignación sin entrega ni anulación posibles. Ahora «Anular asignación» acepta tarjetas Vencidas: vuelven a la unidad de origen y siguen Vencidas, y la entrega pide anular y asignar de nuevo las demás.
  - Importante: «Registrar entrega» hacía caer la página al escribir un año fuera de 2000 a 2100 (por ejemplo, al teclear el año en el campo de fecha). Ahora el plazo se anticipa solo con una fecha válida (`anticipoDelPlazo`, `src/lib/asignaciones.ts`).
  - Menor: la entrega revisaba el vencimiento por el estado. Ahora también por la fecha, aunque la tarea diaria todavía no venza la tarjeta.
  - Menor: la salida de una tarjeta de su asignación (RN-06) no aumentaba la versión de la asignación. Ahora la aumenta, y un diálogo abierto antes pide recargar.
  - Menor: el detalle decía «Pendiente» en una asignación anulada después de la entrega, y ofrecía acciones sin tarjetas vigentes. Ahora dice que no corresponden, no las ofrece y, con una tarjeta Bloqueada o Vencida, dice qué impide la entrega (`impedimentoParaEntregar`, el mismo mensaje en el detalle y en el servidor).
- 08/12 · Avisos para tareas siguientes, derivados de T3.3:
  - T3.4: el comprobante de asignación en PDF puede mostrar la entrega y la recepción cuando ya ocurrieron (`DatosDeLaEntrega`, en `src/server/consultas/asignaciones.ts`).
  - T3.5: la cadena de custodia suma los movimientos «Entrega» (quién entrega y quién recibe) y «Recepción», con el folio por `referenciaId`. RN-34: cada eslabón comienza donde terminó el anterior.
  - T4.2: RN-32 (una tarjeta sin `fechaEntrega` no admite gastos), RN-36 (la fecha de utilización no es anterior a la entrega) y RN-33 («Anular asignación» exige que sus tarjetas no tengan gastos). La rendición la hace la persona a cargo (`responsableCustodiaId`).
  - T6.2 y T6.3: una tarjeta que vence antes de entregarse ya no deja la asignación sin salida (revisión de T3.3): la asignación se anula, y la Vencida vuelve a la unidad de origen sin cambiar de estado. Una que vence después de la entrega sigue en la asignación, a cargo del responsable: su reintegro o su reemisión deben decidir si sale de ella. RN-84: la reemisión hereda el responsable y la fecha límite.
  - Una asignación cuyas tarjetas se anularon todas queda «Emitida» o «Entregada», sin tarjetas vigentes ni acciones. Decidir en T6.4 si se cierra sola.
  - T7.1: las alertas «Plazo por vencer» y «Plazo vencido» (`docs/05`, alertas) leen `fechaLimiteRendicion` de la tarjeta.
  - T14.1: el caso C-04 (`GC-DEMO-0100`, entregada a la cuenta `responsable`, sin gastos) se asigna y se entrega con los servicios reales, para que tenga sus movimientos y su plazo.
  - T14.3: «Quién entrega» carga todas las personas activas del alcance de la unidad de destino y de sus superiores; con alcance nacional incluye a toda la Dirección Nacional. Medirlo con el volumen de la prueba, como las listas de personas del traspaso y de la asignación.
  - B.4 (T1.6), corregido en un commit aparte después de T3.3: el detalle de un evento mostraba con su clave 37 datos que no estaban en `CAMPOS` (`src/lib/auditoria.ts`), como `centroDeResponsabilidad` o `montoInicial`. Ahora cada uno tiene su nombre visible, y una prueba unitaria lo comprueba para todas las claves en uso: un servicio que guarde una clave nueva debe sumarla a `CAMPOS` y a esa prueba.
  - Pruebas de extremo a extremo: la de estados y transiciones (L.4) no se repite en paralelo (`--repeat-each`): las dos copias editan el estado «Disponible», y la segunda recibe, como corresponde, el aviso de cambio simultáneo. Repetirla de a una.
  - Las pruebas de extremo a extremo de la entrega crean en la base local, por corrida y perfil, un usuario, una unidad bajo el Biobío con su centro, dos personas, dos tarjetas y una asignación recibida, y con `E2E_URL` se omiten. Para probar a 360 píxeles se usa una configuración temporal de Playwright con el perfil Android a ese ancho, que se borra al terminar.
- 08/12 · Comprobante de asignación en PDF (T3.4). Decisiones y supuestos, ya pasados a `docs/02`, `docs/03`, `docs/04`, `docs/05`, `docs/06`, `docs/07` y `docs/08`:
  - La plataforma genera sola tres documentos en PDF: el comprobante de asignación al asignar, el acta de entrega al registrar la entrega y el comprobante de traspaso de custodia al traspasar. Los demás documentos de O.4 llegan con su módulo (T5.4, T6.2, T6.3 y T6.4), así que O.4 sigue «Pendiente».
  - Se generan apenas se confirma la operación, fuera de su transacción, con el nuevo `despues` del cliente de acciones: un error del almacén o del motor no deshace la asignación, la entrega ni el traspaso. Queda en el registro del servidor y en la bitácora (resultado «Error», a nombre de la plataforma), el detalle muestra el documento «pendiente», y se genera al iniciar el servidor, igual que los de los registros anteriores a T3.4.
  - Un documento por registro y plantilla, que nunca se sobrescribe: la aplicación no tiene `UPDATE` sobre `documento`, y la base sostiene con `CHECK` la plantilla según su registro, el formato del código y de las huellas, y que un documento generado traiga su código, su contenido y su huella. El documento describe el registro como se emitió; la verificación muestra además su estado actual.
  - Supuestos: código de verificación de 12 caracteres al azar en base 32 de Crockford (`7KQ2-M9XD-4TRA`), que se lee sin espacios, guiones ni mayúsculas, y con la O como 0 y la I y la L como 1. La huella del contenido es el SHA-256 del JSON canónico de sus textos, guardados con el documento. Verificar exige sesión, `documentos.ver` y alcance sobre el registro (fuera de él, «no encontrado»), hasta 60 códigos por hora; descargar exige `documentos.descargar` y rechaza un archivo que ya no coincide con su huella.
  - El QR lo dibuja `pdfmake`, que ya estaba en `docs/07`: no se agregó ninguna dependencia. Corre fuera del empaquetado de Next.js, sin cargar URL ni archivos locales, y sin ligaduras (el texto copiado perdía letras).
  - Piezas comunes: `despues` en `src/server/acciones/cliente.ts`; `descargaDeArchivo` y `respuestaDeOtroSitio(que)` en `src/server/exportaciones/respuesta.ts`; `BotonExportar` con `mensajeDeExito`; `DocumentosDelRegistro` (`src/components/documentos/`).
- 08/12 · Avisos para tareas siguientes, derivados de T3.4:
  - T4.1: completar `Documento` con sus demás campos. La aplicación no puede modificar sus filas: si la anulación o las versiones lo necesitan, darle privilegio por columna (como `asignacion_tarjeta.activa`). El contenedor `worker` sigue sin el volumen del almacén. Si dos procesos generan a la vez el mismo documento, la base rechaza el segundo y su archivo queda en el almacén sin fila: sumarlo a la limpieza de archivos huérfanos.
  - T5.4, T6.2, T6.3 y T6.4: cada documento nuevo suma su plantilla a `PLANTILLAS_DE_DOCUMENTO` (`src/lib/documentos.ts`) y a `PlantillaDocumento`, con su vínculo, el `CHECK` `documento_plantilla_de_su_registro` y su caso en `emitirDocumentosPendientes`. Con todos, O.4 pasa a «Construido». T13.3 firma el acta de entrega y los comprobantes, que ya dejan el espacio.
  - T8.1: el repositorio `/documentos` lista también los documentos generados, con el alcance de la unidad de origen o la de destino de su registro (`unidadId` guarda la de destino), y enlaza a «Verificar documento». Hasta entonces, a `/documentos/verificar` se llega con el QR o con la dirección que trae el pie del PDF, y la entrada «Documentos» del menú responde 404, como los demás módulos sin construir.
  - T7.1: un documento que falló se reintenta solo al iniciar el servidor. Si se quiere antes, una tarea programada puede llamar a `emitirDocumentosPendientes`, que ya se puede repetir sin duplicar.
  - T14.3: el PDF se genera dentro de la petición de la acción, después de confirmar, así que una asignación de 500 tarjetas tarda más en responder. Medirlo con el volumen y, si hace falta, pasar la generación a la cola de trabajos.
  - T14.2: el reinicio diario de la DEMO vacía el almacén: los documentos de la semilla se generan de nuevo al iniciar el servidor.
  - Pruebas de extremo a extremo: la preparación registra las asignaciones con el servicio, sin documentos, como las anteriores a T3.4, y la entrega genera los dos. La verificación usa `crypto.subtle`, que el navegador da solo en `https` o `localhost`.
  - Para T15.3: el error de WebKit de los avisos de T2.4 se repitió con la suite completa, esta vez al anular un lote en iPhone: el diálogo no se cerró y el servidor de desarrollo registró «The destination stream errored while writing data». Pasó dos veces seguidas al repetirla.
- 08/12 · Trabajo en paralelo. Decisión de la persona: varias sesiones avanzan a la vez, automatizadas, sin preguntar, con las reglas del proyecto. Ya pasado a `CLAUDE.md`, `.claude/rules/trabajo-en-paralelo.md` (nueva, se carga en toda sesión), `.claude/rules/base-de-datos.md`, la habilidad `/siguiente-tarea` y `docs/07`:
  - Cada sesión en paralelo es un carril, con su copia de trabajo en `.claude/worktrees/` (ubicación que fija la aplicación) y su rama. El carril N usa las bases `giftcard_cN` y `giftcard_cN_pruebas` y el puerto 3000 + N, que toman solas las pruebas (`tests/entorno-local.mts`). `pnpm carril:preparar <N>` crea las bases, aplica las migraciones y siembra, y `pnpm entorno <comando>` corre un comando manual con esas variables. Una copia de trabajo sin carril no corre pruebas, para no vaciar las bases de la copia principal.
  - Se probó en una copia temporal como carril 2: las pruebas de integración usaron `giftcard_c2_pruebas` y las 4 de extremo a extremo de asignaciones pasaron en el puerto 3002. Las bases del carril 2 quedaron para la sesión de Soporte.
  - La base local acepta 300 conexiones (eran 100) y se recreó el contenedor, sin perder datos. Las pruebas de extremo a extremo de un carril corren con un proceso: el equipo tiene 6 núcleos y 16 GB, y lo comparten hasta cinco carriles.
  - Se avanza sin esperar el visto bueno del plan, y cada sesión sigue con la siguiente tarea de su lista. Por tarea se corre `pnpm verificar` y la prueba de extremo a extremo del flujo que cambió; la suite completa y la revisión con contexto limpio, al cerrar cada fase.
  - Las migraciones se crean con `pnpm entorno pnpm exec prisma migrate dev --create-only` y se aplican con `pnpm entorno pnpm db:migrar`: se comprobó que corren sin terminal interactiva. Cada carril trae `main` antes de crear una, y dos carriles no cambian las mismas tablas.
  - Supuesto: solo el carril 1 integra las ramas en `main`, en el equipo y sin subirlas, con la autorización de la persona.
  - A pedido de la persona, el mismo 08/12 se sumaron los carriles 4 (Alertas: T7.1 a T7.3) y 5 (Respaldo y propuesta: T8.3 y el borrador de T16.2). Las opcionales que no van integradas a su módulo siguen esperando el Hito 1 (regla 2), y lo que depende de las fases 4 a 6 queda `[~]` (`.claude/rules/trabajo-en-paralelo.md`).
  - Windows no borra con Git una copia de trabajo con `node_modules` (rutas largas). La copia temporal se vació con `robocopy` y una carpeta vacía (`/MIR`).
- 09/12 · Cadena de custodia (T3.5). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/05` y `docs/06`:
  - La pestaña «Cadena de custodia» (`/tarjetas/[id]/custodia`) muestra los eslabones en que la tarjeta pasa de un custodio a otro: registro, traspaso, asignación, entrega, anulación de la asignación y anulación de una tarjeta que estaba a cargo de una persona. La recepción queda como evidencia en el eslabón de la entrega. Cada eslabón trae desde y hacia, sus detalles y su comprobante: el folio siempre, y el enlace al registro y su PDF según el permiso.
  - RN-34 se comprueba con una función pura (`vaciosDeLaCadena`, `src/lib/cadena-de-custodia.ts`) sobre la cadena completa: empieza con el registro, cada eslabón sale de donde llegó el anterior y el último llega a la unidad y a la persona que hoy tienen la tarjeta. La pantalla avisa si hay un vacío y en qué eslabón.
  - Al diseñarla apareció un vacío real: una tarjeta anulada (RN-06) después de la entrega dejaba de estar a cargo de la persona sin un movimiento que lo dijera. Ahora el movimiento de la anulación lleva la unidad y la persona de las que sale, con un `CHECK` nuevo (`movimiento_tarjeta_cambio_de_estado`), y la trazabilidad dice «Deja de estar a cargo de …».
  - La prueba de RN-34 mueve diez tarjetas por cada camino (traspaso, asignación, entrega, recepción, las dos anulaciones, reasignación, vencimiento antes de la entrega y asignación después de un traspaso) y recorre todas las tarjetas de la base de pruebas.
- 09/12 · Avisos para tareas siguientes, derivados de T3.5:
  - T6.2, T6.3 y T6.4: si un reintegro, una reemisión o el cierre cambian la unidad de la tarjeta o la sacan de las manos de una persona, su movimiento lleva la unidad y la persona de origen y de destino, y se suma a `TIPOS_DE_LA_CADENA` (`src/server/consultas/cadena-de-custodia.ts`) y a la prueba que recorre todas las tarjetas. La tarjeta nueva de una reemisión no tiene registro de proveedor: T6.3 decide con qué eslabón empieza su cadena y ajusta `vaciosDeLaCadena`.
  - T14.1: la prueba de RN-34 recorre también las tarjetas de la semilla (`docs/05`): correr la semilla en la base de pruebas y revisar la cadena de cada tarjeta.
  - T14.3: la cadena lee todos los movimientos de custodia de la tarjeta para buscar vacíos y pagina en memoria, en el servidor. Una tarjeta tiene pocos eslabones; medirla igual con el volumen.
- 09/12 · Revisión de la fase 3 con contexto limpio (T3.4 y T3.5): sin bloqueantes ni importantes, y cuatro hallazgos menores, corregidos en un commit aparte y ya pasados a `docs/05`:
  - T3.4: faltaba la prueba de la sección «Documentos» con `documentos.descargar` fuera del registro y `asignaciones.ver` dentro. Ahora la tiene, en la asignación y en el traspaso.
  - T3.4: un documento que falla se reintenta solo al iniciar el servidor, y la pantalla decía que se generaría «en cuanto pueda». Ahora dice que se generará cuando la plataforma se reinicie y que, si no aparece, se escriba a soporte, en el detalle y en la cadena de custodia. El reintento periódico pasa a T4.1 (ver abajo).
  - T3.5: una tarjeta sin eslabones se mostraba como un estado normal. Ahora la pantalla avisa el vacío «La tarjeta no tiene registro.».
  - T3.5: la anulación de una asignación decidía si salía de la persona con el eslabón de la entrega de la misma cadena, así que la falta de ese eslabón no se notaba. Ahora lo decide la asignación, que conserva su entrega. Tres pruebas nuevas comprueban que la cadena detecta vacíos reales.
  - La suite completa dio 94 aprobadas y 12 fallidas, más 15 omitidas, todas por tiempo con el equipo cargado por los cinco carriles: ingresos de más de 5 s, pantallas que el servidor de desarrollo compilaba y plazos de 30 s. Al repetirlas pasaron 11. La de parámetros (L.1 J.12) volvió a fallar porque comprobaba cada pantalla sin esperar su dirección (la trampa de los avisos de T2.4): ahora la espera. Al verificar las correcciones fallaron por lo mismo las de catálogos, estados y el recorrido de las pantallas de configuración: esperan ahora la dirección, o el título con el plazo de una navegación, y pasan.
- 09/12 · Aviso para T4.1, derivado de la revisión de la fase 3: una tarea programada cada pocos minutos llama a `emitirDocumentosPendientes`, que ya se puede repetir sin duplicar, y el aviso del documento pendiente vuelve a decir que se reintenta solo. El proceso de trabajos necesita entonces el volumen del almacén (aviso de T0.6) y `pdfmake` fuera de su empaquetado, como `@node-rs/argon2`. Reemplaza el aviso de T3.4 para T7.1 sobre el reintento.
- 09/12 · Almacén de documentos (T4.1). Decisiones y supuestos, ya pasados a `docs/03`, `docs/04`, `docs/05`, `docs/07`, `docs/08` y `.claude/rules/base-de-datos.md`:
  - Se aceptan JPEG, PNG, WebP y PDF según su contenido (`file-type`), no su nombre: un ejecutable, una página web o un SVG renombrados como imagen se rechazan, y una foto HEIC recibe su propio mensaje. Las imágenes se vuelven a codificar con `sharp` en su mismo formato, derechas y sin metadatos (ubicación, fecha y datos del teléfono), sin cambiar su tamaño. Supuesto: hasta 64 megapíxeles. Un PDF se guarda tal como llega, después de comprobar su cabecera. La huella SHA-256 es la del archivo guardado, y la clave en el almacén es aleatoria (`AAAA/MM/<uuid>`).
  - Supuesto (RN-102): hasta que existan las rendiciones, un documento se carga en una tarjeta, con `documentos.cargar` sobre la unidad que la custodia y un tipo de documento activo que no sea «Archivo de carga». Nace como la versión 1 de sí mismo y «Vigente». La base sostiene las versiones con `CHECK`, un disparador que pone la raíz de la versión 1 y un índice único de una versión vigente por raíz. La aplicación sigue sin `UPDATE` sobre `documento` hasta T8.2.
  - La carga va por una ruta API, `POST /api/documentos`, porque las acciones de servidor admiten 1 MB. La ruta llama a la acción `cargarDocumento` del cliente y responde su resultado en JSON: 201, o el estado HTTP de su error. Rechaza antes de leerla una petición sin `Content-Length` o de más de 20 MB más 64 KB (el máximo del parámetro). Queda fuera del `matcher` del proxy, que cortaría el cuerpo en 10 MB (`docs/07`, trampas).
  - `GET /api/documentos/[id]` entrega la descarga como adjunto y, con `?vista`, la vista previa en la página (acción `verDocumento`, con `documentos.ver`): `frame-ancestors 'self'`, `nosniff`, sin caché y el nombre en ASCII y en UTF-8. Sirve a los documentos de una tarjeta (quien ve la tarjeta, también la unidad que la custodió antes), al archivo original de un lote (la unidad del lote) y a los documentos generados. Antes de entregar, compara el archivo con su huella. La carga, la vista previa y la descarga dejan su evento: «Cargar documento» y «Ver documento» son acciones nuevas de la bitácora.
  - Si la operación que guardó un archivo no se confirma, el archivo se borra del almacén. El cliente de acciones suma `ctx.alDeshacer()`: el servicio lo registra antes del efecto externo, y corre en orden inverso si la transacción no se confirma. Vale para la carga de un documento, el archivo original de un lote (T2.3) y un documento generado que la base rechazó (T3.4). Se cierran sus avisos de archivos sueltos, salvo una caída del proceso (ver los avisos).
  - Adaptador de Google Cloud Storage (`@google-cloud/storage` 9.0.0, ya en `docs/07`), con las credenciales del entorno, que nunca reemplaza un objeto (`ifGenerationMatch: 0`). Se carga solo con `ALMACEN_PROVEEDOR=gcs` y corre fuera del empaquetado de Next.js. Las pruebas usan un bucket de mentira.
  - La migración se escribió a mano y se aplicó con `migrate deploy`: `migrate dev` se colgó más de 11 minutos en la base sombra y después falló por no tener terminal interactiva, por el aviso del índice único nuevo. Comprobada con `migrate diff`, sin diferencias (`docs/07`, trampas de Prisma 7).
- 09/12 · Avisos para tareas siguientes, derivados de T4.1:
  - T4.2: vincular los documentos a la rendición y al gasto: `rendicionId` y `gastoId` en `documento`, en los `CHECK` `documento_vinculado` y `documento_plantilla_de_su_registro`, y su caso en `exigirDocumentoParaEntregar` (`src/server/servicios/documentos.ts`), con el alcance de la rendición. Decidir si un documento cargado en la tarjeta pasa al gasto o sigue en la tarjeta.
  - T4.3: la pantalla de respaldos sube con `POST /api/documentos`, con `origen: 'CAMARA'` cuando la foto viene de la cámara, y muestra la vista previa con `?vista`. Revisar el tipo y el tamaño en el navegador antes de enviar. Probar con fotos reales de teléfono: `sharp` rechaza un JPEG con avisos (`failOn: 'warning'`, recomendado para archivos de terceros); si rechaza fotos válidas, bajarlo a `'error'`.
  - T8.1: el repositorio y la pestaña «Documentos» listan los documentos de las tarjetas con el alcance de `tarjetasVisibles`, y muestran la vista previa con `?vista`. Revisar que la política de contenido de las pantallas (`src/proxy.ts`) permita las imágenes y los marcos de la propia plataforma.
  - T8.2: «Nueva versión» y «Anular» necesitan `UPDATE` por columna sobre `documento` (`estado` y `es_version_vigente`). La versión nueva se inserta con la raíz de la anterior y el número siguiente, y en la misma transacción la anterior pasa a «Reemplazado»: la base ya exige una sola vigente por raíz.
  - Después de integrar los carriles 4 y 5, que cambian `src/server/trabajos/tareas.ts`, `scripts/construir-trabajos.mjs` y los archivos de Docker: la tarea programada que llama a `emitirDocumentosPendientes` cada pocos minutos (aviso de la revisión de la fase 3), con el volumen del almacén en `worker` y lo que corre fuera del empaquetado del proceso de trabajos (`pdfmake`, y `sharp` o `@google-cloud/storage` si los alcanza). No se hizo en T4.1 para no chocar con esos carriles.
  - Despliegue de la fase 4 (persona): el nginx del servidor limita el cuerpo de cada petición con `client_max_body_size`, 1 MB por omisión. Para subir documentos, el sitio de la DEMO debe admitir 20 MB más 64 KB; si no, nginx responde 413 con su propia página antes de llegar a la plataforma. Comprobar en la DEMO la vista previa de una foto, que usa el binario de `sharp` para Linux.
  - T14.3: `sharp` recodifica la imagen dentro de la transacción de la acción, que retiene una conexión de la base. Medir cargas simultáneas de fotos de 10 MB y, si hace falta, preparar el archivo antes de abrir la transacción.
  - T15.4: si el proceso se cae después de guardar el archivo y antes de confirmar, el archivo queda en el almacén sin documento, porque `alDeshacer` no alcanza a correr. Evaluar una tarea que borre los archivos sin documento con más de un día. La vista previa se sirve con `frame-ancestors 'self'` y sin `sandbox`: evaluar una política más estricta si no rompe el visor de PDF de los navegadores.
  - E.4, E.5, I.5 e I.7 siguen «Pendiente» en la matriz: les faltan la pantalla de respaldos (T4.3) y el repositorio (T8.1).
  - Las pruebas de extremo a extremo de documentos crean en la base local, por corrida y perfil, dos usuarios, una tarjeta en el Biobío y tres documentos (uno de 10 MB en el almacén local), y con `E2E_URL` se omiten.
  - **Pendiente (persona):** para acelerar las pruebas con cinco carriles propuse desactivar `fsync` y `full_page_writes` en la base local de desarrollo (nunca en la DEMO), y el clasificador de permisos lo rechazó. Queda para que la persona lo decida.
- 09/12 · Carril 5 · Respaldo y recuperación (T8.3). Decisiones y supuestos, ya pasados a `docs/07` y a `docs/operacion/` (`respaldo.md` y `recuperacion.md`, nuevos, y `despliegue.md`):
  - El respaldo diario lo dispara un temporizador de systemd del servidor a las 02:00 de Chile (`giftcard-respaldo.timer`), no pg-boss: `pg_dump` corre dentro del contenedor de la base, como superusuario y con su misma versión. El despliegue instala el temporizador después de quedar sano.
  - `respaldar.sh` vuelca la base, la lee completa y se la pasa al servicio `respaldo` (`pnpm respaldo` en desarrollo), que la cifra con AES-256-GCM y una clave derivada de `RESPALDO_CLAVE`, la guarda, la vuelve a leer para comparar sus huellas SHA-256 y recién entonces escribe su ficha. Un respaldo que no se verifica se borra.
  - Supuesto de retención, porque las bases solo piden respaldar durante el contrato: todos los de los últimos 35 días y el primero de cada mes de Chile durante 24 meses, el plazo inicial del contrato (`docs/00`). Se aplica al guardar cada respaldo (`RETENCION_DE_RESPALDOS`).
  - El almacén de respaldos es una interfaz propia (`src/server/almacenamiento/respaldos.ts`), con el adaptador de disco, que nunca reemplaza un archivo. El de Google Cloud Storage rechaza hasta T4.1, y usará el bucket de los documentos, bajo `respaldos/`.
  - `RESPALDO_CLAVE` la genera el despliegue en `/srv/giftcard/.env`, y fuera de desarrollo se rechaza la de `.env.example`. El servicio `respaldo` corre sin red y sin `aplicacion.env` mientras el almacén sea local.
  - Antes de cada despliegue sigue el volcado sin cifrar de `respaldos/` y se suma un respaldo cifrado `manual`: si no se puede respaldar, no se despliega (K.18). `restaurar.sh` acepta un respaldo o uno de esos volcados, lo lee completo antes de tocar la base, respalda la actual y restaura con `pg_restore --create`, que trae también el dueño y los permisos de la base. Git y Docker ignoran los `*.dump`.
  - Ensayo del 09/12/2026 en las bases del carril 5 (`recuperacion.md`, «Ensayos»): respaldo en 11 s y restauración en 43 s, más 485 s que `DROP DATABASE` esperó un punto de control de la base local compartida. La base restaurada quedó idéntica (mismo volcado en texto), con la cadena de la bitácora íntegra; `/api/salud` respondió y pasaron las 9 pruebas de acceso y auditoría.
- 09/12 · Carril 5 · Avisos para tareas siguientes, derivados de T8.3:
  - **Pendiente (persona):** desplegar T8.3, guardar `RESPALDO_CLAVE` en el gestor de secretos, crear el bucket con versionado y hacer el ensayo en el servidor (`docs/operacion/respaldo.md`, «Pasos de la persona»). I.9 y K.20 siguen «Pendiente» hasta que exista el bucket y su adaptador (T4.1): hasta entonces, ni los respaldos ni los documentos salen del servidor.
  - T4.1: el adaptador de Google Cloud Storage de los respaldos. Con él, el servicio `respaldo` necesita red y la credencial del bucket (`docker/demo/compose.yml`).
  - T10.3 o T14.4: si falla el respaldo diario, nadie se entera. Queda en `journalctl -u giftcard-respaldo` y sin «verificado» en el listado. Sumarlo al monitor o a `/api/salud`.
  - T14.4: completar y ensayar `recuperacion.md`, «Servidor nuevo».
  - Base local compartida: con varios carriles corriendo pruebas, un `DROP DATABASE` (también el de la base sombra de `prisma migrate dev`) puede esperar minutos un punto de control. El primer `pnpm verificar` de T8.3 se cortó cuando la base se detuvo a las 00:41, y pasó al repetirlo.
- 09/12 · Carril 5 · Propuesta técnica (T16.2): borrador en `docs/oferta/propuesta-tecnica.md`, con la estructura de `docs/12`, sección 10, y la tabla de dónde se acredita cada requisito de las letras J, K y L. Supuestos y avisos:
  - `docs/oferta/` es una carpeta nueva, para los documentos de la fase 16 (también el de credenciales de T16.4). Falta sumarla a la tabla de `CLAUDE.md` (carril 1).
  - Cada uno de los 60 requisitos de tipo Servicio o Mixto (A.3, I.9 y las letras J, K y L) tiene su párrafo en el borrador. Las rutas de la DEMO de su sección 2.2 se comprueban en T15.1: varias son de módulos que todavía no existen.
  - Los requisitos de T16.2 siguen «Pendiente» en la matriz, con la sección del borrador en «Evidencia». «Documentado» lo marca la persona al revisarlo.
  - **Pendiente (persona):** revisar el borrador. Su sección final, «Notas para la revisión», lista lo que hay que decidir (K.14 y las mantenciones avisadas, la retención si el contrato se renueva, eliminar la información después de la entrega, el ambiente de las capacitaciones, el OCR fuera de Chile y las respuestas del foro) y los datos que faltan, marcados `[PENDIENTE: …]` (oferente, casilla de soporte, video, equipo y minutos del video).
  - Al final se agregan los resultados de la prueba de volumen (T14.3, anexo A), el ensayo de restauración en el servidor (anexo B) y la tabla de los requisitos A a I con los minutos del video (T16.1).
  - Compromisos del borrador que la operación debe cumplir: respaldos fuera del servidor y uno mensual durante todo el plazo contractual (hoy 24 meses: si el contrato se renueva, ampliar `RETENCION_DE_RESPALDOS`); puesta en producción planificada para el día hábil 25, con el máximo de 30; capacitaciones a PP + 2 y PP + 4, y su presentación y grabación a más tardar dos días hábiles después de cada sesión.
- 09/12 · Carril 5 · Respaldos en el bucket (T8.3: I.9, K.20). Decisiones, ya pasadas a `docs/07` y `docs/operacion/respaldo.md`:
  - `respaldos-gcs.ts` guarda en la carpeta `respaldos/` del bucket de los documentos, con subidas reanudables en trozos de 16 MiB (la biblioteca reenvía un trozo que falla; en una sola petición, un corte no se retoma) y `ifGenerationMatch: 0`. Probado con un bucket de mentira (`tests/unitarias/respaldo.test.ts`), también la orden `respaldo` con `ALMACEN_PROVEEDOR=gcs`. Con `gcs`, el servicio exige `GCS_BUCKET` y `GOOGLE_APPLICATION_CREDENTIALS`, como la aplicación.
  - DEMO: `docker/demo/respaldo.sh` es la única entrada al servicio `respaldo` (la usan `respaldar.sh` y `restaurar.sh`). Suma `compose.bucket.yml` cuando existe `/srv/giftcard/gcs-respaldos.json`: red por omisión de Docker, sin acceso a la base, y solo esa credencial. **Pendiente (persona):** crear el bucket y la cuenta de servicio, dejar la credencial y `RESPALDO_GCS_BUCKET` en `.env` (`respaldo.md`, paso 5). T8.3 sigue `[~]` por el bucket y el ensayo en el servidor.
  - Corregido: el almacén de respaldos en disco borraba el archivo temporal de una subida cortada antes de que se cerrara, y en Windows seguía en la carpeta (293 de 300 veces en una prueba de carrera; la prueba BASE fallaba a veces). Ahora espera el cierre.
  - Prueba manual con un bucket local de mentira (`STORAGE_EMULATOR_HOST`): `respaldo.mjs` empaquetado sube en trozos de 16 MiB con la precondición. Hallazgo: la biblioteca 9.0.0 autentica las llamadas de la API JSON (listar, leer, borrar) aunque use un servidor local, y pide el token a `oauth2.googleapis.com` sin importar el `token_uri` de la credencial. Por eso una corrida envió una petición de token a Google con una credencial desechable de un proyecto inexistente (sin datos), que Google rechazó; no se repitió. Un ensayo local completo necesitaría pasar a la biblioteca un cliente con un token fijo.

## Bitácora de sesiones

Una entrada por sesión, la más reciente arriba. Conservar las cinco últimas y mover las anteriores a `docs/historial-sesiones.md`.

Formato:

```
### AAAA-MM-DD · Tareas trabajadas
- Hecho: ...
- Verificación: resultado de `pnpm verificar` y de las pruebas nuevas
- Pendiente: ...
- Siguiente paso: ...
```

### 2026-12-09 · T4.1
- Hecho: almacén de documentos. La carga de un documento en una tarjeta (`POST /api/documentos`) acepta JPEG, PNG, WebP y PDF según su contenido, rechaza un ejecutable renombrado como imagen, guarda las fotos derechas y sin metadatos, con su huella SHA-256 y una clave aleatoria, y deja su evento. La vista previa y la descarga (`GET /api/documentos/[id]`, con `?vista` para la vista previa) pasan por la plataforma con permiso, alcance y bitácora: un usuario de otra región recibe «no encontrado» aunque conozca la dirección. `Documento` suma las versiones, el estado y el vínculo a la tarjeta, y el almacén, el adaptador de Google Cloud Storage. Si una operación no se confirma, el archivo que alcanzó a guardar se borra.
- Verificación: `pnpm verificar` con 557 pruebas (32 nuevas: la preparación de los archivos, con el ejecutable, la foto HEIC, los 64 megapíxeles y los metadatos; los dos adaptadores; la carga, la vista previa y la descarga con permiso, alcance, huella y bitácora; las restricciones de las versiones, y el deshacer del cliente de acciones). `pnpm build` y `pnpm construir:trabajos` pasan, y la salida autónoma lleva la biblioteca de Google y `sharp`. Pruebas de extremo a extremo de documentos: 2 nuevas, que pasan en tres perfiles, con una factura de 10 MB que llega entera y una carga de 21 MB que se rechaza antes de leerla.
- Pendiente: E.4, E.5, I.5 e I.7 siguen «Pendiente» hasta las pantallas de T4.3 y T8.1. La tarea que reintenta los documentos pendientes espera la integración de los carriles 4 y 5. Las ramas de los carriles tienen tareas cerradas (T10.1; T9.1 a T9.3; T7.1 y T7.2; T8.3 y el borrador de T16.2) y esperan la autorización de la persona para integrarlas en `main`. Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local, y al desplegar la fase 4, el límite de nginx para subir documentos. Los commits de T0.6 en adelante no están en GitHub, y las fases 2 y 3 faltan en la DEMO.
- Siguiente paso: T4.2.

### 2026-12-09 · Carriles, T3.5 y revisión de la fase 3
- Hecho: trabajo en paralelo con cinco carriles, cada uno con sus bases, su puerto y sus reglas (`.claude/rules/trabajo-en-paralelo.md`); las sesiones de los carriles 2 a 5 avanzan solas en sus ramas. Cadena de custodia en la ficha de la tarjeta (`/tarjetas/[id]/custodia`): cada eslabón, del registro a la custodia actual (traspaso, asignación, entrega y anulaciones), de quién a quién, cuándo y con su comprobante en PDF, y un aviso si la cadena tiene vacíos (RN-34). La anulación de una tarjeta en manos de una persona deja ahora el eslabón que faltaba. Revisión de la fase 3 con contexto limpio (T3.4 y T3.5): sin bloqueantes ni importantes, y cuatro hallazgos menores corregidos.
- Verificación: `pnpm verificar` con 522 pruebas (13 nuevas: 8 de integración, entre ellas la que mueve diez tarjetas por cada camino y recorre todas las tarjetas sin encontrar vacíos, y 5 unitarias de la comprobación de vacíos). Pruebas de extremo a extremo de asignaciones: 10 aprobadas en tres perfiles; el traspaso y la entrega abren ahora la cadena de custodia de la tarjeta. Con las correcciones de la revisión: `pnpm verificar` con 525 pruebas; las de asignaciones pasan en tres perfiles y a 360 píxeles, y las de configuración, después de esperar cada navegación.
- Pendiente: A.2 sigue con T6.4 y O.4 con T5.4, T6.2, T6.3 y T6.4. Integrar en `main` las ramas de los carriles a medida que terminen. Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub, y las fases 2 y 3 faltan en la DEMO.
- Siguiente paso: T4.1.

### 2026-12-08 · T3.4
- Hecho: motor de PDF con plantilla común (`pdfmake`): folio, fecha de emisión, usuario emisor, huella del contenido y código de verificación en texto y en QR, con la marca del ambiente de demostración en la DEMO. La plataforma genera sola el comprobante de asignación al asignar, el acta de entrega al registrar la entrega (con espacio para las dos firmas) y el comprobante de traspaso de custodia al traspasar. Si falla, el error queda en la bitácora y el documento se genera al iniciar el servidor, igual que los de los registros anteriores. El detalle de la asignación y el del traspaso los ofrecen en «Documentos», y `/documentos/verificar` confirma con el código que el documento es auténtico, muestra su contenido y el estado actual del registro, y compara en el navegador el PDF que se tenga.
- Verificación: `pnpm verificar` con 502 pruebas (25 nuevas: los tres documentos y su contenido, uno solo por registro, la falla del almacén y su reintento, los registros anteriores, la descarga y la verificación con permiso y alcance, el archivo o el contenido alterados, las restricciones de la base, y el motor y el código en pruebas unitarias). La prueba L.4 de los catálogos detectó que la tabla de `docs/04` no marcaba «Comprobante» como valor de la plataforma: se corrigió el documento. `pnpm build` y `pnpm construir:trabajos` pasan, y la salida autónoma lleva `pdfmake` con sus fuentes. Pruebas de extremo a extremo: las de asignación, entrega y traspaso descargan su PDF y la asignación se verifica con su código, 9 en tres perfiles. La suite completa dio 104 aprobadas y 2 fallidas, más 15 omitidas, en pantallas que T3.4 no cambia: C.6 no esperó la dirección de la ficha de la imputación mientras el servidor la compilaba (ahora la espera, y pasa en tres perfiles), y la carga masiva (C.2) en iPhone no cerró a tiempo el diálogo «Anular lote», con el error de WebKit ya anotado. Las dos pasaron dos veces seguidas al repetirlas.
- Pendiente: D.6 sigue con T3.5, A.2 con T6.4 y O.4 con T5.4, T6.2, T6.3 y T6.4. Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub, y las fases 2 y 3 faltan en la DEMO.
- Siguiente paso: T3.5.

### 2026-12-08 · Revisión de T3.2 y T3.3
- Hecho: revisión de T3.2 con contexto limpio (sin bloqueantes ni importantes; seis menores, corregidos en T3.3). Entrega y recepción en `/asignaciones/[id]`: «Registrar entrega» con la fecha, quién entrega y quién recibe, que deja las tarjetas a cargo del responsable y calcula la fecha límite de rendición (30 días corridos, parámetro), y «Confirmar recepción» para quien recibió. El listado suma la fecha de entrega y el filtro «A mi cargo»; la ficha de la tarjeta muestra a cargo de quién está, la entrega y el plazo, y su trazabilidad, los pasos «Entrega» y «Recepción». Una tarjeta anulada sale de su asignación.
- Verificación: `pnpm verificar` con 472 pruebas (18 nuevas: entrega, recepción, fechas, personas, permisos y alcance, cambios simultáneos, el plazo con otro parámetro, las restricciones de la base, la anulación después de la entrega, la tarjeta anulada que sale de la asignación, el beneficiario por unidad y el subestado en los eventos). Pruebas de extremo a extremo: la nueva de la entrega y la recepción, con dos cuentas, pasa en tres perfiles, y las de asignaciones también a 360 píxeles. La suite completa dio 103 aprobadas y 3 fallidas, más 15 omitidas, todas por tiempo con el equipo cargado y en pantallas que T3.3 no cambia: estados y transiciones (L.4) buscaba el historial antes de que cargara y ahora espera su dirección; el registro de tarjetas (C.1) agotó su plazo de 30 s en escritorio, y el ingreso (B.5) encontró el botón todavía inactivo en iPhone. Las tres pasaron al repetirlas.
- Pendiente: D.5 sigue con T3.4, D.6 con T3.5 y A.2 con T6.4. Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub, y las fases 2 y 3 faltan en la DEMO.
- Siguiente paso: T3.4.

### 2026-12-08 · T3.2
- Hecho: asignación de tarjetas en `/asignaciones/nueva`, en tres pasos: las tarjetas Disponibles y sin vencer de una unidad, con búsqueda, filtro por lote y una selección que se conserva entre páginas; el centro de responsabilidad, el responsable, la finalidad con su detalle y el código del beneficiario de cada tarjeta; y la confirmación. Las tarjetas pasan a Asignada con su movimiento, y la asignación queda «Emitida» con folio `ASG-AAAA-NNNNNN`. Detalle con «Imprimir», «Historial» y «Anular asignación»; listado con búsqueda por folio, filtros y orden; «Asignar» y la asignación vigente en la ficha de la tarjeta, y la columna «Responsable» en el listado de tarjetas. También se corrigieron dos hallazgos de la revisión de T3.1: el año del folio sale de la fecha del registro, y el traspaso compara la versión de cada tarjeta.
- Verificación: `pnpm verificar` con 454 pruebas (24 nuevas: el caso C-03, las tarjetas vencidas, bloqueadas o fuera del alcance, la anulación, los folios de año nuevo y de siete cifras, y cambios simultáneos en la asignación, el traspaso, «Editar» y «Ajustar monto»). Pruebas de extremo a extremo: la nueva de la asignación pasa en tres perfiles y a 360 píxeles, y encontró un fallo real que se corrigió (la tarjeta elegida desde la ficha no salía de la URL). La suite completa dio 102 aprobadas y 1 fallida en iPhone, más 15 omitidas: la de la bitácora de T1.6, que superaba su plazo de 30 s con el equipo cargado; con `test.slow()` pasó 3 veces seguidas.
- Pendiente: D.3 y D.5 siguen con T3.3 y T3.4, D.6 con T3.5 y A.2 con T6.4. Lo de la persona no cambia: pruebas con sesión contra la DEMO, monitor externo y `.env` local. Los commits de T0.6 en adelante no están en GitHub, y las fases 2 y 3 faltan en la DEMO.
- Siguiente paso: T3.3.
