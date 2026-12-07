# Despliegue de la DEMO

Respalda L.7 (puesta en producción reproducible con un solo comando) y K.18 (respaldo antes de cada despliegue). Lo escribió la tarea T0.5.

## Dónde está

| Qué | Dónde |
|---|---|
| Dirección pública | https://demo-giftcard.aeroconce.cl |
| Servidor | VPS de Hostinger `srv1946997` (Ubuntu 24.04), alias SSH `vps2`. Es compartido con otros proyectos: no se tocan sus contenedores ni sus sitios |
| Carpeta | `/srv/giftcard`, legible solo por root |
| Contenedores | Proyecto de Compose `giftcard-demo`: `app` (escucha en `127.0.0.1:3070`), `worker` (proceso de trabajos, desde T0.6) y `db` (PostgreSQL 18.7, sin puertos publicados). `migraciones` y `semilla` corren solo durante el despliegue y la semilla, y se borran al terminar |
| HTTPS | El nginx del servidor publica el sitio, con certificado de Let's Encrypt que renueva certbot y redirección de HTTP a HTTPS |
| DNS | Cloudflare, zona `aeroconce.cl`: registro A `demo-giftcard` hacia la IP del servidor, en modo «Solo DNS» |

Contenido de `/srv/giftcard`:

| Archivo o carpeta | Para qué |
|---|---|
| `.env` | Versión desplegada (`VERSION`) y claves de la base. Lo genera `preparar-servidor.sh`. Si una versión nueva necesita una clave más, el despliegue la genera y la agrega (así llegó `GIFTCARD_TRABAJOS_CLAVE` en T0.6) |
| `aplicacion.env` | Configuración de la aplicación y del proceso de trabajos, con sus secretos. Lo genera `preparar-servidor.sh` |
| `compose.yml`, `postgres/` | Copias de `docker/demo/compose.yml` y `docker/postgres/` de la versión desplegada |
| `versiones/<commit>/` | Código de las tres últimas versiones subidas |
| `respaldos/` | Los diez últimos respaldos de la base tomados antes de un despliegue |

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

1. Sube el código del último commit a `/srv/giftcard/versiones/<commit>`.
2. Construye en el servidor la imagen de la aplicación y la de migraciones (`docker/Dockerfile`).
3. Genera las claves nuevas que falten en `.env`.
4. Levanta la base, si no estaba arriba, y crea los usuarios de la base que falten (`docker/postgres/inicializar.sh`).
5. Respalda la base en `respaldos/`.
6. Aplica las migraciones pendientes.
7. Levanta la versión nueva de la aplicación y del proceso de trabajos, y espera a que ambos estén sanos y `/api/salud` responda.
8. Si la versión nueva no queda sana en dos minutos, vuelve sola a la anterior y termina con error.
9. Borra las versiones y las imágenes más antiguas, y conserva las tres últimas.

La primera construcción en el servidor tarda unos cinco minutos. Las siguientes tardan alrededor de un minuto, porque reutilizan las capas de la imagen mientras no cambie el archivo de bloqueo. Un cambio solo de documentación o de pruebas no obliga a compilar de nuevo: `.dockerignore` deja `docs/` y `tests/` fuera de la imagen.

## Semilla

La semilla (`prisma/semilla/`, `docs/09-datos-demo.md`) carga lo que la plataforma necesita para que alguien ingrese: la estructura base de unidades, los roles de sistema, la configuración inicial y la cuenta del administrador. Se ejecuta después del despliegue que cierra la fase 1 y cada vez que una tarea agregue datos a la semilla (T14.1). Es determinista: lo que ya existe no se toca, y una cuenta que ya existe conserva su contraseña.

La ejecuta la persona, porque la contraseña del administrador la define ella y nadie más la escribe. Desde la raíz del repositorio, en Git Bash y después de desplegar:

```bash
bash scripts/sembrar-demo.sh
```

Desde PowerShell, con el bash de Git:

```powershell
& "$env:ProgramFiles\Git\bin\bash.exe" scripts/sembrar-demo.sh
```

El comando:

1. Pide el correo y la contraseña de la cuenta del administrador. La contraseña no se muestra al escribirla, se pide dos veces y debe cumplir la política de contraseñas: al menos 12 caracteres (`docs/08-seguridad.md`, sección 1). Antes de seguir, pide confirmar el correo, porque una cuenta de demostración no se desactiva.
2. Los envía al servidor por la entrada de SSH. No quedan en la línea de comandos, en el historial ni en archivos, ni en el equipo ni en el servidor.
3. En el servidor (`docker/demo/sembrar-en-servidor.sh`) construye la imagen de la semilla de la versión desplegada, que reutiliza las capas de la construcción (etapa `semilla` de `docker/Dockerfile`). La ejecuta una vez con el servicio `semilla` de Compose: usuario de migraciones, configuración de la aplicación y `ENTORNO=demo`, que rechaza la contraseña de ejemplo.
4. Borra la imagen al terminar. Si la contraseña no cumple la política, la semilla se detiene sin crear la cuenta, y el comando se puede repetir.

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

Las pruebas de extremo a extremo contra la DEMO, en PowerShell:

```powershell
$env:E2E_URL = 'https://demo-giftcard.aeroconce.cl'; pnpm test:e2e; Remove-Item Env:E2E_URL
```

## Si un despliegue falla

El comando vuelve solo a la versión anterior, también el proceso de trabajos, y muestra las últimas líneas del registro de la aplicación y del proceso de trabajos. Si la versión anterior no trae el proceso de trabajos (es anterior a T0.6), lo detiene. Revise ese mensaje, corrija en el repositorio, haga commit y despliegue de nuevo.

La vuelta atrás no deshace las migraciones. Si una migración dejó la base en mal estado, el respaldo previo está en `/srv/giftcard/respaldos/`. Restaurarlo se describe en `docs/operacion/recuperacion.md` (tarea T8.3).

Para ensayar un despliegue fallido sin romper nada, el comando acepta `--ensayar-falla`: la versión nueva arranca con una configuración inválida, el despliegue la rechaza y vuelve sola a la anterior.

```bash
bash scripts/desplegar-demo.sh --ensayar-falla
```

## Monitor externo

Lo configura una persona, en un servicio alojado fuera del servidor (K.14). Su historial es la base del informe mensual de disponibilidad (K.15).

| Qué | Valor |
|---|---|
| Dirección | `https://demo-giftcard.aeroconce.cl/api/salud` |
| Frecuencia | Cada minuto |
| Respuesta sana | Código 200, con la palabra `ok` en el cuerpo |
| Aviso | Al teléfono, por la aplicación del servicio o por SMS |

Para comprobar que avisa, detenga la aplicación a propósito. Mientras está detenida, `/api/salud` responde 502:

```bash
ssh vps2 'docker compose --file /srv/giftcard/compose.yml stop app'
```

Cuando llegue el aviso, vuelva a levantarla:

```bash
ssh vps2 'docker compose --file /srv/giftcard/compose.yml start app'
```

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
