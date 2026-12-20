# Time and time zones on servers

Read this when the app shows wrong dates or "today" numbers, a scheduled job or email runs at the wrong hour, backups or logs carry odd timestamps, users span more than one country, or you set up cron, timers, a database or Docker. Facts below were checked in December 2026; time-zone rules change by law, so **check current tz data and docs** when a country is involved.

**Ownership:** this skill owns server clocks, cron and timers, log and backup timestamps, and the database server/connection time zone. How dates are modelled in the schema is shared with `system-designer`; how dates are shown and formatted to users is `ux-designer`'s. Apply the basics here if they aren't installed.

---

## 1. The rule: UTC inside, the user's zone only at the edges

| Layer | Keep it in | Why |
|---|---|---|
| Server OS clock | **UTC**, NTP on | Logs, cron, backups and the DB agree; no DST jumps on the server |
| Database values | **UTC instants** | One timeline; sorting and comparing work across countries |
| App code | `Date` / instants in UTC | Convert only when reading user input and when displaying |
| Business / user settings | An **IANA zone name**: `Africa/Cairo`, `Asia/Riyadh`, `Asia/Dubai`, `Europe/London` | A fixed offset like `+02:00` is wrong half the year wherever there is DST |
| Display | `Intl.DateTimeFormat(locale, { timeZone })`, date-fns-tz or Luxon | The same instant shows correctly in each user's zone |

Don't "fix" wrong times by moving the whole server to local time: it shifts every log, cron line and backup name, breaks the next server or container (which is UTC again), and DST makes it wrong twice a year. A server that is already in UTC is **correct**; the bug is in the code that assumes local time.

**DST facts to keep in mind (check them again for new countries):**
- **Egypt (`Africa/Cairo`)** brought DST back by law in 2023: from the last Friday of April (00:00) to the end of the last Thursday of October, UTC+3 in summer and UTC+2 in winter. In 2026 it ran 24 April to 29 October. The tz database rule is open-ended, so 2027 follows the same pattern unless the law changes. Update `tzdata` (OS packages, Node/ICU, Docker base images) when a country changes its rules; some Windows builds applied Egypt's 2026 start on the wrong day.
- **Saudi Arabia (`Asia/Riyadh`, UTC+3) and the UAE (`Asia/Dubai`, UTC+4)** have no DST.
- **UK/Europe** switch on the last Sundays of March and October.

---

## 2. The server clock

```bash
timedatectl                      # "Time zone: Etc/UTC", "System clock synchronized: yes", "NTP service: active"
sudo timedatectl set-timezone UTC
sudo timedatectl set-ntp true    # systemd-timesyncd; or install chrony (chronyc tracking)
```

- A clock that drifts breaks TLS, OAuth/JWT expiry, TOTP codes and payment webhook signatures (timestamp tolerance). Keep NTP on.
- Containers have no clock of their own: they use the host's, so fix the host.

---

## 3. Databases

| Database | Do | Watch out |
|---|---|---|
| **Postgres** | `timestamptz` for moments (stored as UTC, converted by the session `TimeZone`); `date` for date-only values | `timestamp` (without time zone) stores whatever you give it with no zone, which goes wrong as soon as two writers disagree. Prisma: `DateTime @db.Timestamptz(3)`; Prisma's default on Postgres is `timestamp(3)` |
| **MySQL / MariaDB** | `DATETIME` holding UTC values, with the server/connection `time_zone = '+00:00'` (`default-time-zone='+00:00'` in my.cnf, or `SET time_zone='+00:00'` per connection) | `time_zone` defaults to `SYSTEM` (the server's zone). `TIMESTAMP` converts from the session zone to UTC and back, and its range ends **2038-01-19 03:14:07 UTC** (MySQL 8.0.28 extended only `FROM_UNIXTIME()`/`UNIX_TIMESTAMP()`, not the column). Named zones (`'Africa/Cairo'`) in `CONVERT_TZ()`/`SET time_zone` need the tz tables loaded: `mysql_tzinfo_to_sql /usr/share/zoneinfo \| mysql -u root -p mysql` |
| **Prisma + MySQL** | Prisma maps `DateTime` to `DATETIME(3)` and always writes and reads UTC | Prisma doesn't set the connection time zone. Another writer (`NOW()` in SQL with a non-UTC session, a PHP or Python script, a phpMyAdmin edit) that stores local time makes those rows look shifted by the offset. Make every writer use UTC (connection `time_zone='+00:00'`, `UTC_TIMESTAMP()`). Prisma `@db.Date` values can come back a day off for users east of UTC: treat them as plain `YYYY-MM-DD` strings |
| **MongoDB** | `Date` is a UTC instant | Store the zone name separately when local time matters |
| **SQLite** | ISO 8601 strings with `Z`, or Unix seconds | No time type at all |

**Date-only values** (birthday, delivery day, booking day, "valid until") are `DATE` / `YYYY-MM-DD`, not timestamps: a birthday saved as midnight UTC shows as the day before in New York and can move a day when converted.

---

## 4. App code (JavaScript pitfalls)

```js
new Date('2026-12-13')          // date-only ISO string: UTC midnight
new Date('2026-12-13T10:00')    // date + time without zone: LOCAL time of the machine running it
new Date().setHours(0, 0, 0, 0) // midnight in the SERVER's zone (UTC on a server), not the store's
d.toLocaleString()              // formatted in the machine's zone: UTC on a server, wrong for Cairo users
```

- Format with the zone written out: `new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(d)`.
- Parse what the user typed in **their** zone (date-fns-tz `fromZonedTime`, Luxon `DateTime.fromISO(s, { zone })`), then store UTC.
- `Temporal` is on by default (no flag) from **Node 26** (V8 14.6) and in Chrome/Edge 144+ and Firefox 139+; Safari support was still arriving at the time of writing. On older Node, or for browser code that must run in Safari, use date-fns-tz or Luxon (or a Temporal polyfill).
- Mobile and browser clients send instants as ISO strings with `Z` or an offset, never a local string without one.

### "Today", daily reports, "yesterday's orders", sales per day

Day boundaries are computed **in the business zone**, then converted to UTC for the query:

```js
import { fromZonedTime } from 'date-fns-tz';
const tz = 'Africa/Cairo';                                   // from the store's settings, not hard-coded per server
const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());  // "2026-12-13" in Cairo; = ux-designer's todayInTz() in lib/dates.ts: import it if the project has it
const start = fromZonedTime(`${today}T00:00:00`, tz);        // 2026-12-12T22:00:00Z in winter
const end = new Date(start.getTime() + 24 * 3600e3);         // on DST-change days, compute the next day's midnight the same way instead
// WHERE created_at >= start AND created_at < end
```

SQL grouping per local day: Postgres `date_trunc('day', created_at AT TIME ZONE 'Africa/Cairo')`; MySQL `DATE(CONVERT_TZ(created_at, '+00:00', 'Africa/Cairo'))` (needs the tz tables). A report that uses the server's midnight on a UTC server puts Cairo's 00:00–02:00 (03:00 in summer) orders on the wrong day.

---

## 5. Scheduling (cron, timers, app schedulers)

| Tool | Time zone support | Use |
|---|---|---|
| **Debian/Ubuntu `cron`** (the default there) | **No `CRON_TZ`.** Runs in the system zone; a `TZ=` line only changes the commands' environment, not when they run | Keep the server in UTC and write UTC times: 10:00 Cairo = `0 8 * * *` in winter, `0 7 * * *` in summer. Because the UTC time moves with DST, use a timer or app scheduler for jobs tied to local time |
| **cronie** (RHEL, Fedora, Alma, Rocky, Arch) | `CRON_TZ=Africa/Cairo` at the top of the crontab applies to the lines below | Fine for local-time jobs |
| **BusyBox crond** (Alpine) | No `CRON_TZ` found; it uses the daemon's `TZ` | Keep UTC |
| **systemd timers** | `OnCalendar=*-*-* 10:00:00 Africa/Cairo` (zone suffix supported in current systemd; check with `systemd-analyze calendar '*-*-* 10:00:00 Africa/Cairo' --iterations=3`). `Persistent=true` runs a missed job after downtime | Best on a VPS for local-time jobs |
| **node-cron** | `cron.schedule('0 10 * * *', fn, { timezone: 'Africa/Cairo' })` | In the single worker process only |
| **BullMQ** | `queue.upsertJobScheduler('promo', { pattern: '0 10 * * *', tz: 'Africa/Cairo' }, template)` | Survives restarts; one scheduler for all instances |
| **croner** / Agenda | `{ timezone: 'Africa/Cairo' }` (check the current docs) | |
| **Vercel Cron, GitHub Actions `schedule`, most platform schedulers** | UTC only | Convert to UTC and re-check twice a year, or trigger hourly and let the code decide |

- Jobs at local **00:00–03:00** can be skipped or run twice on DST-change nights (the hour doesn't exist or happens twice). Avoid that window for daily jobs, or make the job idempotent (a "already done for 2026-12-13 in Cairo" check).
- **Run each schedule in ONE place** (system cron, a timer, or the single worker), never in every app instance or both blue/green slots.
- **Notifications at the user's local time** ("send at 10 AM"): store the user's IANA zone, compute the next send time as a UTC instant per user, and let a frequent job send what is due. One cron at "10:00" sends Riyadh, Cairo and London users at three different local hours.

---

## 6. Logs and backups

- Timestamps in **ISO 8601 UTC with `Z`**: `2026-12-13T08:15:00Z`. Sortable, 24-hour, no ambiguity. Shell: `date -u +%Y-%m-%dT%H:%M:%SZ`; file names: `date -u +%Y%m%dT%H%M%SZ` (no `:` for Windows/Drive users).
- **Never `%I`, `%p` or AM/PM in file names or log formats**: `db-02-PM.sql.gz` sorts wrongly, repeats every 12 hours and overwrites an older file, and doesn't say which zone. A backup that "sometimes has the wrong date" is usually a local-time or 12-hour name.
- PM2: `log_date_format: 'YYYY-MM-DDTHH:mm:ss.SSSZ'` (PM2 formats with dayjs; `Z` prints the offset, `+00:00` on a UTC server). nginx `$time_iso8601`. journald is UTC-safe (`journalctl --utc`).
- When showing a time to the owner ("the backup ran at 03:00"), say the zone: "03:00 UTC (05:00 Cairo in winter)".

---

## 7. Docker

- Containers run in **UTC** unless `TZ` is set or `/etc/localtime` is mounted. Leave the app in UTC; it formats times for users itself.
- Set `TZ=Africa/Cairo` only for a tool that really needs local time (a legacy report, a cron image), and then Alpine images also need `apk add tzdata` (Node itself uses ICU's data, other tools don't). Don't set it for the whole app "to fix the times".
- The official `postgres` and `mysql` images default to UTC too. Keep the DB container, the app container and the host on the same zone (UTC); a DB container with `TZ` set while the app assumes UTC is how `NOW()` and app-written times end up hours apart.

---

## 8. Serverless and platforms

Vercel, Netlify, Cloudflare Workers, AWS Lambda and Cloud Run run in **UTC**. On Vercel `TZ` is a reserved variable you can't set; on Lambda `TZ` can be set, but don't. Put the business zone in the app's config (`BUSINESS_TZ=Africa/Cairo` or a column on the store/tenant), never rely on the platform's zone. Platform cron schedules are UTC.

---

## 9. Testing

- Run the date tests twice: `TZ=UTC npm test` and `TZ=Africa/Cairo npm test` (the CI matrix can do both). A test that passes only on the developer's laptop in Cairo is the classic "works locally, wrong on the server".
- Include a DST-change date: Egypt's last Friday of April and last Thursday of October (e.g. 2026-04-24 and 2026-10-29), and a time near midnight (23:30 and 00:30 Cairo).
- Freeze "now" in tests (Vitest/Jest fake timers with a fixed instant) instead of using the real clock.

---

## 10. Review checklist

- [ ] Server clock UTC, NTP synchronized (`timedatectl`)
- [ ] Postgres `timestamptz` / MySQL `DATETIME` in UTC with the connection at `+00:00`; date-only values as `DATE`
- [ ] Business/user zone stored as an IANA name; no fixed offsets
- [ ] "Today" and per-day reports computed in the business zone
- [ ] Each scheduled job in one place, in UTC or with an explicit zone (timer `OnCalendar ... Africa/Cairo`, `tz` option), outside the 00:00–03:00 DST window or idempotent
- [ ] Logs and backup names in ISO 8601 UTC, no `%I`/`%p`
- [ ] No `TZ=` for the whole app in Dockerfile/ecosystem/systemd unless a tool really needs it
- [ ] Date tests run with `TZ=UTC` and `TZ=Africa/Cairo` and a DST date
