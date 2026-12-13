# shop

Online store for customers in Egypt. Next.js + Prisma + MySQL 8.4 on one VPS (Ubuntu 24.04, Germany).

- `timedatectl` on the server: `Time zone: Etc/UTC (UTC, +0000)`, `System clock synchronized: yes`
- Cron jobs: see `crontab.txt` (installed with `crontab -e` as the deploy user)
- Daily report page: `/admin/reports` (reads `/api/reports/today`)
