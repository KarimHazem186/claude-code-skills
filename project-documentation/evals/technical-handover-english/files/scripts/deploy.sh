#!/usr/bin/env bash
# Run on the server as the deploy user: ./scripts/deploy.sh v1.4.0
set -euo pipefail
cd /srv/myshop/app
git fetch --tags
git checkout "$1"
docker compose build web
docker compose run --rm web npm run migrate:deploy
docker compose up -d web
curl -fsS http://127.0.0.1:3000/api/health
