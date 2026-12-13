#!/usr/bin/env bash
# deploy.sh: server-side deploy with atomic releases, health check and rollback.
# Part of the devops-engineer skill templates. Fill the __PLACEHOLDERS__ from the real project
# (or put the values in deploy.env next to this script) and copy it to the server, e.g.
# /srv/myapp/deploy.sh, owned by the deploy user (not root).
#
# Layout it manages:
#   __APP_DIR__/releases/20261213T101500Z/   one folder per deploy (the build happens here, never in the live folder)
#   __APP_DIR__/current -> releases/...      the live version; switched atomically with one rename
#   __APP_DIR__/shared/.env                  secrets, uploads, storage: kept across releases, symlinked in
#   __APP_DIR__/repo.git                     a cached mirror of the git repo
#
# Usage:
#   deploy.sh deploy [git-ref]           build ref (default: $BRANCH) in a new release, migrate, switch, check
#   deploy.sh deploy --artifact FILE.tgz use a tarball already built in CI (skips install and build)
#   deploy.sh rollback                   point current at the previous release and restart
#   deploy.sh list                       show releases (* = live)
#
# Health check design: SWITCH, RESTART, CHECK, AUTO-ROLLBACK. The new release is installed and built
# in its own folder while the old one keeps serving, so a failed install, build or migration never
# touches the live site. After the switch the app is restarted (PM2 cluster `reload` or systemd);
# if HEALTH_URL does not answer 2xx within HEALTH_TIMEOUT seconds, current goes back to the previous
# release, the app is restarted again, and the script exits non-zero so CI shows a failed deploy.
# Migrations are NOT rolled back: keep them backward compatible (expand -> migrate -> contract).

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
# Optional settings file next to the script (plain KEY=value lines). Values there win over the defaults below.
if [ -f "$SCRIPT_DIR/deploy.env" ]; then set -a; . "$SCRIPT_DIR/deploy.env"; set +a; fi

: "${APP_NAME:=__APP_NAME__}"            # e.g. myapp (PM2 app name / systemd unit name)
: "${APP_DIR:=__APP_DIR__}"              # e.g. /srv/myapp
: "${REPO_URL:=__REPO_URL__}"            # git@github.com:OWNER/REPO.git (read-only deploy key) or /home/deploy/repos/myapp.git
: "${BRANCH:=main}"                      # the only branch that deploys
: "${STACK:=node}"                       # node | php | python | go | static
: "${PORT:=__PORT__}"                    # the SAME port as nginx proxy_pass and the PM2/systemd config
# HEALTH_URL must be a route that EXISTS and answers 200, or every deploy rolls back. No health route
# yet? Add one (Next.js: app/api/health/route.ts -> .../api/health), or use http://127.0.0.1:PORT/ until then.
: "${HEALTH_URL=http://127.0.0.1:${PORT}/health}"   # a cheap route that checks the DB; empty = skip (not recommended)
: "${HEALTH_TIMEOUT:=60}"
: "${RESTART:=pm2}"                      # pm2 | systemd | none | any shell command (e.g. "sudo systemctl reload php8.3-fpm")
: "${KEEP_RELEASES:=5}"
: "${SHARED_FILES:=.env}"                # space-separated, relative to the app root
: "${SHARED_DIRS:=}"                     # e.g. "public/uploads" (Node) or "storage" (Laravel)
: "${INSTALL_CMD:=}"                     # empty = picked from STACK and lockfile
: "${BUILD_CMD:=}"                       # empty = picked from STACK
: "${MIGRATE_CMD=auto}"                  # auto = detected (prisma/drizzle/laravel/django/alembic); "" = none
: "${LOAD_ENV:=auto}"                    # 1 = export shared/.env into install/build/migrate (shell-compatible .env only);
                                         # auto = on for python (alembic/Django read os.environ), off otherwise
                                         # (Prisma, Laravel and dotenv read the symlinked .env themselves)
# Non-interactive SSH and git hooks don't read ~/.bashrc: if node/npm/pm2 came from nvm, set PATH in
# deploy.env, e.g. PATH=/home/deploy/.nvm/versions/node/v22.12.0/bin:/usr/local/bin:/usr/bin:/bin

RELEASES="$APP_DIR/releases"
SHARED="$APP_DIR/shared"
CURRENT="$APP_DIR/current"
MIRROR="$APP_DIR/repo.git"

log() { printf '[%s] %s\n' "$(date -u +%H:%M:%S)" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }

case "$APP_DIR" in __*|"") die "APP_DIR is not set (fill the placeholder or deploy.env)";; esac
[ "$(id -u)" -eq 0 ] && die "run as the deploy user, not root"
mkdir -p "$RELEASES" "$SHARED"

# One deploy at a time: a second push waits up to 10 minutes, then fails instead of overlapping.
exec 9>"$APP_DIR/.deploy.lock"
flock -w 600 9 || die "another deploy is still running"

list_releases() { ls -1 "$RELEASES" 2>/dev/null | sort; }
live_release() { [ -L "$CURRENT" ] && basename "$(readlink -f "$CURRENT")" || true; }

switch_to() { # atomic: create a new symlink, then rename it over current
  ln -sfn "$RELEASES/$1" "$APP_DIR/.current.tmp"
  mv -Tf "$APP_DIR/.current.tmp" "$CURRENT"
  log "current -> releases/$1"
}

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
restart_app() ( close_extra_fds; restart_cmd )
restart_cmd() {
  case "$RESTART" in
    pm2)
      # The ecosystem file lives in the release (committed) or in shared/. cwd must be $APP_DIR/current.
      local eco="$CURRENT/ecosystem.config.js"; [ -f "$eco" ] || eco="$SHARED/ecosystem.config.js"
      # startOrReload: starts the first time; afterwards a zero-downtime reload in cluster mode
      # (a plain restart in fork mode). --update-env picks up changed env values.
      pm2 startOrReload "$eco" --update-env
      pm2 save >/dev/null ;;
    systemd) sudo systemctl restart "$APP_NAME" ;;
    none) : ;;
    *) bash -c "$RESTART" ;;
  esac
}

healthy() {
  [ -z "$HEALTH_URL" ] && { log "no HEALTH_URL set: skipping the check"; return 0; }
  local end=$((SECONDS + HEALTH_TIMEOUT))
  while [ "$SECONDS" -lt "$end" ]; do
    if command -v curl >/dev/null; then curl -fsS -m 5 -o /dev/null "$HEALTH_URL" && return 0
    else wget -q -T 5 -O /dev/null "$HEALTH_URL" && return 0; fi
    sleep 2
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

run_step() { # $1 = label, $2 = command (run inside the release dir)
  [ -z "$2" ] && return 0
  log "$1: $2"
  bash -c "$2"
}

PENDING_RELEASE=""; LIVE_BEFORE=""
on_exit() {
  local rc=$?
  if [ "$rc" -ne 0 ] && [ -n "$PENDING_RELEASE" ]; then
    log "deploy failed before the switch; the live version is unchanged ($LIVE_BEFORE)"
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
  # If anything fails before the switch, delete the half-built release; the live site was never touched.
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
    run_step install "$install"
    run_step build   "$build"
  fi
  run_step migrate "$migrate"                     # once per deploy, before the new code goes live

  PENDING_RELEASE=""
  switch_to "$id"
  if restart_app && healthy; then
    log "deploy OK: releases/$id is live"
  else
    log "health check FAILED for releases/$id"
    if [ -n "$prev" ] && [ -d "$RELEASES/$prev" ]; then
      switch_to "$prev"; restart_app || true
      healthy && log "rolled back to releases/$prev (healthy)" || log "rolled back to releases/$prev but it is NOT healthy either: check the logs now"
      rm -rf "${RELEASES:?}/$id"          # so a later 'rollback' never lands on this broken release
    fi
    exit 1
  fi
  prune
}

prune() {
  local live; live="$(live_release)"
  list_releases | head -n "-$KEEP_RELEASES" | while read -r r; do
    [ "$r" = "$live" ] || { rm -rf "${RELEASES:?}/$r"; log "pruned releases/$r"; }
  done
}

cmd_rollback() {
  local live prev; live="$(live_release)"
  prev="$(list_releases | awk -v l="$live" '$0==l{print p; exit} {p=$0}')"
  [ -n "$prev" ] || die "no release before ${live:-none} to roll back to"
  switch_to "$prev"
  restart_app
  healthy && log "rollback OK: releases/$prev is live" || die "rolled back to releases/$prev but the health check fails"
}

cmd_list() {
  local live; live="$(live_release)"
  list_releases | while read -r r; do
    printf '%s %s  %s\n' "$([ "$r" = "$live" ] && echo '*' || echo ' ')" "$r" "$(cat "$RELEASES/$r/REVISION" 2>/dev/null)"
  done
}

case "${1:-}" in
  deploy)   shift; cmd_deploy "$@" ;;
  rollback) cmd_rollback ;;
  list)     cmd_list ;;
  *) echo "usage: $0 deploy [ref] | deploy --artifact FILE.tgz | rollback | list" >&2; exit 2 ;;
esac
