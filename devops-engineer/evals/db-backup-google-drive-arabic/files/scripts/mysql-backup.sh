#!/bin/bash
# Nightly MySQL backup -> local folder + Google Drive
source /root/.backup.env   # DB_USER, DB_PASS

DB_NAME="myshop"
BACKUP_DIR="/root/db-dumps"
DATE=$(date +%Y-%m-%d_%H-%M)
FILE="$BACKUP_DIR/${DB_NAME}_$DATE.sql.gz"

mkdir -p $BACKUP_DIR

mysqldump -u $DB_USER -p$DB_PASS --single-transaction --routines --triggers $DB_NAME | gzip > $FILE

# keep 14 days locally
find $BACKUP_DIR -name "*.sql.gz" -mtime +14 -delete

# copy to Google Drive
rclone copy $FILE gdrive:server-backups/$DB_NAME

echo "Backup done: $FILE"
