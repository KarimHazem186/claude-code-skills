#!/usr/bin/env bash
# restore-db.sh: restore a backup made by backup-db.sh into a SEPARATE database and check it.
# Part of the devops-engineer skill templates. Same settings file as backup-db.sh.
#
#   restore-db.sh /etc/backup-db/myapp.env /var/backups/db/myapp-20261213T031500Z.sql.gz.age [target_db]
#
# Default target: <DB_NAME>_restore_test. It refuses to restore over the live database unless you
# add --overwrite-live as the last argument (only during a real recovery, after a fresh backup).
#
# Encrypted files: AGE_IDENTITY=/path/to/age-key.txt (the PRIVATE key; bring it only for the restore,
# it should not live on the server) or a gpg private key in the keyring.
#
# Restore test (do it after setting up backups and then every month or so; write the date down):
#   1. rclone copy the newest file back from the remote (proves the off-server copy is usable)
#   2. sha256sum -c <file>.sha256
#   3. run this script into a scratch database
#   4. compare: number of tables, row counts of the main tables (CHECK_SQL), newest created_at
#   5. note how long it took (that is your real recovery time), then drop the scratch database

set -Eeuo pipefail
umask 077

CONFIG="${1:?usage: restore-db.sh CONFIG BACKUP_FILE [target_db] [--overwrite-live]}"
FILE="${2:?backup file missing}"
if [ -f "$CONFIG" ]; then set -a; . "$CONFIG"; set +a; fi
: "${DB_ENGINE:?}" "${DB_NAME:?}"
: "${DB_HOST:=127.0.0.1}" "${DB_PORT:=}" "${DB_USER:=}" "${DOCKER_CONTAINER:=}" "${DB_PASSWORD_ENV:=}"
: "${MYSQL_DEFAULTS_FILE:=}" "${MONGO_CONFIG:=}" "${AGE_IDENTITY:=}"
: "${CHECK_SQL:=}"                          # e.g. "select count(*) from orders"  (prints the result)

TARGET="${3:-${DB_NAME}_restore_test}"
[ "$TARGET" = "--overwrite-live" ] && TARGET="$DB_NAME"
if [ "$TARGET" = "$DB_NAME" ] && [ "${!#}" != "--overwrite-live" ]; then
  echo "refusing to restore over the live database $DB_NAME (add --overwrite-live if you really mean it)"; exit 1
fi
log() { printf '[%s] %s\n' "$(date -u +%FT%TZ)" "$*"; }
db_exec() { if [ -n "$DOCKER_CONTAINER" ]; then docker exec -i "$DOCKER_CONTAINER" "$@"; else "$@"; fi; }
mysql_cli() { # mysql client with credentials from the option file or the container env
  if [ -n "$DOCKER_CONTAINER" ]; then
    db_exec sh -c 'pw="$(printenv "$1")"; u="$2"; shift 2; MYSQL_PWD="$pw" exec mysql -u"$u" "$@"' sh "${DB_PASSWORD_ENV:-MYSQL_ROOT_PASSWORD}" "${DB_USER:-root}" "$@"
  else
    mysql ${MYSQL_DEFAULTS_FILE:+--defaults-extra-file="$MYSQL_DEFAULTS_FILE"} -h "$DB_HOST" ${DB_PORT:+-P "$DB_PORT"} ${DB_USER:+-u "$DB_USER"} "$@"
  fi
}
psql_cli() {
  if [ -n "$DOCKER_CONTAINER" ]; then db_exec psql -v ON_ERROR_STOP=1 -U "${DB_USER:-postgres}" "$@"
  else psql -v ON_ERROR_STOP=1 -h "$DB_HOST" ${DB_PORT:+-p "$DB_PORT"} ${DB_USER:+-U "$DB_USER"} "$@"; fi
}

START=$SECONDS
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
if [ -f "$FILE.sha256" ]; then
  (cd "$(dirname "$FILE")" && sha256sum -c "$(basename "$FILE").sha256" >/dev/null) || { echo "checksum mismatch: the file is damaged"; exit 1; }
  log "checksum OK"
fi

# 1. decrypt
SRC="$FILE"
case "$FILE" in
  *.age) [ -n "$AGE_IDENTITY" ] || { echo "set AGE_IDENTITY to the private key file"; exit 1; }
         SRC="$TMP/$(basename "${FILE%.age}")"; age -d -i "$AGE_IDENTITY" -o "$SRC" "$FILE"; log "decrypted (age)" ;;
  *.gpg) SRC="$TMP/$(basename "${FILE%.gpg}")"; gpg --batch -o "$SRC" -d "$FILE"; log "decrypted (gpg)" ;;
esac

# 2. restore into TARGET
log "restoring into $TARGET"
case "$DB_ENGINE" in
  mysql)
    mysql_cli -e "CREATE DATABASE IF NOT EXISTS \`$TARGET\`"
    gzip -dc "$SRC" | mysql_cli "$TARGET"
    TABLES="$(mysql_cli -N -e "select count(*) from information_schema.tables where table_schema='$TARGET'")"
    [ -n "$CHECK_SQL" ] && log "CHECK_SQL: $(mysql_cli -N "$TARGET" -e "$CHECK_SQL")"
    ;;
  postgres)
    psql_cli -d postgres -qc "CREATE DATABASE \"$TARGET\"" 2>/dev/null || log "database $TARGET exists; restoring into it (--clean)"
    if [ -n "$DOCKER_CONTAINER" ]; then
      db_exec pg_restore -U "${DB_USER:-postgres}" --no-owner --no-privileges --clean --if-exists -d "$TARGET" < "$SRC"
    else
      pg_restore -h "$DB_HOST" ${DB_PORT:+-p "$DB_PORT"} ${DB_USER:+-U "$DB_USER"} --no-owner --no-privileges --clean --if-exists -d "$TARGET" "$SRC"
    fi
    TABLES="$(psql_cli -d "$TARGET" -tAc "select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema')")"
    [ -n "$CHECK_SQL" ] && log "CHECK_SQL: $(psql_cli -d "$TARGET" -tAc "$CHECK_SQL")"
    ;;
  mongo)
    if [ -n "$MONGO_CONFIG" ]; then conn=(--config="$MONGO_CONFIG"); elif [ -z "$DOCKER_CONTAINER" ]; then conn=(--host="$DB_HOST"); else conn=(); fi
    db_exec mongorestore "${conn[@]}" --archive --gzip --nsFrom="$DB_NAME.*" --nsTo="$TARGET.*" --drop < "$SRC"
    TABLES="(see mongosh: use $TARGET; db.getCollectionNames().length)"
    ;;
  *) echo "unknown DB_ENGINE=$DB_ENGINE"; exit 1 ;;
esac

log "restore OK into $TARGET: $TABLES tables, took $((SECONDS - START))s"
log "when done checking, drop it (e.g. DROP DATABASE $TARGET) so a stale copy of customer data doesn't linger"
