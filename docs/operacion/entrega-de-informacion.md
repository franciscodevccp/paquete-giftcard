# Entrega de información al término del contrato

Respalda K.23 (entrega íntegra, sin costo adicional), K.24 (base de datos en formato interoperable), K.25 (documentos con un índice), K.26 (reportes históricos) y K.27 (bitácoras de auditoría y trazabilidad). Lo escribió la tarea T10.4. El script es `scripts/exportar-todo.ts`, y su diseño está en `docs/07-arquitectura-y-stack.md`, «Respaldo y recuperación». Lo que el oferente se compromete a entregar está en la propuesta técnica, sección 7.

## Quién hace qué

| Paso | Quién |
|---|---|
| Acordar con el Servicio la fecha, el medio de entrega y quién recibe | La persona a cargo del contrato |
| Avisar la ventana y dejar la plataforma sin usuarios | Soporte, con un aviso de mantención (`mantenciones.md`) |
| Generar y comprobar el paquete en el servidor | La persona que opera el servidor |
| Entregarlo e informar su huella por otro canal | La persona a cargo del contrato |
| Eliminar la información después de la recepción conforme, con constancia escrita | La persona a cargo del contrato. La plataforma no lo hace sola |

## 1. Qué trae el paquete

Una carpeta `entrega-aaaa-mm-dd-hhmm`, con la hora de Chile en que se generó:

| Ruta | Contenido | Requisito |
|---|---|---|
| `LEEME.txt` | Qué trae el paquete, cómo se carga, qué no se entrega y los problemas que encontró el script | K.23 |
| `base-de-datos/esquema-y-datos.sql` | La estructura y los datos de la base, en SQL de PostgreSQL | K.24 |
| `base-de-datos/tablas/<tabla>.csv` | Un CSV por tabla, con el nombre de cada columna en la primera línea | K.24 |
| `base-de-datos/tablas.csv` | Cuántas filas tiene cada tabla y qué columnas se omitieron | K.24 |
| `documentos/<registro>/<identificador>/NN-<nombre>` | Cada documento, en la carpeta del registro al que pertenece: tarjetas, asignaciones, traspasos, lotes de carga, rendiciones o tickets. Los respaldos de un gasto van en la carpeta de su rendición, y el índice dice de qué gasto son | K.25 |
| `documentos/indice.csv` | Cada documento con su registro, tipo, versión, estado, quién lo subió, cuándo, su huella y si coincide con ella | K.25 |
| `reportes/<reporte>/<reporte>-<año>.xlsx` y `.pdf` | Cada reporte de la plataforma, un archivo por año desde el primer registro, con su fila «Total». Un año sin filas no genera archivo, y uno con más de 30.000 filas en Excel o 5.000 en PDF va en partes, con el total al final de la última | K.26 |
| `reportes/disponibilidad/informe-de-disponibilidad-aaaa-mm.pdf` | Cada informe mensual de disponibilidad (K.15), con el contenido con que se generó | K.26 |
| `bitacoras/bitacora-de-auditoria.csv` | La bitácora de auditoría completa, con las columnas de su exportación desde la plataforma | K.27 |
| `bitacoras/registro-de-accesos.csv` | El registro de accesos completo | K.27 |
| `bitacoras/movimientos-de-tarjetas.csv` | La trazabilidad de las tarjetas: cada movimiento, con su fecha, sus estados, las unidades, las personas y el folio al que pertenece | K.27 |
| `sumas-sha256.txt` | La huella SHA-256 de cada archivo anterior, para comprobarlas con `sha256sum -c` | K.23 |
| `indice-de-archivos.csv` | Cada archivo del paquete, con su tamaño y su huella SHA-256 | K.23 |

Formatos:

- **SQL.** Crea los tipos y las tablas, inserta los datos y después agrega las claves primarias, los índices únicos, las restricciones `CHECK` y las claves foráneas. Se carga en una base vacía de PostgreSQL 18 o posterior. Trae cada texto exacto.
- **CSV.** RFC 4180, en UTF-8 sin BOM, separados por comas y con CRLF al final de cada línea. Un valor nulo va vacío y sin comillas, y un texto vacío va entre comillas, como en `COPY ... CSV` de PostgreSQL. Las fechas de las tablas van en UTC; las de los índices y las bitácoras, en hora de Chile.
- **Fórmulas.** Un texto que empieza con `=`, `+`, `-`, `@`, una tabulación o un retorno lleva un apóstrofo delante, para que una planilla no lo ejecute como fórmula (`docs/08-seguridad.md`, sección 4). Con `--valores-exactos`, los CSV de las tablas lo traen sin apóstrofo; los índices y las bitácoras lo llevan siempre.

## 2. Qué no se entrega, y por qué

| Qué | Por qué |
|---|---|
| Las tablas `session` y `verification` | Guardan el código de cada sesión abierta y los enlaces de recuperación de contraseña: con ellos alguien podría entrar a la plataforma |
| Las columnas `password`, `accessToken`, `refreshToken` e `idToken` de `account` | Guardan el hash de cada contraseña y los códigos de acceso. Para volver a entrar, cada persona define una contraseña nueva |
| La tabla `_prisma_migrations` | Es el registro de las migraciones de la plataforma, no información del Servicio |
| Valores por omisión, funciones, disparadores, secuencias, índices de búsqueda, privilegios y colas de trabajos | Son funcionamiento de la plataforma, no información |

Una prueba (`tests/integracion/entrega-de-informacion.test.ts`) exige que toda columna cuyo nombre termina como una credencial (`password`, `secret`, `token`, `pin`, `cvv`, `cvc`, `canje`, `backup_codes`) quede fuera: una columna así que agregue una tarea futura, por ejemplo la del segundo factor (T13.1), falla la prueba hasta que se excluya. La plataforma nunca guarda la clave, el PIN ni el código de canje de una tarjeta (`CLAUDE.md`, regla 9).

Documentos (K.25): desde la integración del 09/12, el índice tiene una columna por cada vínculo del documento: tarjeta, asignación, traspaso, lote de carga, rendición, gasto y ticket. Un vínculo nuevo que agregue una tarea futura falla la prueba «K.25 todo campo de Documento que apunta a otro registro…» hasta que se sume a `VINCULOS_DEL_DOCUMENTO` (`src/server/entrega/documentos.ts`).

## 3. Generar el paquete en el servidor

Antes:

1. La versión desplegada trae T10.4 (el servicio `entrega` de `docker/demo/compose.yml`).
2. Hay un aviso de mantención publicado y autorizado, y nadie usa la plataforma. La base, los datos de los documentos y las bitácoras salen de una misma foto de la base, pero los reportes y los archivos de los documentos se leen después: un cambio en el intertanto quedaría a medias.
3. La carpeta de destino existe, es del usuario 1000 (el usuario `node` de la imagen) y solo él la lee. Como root, en el servidor (`ssh vps2`):

   ```bash
   install -d -o 1000 -g 1000 -m 700 /srv/giftcard/entrega
   ```

Generar:

```bash
docker compose --file /srv/giftcard/compose.yml --profile entrega run --rm -T entrega
```

El servicio lee el almacén de documentos sin poder cambiarlo y escribe solo en `/srv/giftcard/entrega`. Al terminar muestra un resumen: la carpeta, cuántos archivos, tablas, filas, documentos, reportes y eventos trae, si la cadena de la bitácora está íntegra y la **huella SHA-256 de `indice-de-archivos.csv`**, que se anota para informarla aparte. Termina con código 0 si no encontró problemas, y con 1 si algún documento falta o no coincide con su huella, o si la cadena de la bitácora está alterada: igual entrega todo lo demás, y el LEEME lista cada problema (sección 5).

La entrega queda en la bitácora de la plataforma como «Exportar» del módulo Soporte, a nombre de la plataforma, con la huella del índice.

En un equipo de desarrollo, sobre la base de un carril:

```bash
pnpm entorno pnpm exportar-todo --destino <carpeta>
```

## 4. Comprobar y entregar

En la carpeta del paquete (`/srv/giftcard/entrega/entrega-aaaa-mm-dd-hhmm`):

1. Las huellas de todos los archivos coinciden:

   ```bash
   sha256sum -c --quiet sumas-sha256.txt
   sha256sum indice-de-archivos.csv
   ```

   La primera no muestra nada si todo coincide; la segunda debe dar la huella que mostró el script.
2. `LEEME.txt` dice «Ninguno.» bajo «PROBLEMAS ENCONTRADOS», o cada problema está explicado al Servicio.
3. Opcional: el SQL se carga sin errores en una base de prueba, **nunca en la base `giftcard`**:

   ```bash
   docker compose --file /srv/giftcard/compose.yml exec -T db createdb --username=postgres entrega_prueba
   docker compose --file /srv/giftcard/compose.yml exec -T db psql --username=postgres --dbname=entrega_prueba --set ON_ERROR_STOP=1 --quiet < base-de-datos/esquema-y-datos.sql
   docker compose --file /srv/giftcard/compose.yml exec -T db dropdb --username=postgres entrega_prueba
   ```

Entregar:

1. Comprimir la carpeta y anotar la huella del archivo comprimido:

   ```bash
   cd /srv/giftcard/entrega
   tar -czf entrega-aaaa-mm-dd-hhmm.tar.gz entrega-aaaa-mm-dd-hhmm
   sha256sum entrega-aaaa-mm-dd-hhmm.tar.gz
   ```

2. Entregarla por el medio que indique el Servicio (un disco cifrado o una transferencia segura), nunca por correo: trae nombres, correos y direcciones IP de los funcionarios.
3. Informar por otro canal (por ejemplo, el oficio que acompaña la entrega) la huella de `indice-de-archivos.csv` y la del archivo comprimido, para que el Servicio compruebe que recibió lo que se generó.
4. Después de la recepción conforme, eliminar la información de los servidores y de los respaldos, y dejar constancia escrita (propuesta técnica, sección 7). Lo decide y lo hace la persona a cargo del contrato.

## 5. Si algo falla

| Mensaje | Qué hacer |
|---|---|
| «La carpeta … ya existe y la entrega no la reemplaza» | Ya hay un paquete generado en ese minuto. Espere al minuto siguiente o use otro destino. La entrega nunca reemplaza una anterior |
| «El documento … falta en el almacén» | El archivo no está en el almacén. Con el bucket versionado se recupera la versión guardada (`recuperacion.md`); después se genera un paquete nuevo |
| «El documento … no coincide con su huella» | El archivo cambió después de cargarse. El paquete trae el archivo como está, marcado en `documentos/indice.csv`. Recuperar la versión original del bucket y generar un paquete nuevo, o informarlo al Servicio |
| «La cadena de la bitácora no cuadra» | Algún evento se alteró fuera de la plataforma (la alerta «Bitácora alterada» lo habría avisado). El CSV trae la bitácora como está: informarlo al Servicio con el número del evento |
| «El informe de disponibilidad de … no coincide con su huella» | El informe guardado se alteró: no se entrega. Informarlo al Servicio |
| «Falta --destino» | El servicio ya lo trae. En desarrollo, agregue `--destino <carpeta>` |

## Ensayos

| Fecha | Dónde | Duración | Resultado |
|---|---|---|---|
| 09-12-2026 | Equipo de desarrollo, base del carril 2 (`pnpm entorno pnpm exportar-todo`) | 5 s | 65 archivos (1,2 MB): 43 tablas y 1.261 filas, 4 documentos, 6 reportes, 7 informes de disponibilidad, 210 eventos, 110 accesos y 44 movimientos, con la cadena íntegra. El SQL se cargó sin errores en un esquema vacío, con sus 43 claves primarias, 103 restricciones `CHECK`, 104 claves foráneas y 39 índices únicos. Los 4 documentos los generaron las pruebas en otro almacén y no estaban en el del carril: el script los informó como faltantes y terminó con código 1, como corresponde |
| Pendiente | DEMO, después de desplegar T10.4 | | Lo corre la persona con los comandos de las secciones 3 y 4 (criterio de T10.4) |
