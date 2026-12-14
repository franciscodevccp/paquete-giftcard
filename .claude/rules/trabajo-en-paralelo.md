# Trabajo en paralelo

Por decisión de la persona (08/12), hasta cinco sesiones avanzan a la vez, cada una en su **carril**, sin pedir decisiones: siguen `CLAUDE.md`, `docs/` y estas reglas, y ante una ambigüedad aplican la regla 13.

## Carriles y tareas

| Carril | Sesión | Copia | Tareas, en este orden |
|---|---|---|---|
| 1 | Ruta crítica y coordinación | La principal, en `main` | T3.5, fase 4, T5.2, T5.3, T5.4, fase 6, e integración de los demás carriles |
| 2 | Soporte, ayuda y semilla | Su copia de trabajo y su rama | T10.1, T10.2, T10.3, T10.4, T14.2, los adjuntos de los tickets (K.4) y, desde el 14/12, T10.5 y T14.1 (lo que ya se puede) |
| 3 | Reportes y flujos | Su copia de trabajo y su rama | T9.1, T9.2 (H.1, H.2 y H.3 y, desde el cierre de T4.4, H.5, H.8, H.9 y H.10), T9.3 y T5.1 (la configuración de flujos) |
| 4 | Alertas y saldos | Su copia de trabajo y su rama | T7.1, T7.2, T7.3, el reintento periódico de los documentos pendientes y, desde el cierre de T4.4, lo que falta de T7.1 con la rendición enviada y T6.1 |
| 5 | Respaldo, documentos y volumen | Su copia de trabajo y su rama | T8.3, T16.2 (borrador), T8.1 (desde el 09/12, también con la rendición), T8.2 y, desde el 14/12, T14.3 (lo que ya se puede) |

- Una tarea de otro carril o de la persona no se toma. Al terminar su lista, el carril se detiene e informa: el carril 1 le asigna más en esta tabla.
- T9.2 queda `[~]` hasta que existan las rendiciones y los saldos: H.4 a H.7 y H.11 se agregan después de las fases 4 a 6.
- T7.1 queda `[~]` con el motor, las reglas parametrizables y las alertas de plazos de rendición (I.2), que ya tienen sus datos (`fechaLimiteRendicion`). Las de rendiciones, gastos, observaciones y saldos (F.6, F.7, I.1, I.3 e I.4) se agregan cuando sus modelos estén en `main` (fases 4 a 6). En T7.3, el canal de correo es del carril 4 y las notificaciones de tickets (K.2) son de T10.1 (carril 2); el correo real espera la clave de Resend (T0.7, persona).
- T8.3 queda `[~]` hasta que exista el bucket (persona): el respaldo se construye detrás de la interfaz del almacén, y el ensayo de restauración se hace en las bases del carril. T16.2 es un borrador: los resultados de la prueba de volumen (T14.3) y del ensayo en el servidor se agregan al final, y la persona lo revisa.
- Desde el 09/12, con T4.1 en `main` (`d39fb51`), T8.3 puede completar I.9 y K.20 con el adaptador de Google Cloud Storage del almacén (`src/server/almacenamiento/gcs.ts`), probado con un bucket de mentira hasta que exista el real.
- T5.1 (carril 3) queda `[~]` con la configuración de flujos y niveles en `/administracion/flujos`, la regla que elige el flujo de una rendición y los flujos de la semilla. El carril 3 crea solo las tablas de los flujos y no toca `rendicion` ni `gasto`; el carril 1 no toca las de los flujos. La copia de los niveles a la rendición al enviarla y las pruebas de los dos criterios de T5.1 se agregan con T4.4, cuando las rendiciones estén en `main`.
- T8.1 (carril 5) queda `[~]` con `/documentos` (filtros por período, tipo, unidad y tarjeta) y la pestaña «Documentos» de la tarjeta y de la asignación, sobre los documentos de T3.4 y T4.1. No crea migraciones sobre `documento`, porque T4.2 y T4.3 le agregan los vínculos a la rendición y al gasto: si necesita un índice, lo anota para el carril 1. Desde el 09/12, con T4.3 en `main`, el carril 5 agrega en `/documentos` el filtro por rendición, con los respaldos de las rendiciones y de sus gastos (`rendicion_id` y `gasto_id`, con el alcance de la unidad de la rendición). La pestaña «Documentos» de la rendición ya existe (`/rendiciones/[id]/documentos`, carril 1): el carril 5 une la vista previa de T4.3 (`src/components/rendiciones/vista-previa-de-respaldo.tsx`) y la de T8.1 en una pieza común, que usan las dos pantallas.
- El reintento periódico de los documentos pendientes (carril 4, después de T7.3; sostiene D.5 y O.4) es una tarea programada cada 10 minutos en `src/server/trabajos/` que llama a `emitirDocumentosPendientes` (`src/server/servicios/documentos-generados.ts`) con un límite por ejecución, registrada en `TAREAS` y en la tabla de `docs/07`. El proceso de trabajos necesita el volumen del almacén en `docker/demo/compose.yml` y `pdfmake` fuera de su empaquetado (`scripts/construir-trabajos.mjs`), como `@node-rs/argon2`, y `@google-cloud/storage` si lo alcanza. El evento de error de la bitácora (`documentos-generados.ts`) y el aviso del documento pendiente (`src/components/documentos/documentos-del-registro.tsx` y `src/components/tarjetas/cadena-de-custodia.tsx`) dicen que se genera al reiniciar la plataforma: pasan a decir que se reintenta solo. Su prueba: la tarea genera los documentos que faltan, y una segunda ejecución no los duplica.
- Los adjuntos de un ticket (K.4, carril 2): `documento` es del carril 1. La migración de T4.3 le agrega `ticket_id` junto con los vínculos a la rendición y al gasto, con su `CHECK` de vínculo. Desde el 09/12, con T4.3 en `main`, el carril 2 construye la carga y la vista de los adjuntos sobre la preparación de archivos de T4.1 (`src/server/servicios/archivos-de-documentos.ts`) y las rutas `/api/documentos`, sin migraciones sobre `documento`: suma el vínculo `TICKET` a `cargarDocumento` (`src/server/servicios/carga-de-documentos.ts`), como los de la rendición y el gasto, y el caso del ticket a `exigirDocumentoParaEntregar` (`src/server/servicios/documentos.ts`). Un adjunto no tiene otro vínculo (`CHECK` `documento_adjunto_solo_de_su_ticket`).

- Segunda integración del 09/12: entraron a `main` T10.2 a T10.4 (carril 2), la configuración de flujos de T5.1 (carril 3), T7.3 y el reintento de los documentos pendientes (carril 4), y los respaldos en el bucket de T8.3 con T8.1 (carril 5). Los carriles 3 y 4 terminaron su lista y esperan T4.4 (carril 1): cuando esté en `main`, el carril 1 les asigna en esta tabla lo de las fases 5 y 6 que se pueda hacer a la par, y lo que les queda de T9.2 y de T7.1.
- Desde el cierre de T4.4 (09/12), con las rendiciones enviadas en `main`:
  - Carril 3: H.5 («Reporte de tarjetas pendientes de rendición»), H.8, H.9 y H.10 (los resúmenes, que suman las rendiciones), como definiciones en `src/server/reportes/` y sin migraciones. Ya tienen sus datos: la rendición con su envío (`estado`, `tipo`, `enviadaEn`, `totalDeclarado`), sus gastos y los totales que guarda la tarjeta (`totalGastado`, `totalEnRevision`, `totalAceptado` y `totalRechazado`, que recalcula `recalcularTotalesTarjeta`). Toda cifra de saldo sale de `src/lib/saldos.ts`. Esperan: H.4 (fecha de aprobación) a T5.2, H.7 (observaciones) a T5.3, H.6 (fecha en que el saldo se hizo exigible) a T6.1 y H.11 (reintegrados) a T6.2.
  - Carril 4, primero T7.1: «Rendición pendiente» excluye las tarjetas con una rendición enviada, «Plazo por vencer» y «Plazo vencido», las que tienen la rendición final enviada, y «Tarjeta por vencer», las de saldo disponible cero (`docs/05`, sección de alertas). Con eso, F.6 e I.1. «Revisión pendiente» espera T5.2; «Observación sin subsanar», T5.3, y «Saldo por recuperar» y «Saldo pendiente de devolución», T6.2.
  - Carril 4, después T6.1: `/saldos`, con sus totales y las pestañas «Saldos no utilizados» (RN-70) y «Pendientes de rendición» (RN-71), y la pestaña «Saldos» de la ficha de la tarjeta, con el desglose del cálculo, después de «Gastos», que agrega T4.5 en el carril 1, y antes de «Documentos», como en la tabla de pestañas de `docs/06`. Los saldos salen de `src/lib/saldos.ts`, que suma RN-71: los gastos de rendiciones enviadas son los no anulados que no están «Registrado», y un gasto observado sigue en G, pero no en los totales de revisión, aceptado ni rechazado. RN-75: la migración del carril 4 agrega `tarjeta.saldo_exigible_desde` y es la única que cambia `tarjeta` hasta integrarse; mientras tanto, el carril 1 no cambia el esquema de `tarjeta`. El carril 4 lo fija cuando vence una tarjeta entregada (`tarjetas.vencer`). Al resolverse la rendición final lo fija T5.2 (RN-67), y al anular una asignación entregada, T6.2, que decide cómo se cruza con la reasignación y el reintegro. T, RI y DV llegan con T6.2 y T6.3: hasta entonces el desglose no los muestra.
- T8.2 (carril 5, desde el 09/12): la ficha del documento, con sus versiones, su huella, el registro al que pertenece y sus consultas, y «Nueva versión» y «Anular» con motivo (I.8). Necesita `UPDATE` por columna sobre `documento` (`estado`, `es_version_vigente` y los datos de la anulación): el carril 5 crea esa migración, y mientras tanto el carril 1 no cambia `documento`. T4.4 ya había agregado la plantilla `COMPROBANTE_RENDICION`, su rama en el `CHECK` `documento_plantilla_de_su_registro` y el índice único de la rendición y la plantilla (migración `20261209200000_plantilla_del_comprobante_de_rendicion`): la migración de T8.2 se crea después de traer `main` y no los toca. Los respaldos de una rendición se reemplazan o anulan solo en borrador y solo por quien rinde, con las mismas reglas de la carga (T4.3).

- Desde el 14/12, con los carriles 2 y 5 integrados en `main` (T14.2, los correos de los tickets, K.4 y T8.1):
  - Carril 2, primero T10.5 (L.8, L.9): `/ayuda`, con el manual de usuario y el de administrador en PDF, redactados desde `docs/06`, y las boletas de ejemplo de `tests/datos/boletas/` para descargar (C-12). Los capítulos de los módulos que todavía no están en `main` (revisión, saldos, reintegros, reemisión y cierre) se escriben desde `docs/06` y se ajustan cuando el carril 1 los integre. El manual lo revisa la persona.
  - Carril 2, después T14.1, que queda `[~]`: semilla determinista que llama a los servicios y se puede correr dos veces con el mismo resultado, con las cuentas de demostración de `docs/09`, los volúmenes y la distribución por estado de los módulos que ya están en `main`, y los casos C-01 a C-06, C-10, C-14 y C-15, sin duplicar lo que crean las pruebas de extremo a extremo (`carga-demo`, `ticket-demo`). C-06 es una rendición enviada (T4.4), que queda «En revisión» en el nivel 1. C-07, C-08, C-09 y C-11 esperan T5.2, T5.3, T6.2 y T6.4, y C-13, T11.2. La semilla es del carril 2: el carril 1 no la cambia mientras tanto.
  - Carril 5, primero termina T8.2. Al traer `main` recibe los adjuntos de los tickets (K.4), que chocan con su trabajo en `carga-de-documentos.ts`: el destino del ticket (`ticketId`, `tomarTicketParaAdjuntar`, el tipo `ADJUNTO_DE_TICKET` y el tope diario de subidas de la DEMO) pasa a `destinos-de-documentos.ts`, y `respaldosPorGasto` cuenta los respaldos vigentes como lo dejó T4.4 (`esVersionVigente` y `estado`), salvo que T8.2 demuestre que basta `estado`.
  - Carril 5, después T14.3, que queda `[~]`: `pnpm db:volumen` en una base separada del carril, con los volúmenes de `docs/09`, la medición de las metas de `docs/07` en los módulos que ya están en `main`, los índices que falten (los avisos «T14.3» de `PROGRESO.md`) y `docs/operacion/prueba-de-volumen.md`. Las tablas de otros carriles que necesiten un índice se anotan para su carril. Las pantallas de las fases 5 y 6 se miden cuando estén en `main`.

## Aislamiento

- Cada carril trabaja solo en su copia (`.claude/worktrees/<nombre>`) y en su rama. Nunca toca la carpeta ni la rama de otra copia.
- Al iniciar la sesión: `pnpm install --frozen-lockfile`, `pnpm carril:preparar <número>` y `pnpm verificar`, que debe pasar antes de cambiar nada.
- El carril N usa las bases `giftcard_cN` y `giftcard_cN_pruebas` y el puerto 3000 + N. Las pruebas los toman solas (`tests/entorno-local.mts`), y una copia de trabajo sin carril no corre pruebas.
- Todo comando manual que necesita las variables va con `pnpm entorno <comando>`, por ejemplo `pnpm entorno pnpm dev`. Nunca se carga `.env.example` a mano: apunta a las bases de la copia principal.
- Consultas a la base del carril: `docker exec giftcard-desarrollo-db-1 psql -U postgres -d giftcard_cN`.
- `pnpm db:levantar` y `docker compose` solo desde la copia principal: el contenedor es uno para todos.

## Ciclo de cada tarea

Además del ciclo de `CLAUDE.md`:

1. **Al empezar**, trae lo integrado: `git merge main`, resuelve los conflictos y corre `pnpm carril:preparar <número>`, que aplica las migraciones nuevas a tus bases.
2. **Migraciones:** `pnpm entorno pnpm exec prisma migrate dev --create-only --name <nombre>`, agrega a mano lo que Prisma no conoce (`CHECK`, privilegios, disparadores) y aplícala con `pnpm entorno pnpm db:migrar`. Nunca edites una migración que ya está en `main`.
3. **Verifica** con `pnpm verificar` y con la prueba de extremo a extremo del flujo que cambió (`pnpm test:e2e tests/e2e/<flujo>.spec.ts`, en los tres perfiles). La suite completa la corre el carril 1 al cerrar cada fase. Con tres carriles el equipo va cargado: una prueba que falla por tiempo se repite una vez, y si vuelve a fallar se busca la causa.
4. **Cierra** con un commit por tarea, con el formato de siempre, y sigue con la siguiente de tu lista sin esperar a nadie.

## Archivos compartidos

Para que integrar no rompa el trabajo de otro:

- `PROGRESO.md`: cada carril marca solo sus tareas y agrega sus notas al final de «Supuestos y decisiones nuevas», con el prefijo «dd/mm · Carril N ·». «Estado», «Próxima tarea» y «Bitácora de sesiones» los lleva el carril 1.
- `docs/14-matriz-de-acreditacion.md`: cada carril cambia solo las filas de sus ID. Los totales los recalcula el carril 1.
- En las listas comunes (catálogo de permisos, `CAMPOS` de la bitácora, menú, catálogos, parámetros, etiquetas), agrega al final de su sección y no reordenes ni reformatees lo que ya está.
- En `docs/`, cada carril cambia las secciones de su módulo. Una regla común que hay que cambiar (`docs/03`, `docs/05`) se anota en `PROGRESO.md` para el carril 1.
- Un archivo que no es de tu tarea no se toca. Si encuentras un error en código de otro carril, anótalo en `PROGRESO.md`.

## Integración en `main` (carril 1)

- Entre una tarea y la siguiente, el carril 1 revisa las ramas de los carriles (`git log main..refs/heads/<rama>`) e integra las tareas terminadas con `git merge`, solo en el equipo. Después aplica las migraciones, corre `pnpm verificar` y recalcula los totales de la matriz y el «Estado» de `PROGRESO.md`.
- La revisión con contexto limpio (`/revisar-tarea`) se hace por fase, antes de desplegarla, no por tarea.

## Nadie, en ningún carril

- Sube a GitHub, despliega en la DEMO ni agrega una dependencia fuera de `docs/07`: lo decide la persona.
- Borra bases o datos fuera de las bases de su carril, corre `prisma migrate reset` ni edita `.env`.
- Hace las tareas marcadas «persona».

## Cuándo se detiene un carril

- Terminó su lista.
- Su siguiente tarea depende de otra que todavía no está en `main`: la anota y pasa a la siguiente de su lista; si no queda ninguna, se detiene.
- Necesita a la persona.

Al detenerse, informa en cinco líneas o menos: tareas cerradas con su commit, lo que quedó pendiente y lo que necesita.
