# Database notes

- Migrations in `db/migrations/` are applied in order with `psql "$DATABASE_URL" -f <file>`.
- `appointments.starts_at` / `ends_at` hold the clinic time the patient picked, as wall-clock Cairo time
  (a 10:00 appointment is stored as `2026-05-10 10:00:00`). The booking form sends date + time and we insert them as-is.
- The app and the reminder job run on a server in UTC (`TZ=UTC`).
- Production database: managed Postgres; daily automatic backups are on.
