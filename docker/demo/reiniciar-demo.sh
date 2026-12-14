#!/usr/bin/env bash
# Reinicio diario de la DEMO (T14.2; docs/09-datos-demo.md, «Reinicio diario», y
# docs/operacion/reinicio-diario.md). Lo ejecuta cada día, a las 03:00 de Chile, el temporizador
# giftcard-reinicio.timer. El despliegue lo copia a /srv/giftcard. A mano, como root:
#
#   bash /srv/giftcard/reiniciar-demo.sh
#
# 1. Arma la base giftcard_siguiente con las migraciones y la semilla de la versión desplegada,
#    mientras la DEMO sigue atendiendo, y comprueba que cada cuenta de demostración puede ingresar.
# 2. Copia la medición de disponibilidad, que es la operación real de la DEMO (K.14, K.15).
# 3. Detiene el proceso de trabajos y la aplicación (nginx muestra la página de mantención), copia
#    los minutos que faltan y los informes de disponibilidad, y cambia los nombres de las dos bases
#    en una sola transacción: la del día queda como giftcard_anterior_<aaaammdd_hhmm> y la nueva
#    pasa a ser giftcard.
# 4. Levanta la aplicación y el proceso de trabajos. Si no quedan sanos, vuelve a la base del día.
# 5. Borra del almacén los archivos que la base nueva no usa, registra el reinicio en la bitácora y
#    borra las bases de reinicios anteriores.
#
# Si algo falla antes del cambio, la DEMO sigue con la base del día. Cada ejecución deja una línea
# en /srv/giftcard/reinicios.log, además del diario de systemd (journalctl -u giftcard-reinicio).
set -euo pipefail

BASE=/srv/giftcard
SIGUIENTE=giftcard_siguiente
MARCA=$(TZ=America/Santiago date +%Y%m%d_%H%M)
ANTERIOR=giftcard_anterior_$MARCA
FALLIDA=giftcard_fallida_$MARCA
REGISTRO=$BASE/reinicios.log

# Estado de la ejecución: para el registro y para volver atrás si algo falla.
INICIO=$(date +%s)
ETAPA=preparacion
PASO=
RESULTADO=error
CORTE=
MINUTOS=0
INFORMES=0
AVISOS=()

paso() {
  PASO=$*
  printf '\n== %s\n' "$*"
}
compose() { docker compose --file "$BASE/compose.yml" "$@"; }
sana() { curl --fail --silent --max-time 10 http://127.0.0.1:3070/api/salud > /dev/null; }
# psql como superusuario, dentro del contenedor de la base: $1 es la base; el resto, sus opciones.
psql_en() {
  local base=$1
  shift
  compose exec -T db psql --set=ON_ERROR_STOP=1 --quiet --no-psqlrc --no-align --tuples-only \
    --username=postgres --dbname="$base" "$@"
}

# El respaldo diario de las 02:00 lee la base: el reinicio espera a que termine.
respaldo_en_curso() {
  case "$(systemctl is-active giftcard-respaldo.service 2> /dev/null || true)" in
    active | activating | deactivating | reloading) return 0 ;;
    *) return 1 ;;
  esac
}

# El último minuto de medición de una base, o -infinity si no tiene ninguno.
ultimo_minuto() {
  psql_en "$1" -c "SELECT coalesce(max(minuto)::text, '-infinity') FROM chequeo_monitor"
}

# Copia a la base nueva los minutos de medición de la del día posteriores a $1 (K.14).
copiar_minutos() {
  psql_en giftcard \
    -c "\\copy (SELECT minuto FROM chequeo_monitor WHERE minuto > '$1' ORDER BY minuto) TO STDOUT" |
    psql_en "$SIGUIENTE" -c '\copy chequeo_monitor (minuto) FROM pstdin'
}

# Copia a la base nueva los informes de disponibilidad (K.15), con su contenido y su huella. Quien
# generó un informe a mano se busca por su correo en la base nueva; si no está, el informe queda
# sin autor, como los que genera la plataforma.
copiar_informes() {
  psql_en giftcard \
    -c '\copy (SELECT i.*, u.email AS correo_del_generador FROM informe_disponibilidad i LEFT JOIN "user" u ON u.id = i.generado_por_id ORDER BY i.anio, i.mes) TO STDOUT' |
    psql_en "$SIGUIENTE" --single-transaction \
      -c 'CREATE TEMPORARY TABLE informe_copiado (LIKE informe_disponibilidad)' \
      -c 'ALTER TABLE informe_copiado ADD COLUMN correo_del_generador text' \
      -c '\copy informe_copiado FROM pstdin' \
      -c 'UPDATE informe_copiado c SET generado_por_id = (SELECT u.id FROM "user" u WHERE lower(u.email) = lower(c.correo_del_generador))' \
      -c 'ALTER TABLE informe_copiado DROP COLUMN correo_del_generador' \
      -c 'INSERT INTO informe_disponibilidad SELECT * FROM informe_copiado ON CONFLICT DO NOTHING'
}

# Cambia los nombres de dos bases en una sola transacción: la base $1 pasa a llamarse $2, y la base
# $3 pasa a llamarse $1. Antes cierra las conexiones a las dos y no deja abrir otras a la primera.
# Si el cambio falla, todo queda como estaba.
cambiar_bases() {
  local actual=$1 nuevo_nombre=$2 reemplazo=$3
  psql_en postgres -c "ALTER DATABASE $actual WITH ALLOW_CONNECTIONS false"
  psql_en postgres -c "SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname IN ('$actual', '$reemplazo') AND pid <> pg_backend_pid()" > /dev/null
  if ! psql_en postgres --single-transaction \
    -c "ALTER DATABASE $actual RENAME TO $nuevo_nombre" \
    -c "ALTER DATABASE $reemplazo RENAME TO $actual"; then
    psql_en postgres -c "ALTER DATABASE $actual WITH ALLOW_CONNECTIONS true" || true
    return 1
  fi
  psql_en postgres -c "ALTER DATABASE $nuevo_nombre WITH ALLOW_CONNECTIONS true"
}

# Borra las bases de los reinicios anteriores: la del día anterior, y las que no quedaron sanas
# hace más de 7 días.
borrar_bases_viejas() {
  local limite
  limite=giftcard_fallida_$(TZ=America/Santiago date --date='7 days ago' +%Y%m%d)
  psql_en postgres << SQL
SELECT format('DROP DATABASE %I WITH (FORCE)', datname) FROM pg_database
 WHERE (datname LIKE 'giftcard\_anterior\_%' AND datname <> '$ANTERIOR')
    OR (datname LIKE 'giftcard\_fallida\_%' AND datname < '$limite')
\gexec
SQL
}

# La DEMO vuelve a atender con la base que hoy se llama giftcard.
levantar_la_demo() {
  psql_en postgres -c 'ALTER DATABASE giftcard WITH ALLOW_CONNECTIONS true' || true
  compose up --detach --wait --wait-timeout 120 app worker && sana
}

# La base nueva no quedó sana: vuelve la del día, y la nueva queda como giftcard_fallida_<marca>
# para revisarla.
volver_a_la_base_del_dia() {
  compose logs --tail 20 app worker || true
  compose stop worker app || true
  if ! cambiar_bases giftcard "$FALLIDA" "$ANTERIOR"; then
    echo "No se pudo volver a la base del día: se intenta levantar la DEMO con la nueva." >&2
    levantar_la_demo
    return 1
  fi
  levantar_la_demo
}

al_terminar() {
  local codigo=$?
  set +e
  case "$ETAPA" in
    preparacion)
      if [ "$codigo" -ne 0 ]; then
        echo "El reinicio no llegó a cambiar la base: la DEMO sigue con la del día." >&2
      fi
      ;;
    detenida)
      echo "El reinicio falló con la DEMO detenida: vuelve a atender con la base del día." >&2
      levantar_la_demo || echo "ATENCIÓN: la DEMO no volvió a responder." >&2
      ;;
    cambiada)
      echo "La DEMO no quedó sana con la base nueva: se vuelve a la del día." >&2
      if volver_a_la_base_del_dia; then
        RESULTADO=vuelta-atras
      else
        echo "ATENCIÓN: la DEMO tampoco responde con la base del día." >&2
      fi
      ;;
  esac
  local linea
  linea="$(TZ=America/Santiago date --iso-8601=seconds) resultado=$RESULTADO duracion=$(($(date +%s) - INICIO))s"
  if [ "$RESULTADO" = ok ]; then
    linea+=" corte=${CORTE}s base_anterior=$ANTERIOR minutos=$MINUTOS informes=$INFORMES"
    if [ ${#AVISOS[@]} -gt 0 ]; then
      linea+=" avisos=\"${AVISOS[*]}\""
      codigo=1
    fi
  else
    linea+=" paso=\"$PASO\""
    [ "$codigo" -eq 0 ] && codigo=1
  fi
  echo "$linea" >> "$REGISTRO"
  printf '\n%s\n' "$linea"
  exit "$codigo"
}

principal() {
  cd "$BASE"
  # Solo en la DEMO: en producción, este script no corre.
  if ! grep --quiet '^name: giftcard-demo$' compose.yml; then
    echo "$BASE/compose.yml no es el de la DEMO: el reinicio diario no corre aquí." >&2
    exit 1
  fi
  trap al_terminar EXIT
  # Si systemd lo detiene, también deja la DEMO atendiendo y anota el resultado.
  trap 'exit 1' TERM INT

  paso "Espera de otros procesos"
  # Nunca junto con un despliegue, que toma el mismo candado (desplegar-en-servidor.sh).
  exec 9> "$BASE/operacion.lock"
  if ! flock --wait 1800 9; then
    echo "Hay un despliegue o un reinicio en curso desde hace más de 30 minutos." >&2
    exit 1
  fi
  local esperas=0
  while respaldo_en_curso; do
    if ((esperas++ >= 180)); then
      echo "El respaldo diario sigue en curso después de 30 minutos." >&2
      exit 1
    fi
    sleep 10
  done

  paso "Base nueva $SIGUIENTE"
  compose up --detach --wait db
  psql_en postgres -c "DROP DATABASE IF EXISTS $SIGUIENTE WITH (FORCE)"
  psql_en postgres -c "CREATE DATABASE $SIGUIENTE OWNER giftcard_migraciones"
  export BASE_DE_DATOS=$SIGUIENTE
  paso "Migraciones en $SIGUIENTE"
  compose --profile migraciones run --rm migraciones
  paso "Semilla en $SIGUIENTE"
  compose --profile semilla run --rm -T semilla < /dev/null
  paso "Comprobación de las cuentas de demostración en $SIGUIENTE"
  compose --profile reinicio run --rm -T reinicio comprobar < /dev/null
  unset BASE_DE_DATOS

  paso "Medición de disponibilidad"
  copiar_minutos "$(ultimo_minuto "$SIGUIENTE")"

  paso "Cambio de base"
  local desde corte
  desde=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  ETAPA=detenida
  compose stop worker
  corte=$(date +%s)
  compose stop app
  copiar_minutos "$(ultimo_minuto "$SIGUIENTE")"
  copiar_informes
  MINUTOS=$(psql_en "$SIGUIENTE" -c 'SELECT count(*) FROM chequeo_monitor')
  INFORMES=$(psql_en "$SIGUIENTE" -c 'SELECT count(*) FROM informe_disponibilidad')
  cambiar_bases giftcard "$ANTERIOR" "$SIGUIENTE"
  ETAPA=cambiada

  paso "DEMO con la base nueva"
  if ! { compose up --detach --wait --wait-timeout 120 app worker && sana; }; then
    exit 1
  fi
  ETAPA=lista
  CORTE=$(($(date +%s) - corte))
  RESULTADO=ok

  paso "Almacén y bitácora"
  if ! compose --profile reinicio run --rm -T reinicio cerrar --desde "$desde" \
    --base-anterior "$ANTERIOR" --minutos "$MINUTOS" --informes "$INFORMES" < /dev/null; then
    AVISOS+=("el cierre informó problemas")
  fi

  paso "Bases de reinicios anteriores"
  if ! borrar_bases_viejas; then
    AVISOS+=("no se pudieron borrar las bases viejas")
  fi
}

# Al cargarlo con `source` (el ensayo de docs/operacion/reinicio-diario.md) solo define funciones.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  principal "$@"
fi
