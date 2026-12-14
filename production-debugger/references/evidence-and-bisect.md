# Reading the evidence: logs on each host, read-only queries, masking, finding what changed

Read this before reading production logs or the database, before quoting anything from them to the user, and when you need to find which change introduced a bug (`git log`, `git bisect`). Commands were checked on 2026-12-13; CLI flags change, so check current docs (`--help`) when a command fails.

---

## 1. Logs by host (read-only)

Ask the user for the time the bug happened (and their time zone: servers log in UTC, Cairo is UTC+2 or UTC+3 in summer time) and read a window around it.

| Host | Commands |
|---|---|
| **Vercel** | Dashboard → project → Logs (runtime logs, filter by path, status, time); deployment → Build Logs for build failures. CLI: `vercel logs <deployment-url>` streams/reads recent runtime logs (flags differ by CLI version: check `vercel logs --help`). Retention is short on lower plans: read soon or check current docs |
| **PM2** | `pm2 ls`; `pm2 logs <app> --lines 200 --nostream`; files in `~/.pm2/logs/<app>-out.log` and `-error.log`; `pm2 describe <app>` (restarts, uptime, script path) |
| **systemd** | `journalctl -u <service> --since "2026-12-12 14:00" --until "2026-12-12 15:00" --no-pager`; `journalctl -u <service> -n 200 --no-pager`; `systemctl status <service>` |
| **Docker** | `docker ps`; `docker logs <container> --since 1h --tail 300`; `docker compose logs app --since 2026-12-12T14:00:00 --tail 300`; `docker inspect <container>` (image, created, restart count) |
| **nginx** | `/var/log/nginx/access.log` (status codes, times, paths), `/var/log/nginx/error.log` (upstream errors, 502 causes: `connect() failed`, `upstream timed out`) |
| **Railway / Render / others** | The service's Logs tab; CLI if installed (check current docs) |
| **Browser** | Console errors; Network tab → the failing request → status, response body, request payload; "Disable cache" checked |
| **Error tracking** | Sentry (or similar): the issue, first seen, release/commit, breadcrumbs, user count |

Useful filters: `grep -n "Error\|TypeError\|undefined\| 500 " app.log | tail -50`; count by status in nginx: `awk '{print $9}' access.log | sort | uniq -c`.

Env changes on a VPS: values in a `.env` file that Next.js reads at startup need the process restarted; values kept in the PM2 process list need `pm2 restart <app> --update-env` (a plain restart or reload can keep the old env; check `pm2 --help` for your version). On Vercel and similar platforms, a changed env var needs a redeploy.

Reading logs and running these commands is read-only. **Restarting, purging logs, `docker compose down`, `pm2 delete` are not**: ask first.

## 2. Read-only database checks

- Prefer a read-only role or a replica when the user can give one. Otherwise wrap in a read-only transaction: `BEGIN READ ONLY; SELECT …; ROLLBACK;` (Postgres).
- Select only the columns you need; avoid `SELECT *` on tables with personal data; `LIMIT` and a date range.
- Count first, then look at a few rows: `SELECT count(*), min(created_at), max(created_at) FROM orders WHERE …;`
- Supabase: the SQL editor runs as a powerful role: tell the user to paste only SELECT queries you gave them.
- Never run `UPDATE`, `DELETE`, `INSERT`, `ALTER`, `TRUNCATE`, `prisma migrate deploy`, `prisma db push` on production without the user's yes and a fresh backup.

## 3. Masking what you quote

Quote the smallest part of the log line that proves the point, with:

| Data | Show as |
|---|---|
| Email | `a***@example.com` |
| Phone | `010******89` |
| Name, address | `<name>`, `<address>` |
| Tokens, API keys, session ids, JWTs, HMAC secrets, passwords, connection strings | `<redacted>` (say which kind) |
| Env values | name only: "`PAYMOB_HMAC_SECRET` is undefined at runtime", never its value |
| Card data | never present in logs; if it is, that is a security incident → `security-engineer` |

If logs contain request bodies, tokens or full user objects, list that as a next step (privacy in logs), not as part of this fix unless asked.

## 4. Finding what changed

1. **Last good vs first bad:** the last deploy that worked and the one that broke (deploy history, user's "since yesterday").
2. **Code:** `git log --oneline <good>..<bad>`; `git diff <good> <bad> --stat`; then `git diff <good> <bad> -- <files in the stack trace>`.
3. **Config and env:** diffs in `.env.example`, `next.config.*`, `Dockerfile`, compose, nginx, CI files; env vars added/renamed in code (`git diff <good> <bad> | grep process.env`).
4. **Dependencies:** `package.json` and lockfile diff (a minor bump of Next.js or an ORM can change behavior).
5. **Data and settings:** a product imported, a setting changed in the admin, a migration run: ask the user, check `updated_at` on the rows involved.

### git bisect (local only, needs a reliable reproduction)

```bash
git bisect start <bad-sha> <good-sha>
# test each commit by hand: git bisect good / git bisect bad
# or automatically with a command that exits 0 = good, non-zero = bad:
# keep the new repro test UNTRACKED while bisecting: untracked files stay in place across checkouts
# (a committed one disappears on older commits, the run fails and every commit looks "bad")
git bisect run npx vitest run tests/regression/search-null.test.ts
git bisect reset   # always, to return to where you were
```

Rules: commit or stash your other changes; leave only the untracked repro test (or copy it outside the repo and run it from a small script); commit it after `git bisect reset`. A test command that fails for unrelated reasons (missing env, build broken, missing file) gives a wrong answer: `git bisect skip` those commits by hand, or have the run script `exit 125` for them so bisect skips them; never bisect on the production server.

## 5. Stating the cause

Write it as: **symptom → evidence → code → why it only happens in production**. Example: "Checkout returns 500 since yesterday → the log shows `TypeError: Cannot read properties of undefined` in `lib/paymob.ts:14` → the code now reads `PAYMOB_HMAC_SECRET`, added in commit `a1b2c3d` → the variable exists in your local `.env` but was never added on the server."
