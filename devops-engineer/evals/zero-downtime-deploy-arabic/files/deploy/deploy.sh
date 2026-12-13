#!/usr/bin/env bash
# Runs on the server as the deploy user: deploy/deploy.sh <git-sha>
set -euo pipefail
APP_DIR=/srv/myapp
SHA="${1:?sha}"
REL="$APP_DIR/releases/$(date -u +%Y%m%dT%H%M%SZ)"
PREV="$(readlink -f "$APP_DIR/current" || true)"

git --git-dir="$APP_DIR/repo.git" fetch --quiet origin
mkdir -p "$REL"
git --git-dir="$APP_DIR/repo.git" archive "$SHA" | tar -x -C "$REL"
ln -s "$APP_DIR/shared/.env" "$REL/.env"
cd "$REL"
npm ci
npm run build
npx prisma migrate deploy

ln -sfn "$REL" "$APP_DIR/current"
pm2 restart myapp

sleep 5
if ! curl -fsS -o /dev/null http://127.0.0.1:3000/api/health; then
  echo "health check failed, rolling back"
  ln -sfn "$PREV" "$APP_DIR/current"
  pm2 restart myapp
  exit 1
fi
ls -1dt "$APP_DIR"/releases/* | tail -n +6 | xargs -r rm -rf
