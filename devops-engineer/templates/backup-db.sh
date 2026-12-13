#!/usr/bin/env bash
# backup-db.sh: database backup for MySQL/MariaDB, PostgreSQL or MongoDB. Part of the devops-engineer
# skill templates. One script, the engine is a setting. Run it from cron or a systemd timer:
#
#   15 3 * * *  /usr/local/bin/backup-db.sh /etc/backup-db/myapp.env >> /var/log/backup-db.log 2>&1
#
# Steps: lock -> consistent dump -> compress -> check the file -> encrypt (age or gpg) -> keep N days
# locally -> copy off the server with rclone (Google Drive, S3, Backblaze B2, Cloudflare R2...) ->
# delete remote copies older than N days -> ping a heartbeat URL (an alert fires if the ping stops).
#
# No secrets in this script or on its command line (other users can read `ps`):
#   MySQL     password in a [client] option file (chmod 600):  MYSQL_DEFAULTS_FILE=/etc/backup-db/my.cnf
#   Postgres  password in a pgpass file (chmod 600):           PGPASSFILE=/etc/backup-db/pgpass
#   MongoDB   uri/password in a mongodump config file:          MONGO_CONFIG=/etc/backup-db/mongo.yaml
#   DB in Docker: DOCKER_CONTAINER=<name>; the dump runs inside it (see db_exec below).
#
# A backup only counts once a restore was tested: see restore-db.sh.

set -Eeuo pipefail
umask 077                                   # backup files readable by their owner only

CONFIG="${1:-/etc/backup-db/backup.env}"
if [ -f "$CONFIG" ]; then set -a; . "$CONFIG"; set +a; fi

: "${DB_ENGINE:=__DB_ENGINE__}"             # mysql | postgres | mongo
: "${DB_NAME:=__DB_NAME__}"
: "${DB_HOST:=127.0.0.1}"
: "${DB_PORT:=}"
: "${DB_USER:=}"
: "${DOCKER_CONTAINER:=}"                   # e.g. myapp-db-1 (empty = DB reachable from this server)
: "${DB_PASSWORD_ENV:=}"                    # Docker + MySQL: env var inside the container holding the password (e.g. MYSQL_ROOT_PASSWORD)
: "${BACKUP_DIR:=/var/backups/db}"
: "${LOCAL_DAYS:=7}"                        # local copies kept (the server's disk is not a backup on its own)
: "${RCLONE_REMOTE:=}"                      # e.g. gdrive-backups:myapp  (empty = no off-server copy: NOT enough)
: "${REMOTE_DAYS:=30}"                      # remote copies older than this are deleted
: "${ENCRYPT:=age}"                         # age | gpg | none
: "${AGE_RECIPIENT:=}"                      # age PUBLIC key (age1...). The private key stays OFF this server.
: "${GPG_RECIPIENT:=}"                      # gpg public key id/email, imported on this server
: "${ALLOW_UNENCRYPTED_REMOTE:=0}"          # 1 = allow uploading a plain dump (not for customer data)
: "${HC_PING_URL:=}"                        # heartbeat URL (Healthchecks.io-style): ok = URL, failure = URL/fail
: "${MYSQL_DEFAULTS_FILE:=}"
: "${MONGO_CONFIG:=}"

log() { printf '[%s] %s\n' "$(date -u +%FT%TZ)" "$*"; }
ping_hc() { [ -n "$HC_PING_URL" ] && curl -fsS -m 10 --retry 3 -o /dev/null "$HC_PING_URL$1" || true; }
OUT=""
on_error() {
  log "BACKUP FAILED (line $1)"
  [ -n "$OUT" ] && rm -f "$OUT" "$OUT".tmp* 2>/dev/null
  ping_hc /fail
}
trap 'on_error $LINENO' ERR

case "$DB_ENGINE$DB_NAME" in *__*) log "fill DB_ENGINE and DB_NAME"; exit 1;; esac
if [ -n "$RCLONE_REMOTE" ] && [ "$ENCRYPT" = none ] && [ "$ALLOW_UNENCRYPTED_REMOTE" != 1 ]; then
  log "refusing to upload an unencrypted dump: set ENCRYPT=age (recommended) or ALLOW_UNENCRYPTED_REMOTE=1"; exit 1
fi
for tool in flock gzip sha256sum find ${RCLONE_REMOTE:+rclone} $([ "$ENCRYPT" != none ] && echo "$ENCRYPT"); do
  command -v "$tool" >/dev/null || { log "missing tool: $tool (install it first)"; ping_hc /fail; exit 1; }
done
mkdir -p "$BACKUP_DIR"

# One run at a time (a slow dump must not overlap the next cron run).
exec 8>"$BACKUP_DIR/.backup-$DB_NAME.lock"
flock -n 8 || { log "another backup of $DB_NAME is running; skipping"; exit 0; }
ping_hc /start

db_exec() { # run a DB client locally or inside the DB container
  if [ -n "$DOCKER_CONTAINER" ]; then docker exec -i "$DOCKER_CONTAINER" "$@"; else "$@"; fi
}

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
case "$DB_ENGINE" in
  mysql)
    OUT="$BACKUP_DIR/$DB_NAME-$STAMP.sql.gz"
    # --single-transaction: consistent snapshot of InnoDB tables without locking the app out.
    opts=(--single-transaction --quick --routines --triggers --events --no-tablespaces --hex-blob)
    log "dumping MySQL $DB_NAME"
    if [ -n "$DOCKER_CONTAINER" ]; then
      # Password comes from an env var INSIDE the container (never on the host command line).
      db_exec sh -c 'pw="$(printenv "$1")"; u="$2"; shift 2; MYSQL_PWD="$pw" exec mysqldump -u"$u" "$@"' sh "${DB_PASSWORD_ENV:-MYSQL_ROOT_PASSWORD}" "${DB_USER:-root}" "${opts[@]}" "$DB_NAME" \
        | gzip -6 > "$OUT.tmp"
    else
      mysqldump ${MYSQL_DEFAULTS_FILE:+--defaults-extra-file="$MYSQL_DEFAULTS_FILE"} -h "$DB_HOST" ${DB_PORT:+-P "$DB_PORT"} ${DB_USER:+-u "$DB_USER"} \
        "${opts[@]}" "$DB_NAME" | gzip -6 > "$OUT.tmp"
    fi
    gzip -t "$OUT.tmp"
    gzip -dc "$OUT.tmp" | tail -n 1 | grep -q "Dump completed" || { log "dump looks truncated"; false; }
    ;;
  postgres)
    OUT="$BACKUP_DIR/$DB_NAME-$STAMP.dump"
    log "dumping PostgreSQL $DB_NAME"
    # -Fc: compressed custom format; restore single tables, in parallel, into another database name.
    if [ -n "$DOCKER_CONTAINER" ]; then
      db_exec pg_dump -U "${DB_USER:-postgres}" -Fc "$DB_NAME" > "$OUT.tmp"
      db_exec pg_restore -l < "$OUT.tmp" > /dev/null          # readable archive?
    else
      pg_dump -h "$DB_HOST" ${DB_PORT:+-p "$DB_PORT"} ${DB_USER:+-U "$DB_USER"} -Fc "$DB_NAME" > "$OUT.tmp"
      pg_restore -l "$OUT.tmp" > /dev/null
    fi
    ;;
  mongo)
    OUT="$BACKUP_DIR/$DB_NAME-$STAMP.archive.gz"
    log "dumping MongoDB $DB_NAME"
    if [ -n "$DOCKER_CONTAINER" ]; then
      db_exec mongodump ${MONGO_CONFIG:+--config="$MONGO_CONFIG"} --db="$DB_NAME" --archive --gzip > "$OUT.tmp"
    else
      if [ -n "$MONGO_CONFIG" ]; then conn=(--config="$MONGO_CONFIG"); else conn=(--host="$DB_HOST" ${DB_PORT:+--port="$DB_PORT"}); fi
      mongodump "${conn[@]}" --db="$DB_NAME" --archive --gzip > "$OUT.tmp"
    fi
    ;;
  *) log "unknown DB_ENGINE=$DB_ENGINE"; false ;;
esac
[ -s "$OUT.tmp" ] || { log "empty dump"; false; }

case "$ENCRYPT" in
  age) [ -n "$AGE_RECIPIENT" ] || { log "ENCRYPT=age needs AGE_RECIPIENT (public key)"; false; }
       age -r "$AGE_RECIPIENT" -o "$OUT.tmp.enc" "$OUT.tmp"; rm -f "$OUT.tmp"; FINAL="$OUT.age" ;;
  gpg) [ -n "$GPG_RECIPIENT" ] || { log "ENCRYPT=gpg needs GPG_RECIPIENT"; false; }
       gpg --batch --yes --trust-model always -r "$GPG_RECIPIENT" -o "$OUT.tmp.enc" -e "$OUT.tmp"; rm -f "$OUT.tmp"; FINAL="$OUT.gpg" ;;
  none) mv "$OUT.tmp" "$OUT.tmp.enc"; FINAL="$OUT" ;;
  *) log "unknown ENCRYPT=$ENCRYPT"; false ;;
esac
mv "$OUT.tmp.enc" "$FINAL"; OUT="$FINAL"   # the finished file appears in one rename, never half-written
sha256sum "$OUT" > "$OUT.sha256"
log "created $(basename "$OUT") ($(du -h "$OUT" | cut -f1))"

# Local retention
find "$BACKUP_DIR" -maxdepth 1 -type f -name "$DB_NAME-*" -mtime +"$LOCAL_DAYS" -print -delete | sed 's/^/  deleted local /'

# Off-server copy + remote retention (without the delete, Drive/S3 fills up forever)
if [ -n "$RCLONE_REMOTE" ]; then
  rclone copy "$OUT" "$RCLONE_REMOTE/$DB_NAME/"
  rclone copy "$OUT.sha256" "$RCLONE_REMOTE/$DB_NAME/"
  rclone delete --min-age "${REMOTE_DAYS}d" --include "$DB_NAME-*" "$RCLONE_REMOTE/$DB_NAME/"
  log "uploaded to $RCLONE_REMOTE/$DB_NAME/ (remote copies older than ${REMOTE_DAYS}d removed)"
else
  log "WARNING: no RCLONE_REMOTE: the only copies are on this server"
fi

ping_hc ""
log "backup OK"
