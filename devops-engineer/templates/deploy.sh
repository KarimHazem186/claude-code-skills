#!/usr/bin/env bash
# deploy.sh: server-side deploy with atomic releases, a health check BEFORE users get the new
# version, and rollback. Part of the devops-engineer skill templates. Fill the __PLACEHOLDERS__ from
# the real project (or put the values in deploy.env next to this script) and copy it to the server,
# e.g. /srv/myapp/deploy.sh, owned by the deploy user (not root).
#
# Layout it manages:
#   __APP_DIR__/releases/20261213T101500Z/   one folder per deploy (the build happens here, never in the live folder)
#   __APP_DIR__/current -> releases/...      the live version (switched atomically with one rename)
#   __APP_DIR__/blue, green -> releases/...  blue/green slots: each runs one release on its own port
#   __APP_DIR__/nginx-upstream.conf          one line "server 127.0.0.1:<port>;" that nginx includes
#   __APP_DIR__/shared/.env                  secrets, uploads, storage: kept across releases, symlinked in
#   __APP_DIR__/repo.git                     a cached mirror of the git repo
#
# Usage:
#   deploy.sh deploy [git-ref]           build ref (default: $BRANCH) in a new release, migrate, go live
#   deploy.sh deploy --artifact FILE.tgz use a tarball already built in CI (skips install and build)
#   deploy.sh rollback                   put the previous release live again (same safe switch as a deploy)
#   deploy.sh list                       show releases (* = live) and which slot runs what
#
# How a release goes live (SWITCH_MODE):
#   bluegreen  (auto-picked with RESTART=pm2|systemd for node/python/go once nginx-upstream.conf exists) NO effect on users:
#              start the new release on the idle slot (e.g. port 3002) while the live slot (3001)
#              keeps serving -> health-check it directly -> only then point nginx at it (nginx -t &&
#              graceful reload: requests in flight finish on the old slot) -> wait DRAIN_SECONDS ->
#              stop the old slot. A release that fails the check never receives a single request.
#   reload     PM2 cluster mode (instances >= 2): switch current, `pm2 reload` replaces workers one by
#              one. No gap for a good release, but the health check runs AFTER users reach it, and
#              PM2 kills the old worker when listen_timeout expires even if the new one crashed.
#   restart    switch current, restart the app, check, roll back on failure: a short gap (a few
#              seconds of errors) on every deploy. Auto-picked for RESTART=none/custom commands, php, static.
# Migrations run once, BEFORE the switch, and are NOT rolled back: old and new code run side by side
# for a moment, so keep them backward compatible (expand -> deploy -> contract).

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
# Optional settings file next to the script (plain KEY=value lines). Values there win over the defaults below.
if [ -f "$SCRIPT_DIR/deploy.env" ]; then set -a; . "$SCRIPT_DIR/deploy.env"; set +a; fi

: "${APP_NAME:=__APP_NAME__}"            # e.g. myapp (PM2 app name prefix / systemd unit name)
: "${APP_DIR:=__APP_DIR__}"              # e.g. /srv/myapp
: "${REPO_URL:=__REPO_URL__}"            # git@github.com:OWNER/REPO.git (read-only deploy key) or /home/deploy/repos/myapp.git
: "${BRANCH:=main}"                      # the only branch that deploys
: "${STACK:=node}"                       # node | php | python | go | static
: "${RESTART:=pm2}"                      # pm2 | systemd | none | any shell command (e.g. "sudo systemctl reload php8.3-fpm")
: "${SWITCH_MODE:=auto}"                 # bluegreen | reload | restart | auto (see the top of this file)
: "${PORT:=__PORT__}"                    # reload/restart: the SAME port as nginx and the PM2/systemd config
: "${BLUE_PORT:=3001}"                   # bluegreen: the two slot ports (the same numbers as in ecosystem.config.js)
: "${GREEN_PORT:=3002}"
# The health route must EXIST and answer 200, or every deploy fails. No health route yet? Add one
# (Next.js: app/api/health/route.ts -> /api/health), or use / until then.
if [ -z "${HEALTH_PATH+x}" ]; then        # older deploy.env files set only HEALTH_URL: reuse its path
  case "${HEALTH_URL:-}" in *://*/*) HEALTH_PATH="/${HEALTH_URL#*://*/}" ;; *://*) HEALTH_PATH=/ ;; esac
fi
: "${HEALTH_PATH:=/health}"             # bluegreen checks http://127.0.0.1:<slot port>$HEALTH_PATH
: "${HEALTH_URL=http://127.0.0.1:${PORT}${HEALTH_PATH}}"   # reload/restart; empty = skip checks (not recommended)
: "${HEALTH_TIMEOUT:=60}"
: "${UPSTREAM_FILE:=$APP_DIR/nginx-upstream.conf}"   # included INSIDE nginx's upstream block (see nginx-site.conf)
: "${UPSTREAM_HOST:=127.0.0.1}"
: "${NGINX_TEST:=sudo -n nginx -t}"      # setup-push-to-deploy.sh allows exactly these two commands in sudoers
: "${NGINX_RELOAD:=sudo -n nginx -s reload}"   # graceful: old workers finish their requests first
: "${DRAIN_SECONDS:=10}"                 # wait after the switch before stopping the old slot (long requests, keep-alive)
: "${WORKER_RESTART:=}"                  # background jobs/cron in their OWN process, restarted once after the
                                         # switch: e.g. "pm2 reload myapp-worker" or "sudo -n systemctl restart myapp-worker"
: "${NEXT_STATIC_KEEP_DAYS:=7}"          # Next.js: keep old builds' /_next/static files this long (open tabs); 0 = off
: "${KEEP_RELEASES:=5}"
: "${SHARED_FILES:=.env}"                # space-separated, relative to the app root
: "${SHARED_DIRS:=}"                     # e.g. "public/uploads" (Node) or "storage" (Laravel)
: "${INSTALL_CMD:=}"                     # empty = picked from STACK and lockfile
: "${BUILD_CMD:=}"                       # empty = picked from STACK
: "${BUILD_PREFIX=auto}"                 # auto = "nice -n 19 ionice -c3": a build ON the live server gets the
                                         # lowest CPU/disk priority so the site stays responsive; "" = none
: "${MIGRATE_CMD=auto}"                  # auto = detected (prisma/drizzle/laravel/django/alembic); "" = none
: "${LOAD_ENV:=auto}"                    # 1 = export shared/.env into install/build/migrate (shell-compatible .env only);
                                         # auto = on for python (alembic/Django read os.environ), off otherwise
                                         # (Prisma, Laravel and dotenv read the symlinked .env themselves)
# Non-interactive SSH and git hooks don't read ~/.bashrc: if node/npm/pm2 came from nvm, set PATH in
# deploy.env, e.g. PATH=/home/deploy/.nvm/versions/node/v22.12.0/bin:/usr/local/bin:/usr/bin:/bin
# Small server (1-2 GB) building on itself: also NODE_OPTIONS=--max-old-space-size=1024 in deploy.env
# and a swap file. Better: build in CI and use --artifact (or Docker images) so the server never builds.

if [ "$SWITCH_MODE" = auto ]; then
  # bluegreen once the server is prepared for it (setup-push-to-deploy.sh creates the upstream file);
  # an older install keeps working with restart until it is moved over (push-to-deploy notes, 3b).
  case "$RESTART:$STACK" in
    pm2:node|pm2:python|pm2:go|systemd:node|systemd:python|systemd:go)
      if [ -f "$UPSTREAM_FILE" ]; then SWITCH_MODE=bluegreen; else SWITCH_MODE=restart
        printf '[%s] %s\n' "$(date -u +%H:%M:%S)" "note: no $UPSTREAM_FILE, so this deploy restarts in place (short gap); set up blue/green to remove it" >&2; fi ;;
    *) SWITCH_MODE=restart ;;
  esac
fi
export SWITCH_MODE                       # ecosystem.config.js reads it, so PM2 and deploy.sh always agree
if [ "$BUILD_PREFIX" = auto ]; then
  BUILD_PREFIX="nice -n 19"; command -v ionice >/dev/null && BUILD_PREFIX="$BUILD_PREFIX ionice -c3"
fi

RELEASES="$APP_DIR/releases"
SHARED="$APP_DIR/shared"
CURRENT="$APP_DIR/current"
MIRROR="$APP_DIR/repo.git"
ACTIVE_FILE="$APP_DIR/.active-slot"

log() { printf '[%s] %s\n' "$(date -u +%H:%M:%S)" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }

case "$APP_DIR" in __*|"") die "APP_DIR is not set (fill the placeholder or deploy.env)";; esac
case "$SWITCH_MODE" in bluegreen|reload|restart) ;; *) die "SWITCH_MODE must be bluegreen, reload, restart or auto";; esac
if [ "$SWITCH_MODE" = bluegreen ] && [ "$RESTART" != pm2 ] && [ "$RESTART" != systemd ]; then
  die "SWITCH_MODE=bluegreen needs RESTART=pm2 or systemd (or use SWITCH_MODE=restart)"
fi
[ "$(id -u)" -eq 0 ] && die "run as the deploy user, not root"
mkdir -p "$RELEASES" "$SHARED"

# One deploy at a time: a second push waits up to 10 minutes, then fails instead of overlapping.
exec 9>"$APP_DIR/.deploy.lock"
flock -w 600 9 || die "another deploy is still running"

list_releases() { ls -1 "$RELEASES" 2>/dev/null | sort; }
live_release() { [ -L "$CURRENT" ] && basename "$(readlink -f "$CURRENT")" || true; }
slot_release() { [ -L "$APP_DIR/$1" ] && basename "$(readlink -f "$APP_DIR/$1")" || true; }
active_slot() { cat "$ACTIVE_FILE" 2>/dev/null || true; }
other_slot() { [ "$1" = blue ] && echo green || echo blue; }
slot_port() { [ "$1" = blue ] && echo "$BLUE_PORT" || echo "$GREEN_PORT"; }

point() { # atomic symlink switch: $1 = link name in APP_DIR, $2 = release id
  ln -sfn "$RELEASES/$2" "$APP_DIR/.$1.tmp"
  mv -Tf "$APP_DIR/.$1.tmp" "$APP_DIR/$1"
}
switch_to() { point current "$1"; log "current -> releases/$1"; }

# Runs in a subshell that first closes every inherited file descriptor above 2. Otherwise a process
# started here (the app, or a PM2 daemon starting for the first time) keeps the deploy lock (fd 9)
# or git's hook pipe open, and the next deploy waits forever or "git push" never returns.
close_extra_fds() {
  local fd
  for fd in /proc/$BASHPID/fd/*; do
    fd="${fd##*/}"
    if [ "$fd" -gt 2 ] 2>/dev/null; then eval "exec $fd>&-" 2>/dev/null || true; fi
  done
}
ecosystem() { # the ecosystem file of a release ($1 = dir), or the one in shared/
  if [ -f "$1/ecosystem.config.js" ]; then echo "$1/ecosystem.config.js"; else echo "$SHARED/ecosystem.config.js"; fi
}

# ---- reload / restart: switch current, then restart in place
restart_app() ( close_extra_fds; restart_cmd )
restart_cmd() {
  case "$RESTART" in
    pm2)
      # cwd of the app must be $APP_DIR/current. startOrReload: starts the first time; afterwards a
      # zero-downtime reload in cluster mode (a plain restart in fork mode). --update-env picks up env changes.
      pm2 startOrReload "$(ecosystem "$CURRENT")" --update-env
      pm2 save >/dev/null ;;
    systemd) sudo -n systemctl restart "$APP_NAME" ;;
    none) : ;;
    *) bash -c "$RESTART" ;;
  esac
}

# ---- bluegreen: one app per slot (PM2 "myapp-blue"/"myapp-green", or systemd "myapp@blue"/"myapp@green")
slot_start() ( close_extra_fds
  case "$RESTART" in
    pm2) pm2 delete "$APP_NAME-$1" >/dev/null 2>&1 || true      # fresh start: cwd resolves to the new release
         pm2 start "$(ecosystem "$APP_DIR/$1")" --only "$APP_NAME-$1" --update-env >/dev/null
         pm2 save >/dev/null ;;
    systemd) sudo -n systemctl restart "$APP_NAME@$1" && sudo -n systemctl enable "$APP_NAME@$1" 2>/dev/null ;;
  esac )
slot_stop() ( close_extra_fds
  # PM2 sends SIGINT and waits kill_timeout; systemd sends SIGTERM and waits TimeoutStopSec.
  # Deleted/disabled (not just stopped) so a reboot brings back only the live slot.
  case "$RESTART" in
    pm2) pm2 delete "$APP_NAME-$1" >/dev/null 2>&1 || true; pm2 save >/dev/null ;;
    systemd) sudo -n systemctl disable --now "$APP_NAME@$1" 2>/dev/null || true ;;
  esac )

switch_upstream() { # $1 = port. Rewrites the one-line include, tests and reloads nginx; restores on failure.
  local old="" out
  [ -f "$UPSTREAM_FILE" ] && old="$(cat "$UPSTREAM_FILE")"
  printf 'server %s:%s;   # written by deploy.sh %s\n' "$UPSTREAM_HOST" "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$UPSTREAM_FILE.tmp"
  mv -f "$UPSTREAM_FILE.tmp" "$UPSTREAM_FILE"
  if out="$( (close_extra_fds; bash -c "$NGINX_TEST") 2>&1 )" && (close_extra_fds; bash -c "$NGINX_RELOAD"); then
    log "nginx now sends new requests to port $1 (graceful reload)"
    return 0
  fi
  log "nginx test/reload failed, keeping the old upstream: $out"
  if [ -n "$old" ]; then printf '%s\n' "$old" > "$UPSTREAM_FILE"; else rm -f "$UPSTREAM_FILE"; fi
  return 1
}

restart_worker() {
  [ -z "$WORKER_RESTART" ] && return 0
  log "restarting the background worker: $WORKER_RESTART"
  ( close_extra_fds; bash -c "$WORKER_RESTART" ) || log "warning: the worker restart failed; check it now"
}

go_live_bluegreen() { # $1 = release id. Never sends traffic to a release that failed its check.
  local id="$1" live idle port
  live="$(active_slot)"; idle="$(other_slot "${live:-green}")"; port="$(slot_port "$idle")"
  point "$idle" "$id"
  log "starting releases/$id on slot $idle (port $port); users stay on ${live:-nothing yet}"
  if ! slot_start "$idle" || ! healthy "${HEALTH_URL:+http://127.0.0.1:$port$HEALTH_PATH}"; then
    log "health check FAILED on slot $idle: it never received traffic, the live site is unchanged"
    slot_stop "$idle"
    return 1
  fi
  if ! switch_upstream "$port"; then slot_stop "$idle"; return 1; fi
  printf '%s\n' "$idle" > "$ACTIVE_FILE.tmp" && mv -f "$ACTIVE_FILE.tmp" "$ACTIVE_FILE"
  switch_to "$id"
  PENDING_RELEASE=""                    # live now: never delete it from here on
  restart_worker
  if [ -n "$live" ]; then
    log "draining slot $live for ${DRAIN_SECONDS}s, then stopping it"
    sleep "$DRAIN_SECONDS"
    slot_stop "$live"
  fi
}

healthy() { # $1 = URL (default HEALTH_URL); empty = skip
  local url="${1-$HEALTH_URL}"
  [ -z "$url" ] && { log "no health URL set: skipping the check"; return 0; }
  local end=$((SECONDS + HEALTH_TIMEOUT))
  while [ "$SECONDS" -lt "$end" ]; do
    if command -v curl >/dev/null; then curl -fsS -m 5 -o /dev/null "$url" 2>/dev/null && return 0
    else wget -q -T 5 -O /dev/null "$url" && return 0; fi
    sleep 1
  done
  return 1
}

link_shared() { # $1 = release dir
  local f d
  for f in $SHARED_FILES; do
    [ -e "$SHARED/$f" ] || { log "warning: $SHARED/$f does not exist yet (create it on the server)"; continue; }
    mkdir -p "$1/$(dirname "$f")"; rm -f "$1/$f"; ln -s "$SHARED/$f" "$1/$f"
  done
  for d in $SHARED_DIRS; do
    mkdir -p "$SHARED/$d" "$1/$(dirname "$d")"; rm -rf "${1:?}/$d"; ln -s "$SHARED/$d" "$1/$d"
  done
}

keep_next_static() { # $1 = release dir. Open tabs still ask for the OLD build's chunks after a deploy;
  # nginx serves /_next/static/ from this folder first (falling back to the app), so they keep working.
  { [ "$NEXT_STATIC_KEEP_DAYS" = 0 ] || [ ! -d "$1/.next/static" ]; } && return 0
  local dir="$SHARED/next-assets/_next/static"
  mkdir -p "$dir"
  cp -R "$1/.next/static/." "$dir/"     # overwriting refreshes the date of files the new build still uses
  find "$dir" -type f -mtime +"$NEXT_STATIC_KEEP_DAYS" -delete 2>/dev/null || true
  find "$dir" -mindepth 1 -type d -empty -delete 2>/dev/null || true
}

default_install() {
  case "$STACK" in
    node|static)
      if   [ -f package-lock.json ]; then echo "npm ci"
      elif [ -f pnpm-lock.yaml ];    then echo "corepack enable && pnpm install --frozen-lockfile"
      elif [ -f yarn.lock ];         then echo "corepack enable && yarn install --immutable"
      elif [ -f package.json ];      then die "no lockfile: commit package-lock.json so installs are reproducible"
      fi ;;
    php)    echo "composer install --no-dev --optimize-autoloader --no-interaction --prefer-dist" ;;
    python) echo "python3 -m venv .venv && .venv/bin/pip install --no-cache-dir -r requirements.txt" ;;
    go)     if [ -f go.mod ]; then echo "go build -trimpath -o app ."; fi ;;
  esac
}

default_build() {
  case "$STACK" in
    node|static) if [ -f package.json ]; then echo "npm run build --if-present"; fi ;;
    php) if [ -f artisan ]; then echo "php artisan config:cache && php artisan route:cache && php artisan view:cache && php artisan storage:link --force"; fi ;;
    python) if [ -f manage.py ]; then echo ".venv/bin/python manage.py collectstatic --noinput"; fi ;;
  esac
}

default_migrate() {
  if   [ -f prisma/schema.prisma ] || [ -d prisma/migrations ]; then echo "npx prisma migrate deploy"   # never 'db push' in production
  elif ls drizzle.config.* >/dev/null 2>&1;                     then echo "npx drizzle-kit migrate"     # never 'drizzle-kit push' in production
  elif [ -f artisan ];                                          then echo "php artisan migrate --force"
  elif [ -f manage.py ];                                        then echo ".venv/bin/python manage.py migrate --noinput"
  elif [ -f alembic.ini ];                                      then echo ".venv/bin/alembic upgrade head"
  fi
}

run_step() { # $1 = label, $2 = command (run inside the release dir), $3 = optional prefix (nice/ionice)
  [ -z "$2" ] && return 0
  log "$1: $2"
  ${3:-} bash -c "$2"
}

PENDING_RELEASE=""; LIVE_BEFORE=""
on_exit() {
  local rc=$?
  if [ "$rc" -ne 0 ] && [ -n "$PENDING_RELEASE" ]; then
    log "deploy failed; users stayed on the live version ($LIVE_BEFORE)"
    rm -rf "$PENDING_RELEASE"
  fi
}

cmd_deploy() {
  local ref="$BRANCH" artifact=""
  if [ "${1:-}" = "--artifact" ]; then artifact="${2:?--artifact needs a file}"; else ref="${1:-$BRANCH}"; fi

  local id; id="$(date -u +%Y%m%dT%H%M%SZ)"
  local rel="$RELEASES/$id" prev; prev="$(live_release)"
  [ -e "$rel" ] && die "release $id already exists (two deploys in the same second?)"
  mkdir -p "$rel"
  # If anything fails before the new release is live, delete it; the live site was never touched.
  PENDING_RELEASE="$rel"; LIVE_BEFORE="${prev:-none}"
  trap on_exit EXIT

  if [ -n "$artifact" ]; then
    log "unpacking artifact $artifact"
    tar -xzf "$artifact" -C "$rel"
    echo "artifact:$(basename "$artifact")" > "$rel/REVISION"
  else
    case "$REPO_URL" in __*|"") die "REPO_URL is not set";; esac
    if [ ! -d "$MIRROR" ]; then log "cloning $REPO_URL"; git clone --quiet --mirror "$REPO_URL" "$MIRROR"; fi
    git --git-dir="$MIRROR" remote set-url origin "$REPO_URL"
    git --git-dir="$MIRROR" fetch --quiet --prune origin
    local sha; sha="$(git --git-dir="$MIRROR" rev-parse --verify "$ref^{commit}")"
    log "building $ref ($sha) in releases/$id"
    git --git-dir="$MIRROR" archive "$sha" | tar -x -C "$rel"
    echo "$sha" > "$rel/REVISION"
  fi

  link_shared "$rel"
  cd "$rel"
  if { [ "$LOAD_ENV" = 1 ] || { [ "$LOAD_ENV" = auto ] && [ "$STACK" = python ]; }; } && [ -f "$SHARED/.env" ]; then
    set -a; . "$SHARED/.env"; set +a
  fi

  local install build migrate
  install="${INSTALL_CMD:-$(default_install)}"
  build="${BUILD_CMD:-$(default_build)}"
  migrate="$MIGRATE_CMD"; if [ "$migrate" = auto ]; then migrate="$(default_migrate)"; fi
  if [ -z "$artifact" ]; then
    run_step install "$install" "$BUILD_PREFIX"
    run_step build   "$build"   "$BUILD_PREFIX"
  fi
  keep_next_static "$rel"
  run_step migrate "$migrate"                     # once per deploy, before the new code goes live

  if [ "$SWITCH_MODE" = bluegreen ]; then
    go_live_bluegreen "$id" || exit 1             # on_exit deletes the release that never went live
    log "deploy OK: releases/$id is live (slot $(active_slot))"
  else
    PENDING_RELEASE=""
    switch_to "$id"
    if restart_app && healthy; then
      log "deploy OK: releases/$id is live"
      restart_worker
    else
      log "health check FAILED for releases/$id"
      if [ -n "$prev" ] && [ -d "$RELEASES/$prev" ]; then
        switch_to "$prev"; restart_app || true
        healthy && log "rolled back to releases/$prev (healthy)" || log "rolled back to releases/$prev but it is NOT healthy either: check the logs now"
        rm -rf "${RELEASES:?}/$id"          # so a later 'rollback' never lands on this broken release
      fi
      exit 1
    fi
  fi
  prune
}

prune() { # never deletes the live release or one a slot still points to (so rollback stays instant)
  local keep; keep=" $(live_release) $(slot_release blue) $(slot_release green) "
  list_releases | head -n "-$KEEP_RELEASES" | while read -r r; do
    case "$keep" in *" $r "*) ;; *) rm -rf "${RELEASES:?}/$r"; log "pruned releases/$r" ;; esac
  done
}

cmd_rollback() {
  local live prev; live="$(live_release)"
  prev="$(list_releases | awk -v l="$live" '$0==l{print p; exit} {p=$0}')"
  [ -n "$prev" ] || die "no release before ${live:-none} to roll back to"
  if [ "$SWITCH_MODE" = bluegreen ]; then
    go_live_bluegreen "$prev" || die "releases/$prev failed its health check; users are still on releases/$live"
    log "rollback OK: releases/$prev is live (slot $(active_slot))"
    return 0
  fi
  switch_to "$prev"
  restart_app
  healthy && log "rollback OK: releases/$prev is live" || die "rolled back to releases/$prev but the health check fails"
}

cmd_list() {
  local live b g; live="$(live_release)"; b="$(slot_release blue)"; g="$(slot_release green)"
  list_releases | while read -r r; do
    local tag=""
    if [ "$SWITCH_MODE" = bluegreen ]; then
      [ "$r" = "$b" ] && tag=" [blue]"
      [ "$r" = "$g" ] && tag="$tag [green]"
    fi
    printf '%s %s  %s%s\n' "$([ "$r" = "$live" ] && echo '*' || echo ' ')" "$r" "$(cat "$RELEASES/$r/REVISION" 2>/dev/null)" "$tag"
  done
}

case "${1:-}" in
  deploy)   shift; cmd_deploy "$@" ;;
  rollback) cmd_rollback ;;
  list)     cmd_list ;;
  *) echo "usage: $0 deploy [ref] | deploy --artifact FILE.tgz | rollback | list" >&2; exit 2 ;;
esac
