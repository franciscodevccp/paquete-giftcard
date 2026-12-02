#!/usr/bin/env bash
# Comando único de despliegue de la DEMO (L.7; docs/operacion/despliegue.md). Desde la raíz del
# repositorio, en Git Bash o cualquier bash con acceso SSH al servidor:
#
#   bash scripts/desplegar-demo.sh                  # despliega el último commit
#   bash scripts/desplegar-demo.sh --ensayar-falla  # ensayo: la versión nueva falla y vuelve sola atrás
#
# Sube el código del último commit al servidor y ejecuta allí docker/demo/desplegar-en-servidor.sh.
# El servidor es el alias SSH `vps2`, salvo que SERVIDOR_DEMO indique otro.
set -euo pipefail

SERVIDOR=${SERVIDOR_DEMO:-vps2}
BASE=/srv/giftcard
cd "$(git rev-parse --show-toplevel)"

if [ -n "$(git status --porcelain)" ]; then
  echo "Hay cambios sin commit, y el despliegue usa el último commit. Haga commit antes de desplegar." >&2
  exit 1
fi

VERSION=$(git rev-parse --short=12 HEAD)
echo "Subiendo la versión $VERSION a $SERVIDOR"
git archive --format=tar.gz HEAD |
  ssh "$SERVIDOR" "mkdir -p $BASE/versiones/$VERSION && tar -xzf - -C $BASE/versiones/$VERSION"

ssh "$SERVIDOR" "bash $BASE/versiones/$VERSION/docker/demo/desplegar-en-servidor.sh $VERSION ${1:-}"
