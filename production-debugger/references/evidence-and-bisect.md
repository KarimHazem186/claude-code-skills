# Reading the evidence: logs on each host, read-only queries, masking, finding what changed, memory leaks

Read this before reading production logs or the database, before quoting anything from them to the user, when you need to find which change introduced a bug (`git log`, `git bisect`), and when a process keeps restarting on its memory limit (section 6). Commands were checked on 2026-12-13; CLI flags change, so check current docs (`--help`) when a command fails.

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

### When production hides the error text

- **"Application error: a client-side exception has occurred"** (Next.js) or a minified stack like `a.b is not a function at 812-3f….js:1`: the real error is in the browser. Get the console from the device that fails (Android: USB remote debugging via `chrome://inspect`; iPhone: Safari Web Inspector on a Mac; otherwise a screen recording of DevTools), or from error tracking with **source maps uploaded for that exact release** so stacks point to file and line. Upload maps to the tracker and keep them off the public site (`productionBrowserSourceMaps` stays off, or delete `.map` files after upload; check the tool's current docs).
- **A Server Component error page shows only a `digest`** (a short hash): production hides the message from visitors on purpose. Search the server logs for that digest (`grep -n "<digest>" app.log`, the platform's log search); the same log entry has the real error and stack.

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

### Production rows to reproduce locally

When the bug needs production's data shape (an Arabic name with tashkeel, a null, an old row), copy **only the rows involved**, masked **before** they leave production, never a full `pg_dump` restored on a laptop or into the dev project (real customers' data ends up on a weaker machine, in git and in chat, and a dev app can message real people).

```sql
-- read-only, only the columns and rows the bug needs; masked in the SELECT itself
BEGIN READ ONLY;
SELECT o.id, o.status, o.total_piasters, o.created_at,
       left(c.name, 1) || '***'                         AS name,      -- keeps the first (Arabic) letter
       'user' || c.id || '@example.com'                 AS email,
       left(c.phone, 4) || '******' || right(c.phone, 2) AS phone,
       NULL                                              AS address
FROM orders o JOIN customers c ON c.id = o.customer_id
WHERE o.id IN (1234, 1235);
ROLLBACK;
```

- If the bug depends on the exact text (tashkeel, ة/ه, a very long name, emoji), keep that one field's shape with made-up words of the same kind, or ask the user before keeping it.
- Save the result in a git-ignored folder (or a test fixture with the masked values only), never in `seed.sql`, a committed file with real values, or the chat.
- Delete the local copy once the regression test (with masked or made-up values) is in place, and say so in the incident note.
- Dev and staging must not send real SMS/WhatsApp/email while you reproduce (test mode or a sink: `qa-engineer`, `notifications-engineer`).

## 4. Finding what changed

1. **Last good vs first bad:** the last deploy that worked and the one that broke (deploy history, user's "since yesterday").
2. **Code:** `git log --oneline <good>..<bad>`; `git diff <good> <bad> --stat`; then `git diff <good> <bad> -- <files in the stack trace>`.
3. **Config and env:** diffs in `.env.example`, `next.config.*`, `Dockerfile`, compose, nginx, CI files; env vars added/renamed in code (`git diff <good> <bad> | grep process.env`).
4. **Dependencies:** `package.json` and lockfile diff (a minor bump of Next.js or an ORM can change behavior).
5. **Data and settings:** a product imported, a setting changed in the admin, a migration run: ask the user, check `updated_at` on the rows involved.
6. **Outside the app:** when no deploy or data change matches the start time ("payments fail since this morning, we deployed nothing"), check these before bisecting git: the provider's status page; its dashboard for balance (SMS credit), quota or `429` rate limits (AI APIs), an expired key, token or OAuth refresh token, an API version notice or retirement, a webhook secret rotated on their side; certificate and domain expiry; DNS changes. Error codes in the log (`401`, `402`, `429`, `invalid_grant`, `certificate has expired`) usually name the provider. `devops-engineer` keeps the project's "things that expire" list.
   - "Can't reach database server" (or `ENETUNREACH`) only from CI or an IPv4-only host, while the app itself connects: Supabase's direct database host is IPv6-only unless the project has the IPv4 add-on, so that job needs the session pooler string instead (`devops-engineer` owns which connection string goes where).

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

## 6. Memory that keeps growing (leaks)

Symptom: the Node process restarts every few hours or days, `pm2 describe <app>` shows a high and rising restart count, PM2's log says it hit `max_memory_restart`, or Docker shows `OOMKilled` (`docker inspect --format '{{.State.OOMKilled}}' <container>`; on a plain server `journalctl -k | grep -i "out of memory"`). Each kill fails the requests in flight. Raising the limit or buying a bigger server only spaces the crashes out.

1. **Confirm the trend (read-only).** `pm2 ls` / `pm2 monit`, `docker stats --no-stream`, or one line every 5 minutes into a file for a day: `while true; do echo "$(date -u +%FT%TZ) $(ps -o rss= -p <pid>)"; sleep 300; done >> mem.log`. A leak climbs steadily with traffic and never comes back down; normal memory rises after start and then levels off.
2. **Look for the usual causes in the code first** (often faster than snapshots):
   - a module-level `Map`, object or array used as a cache with no size limit or expiry (per user, per product, per request id);
   - an in-memory rate limiter or session store keyed by IP or user with no cleanup (`express-session`'s default MemoryStore is not meant for production);
   - `emitter.on(...)`, `setInterval`, or a socket/DB listener added per request and never removed (`MaxListenersExceededWarning` in the logs is a clue);
   - a new database client per request (`new PrismaClient()`, `new Pool()` inside a handler) instead of one shared client;
   - arrays that collect logs, events or results "for later" and are never emptied.
3. **Heap snapshots, if the cause isn't obvious.** Reproduce locally or on staging with the inspector on (`next build`, then `NODE_OPTIONS=--inspect next start`, or `node --inspect server.js`), then in Chrome `chrome://inspect` → Memory → take a snapshot, send a few hundred requests to the suspect route (a small load script), take a second snapshot, choose **Comparison** and sort by size delta: the objects that grew, and what holds them (the Retainers panel), point to the line. On a server, `node --heapsnapshot-signal=SIGUSR2` plus `kill -USR2 <pid>` writes a `.heapsnapshot` file into the working directory (or call `v8.writeHeapSnapshot()` from a temporary admin-only route, which avoids signal clashes with PM2 or other process managers).
   - Taking a snapshot pauses the process and needs extra memory about the size of the heap: **production needs the user's yes**, on one instance with traffic moved away when possible.
   - A snapshot contains whatever is in memory (customer data, tokens, env values): treat the file as secret, don't upload or paste it anywhere, delete it after.
4. **Fix the cause** (a bounded cache such as `lru-cache` with `max` and `ttl`, remove listeners, one shared client, a shared store such as Redis for rate limits and sessions), then **verify**: the same load that grew memory before now levels off, and the restart count stays flat for a day after deploy. Keep the memory limit as a safety net.
