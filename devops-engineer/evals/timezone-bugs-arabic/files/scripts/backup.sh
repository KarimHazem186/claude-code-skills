#!/bin/bash
# Nightly MySQL backup -> local folder + Google Drive
source /home/deploy/.backup.env   # DB_USER, DB_PASS

DB_NAME="shop"
BACKUP_DIR="/home/deploy/db-dumps"
STAMP=$(date +%d-%m-%Y_%I-%M-%p)
FILE="$BACKUP_DIR/${DB_NAME}_$STAMP.sql.gz"

mkdir -p "$BACKUP_DIR"
mysqldump -u "$DB_USER" -p"$DB_PASS" --single-transaction --routines --triggers "$DB_NAME" | gzip > "$FILE"
find "$BACKUP_DIR" -name "*.sql.gz" -mtime +14 -delete
rclone copy "$FILE" gdrive:shop-backups
echo "Backup done: $FILE"
