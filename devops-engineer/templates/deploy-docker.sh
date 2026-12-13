#!/usr/bin/env bash
# deploy-docker.sh: blue/green deploy of a Docker image behind nginx, with no effect on users.
# Part of the devops-engineer skill templates. CI builds the image and pushes it with the git SHA as
# its tag (github-actions-deploy-vps.yml, "deploy-docker" job); the server never builds anything.
# Copy this file, compose.deploy.yml and a deploy.env (KEY=value lines) to __APP_DIR__ on the server.
#
# Usage:
#   deploy-docker.sh deploy <tag>   pull IMAGE:<tag>, migrate, start it on the idle slot, check, switch, stop the old
#   deploy-docker.sh rollback       put the previous tag live again (same safe switch; no migrations)
#   deploy-docker.sh list           deployed tags (* = live)
#
# How it works: two compose projects from the same file, __APP_NAME__-blue on 127.0.0.1:BLUE_PORT and
# __APP_NAME__-green on 127.0.0.1:GREEN_PORT. The new tag starts on the idle one while users stay on
# the live one -> HEALTH_PATH must answer 2xx -> nginx's one-line upstream file is rewritten ->
# nginx -t && graceful reload -> wait DRAIN_SECONDS -> the old project is stopped. A tag that fails its
# check never receives a request. The database is NOT in these projects (managed, or its own compose
# project / host service), or each slot would get its own database.
#
# The deploy user must be in the "docker" group (that is root-equivalent on this server: keep its SSH
# key deploy-only). Private GHCR images: once, as deploy, `docker login ghcr.io` with a read-only token.
# Alternatives that do the same job: Kamal 2 (kamal-proxy), the docker-rollout plugin, or a self-hosted
# PaaS (Coolify, Dokploy); check their current docs.

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
if [ -f "$SCRIPT_DIR/deploy.env" ]; then set -a; . "$SCRIPT_DIR/deploy.env"; set +a; fi

: "${APP_NAME:=__APP_NAME__}"            # e.g. myapp (compose projects myapp-blue / myapp-green)
: "${APP_DIR:=__APP_DIR__}"              # e.g. /srv/myapp
: "${IMAGE:=__IMAGE__}"                  # e.g. ghcr.io/OWNER/REPO (lowercase), without the tag
: "${COMPOSE_FILE:=$APP_DIR/compose.deploy.yml}"
: "${BLUE_PORT:=3001}"
: "${GREEN_PORT:=3002}"
: "${HEALTH_PATH:=/health}"              # must EXIST and answer 200 (Next.js: /api/health)
: "${HEALTH_TIMEOUT:=60}"
: "${UPSTREAM_FILE:=$APP_DIR/nginx-upstream.conf}"   # included inside nginx's upstream block
: "${UPSTREAM_HOST:=127.0.0.1}"          # where nginx (and the health check) reach the published port
: "${NGINX_TEST:=sudo -n nginx -t}"
: "${NGINX_RELOAD:=sudo -n nginx -s reload}"
: "${DRAIN_SECONDS:=10}"
: "${MIGRATE_CMD:=}"                     # run once in the NEW image before the switch, e.g. "npx prisma migrate deploy"
                                         # (keep migrations backward compatible: both versions run for a moment)
: "${WORKER_RESTART:=}"                  # background worker in its own project, restarted once after the switch, e.g.
                                         # "docker compose -p myapp-worker -f /srv/myapp/compose.worker.yml up -d" (IMAGE_TAG is exported)
: "${NEXT_STATIC_PATH:=}"                # Next.js: e.g. /app/.next/static inside the image; copied to shared/ so open
: "${NEXT_STATIC_KEEP_DAYS:=7}"          # tabs keep loading old chunks (nginx serves /_next/static/ from there)
: "${KEEP_IMAGES:=5}"                    # tags of IMAGE kept on disk (only this app's images are ever removed)

ACTIVE_FILE="$APP_DIR/.active-slot"
TAGS_FILE="$APP_DIR/deployed-tags"       # one tag per line, oldest first
LIVE_FILE="$APP_DIR/.live-tag"

log() { printf '[%s] %s\n' "$(date -u +%H:%M:%S)" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }

case "$APP_DIR$IMAGE" in *__*) die "fill APP_DIR and IMAGE (placeholders or deploy.env)";; esac
[ "$(id -u)" -eq 0 ] && die "run as the deploy user (member of the docker group), not root"
[ -f "$COMPOSE_FILE" ] || die "missing $COMPOSE_FILE"
mkdir -p "$APP_DIR/shared"

exec 9>"$APP_DIR/.deploy.lock"
flock -w 600 9 || die "another deploy is still running"

active_slot() { cat "$ACTIVE_FILE" 2>/dev/null || true; }
other_slot() { [ "$1" = blue ] && echo green || echo blue; }
slot_port() { [ "$1" = blue ] && echo "$BLUE_PORT" || echo "$GREEN_PORT"; }
live_tag() { cat "$LIVE_FILE" 2>/dev/null || true; }

slot_compose() { # $1 = slot, $2 = tag, rest = compose arguments
  local slot="$1" tag="$2"; shift 2
  IMAGE="$IMAGE" IMAGE_TAG="$tag" SLOT_PORT="$(slot_port "$slot")" \
    docker compose -p "$APP_NAME-$slot" -f "$COMPOSE_FILE" "$@"
}

healthy() { # $1 = URL
  local end=$((SECONDS + HEALTH_TIMEOUT))
  while [ "$SECONDS" -lt "$end" ]; do
    curl -fsS -m 5 -o /dev/null "$1" 2>/dev/null && return 0
    sleep 1
  done
  return 1
}

switch_upstream() { # $1 = port
  local old="" out
  [ -f "$UPSTREAM_FILE" ] && old="$(cat "$UPSTREAM_FILE")"
  printf 'server %s:%s;   # written by deploy-docker.sh %s\n' "$UPSTREAM_HOST" "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$UPSTREAM_FILE.tmp"
  mv -f "$UPSTREAM_FILE.tmp" "$UPSTREAM_FILE"
  if out="$(bash -c "$NGINX_TEST" 2>&1)" && bash -c "$NGINX_RELOAD"; then
    log "nginx now sends new requests to port $1 (graceful reload)"; return 0
  fi
  log "nginx test/reload failed, keeping the old upstream: $out"
  if [ -n "$old" ]; then printf '%s\n' "$old" > "$UPSTREAM_FILE"; else rm -f "$UPSTREAM_FILE"; fi
  return 1
}

keep_next_static() { # $1 = tag. Copy the build's hashed files out of the image (no container is started).
  [ -z "$NEXT_STATIC_PATH" ] || [ "$NEXT_STATIC_KEEP_DAYS" = 0 ] && return 0
  local dir="$APP_DIR/shared/next-assets/_next/static" cid
  mkdir -p "$dir"
  cid="$(docker create "$IMAGE:$1")"
  docker cp "$cid:$NEXT_STATIC_PATH/." "$dir/" >/dev/null || log "warning: could not copy $NEXT_STATIC_PATH from the image"
  docker rm "$cid" >/dev/null
  find "$dir" -type f -mtime +"$NEXT_STATIC_KEEP_DAYS" -delete 2>/dev/null || true
}

record_tag() { # a new deploy: move $1 to the end of the deployed list (oldest first)
  { grep -vxF "$1" "$TAGS_FILE" 2>/dev/null || true; echo "$1"; } > "$TAGS_FILE.tmp"
  mv -f "$TAGS_FILE.tmp" "$TAGS_FILE"
}

prune_images() { # removes only tags THIS script deployed, older than the last KEEP_IMAGES; never
  # `docker image prune -a` on a server that may run other things
  local live t; live="$(live_tag)"
  head -n "-$KEEP_IMAGES" "$TAGS_FILE" 2>/dev/null | while read -r t; do
    [ "$t" = "$live" ] && continue
    docker image rm "$IMAGE:$t" >/dev/null 2>&1 && log "removed old image $IMAGE:$t" || true
    { grep -vxF "$t" "$TAGS_FILE" || true; } > "$TAGS_FILE.tmp" && mv -f "$TAGS_FILE.tmp" "$TAGS_FILE"
  done
}

go_live() { # $1 = tag. The tag never gets traffic unless it passed the health check.
  local tag="$1" live idle port
  live="$(active_slot)"; idle="$(other_slot "${live:-green}")"; port="$(slot_port "$idle")"
  log "starting $IMAGE:$tag on slot $idle (port $port); users stay on ${live:-nothing yet}"
  if ! slot_compose "$idle" "$tag" up -d --force-recreate --remove-orphans >/dev/null 2>&1 \
     || ! healthy "http://$UPSTREAM_HOST:$port$HEALTH_PATH"; then
    log "health check FAILED on slot $idle: it never received traffic, the live site is unchanged"
    slot_compose "$idle" "$tag" logs --tail 20 >&2 2>/dev/null || true
    slot_compose "$idle" "$tag" down >/dev/null 2>&1 || true
    return 1
  fi
  switch_upstream "$port" || { slot_compose "$idle" "$tag" down >/dev/null 2>&1 || true; return 1; }
  printf '%s\n' "$idle" > "$ACTIVE_FILE"
  printf '%s\n' "$tag" > "$LIVE_FILE"
  if [ -n "$WORKER_RESTART" ]; then
    log "restarting the background worker"
    IMAGE="$IMAGE" IMAGE_TAG="$tag" bash -c "$WORKER_RESTART" || log "warning: the worker restart failed; check it now"
  fi
  if [ -n "$live" ]; then
    log "draining slot $live for ${DRAIN_SECONDS}s, then stopping it"
    sleep "$DRAIN_SECONDS"
    # stop_grace_period in the compose file: SIGTERM, then that long before SIGKILL
    slot_compose "$live" none down >/dev/null 2>&1 || log "warning: could not stop slot $live"
  fi
}

cmd_deploy() {
  local tag="${1:?usage: deploy-docker.sh deploy <tag>}"
  if ! docker image inspect "$IMAGE:$tag" >/dev/null 2>&1; then
    log "pulling $IMAGE:$tag"
    docker pull --quiet "$IMAGE:$tag" >/dev/null || die "could not pull $IMAGE:$tag; nothing changed"
  fi
  keep_next_static "$tag"
  if [ -n "$MIGRATE_CMD" ]; then
    local idle; idle="$(other_slot "$(active_slot)")"
    log "migrate (new image, one-off container): $MIGRATE_CMD"
    slot_compose "$idle" "$tag" run --rm --no-deps -T app sh -c "$MIGRATE_CMD" || die "migration failed; users are still on $(live_tag)"
  fi
  go_live "$tag" || exit 1
  record_tag "$tag"
  log "deploy OK: $IMAGE:$tag is live (slot $(active_slot))"
  prune_images
}

cmd_rollback() {
  local live prev; live="$(live_tag)"
  prev="$(awk -v l="$live" '$0==l{print p; exit} {p=$0}' "$TAGS_FILE" 2>/dev/null)"
  [ -n "$prev" ] || die "no tag before ${live:-none} to roll back to"
  docker image inspect "$IMAGE:$prev" >/dev/null 2>&1 || docker pull --quiet "$IMAGE:$prev" >/dev/null || die "image $IMAGE:$prev is gone"
  # No migrations on rollback: the schema stays on the newer, backward-compatible version.
  # The list keeps its order, so a second rollback goes one more tag back (like deploy.sh).
  go_live "$prev" || die "$prev failed its health check; users are still on $live"
  log "rollback OK: $IMAGE:$prev is live (slot $(active_slot))"
}

cmd_list() {
  local live; live="$(live_tag)"
  while read -r t; do printf '%s %s\n' "$([ "$t" = "$live" ] && echo '*' || echo ' ')" "$t"; done < <(cat "$TAGS_FILE" 2>/dev/null)
  echo "active slot: $(active_slot)"
}

case "${1:-}" in
  deploy)   shift; cmd_deploy "$@" ;;
  rollback) cmd_rollback ;;
  list)     cmd_list ;;
  *) echo "usage: $0 deploy <tag> | rollback | list" >&2; exit 2 ;;
esac
