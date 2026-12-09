# Despliegue de la DEMO

Respalda L.7 (puesta en producción reproducible con un solo comando) y K.18 (respaldo antes de cada despliegue). Lo escribió la tarea T0.5.

## Dónde está

| Qué | Dónde |
|---|---|
| Dirección pública | https://demo-giftcard.aeroconce.cl |
| Servidor | VPS de Hostinger `srv1946997` (Ubuntu 24.04), alias SSH `vps2`. Es compartido con otros proyectos: no se tocan sus contenedores ni sus sitios |
| Carpeta | `/srv/giftcard`, legible solo por root |
| Contenedores | Proyecto de Compose `giftcard-demo`: `app` (escucha en `127.0.0.1:3070`), `worker` (proceso de trabajos, desde T0.6) y `db` (PostgreSQL 18.7, sin puertos publicados). `migraciones` y `semilla` corren durante el despliegue y el reinicio diario; `respaldo`, cuando se respalda o se restaura la base (desde T8.3); `entrega`, en la entrega de información (T10.4), y `reinicio`, en el reinicio diario (T14.2). Se borran al terminar |
| HTTPS | El nginx del servidor publica el sitio, con certificado de Let's Encrypt que renueva certbot y redirección de HTTP a HTTPS. Las reglas propias de la DEMO (página de mantención e IP real detrás de Cloudflare) están en `/etc/nginx/snippets/giftcard-demo.conf` y `giftcard-cloudflare.conf`, y la página de mantención en `/var/www/giftcard/` (ver «Página de mantención e IP real») |
| DNS | Cloudflare, zona `aeroconce.cl`: registro A `demo-giftcard` hacia la IP del servidor, en modo «Solo DNS» |

Contenido de `/srv/giftcard`:

| Archivo o carpeta | Para qué |
|---|---|
| `.env` | Versión desplegada (`VERSION`), claves de la base y clave de los respaldos (`RESPALDO_CLAVE`), y el nombre del bucket de los respaldos (`RESPALDO_GCS_BUCKET`), que agrega la persona. Lo genera `preparar-servidor.sh`. Si una versión nueva necesita una clave más, el despliegue la genera y la agrega (así llegaron `GIFTCARD_TRABAJOS_CLAVE` en T0.6 y `RESPALDO_CLAVE` en T8.3) |
| `aplicacion.env` | Configuración de la aplicación y del proceso de trabajos, con sus secretos. Lo genera `preparar-servidor.sh` |
| `semilla.env` | Correo y contraseña de la cuenta del administrador que crea la semilla. El despliegue lo genera la primera vez, con una contraseña aleatoria, y después no lo toca (ver «Semilla») |
| `compose.yml`, `compose.bucket.yml`, `postgres/` | Copias de `docker/demo/compose.yml`, `docker/demo/compose.bucket.yml` y `docker/postgres/` de la versión desplegada |
| `versiones/<commit>/` | Código de las tres últimas versiones subidas |
| `respaldar.sh`, `restaurar.sh`, `respaldo.sh` | Respaldo y restauración de la base, y la entrada al servicio `respaldo` (`docs/operacion/respaldo.md` y `recuperacion.md`). Copias de `docker/demo/` de la versión desplegada |
| `gcs-respaldos.json` | Credencial de la cuenta de servicio del bucket de los respaldos, legible solo por el usuario de los contenedores. La deja la persona (`respaldo.md`, «Pasos de la persona», paso 5); sin ella, los respaldos quedan en el volumen `respaldos` |
| `respaldos/` | Los diez últimos volcados de la base tomados antes de un despliegue, sin cifrar. Los respaldos cifrados están en el almacén de respaldos (`respaldo.md`) |
| `reiniciar-demo.sh`, `reinicios.log` | Reinicio diario de los datos de la DEMO y una línea por cada ejecución, con su resultado (`reinicio-diario.md`). El script es una copia de `docker/demo/` de la versión desplegada |
| `operacion.lock` | Candado que comparten el despliegue y el reinicio diario, para que nunca corran a la vez |

Los secretos se generaron en el servidor y no están en ningún otro lugar: ni en el repositorio, ni en este documento.

## Antes de desplegar

1. La rama `main` está limpia y al día: el despliegue usa el último commit.
2. `pnpm verificar` pasa.
3. `pnpm audit` no informa vulnerabilidades altas sin mitigar.
4. Si hay migraciones nuevas, se revisó que ninguna borra datos.
5. El equipo tiene el alias SSH `vps2` en `~/.ssh/config`, con la llave del servidor.

## Desplegar

Desde la raíz del repositorio, en Git Bash:

```bash
bash scripts/desplegar-demo.sh
```

El comando:

1. Sube el código del último commit a `/srv/giftcard/versiones/<commit>`. Si hay un reinicio diario en curso (`reinicio-diario.md`), espera a que termine, hasta 30 minutos.
2. Construye en el servidor la imagen de la aplicación, la de migraciones y la de la semilla (`docker/Dockerfile`).
3. Genera las claves nuevas que falten en `.env`, y `semilla.env` si no existe.
4. Levanta la base, si no estaba arriba, y crea los usuarios de la base que falten (`docker/postgres/inicializar.sh`).
5. Respalda la base: un volcado sin cifrar en `respaldos/` y un respaldo cifrado y verificado en el almacén de respaldos (`respaldo.md`). Si no puede respaldar, se detiene.
6. Aplica las migraciones pendientes.
7. Ejecuta la semilla, que agrega lo que falta y no toca lo que ya existe. Si falla, el despliegue se detiene sin cambiar de versión.
8. Levanta la versión nueva de la aplicación y del proceso de trabajos, y espera a que ambos estén sanos y `/api/salud` responda.
9. Si la versión nueva no queda sana en dos minutos, vuelve sola a la anterior y termina con error.
10. Instala o actualiza el temporizador del respaldo diario (`giftcard-respaldo.timer`).
11. Instala o actualiza el reinicio diario (`giftcard-reinicio.timer`), la página de mantención y las reglas de la DEMO en nginx, con las direcciones de Cloudflare al día. nginx se recarga solo si sus reglas cambiaron, y si no las acepta, vuelven las anteriores con un aviso.
12. Borra las versiones y las imágenes más antiguas, y conserva las tres últimas.

La primera construcción en el servidor tarda unos cinco minutos. Las siguientes tardan alrededor de un minuto, porque reutilizan las capas de la imagen mientras no cambie el archivo de bloqueo. Un cambio solo de documentación o de pruebas no obliga a compilar de nuevo: `.dockerignore` deja `docs/` y `tests/` fuera de la imagen.

## Semilla

La semilla (`prisma/semilla/`, `docs/09-datos-demo.md`) carga lo que la plataforma necesita para que alguien ingrese: la estructura base de unidades, los roles de sistema, la configuración inicial y la cuenta del administrador. El despliegue la ejecuta siempre, después de las migraciones, con el servicio `semilla` de Compose: la etapa `semilla` de `docker/Dockerfile`, el usuario de migraciones, la configuración de la aplicación, `semilla.env` y `ENTORNO=demo`, que rechaza la contraseña de ejemplo. Es determinista: lo que ya existe no se toca, y una cuenta que ya existe conserva su contraseña.

La cuenta del administrador sale de `/srv/giftcard/semilla.env`. El primer despliegue que lo necesita lo genera, con permisos solo para root. El correo es `administrador@` más el dominio de correo de la DEMO, el mismo de `preparar-servidor.sh`, y la contraseña tiene 24 caracteres aleatorios. Nadie la escribe y no sale del servidor: no queda en el repositorio, en este documento ni en el registro del despliegue. Para ingresar, la persona la lee en su propia terminal:

```bash
ssh vps2 cat /srv/giftcard/semilla.env
```

Es una cuenta de demostración: desde la plataforma no se le cambia la contraseña ni se desactiva (`docs/09-datos-demo.md`). Las cuentas definitivas que se entregan a la comisión las define T14.1.

## Comprobar

La revisión de salud responde `{"estado":"ok"}`:

```bash
curl https://demo-giftcard.aeroconce.cl/api/salud
```

Los contenedores, con su estado de salud (`app` y `worker` deben decir `healthy`):

```bash
ssh vps2 'docker compose --file /srv/giftcard/compose.yml ps'
```

Las últimas ejecuciones de las tareas programadas. La tarea `sistema.latido` deja una fila cada 15 minutos, en los minutos 00, 15, 30 y 45 (la franja se guarda en UTC):

```bash
ssh vps2 "docker compose --file /srv/giftcard/compose.yml exec -T db psql --username=postgres --dbname=giftcard --command='SELECT tarea, franja, iniciada_en FROM ejecucion_tarea ORDER BY franja DESC LIMIT 5'"
```

Las pruebas de extremo a extremo contra la DEMO, en PowerShell. Sin cuenta corren solo las públicas (HTTPS, cabeceras y modalidad web):

```powershell
$env:E2E_URL = 'https://demo-giftcard.aeroconce.cl'; pnpm test:e2e; Remove-Item Env:E2E_URL
```

Con la cuenta del administrador de `semilla.env` corren también las que necesitan una sesión. Las ejecuta la persona en su terminal, porque ingresan con la contraseña:

```powershell
$env:E2E_CORREO = ssh vps2 "sed -n 's/^SEMILLA_ADMINISTRADOR_CORREO=//p' /srv/giftcard/semilla.env"; $env:E2E_CLAVE = ssh vps2 "sed -n 's/^SEMILLA_ADMINISTRADOR_CLAVE=//p' /srv/giftcard/semilla.env"; $env:E2E_URL = 'https://demo-giftcard.aeroconce.cl'; pnpm test:e2e; Remove-Item Env:E2E_URL, Env:E2E_CORREO, Env:E2E_CLAVE
```

## Si un despliegue falla

El comando vuelve solo a la versión anterior, también el proceso de trabajos, y muestra las últimas líneas del registro de la aplicación y del proceso de trabajos. Si la versión anterior no trae el proceso de trabajos (es anterior a T0.6), lo detiene. Revise ese mensaje, corrija en el repositorio, haga commit y despliegue de nuevo.

La vuelta atrás no deshace las migraciones. Si una migración dejó la base en mal estado, se restaura el respaldo previo al despliegue: `docs/operacion/recuperacion.md`, «Volver al respaldo previo a un despliegue».

Para ensayar un despliegue fallido sin romper nada, el comando acepta `--ensayar-falla`: la versión nueva arranca con una configuración inválida, el despliegue la rechaza y vuelve sola a la anterior.

```bash
bash scripts/desplegar-demo.sh --ensayar-falla
```

## Monitor externo

Lo configura una persona, en un servicio alojado fuera del servidor (K.14). Con su token, la plataforma guarda cada minuto en que respondió, y con esos minutos arma el informe mensual de disponibilidad (K.15, `mantenciones.md`). El historial del servicio de monitoreo sirve para contrastarlo.

| Qué | Valor |
|---|---|
| Dirección | `https://demo-giftcard.aeroconce.cl/api/salud` |
| Frecuencia | Cada minuto |
| Cabecera | `Authorization: Bearer ` seguido del valor de `MONITOR_TOKEN` de `/srv/giftcard/aplicacion.env`. Sin ella, la plataforma responde, pero no guarda el minuto y el mes queda «Sin medición» |
| Respuesta sana | Código 200, con la palabra `ok` en el cuerpo |
| Aviso | Al teléfono, por la aplicación del servicio o por SMS |

El token es un secreto: se copia del servidor al servicio de monitoreo y no se escribe en otro lugar.

El reinicio diario de los datos (`reinicio-diario.md`) deja la aplicación sin responder menos de un minuto, poco después de las 03:00. Para que no avise cada noche, configure el aviso después de dos chequeos fallidos seguidos o, si el servicio lo permite, una ventana de mantención diaria de 03:00 a 03:30. Ese corte no se descuenta en el informe mensual: un hueco de hasta dos minutos no es caída (`mantenciones.md`).

Para comprobar que avisa, detenga la aplicación a propósito. Mientras está detenida, `/api/salud` responde 503 con la página de mantención (502 si el sitio todavía no incluye las reglas de la DEMO):

```bash
ssh vps2 'docker compose --file /srv/giftcard/compose.yml stop app'
```

Cuando llegue el aviso, vuelva a levantarla:

```bash
ssh vps2 'docker compose --file /srv/giftcard/compose.yml start app'
```

## Página de mantención e IP real

Desde T14.2, el despliegue instala dos archivos de reglas para el sitio de la DEMO en nginx (`docker/demo/nginx-giftcard.conf`):

- **Página de mantención.** Cuando la aplicación no responde (el reinicio diario, un cambio de versión o una caída), nginx responde 503 con `/var/www/giftcard/mantencion-giftcard.html`, una página estática con la franja de la DEMO, la hora del reinicio y el correo de soporte, que no depende de la aplicación ni de la base.
- **IP real detrás de Cloudflare.** `/etc/nginx/snippets/giftcard-cloudflare.conf` tiene las direcciones que publica Cloudflare, al día en cada despliegue. Con el proxy de Cloudflare activo, nginx toma la IP del usuario de `CF-Connecting-IP` solo si la petición llega desde ellas, y la aplicación la sigue recibiendo en `X-Real-IP`: el límite de intentos por IP (B.3) y el registro de accesos siguen viendo a cada persona.

Un servidor nuevo los incluye desde el inicio (`docker/demo/nginx.conf`). En el servidor actual, el sitio se publicó antes y la persona agrega la inclusión una sola vez, mientras el despliegue lo avisa:

1. Abra el sitio en el servidor: `ssh -t vps2 nano /etc/nginx/sites-available/demo-giftcard.aeroconce.cl`.
2. En el bloque `server` que escucha en el puerto 443 (el que tiene `proxy_pass http://127.0.0.1:3070`), fuera de `location /`, agregue la línea:

   ```nginx
   include /etc/nginx/snippets/giftcard-demo*.conf;
   ```

3. Compruebe y recargue: `ssh vps2 'nginx -t && systemctl reload nginx'`. Si `nginx -t` falla, quite la línea y no recargue: el servidor tiene otros sitios.
4. Compruebe la página en el próximo reinicio a mano (`reinicio-diario.md`, «Ejecutarlo a mano»): mientras dura el cambio, `curl --head https://demo-giftcard.aeroconce.cl/ingresar` responde `503`.

Para activar el proxy de Cloudflare (`docs/08-seguridad.md`, fila HTTPS), lo decide la persona:

1. Con las reglas ya incluidas, en Cloudflare, zona `aeroconce.cl`, ponga el modo SSL/TLS en «Completo (estricto)» y cambie el registro `demo-giftcard` a «Con proxy».
2. Compruebe que certbot sigue renovando: `ssh vps2 certbot renew --dry-run`.
3. Ingrese a la DEMO y compruebe en «Auditoría», «Registro de accesos», que la IP es la de su conexión y no una de Cloudflare.

## Primera vez en un servidor

1. En Cloudflare, cree el registro A del dominio hacia la IP del servidor, en modo «Solo DNS».
2. Suba el código. El comando se detiene y pide preparar el servidor:

   ```bash
   bash scripts/desplegar-demo.sh
   ```

3. Prepare el servidor con el comando que indica el paso anterior. Genera los secretos, publica el sitio en nginx y pide el certificado de HTTPS:

   ```bash
   ssh vps2 bash /srv/giftcard/versiones/<commit>/docker/demo/preparar-servidor.sh demo-giftcard.aeroconce.cl <correo de soporte>
   ```

   Si el DNS todavía no apunta al servidor, certbot no obtiene el certificado y el script lo avisa: se vuelve a ejecutar cuando apunte. Lo que ya existe no se toca.

4. Despliegue:

   ```bash
   bash scripts/desplegar-demo.sh
   ```

## Ensayos

| Fecha | Ensayo | Duración | Resultado |
|---|---|---|---|
| 01/12/2026 | Primer despliegue en el servidor, con preparación y certificado | 5 min de construcción | La DEMO responde por HTTPS; HTTP redirige con 301 a HTTPS |
| 01/12/2026 | Despliegue de una versión nueva | 70 s | Respaldo previo, migraciones al día y `/api/salud` sana |
| 01/12/2026 | Despliegue fallido (`--ensayar-falla`) | 20 s | La versión nueva no arrancó («La configuración del entorno no es válida»), el comando volvió solo a la anterior y terminó con error. `/api/salud` siguió sana |
| 01/12/2026 | Primer despliegue con el proceso de trabajos (T0.6) | 4 min, con dependencias nuevas | Generó la clave nueva en `.env`, recreó la base con ella y creó el usuario `giftcard_trabajos`. La migración creó el esquema de las colas. `app` y `worker` quedaron sanos, y `sistema.latido` dejó su fila de las 23:00 |
| 07/12/2026 | Despliegue de la fase 1 | 8 min, con dependencias nuevas | La construcción falló dos veces sin tocar el servidor: `next build` revisaba los tipos de `playwright.config.ts`, que importa desde `tests/`, y esbuild no empaqueta el binario nativo de `@node-rs/argon2`. Corregido y probado en el equipo, aplicó las 7 migraciones de la fase 1 con respaldo previo, y `app` y `worker` quedaron sanos |
| 07/12/2026 | Primera semilla automática | 3 min | Generó `semilla.env`, creó las 17 unidades, los 8 roles y la cuenta del administrador con alcance nacional. La contraseña no aparece en el registro del despliegue. Las 15 pruebas públicas pasaron contra la DEMO en los tres perfiles |
