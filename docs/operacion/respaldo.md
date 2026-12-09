# Respaldo de la base de datos

Respalda I.9 (respaldo durante el plazo contractual), K.19 (mecanismos de respaldo), K.20 (respaldos periódicos), K.18 (respaldo antes de cada despliegue) y K.22 (respaldos verificados). Lo escribió la tarea T8.3. Cómo se restaura un respaldo, y el ensayo de restauración, están en `recuperacion.md`. El diseño está en `docs/07-arquitectura-y-stack.md`, «Respaldo y recuperación».

## Qué se respalda

| Qué | Cómo | Dónde | Retención |
|---|---|---|---|
| Base de datos, cada día | Volcado completo, cifrado y verificado, a las 02:00 de Chile | Almacén de respaldos | Los de los últimos 35 días y el primero de cada mes durante 24 meses |
| Base de datos, antes de cada despliegue | El mismo respaldo cifrado (tipo `manual`) y, además, un volcado sin cifrar para volver atrás rápido (K.18) | Almacén de respaldos, y el volcado en `/srv/giftcard/respaldos/` | El cifrado, como los demás; los volcados, los 10 más recientes |
| Documentos | No van en el respaldo de la base: se guardan una sola vez y nunca se borran ni se sobrescriben | Bucket con versionado de objetos (I.9). En la DEMO, mientras no exista el bucket, el volumen `almacen` del servidor | Todo el contrato |
| Configuración | El código en el repositorio; las claves, en el gestor de secretos de la persona | | |

El almacén de respaldos depende del ambiente:

| Ambiente | Almacén de respaldos | ¿Fuera del servidor? |
|---|---|---|
| Producción | El bucket (`GCS_BUCKET`), en la carpeta `respaldos/` | Sí |
| DEMO, hoy | El volumen `respaldos` del servidor; con la credencial del bucket, la carpeta `respaldos/` del bucket | Sí, desde que la persona entrega la credencial: ver «Pasos de la persona» |
| Desarrollo | La carpeta `respaldos-local/` del repositorio, que Git ignora | No corresponde |

## Cómo funciona

1. Cada día a las 02:00 de Chile, el temporizador `giftcard-respaldo.timer` ejecuta `/srv/giftcard/respaldar.sh diario`. Si a esa hora el servidor estaba apagado, el respaldo corre al encenderlo. El despliegue instala el temporizador y lo actualiza.
2. `respaldar.sh` vuelca la base con `pg_dump --format=custom` dentro del contenedor de la base: la misma versión de PostgreSQL que el servidor, como superusuario, con los dueños y los permisos de cada objeto y el esquema de las colas. El volcado sin cifrar queda en un archivo temporal de `/srv/giftcard/respaldos/`, que solo root lee, y se borra al terminar, también si algo falla.
3. Lee el volcado completo con `pg_restore`: uno truncado o dañado se detiene aquí.
4. Se lo entrega al servicio `respaldo` (`node respaldo.mjs guardar diario`) con `respaldo.sh`, que elige el almacén: el bucket si existe `/srv/giftcard/gcs-respaldos.json`, con `compose.bucket.yml` (red por omisión de Docker, sin acceso a la base, y solo esa credencial); si no, el volumen `respaldos`, sin red. Nunca recibe los secretos de la aplicación. El servicio:
   - comprueba que sea un volcado de `pg_dump` en formato personalizado: una entrada vacía, o el texto de un error, se rechaza;
   - lo cifra con AES-256-GCM, con una llave que deriva de `RESPALDO_CLAVE`, y lo guarda en el almacén de respaldos. El archivo se escribe completo antes de publicarse con su nombre, y un nombre nunca se reemplaza;
   - lo vuelve a leer del almacén y lo descifra completo: la huella SHA-256 del volcado descifrado debe ser la del original. Si no lo es, borra el respaldo y termina con error;
   - guarda su ficha y aplica la retención.

Si un paso falla, el script termina con error y systemd lo registra (ver «Comprobar»).

Cada respaldo deja dos archivos en el almacén:

| Archivo | Contenido |
|---|---|
| `20261209T050000Z-diario.cifrado` | El volcado cifrado. El nombre lleva la fecha en UTC, al segundo, y el tipo: `diario` o `manual` |
| `20261209T050000Z-diario.json` | Su ficha: fecha, tipo, tamaño y huella SHA-256 del volcado y del archivo cifrado, y la hora de la verificación. Se escribe solo después de verificar el respaldo: un respaldo sin ficha no se verificó. No lleva la clave ni datos de la base |

## Formato del archivo cifrado

| Parte | Bytes |
|---|---|
| Marca `RESPALDO` | 8 |
| Versión del formato (1) | 1 |
| Sal de scrypt, aleatoria en cada archivo | 16 |
| Vector inicial de AES-GCM, aleatorio en cada archivo | 12 |
| Volcado cifrado | El largo del volcado |
| Etiqueta de autenticación de GCM | 16 |

- La llave es scrypt de `RESPALDO_CLAVE` con la sal del archivo (32 bytes; N = 2^15, r = 8, p = 1).
- Los 37 bytes de la cabecera entran en la autenticación: cambiar, quitar o agregar un solo byte del archivo, o leerlo con otra clave, hace fallar el descifrado completo.
- Se usa la biblioteca criptográfica de Node.js, sin dependencias nuevas. Con la clave y el código del repositorio (`pnpm respaldo leer`), un respaldo se lee sin la imagen de la plataforma ni el servidor.

## Retención

Después de cada respaldo verificado se conservan:

- Todos los respaldos de los últimos 35 días.
- El primero de cada mes de Chile, durante 24 meses, contando el mes en curso. Es el primero del mes que se verificó, o el primero si ninguno se verificó.

El resto se borra, cada uno con su ficha. Por ejemplo, el 09-12-2026 quedan los 35 respaldos del 05-11-2026 al 09-12-2026 y los del primer día de cada mes, de enero de 2025 a noviembre de 2026: 58 en total.

El contrato dura 24 meses, renovables una vez por otros 24 (`docs/00-contexto-licitacion.md`). La retención cubre el plazo inicial completo; con la renovación, los respaldos mensuales de más de 24 meses se borran, y la información de esos meses sigue en la base vigente y en la entrega de término (K.23 a K.27). Los plazos están en `RETENCION_DE_RESPALDOS` (`src/server/respaldo/retencion.ts`) y en `docs/07`: si el Servicio pide otros, se cambian ahí.

## La clave de los respaldos

- `RESPALDO_CLAVE` la genera el despliegue en el servidor, una sola vez: 64 caracteres al azar en `/srv/giftcard/.env`, que solo root lee. Nunca aparece en el repositorio, en la bitácora ni en los registros.
- **Sin ella, ningún respaldo se puede leer, tampoco en otro servidor.** La persona guarda una copia en su gestor de secretos (ver «Pasos de la persona»). Si se pierde el servidor sin esa copia, se pierden todos los respaldos.
- No se cambia: cada respaldo se lee con la clave que lo cifró. Si hubiera que cambiarla, la anterior se guarda en el gestor de secretos hasta que venza el último respaldo cifrado con ella (24 meses), y esos respaldos se leen con la anterior (`recuperacion.md`, «Leer un respaldo en otro equipo»).

## Comandos en el servidor

Como root, en el servidor de la DEMO (`ssh vps2`):

| Para qué | Comando |
|---|---|
| Respaldar ahora, por ejemplo antes de una mantención | `bash /srv/giftcard/respaldar.sh` |
| Listar los respaldos, del más reciente al más antiguo | `bash /srv/giftcard/respaldo.sh listar` |
| Verificar uno: lo descifra completo y compara sus huellas con las de su ficha | `bash /srv/giftcard/respaldo.sh verificar 20261209T050000Z-diario` |
| Ver cuándo corre el próximo respaldo diario | `systemctl list-timers giftcard-respaldo.timer` |
| Ver el resultado del último respaldo diario | `journalctl --unit giftcard-respaldo.service --since yesterday` |

Restaurar un respaldo está en `recuperacion.md`.

## Comprobar

Una vez por semana, y después de cada despliegue:

1. `listar` muestra el respaldo de hoy (o el de ayer, antes de las 02:00), marcado «verificado».
2. `journalctl` muestra el último respaldo diario con «guardado y verificado» y la retención aplicada.
3. Una vez al mes, `verificar` sobre el respaldo mensual más antiguo: así se sabe que los respaldos viejos siguen legibles.

Si el respaldo diario falla, el temporizador lo intenta de nuevo al día siguiente, y el resultado queda en `journalctl` y en `systemctl status giftcard-respaldo.service`. Todavía nadie recibe un aviso cuando falla: la alerta está anotada como pendiente en `PROGRESO.md`.

## En el equipo de desarrollo

`pnpm respaldo` es la misma orden que corre el servicio `respaldo`, con las variables de `.env.example`: guarda en `respaldos-local/` con la clave de ejemplo. En un carril de trabajo en paralelo se usa con `pnpm entorno` y las bases del carril. En Git Bash, desde la raíz del repositorio (carril 5):

```bash
docker exec giftcard-desarrollo-db-1 pg_dump --username=postgres --format=custom giftcard_c5 > ensayo.dump
docker exec -i giftcard-desarrollo-db-1 pg_restore --file=/dev/null < ensayo.dump
pnpm entorno pnpm respaldo guardar manual --entrada ensayo.dump
pnpm entorno pnpm respaldo listar
```

Git ignora los archivos `*.dump`, pero el volcado no está cifrado: se borra al terminar (`rm ensayo.dump`).

## Pasos de la persona

Claude Code no opera el servidor. Estos pasos los hace la persona; los comandos del servidor se prueban al hacerlos por primera vez, y su resultado se anota en «Ensayos».

1. **Desplegar** la versión con T8.3 (`/desplegar-demo`). El despliegue genera `RESPALDO_CLAVE`, toma el primer respaldo cifrado antes de las migraciones e instala el temporizador. Revisar en su salida los pasos «Respaldo previo» y «Respaldo diario».
2. **Guardar la clave** en el gestor de secretos, con el nombre «Plataforma Gift Card · RESPALDO_CLAVE de la DEMO». La persona la lee una sola vez con este comando; Claude Code no la lee:

   ```bash
   ssh vps2 "sed -n 's/^RESPALDO_CLAVE=//p' /srv/giftcard/.env"
   ```

3. **Comprobar** el primer respaldo con `listar` y `verificar` (ver «Comandos en el servidor»), y al día siguiente, que el temporizador dejó el respaldo de las 02:00.
4. **Crear el bucket** de Google Cloud Storage (T0.7), si todavía no existe: en Santiago (`southamerica-west1`), privado, con acceso uniforme y sin acceso público, con versionado de objetos y con una regla de ciclo de vida que borre las versiones no actuales de la carpeta `respaldos/` a los 30 días. Así un respaldo borrado por error se recupera durante 30 días, y la retención de la plataforma sigue mandando. La cuenta de servicio de la plataforma necesita crear, leer, listar y borrar objetos en ese bucket.
5. **Pasar los respaldos al bucket.** El adaptador ya existe (`respaldos-gcs.ts`). La persona crea una clave JSON de la cuenta de servicio y la deja en el servidor, legible solo por el usuario de los contenedores (uid 1000): `ssh vps2 "install -o 1000 -g 1000 -m 0400 /dev/stdin /srv/giftcard/gcs-respaldos.json" < clave.json`. Agrega el nombre del bucket a `/srv/giftcard/.env` (`RESPALDO_GCS_BUCKET=<nombre>`), respalda a mano (`bash /srv/giftcard/respaldar.sh`) y comprueba con `bash /srv/giftcard/respaldo.sh listar`. Desde entonces los respaldos salen del servidor (K.20); los que quedaron en el volumen `respaldos` no se mueven. Antes de entregar la credencial, la persona puede copiar los respaldos cifrados a su equipo, fuera del repositorio, porque sin la clave no se leen:

   ```bash
   scp -r vps2:/var/lib/docker/volumes/giftcard-demo_respaldos/_data "$HOME/respaldos-demo"
   ```

6. **Ensayar la restauración en el servidor** (`recuperacion.md`, «Ensayo en el servidor») y anotar su fecha y su duración en «Ensayos».

## Ensayos

| Fecha | Ensayo | Duración | Resultado |
|---|---|---|---|
| 09/12/2026 | Respaldo de las bases del carril 5, en el equipo de desarrollo, con los comandos de «En el equipo de desarrollo». Volcado de 207 KB | 11 s: volcado 3 s, lectura completa 3 s, cifrado, guardado y verificación 5 s | Correcto: guardado y verificado. Su restauración está en `recuperacion.md`, «Ensayos» |
