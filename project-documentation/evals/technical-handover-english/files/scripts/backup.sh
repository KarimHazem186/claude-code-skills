#!/usr/bin/env bash
# Cron on the server: 30 2 * * * /srv/myshop/app/scripts/backup.sh  (02:30 Africa/Cairo)
set -euo pipefail
STAMP=$(date +%F)
docker compose -f /srv/myshop/app/docker-compose.yml exec -T db pg_dump -U myshop -Fc myshop > /var/backups/myshop/myshop-$STAMP.dump
find /var/backups/myshop -name 'myshop-*.dump' -mtime +14 -delete
aws s3 cp /var/backups/myshop/myshop-$STAMP.dump "$BACKUP_BUCKET/daily/"
