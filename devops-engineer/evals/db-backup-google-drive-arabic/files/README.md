# myshop-api

Express + MySQL (MariaDB on the same VPS). Customers, orders, phone numbers and addresses are in the `myshop` database.

Backups: `scripts/mysql-backup.sh` runs every night from root's crontab (see `crontab.txt`) and copies the dump to Google Drive with rclone (remote `gdrive`, set up with `rclone config`, full Drive access).
