# Recuperación ante fallas

Respalda K.21 (procedimientos documentados de recuperación, probados con un ensayo de restauración), K.19 (scripts de respaldo y de restauración probados) y K.22 (integridad de los datos). Lo escribió la tarea T8.3; la tarea T14.4 agrega cómo levantar la DEMO en otro servidor y su ensayo. Cómo se toman los respaldos está en `respaldo.md`.

## Qué hacer ante cada falla

| Falla | Qué hacer |
|---|---|
| La versión nueva no arranca al desplegar | Nada: el despliegue vuelve solo a la versión anterior (`despliegue.md`, «Si un despliegue falla») |
| Una migración o la semilla falló al desplegar | La versión anterior sigue funcionando. Si la base quedó a medias, restaurar el respaldo previo al despliegue («Volver al respaldo previo a un despliegue») |
| Se borraron o se dañaron datos: un error humano, una falla de la base o de su disco | Restaurar el último respaldo verificado anterior a la falla («Restaurar un respaldo») |
| Se perdió el servidor | Servidor nuevo, con la misma clave de los respaldos («Servidor nuevo») |
| La verificación diaria encontró la cadena de la bitácora alterada | Investigar antes de restaurar: la bitácora muestra el primer evento que no cuadra. Si hay que restaurar, se elige un respaldo anterior a ese evento |

Cuánto se puede perder: lo ocurrido después del último respaldo diario, hasta 24 horas. Cuánto demora: ver «Ensayos».

## Antes de restaurar

- **Restaurar reemplaza la base completa.** Todo lo registrado después del respaldo se pierde de la base. `restaurar.sh` respalda antes la base actual (un respaldo `manual`), para recuperar lo que se necesite de ella.
- Avisar a los usuarios: la plataforma se detiene mientras dura la restauración.
- Elegir el respaldo con `listar` (`respaldo.md`, «Comandos en el servidor»): el último marcado «verificado» que es anterior a la falla.
- **Documentos.** Los archivos no van en el respaldo de la base: están en el almacén de documentos, que nunca borra ni sobrescribe un archivo. Los documentos que la base restaurada registra siguen ahí. Los generados después del respaldo quedan en el almacén sin registro, y la plataforma no los muestra.

## Restaurar un respaldo

En la DEMO, como root, con el nombre del respaldo:

```bash
ssh -t vps2 bash /srv/giftcard/restaurar.sh 20261209T050000Z-diario
```

`-t` hace falta para responder la confirmación. `restaurar.sh`:

1. Descifra el respaldo y verifica su huella (`respaldo leer`), y lo lee completo con `pg_restore`. Un respaldo alterado, incompleto o leído con otra clave se detiene aquí, sin tocar la base.
2. Pide escribir `RESTAURAR`.
3. Respalda la base actual (`respaldar.sh manual`). Si la base actual no se puede volcar, se agrega `--sin-respaldo-previo` al comando.
4. Detiene la aplicación y el proceso de trabajos.
5. Borra la base y la crea de nuevo desde el respaldo, con `pg_restore --create`: así vuelven también el dueño, los permisos y las propiedades de la base, no solo sus tablas.
6. Aplica las migraciones de la versión desplegada que el respaldo no tenga.
7. Levanta la aplicación y el proceso de trabajos, y comprueba `/api/salud`.

Termina con «Restauración terminada: /api/salud responde con la base del respaldo …». Después:

- Ingresar a la plataforma y revisar los últimos registros que se esperan (por ejemplo, las últimas asignaciones).
- La verificación diaria de la cadena de la bitácora (`auditoria.verificar_cadena`) debe seguir íntegra: el respaldo trae la bitácora y la punta de su cadena juntas.

## Volver al respaldo previo a un despliegue

Si una migración o la semilla dejó la base a medias, el despliegue se detuvo antes de cambiar de versión: `/srv/giftcard/.env` sigue con la versión anterior, y la restauración aplica sus migraciones, que el respaldo ya tiene. Hay dos respaldos previos a cada despliegue:

- El respaldo cifrado `manual` de la hora del despliegue, en `listar`. Se restaura como cualquier otro: `restaurar.sh <nombre>`.
- El volcado sin cifrar de `/srv/giftcard/respaldos/`, con la versión en su nombre. Sirve también para las versiones anteriores a T8.3:

  ```bash
  ssh -t vps2 bash /srv/giftcard/restaurar.sh respaldos/20261209T150000Z-antes-de-<commit>.dump
  ```

Si la versión nueva ya quedó desplegada y el problema aparece después, primero se corrige en el repositorio (o se revierte el cambio) y se despliega, y recién entonces se restaura.

## Leer un respaldo en otro equipo

Sirve para recuperar un dato puntual sin tocar la DEMO, o si se perdió el servidor y no hay otro. Se necesita el repositorio con sus dependencias (`pnpm install --frozen-lockfile`), la carpeta con los archivos del respaldo (`.cifrado` y `.json`) y la clave del gestor de secretos. En Git Bash, desde la raíz del repositorio, con la clave en una variable que no queda en el historial:

```bash
read -rsp 'Clave de los respaldos: ' RESPALDO_CLAVE && export RESPALDO_CLAVE
ENTORNO=demo ALMACEN_PROVEEDOR=local RESPALDO_RUTA_LOCAL="$HOME/respaldos-demo" pnpm respaldo leer 20261209T050000Z-diario --salida restaurar.dump
```

Con el bucket, el mismo comando lee la carpeta `respaldos/` del bucket en lugar de una carpeta del equipo, con una clave JSON de una cuenta de servicio que pueda leerlo:

```bash
ENTORNO=demo ALMACEN_PROVEEDOR=gcs GCS_BUCKET=<nombre del bucket> GOOGLE_APPLICATION_CREDENTIALS="$HOME/gcs-respaldos.json" pnpm respaldo leer 20261209T050000Z-diario --salida restaurar.dump
```

`restaurar.dump` es el volcado sin cifrar: se restaura en una base de prueba con `pg_restore` y se borra al terminar (Git ignora los archivos `*.dump`).

## Servidor nuevo

Si se pierde el servidor de la DEMO. La tarea T14.4 completa este procedimiento y lo ensaya.

1. Preparar el servidor nuevo como en `despliegue.md`, «Primera vez en un servidor», hasta antes de desplegar.
2. **Antes del primer despliegue**, agregar a `/srv/giftcard/.env` la clave de los respaldos del gestor de secretos, en una línea `RESPALDO_CLAVE=…`. Sin ella, el despliegue genera una clave nueva, que no lee los respaldos anteriores.
3. Desplegar.
4. Copiar los respaldos al volumen `respaldos` del servidor nuevo: los archivos `.cifrado` y `.json` del respaldo que se restaurará. Con el bucket, en vez de copiarlos se dejan su credencial y `RESPALDO_GCS_BUCKET` como en `respaldo.md`, «Pasos de la persona», paso 5: el servidor nuevo lee el mismo bucket.
5. Restaurar con `--sin-respaldo-previo`, porque la base nueva solo tiene la semilla:

   ```bash
   ssh -t vps2 bash /srv/giftcard/restaurar.sh 20261209T050000Z-diario --sin-respaldo-previo
   ```

6. Comprobar como en «Restaurar un respaldo», y anotar el ensayo.

## Ensayo en el equipo de desarrollo

Se hizo el 09/12/2026 en las bases del carril 5, con los mismos pasos de `restaurar.sh`. En Git Bash, desde la raíz del repositorio:

1. Se cargaron datos con la prueba de extremo a extremo de asignaciones (tarjetas, traspaso, asignación, entrega, documentos en PDF y bitácora) y se levantó un momento el proceso de trabajos, para que la base tuviera también las tablas de las colas, como la de la DEMO.
2. Se anotó el estado de la base: un volcado en texto con `pg_dump --create` (sin las líneas `\restrict`, que cambian en cada volcado) y su SHA-256, las filas de cada tabla, el dueño y los permisos de la base, y la verificación de la cadena de la bitácora (`verificarCadena`).
3. Se respaldó con los comandos de `respaldo.md`, «En el equipo de desarrollo».
4. Se restauró:

   ```bash
   pnpm entorno pnpm respaldo leer 20261209T104521Z-manual --salida restaurar.dump
   docker exec -i giftcard-desarrollo-db-1 pg_restore --file=/dev/null < restaurar.dump
   docker exec giftcard-desarrollo-db-1 psql --username=postgres --dbname=postgres --set=ON_ERROR_STOP=1 --command='DROP DATABASE IF EXISTS giftcard_c5 WITH (FORCE)'
   docker exec -i giftcard-desarrollo-db-1 pg_restore --username=postgres --dbname=postgres --create --exit-on-error < restaurar.dump
   pnpm entorno pnpm db:desplegar
   rm restaurar.dump
   ```

5. Se comparó el estado con el del paso 2, se levantó la plataforma (`pnpm entorno pnpm dev`), se consultó `/api/salud` y se corrieron las pruebas de extremo a extremo de acceso y de auditoría, que ingresan con la cuenta del administrador y recorren la bitácora y el registro de accesos.

## Ensayo en el servidor

La persona lo hace una vez en la DEMO, después de desplegar T8.3, y lo anota en «Ensayos». Con datos ficticios, restaurar el respaldo recién tomado no pierde nada:

1. `ssh vps2 bash /srv/giftcard/respaldar.sh` y anotar el nombre del respaldo que informa.
2. `ssh -t vps2 time bash /srv/giftcard/restaurar.sh <nombre>`: anotar su duración.
3. Ingresar a la plataforma y revisar que estén los datos de antes.

## Ensayos

| Fecha | Ensayo | Duración | Resultado |
|---|---|---|---|
| 09/12/2026 | Respaldo y restauración en el equipo de desarrollo, en las bases del carril 5 («Ensayo en el equipo de desarrollo»). Base de 46 tablas y 576 filas: 32 tarjetas, 2 asignaciones, 4 documentos, 28 eventos de la bitácora y las tablas de las colas. Volcado de 207 KB | Respaldo: 11 s. Restauración: 527 s, de los cuales 485 s fueron la espera de `DROP DATABASE` por un punto de control de la base local, que compartían otras cuatro sesiones con sus pruebas; sin esa espera, 43 s (descifrar y verificar 4 s, leer el volcado 1 s, `pg_restore --create` 20 s, migraciones 17 s). La plataforma respondió `/api/salud` 11 s después de levantarla | Correcto. El volcado en texto de la base restaurada es idéntico al de la original (mismo SHA-256), con las mismas filas en cada tabla y el mismo dueño y permisos de la base. La cadena de la bitácora quedó íntegra, con sus 28 eventos, y siguió íntegra con los 6 eventos nuevos de las pruebas, encadenados sobre la punta restaurada. Las 9 pruebas de acceso y auditoría pasaron, y los 4 documentos siguieron en el almacén con su huella SHA-256 |
