# Reinicio diario de la DEMO

Sostiene la protección de la DEMO (T14.2, `docs/08-seguridad.md`, sección 12): cada noche la DEMO vuelve a los datos de la semilla, así que nada de lo que haga un visitante con las cuentas de demostración la deja inutilizable para el siguiente. Las reglas (qué se conserva, cuándo y qué ve el usuario) están en `docs/09-datos-demo.md`, «Reinicio diario». Lo escribió la tarea T14.2.

## Dónde está

| Qué | Dónde |
|---|---|
| Script | `/srv/giftcard/reiniciar-demo.sh`, copia de `docker/demo/reiniciar-demo.sh` de la versión desplegada |
| Programación | `giftcard-reinicio.timer` y `giftcard-reinicio.service` en `/etc/systemd/system/`: todos los días a las 03:00 de Chile. Si a esa hora el servidor estaba apagado, no corre al encenderlo |
| Comprobaciones y cierre | Servicio `reinicio` de Compose: la imagen de la semilla con `pnpm reinicio-demo` (`src/server/demo/reinicio.ts`) |
| Registro | `/srv/giftcard/reinicios.log` (una línea por ejecución) y el diario de systemd (`journalctl -u giftcard-reinicio`) |
| Evidencia en la plataforma | El evento «Reiniciar la DEMO» de la bitácora (módulo Soporte), a nombre de la plataforma, en la base nueva |
| Página de mantención | `/var/www/giftcard/mantencion-giftcard.html`, que nginx muestra mientras la aplicación no responde (`despliegue.md`, «Página de mantención e IP real») |

El despliegue instala y actualiza todo lo anterior (`despliegue.md`, «Desplegar»). El reinicio y el despliegue toman el mismo candado, `/srv/giftcard/operacion.lock`: el que llega segundo espera hasta 30 minutos.

## Qué hace

1. **Espera** a que termine un despliegue o el respaldo diario de las 02:00, hasta 30 minutos cada uno.
2. **Arma la base nueva** `giftcard_siguiente`, mientras la DEMO sigue atendiendo: la crea vacía y le aplica las migraciones y la semilla de la versión desplegada. Con `reinicio comprobar` revisa que cada cuenta de demostración esté activa, sin bloqueo ni cambio de contraseña pendiente, y que su contraseña sea la de `semilla.env`. Si algo falla aquí, la DEMO sigue con la base del día y nadie lo nota.
3. **Copia la medición de disponibilidad** (`chequeo_monitor`, K.14), que es la operación real de la DEMO y no un dato de demostración.
4. **Cambia de base**, con la DEMO detenida unos segundos: detiene el proceso de trabajos y la aplicación (nginx muestra la página de mantención), copia los minutos que faltan y los informes de disponibilidad (K.15), y cambia los nombres de las dos bases en una sola transacción. La del día queda como `giftcard_anterior_aaaammdd_hhmm` y la nueva pasa a ser `giftcard`.
5. **Levanta** la aplicación y el proceso de trabajos, y espera hasta dos minutos a que estén sanos y `/api/salud` responda. Al iniciar, la aplicación copia la configuración y genera los documentos en PDF de la semilla.
6. **Cierra** con `reinicio cerrar`: borra del almacén local los archivos que la base nueva no usa y que son anteriores al corte, y registra el evento en la bitácora.
7. **Borra las bases viejas**: la del día del reinicio anterior y las fallidas de hace más de 7 días.

## Comprobar

Que está programado, con su próxima ejecución:

```bash
ssh vps2 systemctl list-timers giftcard-reinicio.timer --no-pager
```

El resultado de las últimas ejecuciones. `resultado=ok` trae la duración total, el corte (los segundos sin atender), la base anterior y lo que se conservó:

```bash
ssh vps2 tail -n 5 /srv/giftcard/reinicios.log
```

El detalle de la última ejecución, paso por paso:

```bash
ssh vps2 journalctl -u giftcard-reinicio --since yesterday --no-pager
```

## Ejecutarlo a mano

Por ejemplo, para restablecer la DEMO antes de una sesión de evaluación. Corre igual que el de las 03:00, con sus mismos plazos, y su salida queda en el diario:

```bash
ssh vps2 systemctl start giftcard-reinicio.service
```

El comando espera a que termine. Mientras dure el cambio de base (paso 4), la DEMO muestra la página de mantención durante unos segundos: no lo ejecute mientras alguien la está evaluando.

## Si falla

`systemctl status giftcard-reinicio.service` queda en «failed», y `reinicios.log` dice en qué paso.

| Línea del registro | Qué pasó | Qué hacer |
|---|---|---|
| `resultado=error paso="Base nueva …"`, `"Migraciones …"`, `"Semilla …"` o `"Comprobación …"` | Falló antes del cambio: la DEMO sigue con los datos del día | Revisar el diario. Si `reinicio comprobar` encontró problemas, nombra cada cuenta que no puede ingresar y por qué. `giftcard_siguiente` queda hasta el reinicio siguiente, que la vuelve a armar |
| `resultado=vuelta-atras` | La base nueva no quedó sana y el script volvió a la del día | La DEMO atiende con la base del día. La nueva queda como `giftcard_fallida_aaaammdd_hhmm` durante 7 días. Revisar el registro de la aplicación que el diario muestra |
| `resultado=error` con «ATENCIÓN» en el diario | La DEMO no volvió a responder | Seguir `recuperacion.md`. El monitor externo ya debería haber avisado |
| `resultado=ok … avisos="…"` | La DEMO quedó con la base nueva, pero el cierre o el borrado de las bases viejas tuvo problemas | Revisar el diario. Un archivo que no se pudo borrar se intenta de nuevo al día siguiente |

Para revisar una base que quedó aparte, en solo lectura:

```bash
ssh vps2 "docker compose --file /srv/giftcard/compose.yml exec -T db psql --username=postgres --dbname=giftcard_anterior_aaaammdd_hhmm --command='SELECT count(*) FROM evento_auditoria'"
```

## Reglas de operación

- No restaure ni respalde a mano entre las 03:00 y el fin del reinicio: `restaurar.sh` y `respaldar.sh` no toman el candado, y el cambio de base cierra las conexiones a la base del día.
- La base del día queda como `giftcard_anterior_…` hasta el reinicio siguiente, sin los archivos que solo ella usaba. El respaldo cifrado de las 02:00 conserva su contenido con su retención (`respaldo.md`).
- Con el almacén en Google Cloud Storage, el cierre no borra archivos: lo informa en el diario, y los archivos de cada día quedan en el bucket.
- Las contraseñas de las cuentas de demostración salen de `semilla.env` (`SEMILLA_<CUENTA>_CORREO` y `SEMILLA_<CUENTA>_CLAVE`). Una cuenta de demostración sin su par en `semilla.env` se informa como «sin comprobar»; un par sin su cuenta en la base es un error.

## Pasos de la persona

1. Desplegar T14.2 (`despliegue.md`). El despliegue instala el temporizador y la página de mantención.
2. Incluir las reglas de la DEMO en el sitio de nginx, una sola vez (`despliegue.md`, «Página de mantención e IP real»).
3. Configurar en el monitor externo el aviso después de dos chequeos fallidos seguidos, o una ventana de mantención diaria de 03:00 a 03:30 (`despliegue.md`, «Monitor externo»).
4. Ensayar el reinicio a mano en el servidor, a una hora sin evaluadores, y anotarlo abajo: duración, corte, que la página de mantención apareció y que la cuenta del administrador ingresa después.

## Ensayos

| Fecha | Dónde | Duración | Resultado |
|---|---|---|---|
| 09/12/2026 | Equipo de desarrollo: las funciones de SQL del script, cargado con `source`, contra un PostgreSQL 18.7 desechable con todas las migraciones | 1 min | Copió 1.442 minutos en dos tandas y los dos informes de disponibilidad con su contenido exacto (comillas y tabulaciones) y su huella; el autor se buscó por su correo en la base nueva, y el informe sin autor quedó sin autor. El cambio de nombres funcionó con una conexión abierta a la base del día, y el usuario de la aplicación leyó la base nueva. Un cambio que falla no movió nada. La vuelta atrás dejó la base del día como `giftcard` y la nueva como `giftcard_fallida_…`. El borrado quitó la base anterior y la fallida viejas y conservó la fallida del día |
| Pendiente | Servidor de la DEMO (persona) | | |
