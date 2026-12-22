#!/bin/sh
# Deploys one version (a commit's images from CI) with no downtime, or rolls back.
#
#   infra/deploy/deploy.sh <tag>      # tag = the commit SHA CI built
#   infra/deploy/deploy.sh rollback   # back to the version before the current one
#
# Steps: pull images → backup (if set up) → migrations → replace api-1, api-2, api-3 one at
# a time, each must turn healthy before the next → worker, edge, backup. If a copy does not
# turn healthy, the copies already replaced go back to the previous version and it stops.
# Migrations are not undone: they must be "expand" only (docs/deployment.md), so the old
# version keeps working on the new schema.
#
# Env: CHOLOO_REGISTRY (else from .env.production), CHOLOO_SKIP_PULL=1 for images built on
# this machine, CHOLOO_COMPOSE_EXTRA=<file> to add a compose file (used by the CI rehearsal).
set -eu
cd "$(dirname "$0")"

ARG="${1:?usage: deploy.sh <tag> | rollback}"
COMPOSE="docker compose -f docker-compose.prod.yml ${CHOLOO_COMPOSE_EXTRA:+-f $CHOLOO_COMPOSE_EXTRA} --env-file .env.production"
CURRENT_FILE=.deployed-tag
PREVIOUS_FILE=.previous-tag
APIS="api-1 api-2 api-3"
log() { echo "deploy: $*"; }

current=$(cat "$CURRENT_FILE" 2>/dev/null || true)
if [ "$ARG" = rollback ]; then
  TAG=$(cat "$PREVIOUS_FILE" 2>/dev/null || true)
  [ -n "$TAG" ] || { echo "deploy: no previous version recorded" >&2; exit 1; }
  ROLLBACK=1
else
  TAG="$ARG"
  ROLLBACK=0
fi
[ "$TAG" = "$current" ] && [ "$ROLLBACK" = 0 ] && { log "$TAG is already deployed"; exit 0; }

# Waits until a service's container is healthy (Docker HEALTHCHECK), up to 120 s.
wait_healthy() {
  id=$($COMPOSE ps -q "$1")
  i=0
  while [ $i -lt 60 ]; do
    status=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id")
    case "$status" in
      healthy) return 0 ;;
      unhealthy | exited | dead) return 1 ;;
    esac
    sleep 2
    i=$((i + 1))
  done
  return 1
}

# Nginx looks up api-1… once; a replaced container has a new address. Reloading is graceful:
# requests in flight finish on the old workers.
reload_edge() {
  if [ -n "$($COMPOSE ps -q edge)" ]; then $COMPOSE exec -T edge nginx -s reload > /dev/null; fi
}

# Puts the API copies on a version one at a time. Prints the copies it replaced.
roll_apis() {
  for svc in $APIS; do
    CHOLOO_TAG="$1" $COMPOSE up -d --no-deps --no-build "$svc" > /dev/null 2>&1
    if ! CHOLOO_TAG="$1" wait_healthy "$svc"; then
      echo "deploy: $svc did not become healthy on $1" >&2
      $COMPOSE logs --tail 40 "$svc" >&2 || true
      return 1
    fi
    reload_edge
    log "$svc is on $1"
  done
}

export CHOLOO_TAG="$TAG"
# The edge image's tag comes from what goes into it; CI tags it the same way (edge-tag.sh).
export CHOLOO_EDGE_TAG="$(./edge-tag.sh "$TAG")"
if [ "${CHOLOO_SKIP_PULL:-0}" != 1 ]; then
  log "pulling $TAG"
  $COMPOSE pull --quiet api-1 worker migrate edge backup
fi

if [ -z "$current" ]; then
  # First deploy on this server: start everything (migrate runs before the APIs).
  log "first deploy of $TAG"
  $COMPOSE up -d --no-build
  for svc in $APIS; do wait_healthy "$svc" || { echo "deploy: $svc unhealthy" >&2; exit 1; }; done
  echo "$TAG" > "$CURRENT_FILE"
  log "done"
  exit 0
fi

if [ "$ROLLBACK" = 0 ]; then
  if grep -q '^BACKUP_BUCKET=..*' .env.production; then
    log "backup before migrations"
    $COMPOSE run --rm --no-deps backup backup.sh "before-$(echo "$TAG" | cut -c1-12)"
  else
    log "no BACKUP_BUCKET set: skipping the pre-deploy backup"
  fi
  log "migrations"
  $COMPOSE run --rm --no-deps migrate
fi

if ! roll_apis "$TAG"; then
  log "putting the API copies back on $current"
  CHOLOO_TAG="$current" roll_apis "$current" || true
  exit 1
fi

$COMPOSE up -d --no-deps --no-build worker edge backup > /dev/null 2>&1
reload_edge
wait_healthy worker || { echo "deploy: worker unhealthy" >&2; exit 1; }

# After a rollback the bad version becomes "previous", so a second rollback undoes it.
echo "$current" > "$PREVIOUS_FILE"
echo "$TAG" > "$CURRENT_FILE"
log "done: $TAG (previous $current)"
