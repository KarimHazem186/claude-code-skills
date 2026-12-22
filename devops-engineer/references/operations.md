# Operations: monitoring, logs, alerts, backups, recovery, runbook

Read this before setting up monitoring, alerts, log or error-tracking limits, backups, file storage cleanup, pruning operational tables, zero-downtime deploys, a Redis job queue (BullMQ) or restoring one tenant's data, and in Review and Incident modes.

---

## 1. Monitoring by Ops level

| What | Starter | Production | Scale |
|---|---|---|---|
| Uptime check on `/health` from outside | ✅ UptimeRobot, Better Stack, platform check | ✅ every 1 min, 2 regions | ✅ + synthetic user journeys |
| Error tracking (frontend + backend) | ✅ Sentry (or similar) with release version | ✅ + alert on new/regressed issues | ✅ |
| Logs | Platform logs | Structured JSON in one searchable place, 14–30 days (the same as `privacy-legal`) (Better Stack, Axiom, Grafana Loki, CloudWatch, Papertrail, Elastic) | Central logging per service, retention by policy |
| Metrics | Platform dashboard | Request rate, error rate, p95 latency, CPU/memory/disk, DB connections | Prometheus + Grafana or Datadog/New Relic/Dynatrace; dashboards per service |
| Tracing | — | Optional | OpenTelemetry → Jaeger/Tempo or a vendor |
| Server (VPS) | Provider graphs | Disk/memory/CPU alerts (node exporter, Netdata, provider alerts) | Fleet monitoring (Prometheus, Zabbix) |

Start with hosted tools on free tiers; self-host the monitoring stack only at Scale with someone to run it. Monitoring that runs on the same server it watches can't tell you the server is down: the uptime check must be external.

---

## 2. Alerts: few, on symptoms, to a human

Alert on what users feel or what will soon hurt:

| Alert | Example threshold |
|---|---|
| Site down | Uptime check fails 2 times in a row |
| Error rate | > 2% of requests are 5xx for 5 min, or a new error type in Sentry |
| Slow | p95 latency > 2 s for 10 min |
| Disk / DB storage | > 80% |
| Certificate | Expires in < 14 days (renewal is broken) |
| Backup | Last successful backup older than 26 h |
| Queue / jobs | Oldest job waiting > 10 min, or failed jobs piling up |
| Cost | Monthly forecast above budget; the platform's spend cap or budget alert is set (owner-accounts.md section 3) |
| Domain, cards, tokens | Anything in the runbook's "things that expire" table is < 30 days away |
| Log / error volume | Events or log lines per hour above ~3× a normal day's hourly volume (section 2b) |
| File storage | Bucket size past 80% of the plan, or growing much faster than orders/users (section 10) |

Send to a channel someone watches (phone push, Telegram, Slack, email for low priority). Every alert says what's wrong and links to the runbook step. Remove alerts nobody acts on.

Logs: JSON lines with `time`, `level`, `msg`, `requestId`, `userId` (an ID, not an email), `route`, `durationMs`. No passwords, tokens, card data or full request bodies.

---

## 2b. Log and error-tracking floods (quota and cost)

One bug can send the same error thousands of times a minute: a retry loop, a cron job failing every few seconds, a React render loop in every visitor's browser, a `console.log` left inside a loop over all orders. Two things break: the error tracker's monthly quota runs out (it then drops events, so the next real error is never seen), and log ingestion (Better Stack, Axiom, Datadog, CloudWatch) bills per GB.

| Do | How |
|---|---|
| Cap the error tracker | In Sentry (or similar): spike protection on, and a rate limit per project or per client key (DSN). Ignore known noise (`ignoreErrors` for browser-extension and `ResizeObserver loop` errors) and drop events with `beforeSend` when needed. The owner checks the quota page and the alert for "quota nearly used"; setting names and plans change, so check the current docs |
| Sample, don't log everything | Production log level `info` (not `debug`); errors always logged; high-volume info lines (every request to a hot route, every item in a batch) sampled, e.g. 1 in 10; performance tracing at a low sample rate (`tracesSampleRate` 0.05–0.2, not 1.0) |
| Never log inside loops | Log one summary line after the loop (`processed 4,210 orders, 3 failed`), with the failed IDs |
| Stop restart loops | A process that crashes on start and restarts forever logs the same stack trace forever: PM2 `exp_backoff_restart_delay` (or `max_restarts`), Docker already waits longer between restarts by itself (keep `restart: unless-stopped`, so a short crash never leaves the site down for good); in both cases the restart-count or uptime alert is what tells you to fix the cause |
| Alert on volume | The logging service's usage alert, or a daily check of log size; a jump to several times a normal hour is a bug, not traffic |
| Cap the bill | Ingestion and retention limits on the log SaaS (or a budget alert on the cloud account, owner-accounts.md section 3). Keep retention at 14–30 days (the period the privacy policy states) |

When a flood happens: fix or switch off the looping code first (feature flag, pause the cron), then raise the quota only if real errors are being lost.

---

## 3. Backups

| Data | How | Retention |
|---|---|---|
| Managed Postgres/MySQL (Supabase, Neon, RDS, Cloud SQL…) | Turn on the provider's automatic backups; PITR for Production level when money/orders are involved. Also a periodic logical export (`pg_dump`) to separate storage if the plan's backups are short or you want provider independence | 7 daily + 4 weekly at least |
| Self-hosted Postgres / MySQL | Nightly `pg_dump -Fc` / `mysqldump --single-transaction` to object storage or Drive (different provider/region from the server), encrypted | 7 daily + 4 weekly (about 30 days off-site, the period the privacy policy states, `privacy-legal`); add monthly copies only if the policy states the longer period |
| MongoDB | Atlas backups, or `mongodump --archive --gzip` | same |
| Uploaded files | Bucket versioning or replication; or a nightly `rclone sync` to another bucket | Versions kept 30 days |
| Supabase Storage (and storage without versioning) | **Not in the database backups**: those hold the file list (`storage.objects`), not the files. Copy the buckets nightly to another provider (rclone through Supabase Storage's S3-compatible endpoint); check Supabase's current docs for what its backups include and for the endpoint | 30 days at the destination |
| Server config | In git (compose, Caddyfile, scripts); secrets in the secret store, not the backup | — |

**3-2-1:** at least 3 copies, on 2 different kinds of storage, 1 off the server (and ideally with another provider). A dump in a folder on the same VPS is not a backup: the disk, the server or a hacker takes both.

Self-hosted DB: use [`templates/backup-db.sh`](../templates/backup-db.sh) (MySQL/MariaDB, Postgres or MongoDB, one script; `DB_ENGINE` setting) from cron or a systemd timer, and [`templates/restore-db.sh`](../templates/restore-db.sh) for the restore test. Tested for real against MySQL 8.4 and Postgres 16 (native client and DB-in-Docker): dump → encrypt → upload → restore into a new DB → row counts match; remote retention deletes only old backup files.

| Rule | How |
|---|---|
| Consistent dump | MySQL `--single-transaction` (InnoDB), Postgres `pg_dump -Fc`, Mongo `mongodump --archive --gzip`; dump checked before it counts (gzip test + "Dump completed" line / `pg_restore -l`) |
| No passwords in the script or on the command line | MySQL option file, `PGPASSFILE`, mongodump `--config`, all `chmod 600`; or `DOCKER_CONTAINER` (uses the container's env) |
| **Encrypt before it leaves the server** when it holds personal data (customers, orders, phones) | `age -r <public key>` (or gpg). Only the **public** key is on the server; the private key is kept off it (password manager + a printed/offline copy). Lost private key = unreadable backups. rclone `crypt` is an alternative (also hides file names) |
| Local retention | `LOCAL_DAYS` (e.g. 7). The privacy policy states the same pair (7 days on the server + 30 days off-site, `privacy-legal` rights-retention-consent.md §3): change both together |
| **Remote retention** | `rclone delete --min-age 30d --include "<db>-*"` after each upload; without it Google Drive/S3 fills up forever and old customer data lingers. Or bucket lifecycle rules (S3/R2/B2) |
| Off-server destination | rclone: Google Drive, S3, Backblaze B2, Cloudflare R2, another server (SFTP). Prefer object storage with versioning/object lock for Production level |
| **Least-privilege remote** | Google Drive: a dedicated folder and `scope = drive.file` (rclone can then only see files it created), not full-Drive access from the server; a dedicated Google account is even better. S3/R2/B2: a key limited to one bucket, write-only if possible |
| **Alert on failure** | Heartbeat URL (Healthchecks.io-style: ping on success, `/fail` on error; the service alerts by email/Telegram when a ping is missing or failed). The ping URL goes in the config file, not the script |
| Lock + log | `flock` (no overlapping runs), timestamped log file with logrotate |
| **Restore test** | Monthly and after any change: copy the newest file back from the remote, `sha256sum -c`, restore into `<db>_restore_test`, compare tables/row counts/newest timestamp, write the date and the time it took in the Ops profile, drop the scratch DB |

**Supabase Storage copy:** the owner creates S3 access keys in the Supabase dashboard (Storage settings) and puts them only in the backup machine's config or the CI secret store: they bypass RLS and reach every bucket, so treat them like the service-role key. rclone remote `type = s3`, `provider = Other`, with the endpoint and region from that settings page; then per bucket `rclone copy supa:<bucket> backup:<bucket>` with versioning or a lifecycle rule at the destination (a plain `rclone sync` would also delete the copy of a file deleted in Supabase, the next night). The restore drill also checks that the file count matches and a few files open.

Check an existing backup script against this table and **keep what already works** (the dump, cron, the rclone remote); add the missing pieces instead of replacing it.

### Google Sheets / Excel: an export for people, not a backup

Owners often ask for "a copy in Google Sheets". Say clearly that it's a **report**, not a backup: a spreadsheet loses the schema, types, relations, indexes and constraints, can't be restored into the database, and has limits (Google Sheets: up to 20 million cells per spreadsheet; Excel: 1,048,576 rows per sheet; check the current limits). Keep the real backups above, and add an export only for what someone actually reads (orders this month, a stock list).

If they want one:
- **Daily CSV/XLSX file**: a small script runs a read-only query (`SELECT` of the needed columns only) and saves a CSV next to the backups, uploaded with the same rclone remote. Simplest and safe.
- **Live Google Sheet sync**: a Google Cloud **service account** that the owner shares **one** sheet with (Editor on that sheet only, nothing else in Drive); the key file stays on the server (`chmod 600`) or in the platform's secrets; a read-only DB user for the query; append or replace a tab daily. The owner does the sharing step themselves.
- **Never export** passwords/hashes, tokens, full card or national-ID numbers, or personal data the sheet's readers don't need. Anyone with the sheet link sees everything in it.

## 4. Restore drill (do it, then write the date in the Ops profile)

1. Create a scratch database (new Supabase/Neon branch, a local container, or a temporary RDS restore).
2. Restore the latest backup: `restore-db.sh <config> <file>` (self-hosted), `pg_restore --no-owner -d "$SCRATCH_URL" app-YYYYMMDD.dump`, or the provider's "restore to new instance".
3. Check: row counts of the main tables, the newest order/user timestamp, that the app can start against it (staging).
4. Time it. That's your real recovery time; tell the user.
5. Delete the scratch database.

## 4b. Undo a bad write without losing newer data

Someone ran `UPDATE orders SET status = 'cancelled'` without a `WHERE` at 3 pm, or a bug corrupted one table. Restoring last night's backup **over** production throws away every order since midnight: a second data loss. Never restore over the live database to fix a few tables or rows.

1. **Stop the damage:** pause the job, roll back the bad deploy, or turn off the feature. Write down the time of the mistake (UTC).
2. **Back up the current state first** (`backup-db.sh`, `pg_dump`, a provider snapshot): the fix itself can go wrong.
3. **Restore into a separate database**, never over production: point-in-time to just before the mistake if the plan has it, else the last backup. Neon: a branch at a past point in time. RDS: restore to a new instance. Supabase: the dashboard restore (daily backup or PITR) **replaces the live project**, so use a restore-to-new-project option if your plan has one, or download the backup into a local Postgres container. Check the provider's current docs before clicking any restore.
4. **Diff the damaged table by id** between the copy and production, and count the rows. Rows that changed again after the mistake (newer `updated_at`, an audit-log entry) are reviewed by hand, not overwritten.
5. **Copy back only the damaged rows, in one transaction, after the user's yes:**

```sql
-- On the restored copy (psql):
--   \copy (SELECT * FROM orders WHERE created_at < '2026-12-15 13:00+00') TO 'orders_fix.csv' CSV HEADER
-- On production (psql):
--   CREATE TEMP TABLE orders_fix (LIKE orders INCLUDING ALL);
--   \copy orders_fix FROM 'orders_fix.csv' CSV HEADER
BEGIN;
UPDATE orders o
SET status = f.status
FROM orders_fix f
WHERE o.id = f.id
  AND o.status = 'cancelled'      -- still holds the bad value, so nobody changed it since
  AND f.status <> 'cancelled';
-- rows the mistake deleted (this brings back EVERY row missing from production;
-- if rows were deleted on purpose since the copy, add AND f.id IN (<ids the mistake deleted>)):
INSERT INTO orders
SELECT f.* FROM orders_fix f
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.id = f.id);
SELECT status, count(*) FROM orders GROUP BY status;  -- do the numbers match step 4?
COMMIT;  -- or ROLLBACK
```

6. Check side effects the bad write triggered (emails sent, stock moved, refunds) with `production-debugger` and the owning skill (`store-engineer`, `payments-engineer`), and add the guard that would have stopped it (scripts that refuse an `UPDATE`/`DELETE` without `WHERE`, a review step, a test).

Tested on Postgres 16: a mass `UPDATE` plus a `DELETE`, then a later legitimate change to one row; the steps above restored every damaged row and left the later change untouched.

**One tenant's mistake in a multi-tenant app** ("we deleted our March payroll"): the same steps, filtered by `tenant_id = X` everywhere. Restore to a side database, diff only that tenant's rows, show the owner a preview (counts per table), then copy back that tenant's rows **in dependency order** (parents before children) and its storage prefix (`tenants/X/`) from the backup or bucket versioning. Never roll the whole database back for one tenant: every other tenant would lose their newer data.

---

## 5. Safe deploys

- **VPS without Docker:** release folders + `current` symlink + health check + automatic rollback (`templates/deploy.sh`, push-to-deploy.md). Never build in the live folder.
- **Zero downtime:** managed platforms do it by default. On one server: blue/green, with the new version started next to the live one, health-checked, then nginx switched and the old one stopped (`templates/deploy.sh` with PM2/systemd, `templates/deploy-docker.sh` for containers; push-to-deploy.md section 3b, including what still breaks users: old JS chunks, the Server Actions key, migrations, workers). At Scale: rolling updates with readiness probes.
- **Migrations:** expand → migrate → contract (see recipes.md). Long backfills run as a job, not inside the deploy.
- **Feature flags** for risky changes at Production level, so you can switch off without a redeploy.
- **Rollback:** keep the last 3–5 images/deployments; one command or one click to go back. A rollback doesn't undo a migration, which is why migrations must be backward compatible.
- Deploy in working hours when possible, not right before a weekend, and watch errors for 15 minutes after.

---

## 6. Incident checklist

1. **Is it down for everyone?** Uptime monitor, open the site from a phone on mobile data, provider status page (Vercel, Supabase, AWS, Cloudflare…).
2. **What changed?** Last deploy, migration, env var, DNS, certificate, provider incident, traffic spike.
3. **Fastest safe recovery:**
   - Bad deploy → roll back.
   - 502/503 on a VPS → `docker compose ps`, `docker compose logs --tail=200 app`, restart the app; check `df -h` (full disk is common: logs, images) and `free -m`.
   - DB connection errors → connection limit (use the provider's pooler), DB paused (free tier), credentials rotated, DB disk full.
   - Certificate expired → renew (`certbot renew` / restart Caddy and read its logs), check ports 80/443 are open.
   - DNS → check records with `dig`/`nslookup`, remember TTL. Also check whether the **domain expired** (`whois example.com`) or a failed billing card got the project suspended.
   - Wrong data (a bad `UPDATE`/`DELETE`, a buggy job) → stop the writer, then section 4b. Never restore a full backup over production.
4. **Communicate:** a short status note to users if it's long.
5. **After:** cause, fix, and the alert/check that would have caught it earlier. A 5-line note.

---

## 7. Runbook template (keep it in the repo, e.g. `docs/runbook.md`)

```markdown
# Runbook: <app>

## Where things are
- Hosting: … (dashboard link)   DB: … (dashboard link)   DNS: …   Monitoring: …   Error tracking: …
- Server (if any): ssh deploy@… ; app in /srv/app ; compose file + Caddyfile in git

## Accounts (never write passwords or recovery codes here)
| Account | Owning email | 2FA | Second admin | Recovery codes kept in |
|---|---|---|---|---|
| Registrar / DNS | admin@example.com | yes | … | business password manager / printed in the office |
| Code host, hosting, DB, email, payments, stores | … | … | … | … |

## Things that expire
| Item | Expires | Reminder to (30 days before) | Renew at |
|---|---|---|---|
| Domain example.com | YYYY-MM-DD | owner | registrar (auto-renew on) |
| Card on the hosting account | MM/YY | owner | billing page |
| SMS / WhatsApp balance, AI API credit or quota | when the balance runs low | owner | provider dashboard (set a low-balance alert there too) |
| Provider API tokens and OAuth refresh tokens, webhook secrets with an expiry | YYYY-MM-DD | developer | provider dashboard, then the host's env vars |

## DNS records (last reviewed YYYY-MM-DD)
| Record | Points at | Still ours? |
|---|---|---|
| shop.example.com CNAME | … | yes |

## Deploy / roll back
- Deploy: merge to main (CI: .github/workflows/deploy.yml)
- Roll back: … (exact click path or command)

## Restore the database
- Backups: where, how often, how long kept. Last restore test: YYYY-MM-DD (took N min)
- Steps: …

## Rotate a secret
- Where each secret lives, and how to rotate it without downtime

## Common problems
- 502 after deploy: …
- Disk full: …
```

---

## 8. Scale-level tools (only with a trigger and someone to run them)

| Tool family | Examples | When |
|---|---|---|
| Container orchestration | Kubernetes (GKE/EKS/AKS, or managed alternatives), OpenShift, Docker Swarm | Many services, autoscaling needs, a platform team |
| Infrastructure as code | Terraform/OpenTofu, Pulumi, AWS CDK, CloudFormation | Any big-cloud setup beyond a couple of resources; repeatable environments |
| Configuration management | Ansible (simplest), Chef, Puppet, Salt | Several servers to configure the same way |
| GitOps | ArgoCD, Flux | Kubernetes with many services and environments |
| Secrets at scale | HashiCorp Vault, External Secrets Operator, Sealed Secrets, SOPS, cloud secret managers | Many services/environments, rotation policies |
| Service mesh | Istio, Linkerd, Consul, Envoy | Many services needing mTLS, traffic splitting, retries, observability between services |
| Artifact management | GitHub Packages/GHCR, Nexus, Artifactory, Cloudsmith | Private packages and images shared across teams |
| Observability stacks | Prometheus + Grafana + Loki + Tempo, Elastic stack, Datadog, New Relic, Dynatrace, Splunk | Many services; SLOs |

Each one adds something to learn, patch and pay for. Name the trigger ("more than ~10 services", "3 teams deploying independently", "auditors require it") before recommending it.

---

## 9. Self-hosted automation (n8n and similar)

When the owner runs n8n (or Node-RED, Huginn, Activepieces) on their server to automate emails, sheets, Telegram, deploy or server tasks:

| Topic | Do |
|---|---|
| The encryption key | n8n encrypts saved credentials with `N8N_ENCRYPTION_KEY` (or a generated key in `~/.n8n/config`). Back it up **with** the database and set it explicitly in the environment; restoring the database without it means every saved credential must be re-entered |
| Database | SQLite is fine to try; Postgres for anything the business depends on, included in the nightly backup and the restore test |
| Exposure | Behind the reverse proxy with HTTPS and n8n's own owner login; set `WEBHOOK_URL` to the public URL. The editor is never open without login; restrict it by IP or VPN if possible |
| Webhooks | Every production webhook checks something the caller must know (header auth, an HMAC signature, or a secret path plus a header). A webhook that triggers SSH, shell commands, Docker or database writes gives whoever can call it that power: auth on the webhook, and the SSH credential is a dedicated user allowed only the exact commands needed (`sudoers` with fixed commands), never root |
| Credentials | Stored in n8n's credential store, never pasted into Code/HTTP nodes or workflow JSON (exported JSON gets shared). Least privilege per service; rotate if a workflow export leaked |
| Imported templates | Read every node before activating a downloaded template: what it calls, what credentials it uses, and whether it sends data to a third-party service |
| Executions | Turn on pruning (`EXECUTIONS_DATA_PRUNE=true`, `EXECUTIONS_DATA_MAX_AGE=168` hours, or a count limit): saved executions hold customer data and grow the database without end |
| Failures | One error workflow that alerts (Telegram/email) when any workflow fails; plus a heartbeat for important scheduled workflows, because a workflow that silently stops running never produces a failed execution |
| Repeats | Workflows that send messages or create orders must not double on retry: check an ID first (idempotency), and set retries with backoff on HTTP nodes |
| Updates | Pin the image version, update regularly (read the release notes; automation tools get critical security fixes), back up before upgrading |
| License | n8n is "fair-code" under its Sustainable Use License, not a standard open-source license: it allows use for the owner's own internal business or non-commercial use, and enterprise (`.ee.`) features need a paid license. Before selling hosted n8n as a service to others, white-labeling it, or building it into a paid product, the owner reads the current license and n8n's licensing FAQ (or asks n8n). Other tools have their own terms: check them the same way |

The same rules apply to Zapier/Make: the webhook URL is a secret, connected accounts are least-privilege, and personal data in run history follows the retention rules.

---

## 10. Uploaded files: orphans and storage growth

Files pile up in two ways: uploads whose form was never saved (the user picked a photo and left), and files left behind when a product, message, order or account row is deleted. The bill grows every month, and personal files (ID photos, receipts, prescriptions) stay after the record is gone, which privacy law doesn't allow (`privacy-legal`).

1. **Deleting a record deletes its files** in the same server code, after the database delete succeeds. A soft-deleted row keeps its files until the hard delete. Files the business must keep (invoice PDFs of real orders) stay as long as the record must.
2. **A scheduled cleanup for what slips through** (failed deletes, abandoned uploads), weekly or nightly:
   - Orphan = no row points to the file **and** it is older than 24 hours (younger files may belong to a form still being filled).
   - Optional, cleaner: upload to a `tmp/` prefix and move the file to its final path when the form is saved; then everything under `tmp/` older than a day is garbage. On S3/R2 a lifecycle rule on the `tmp/` prefix can do the deleting (check the provider's current docs). On Supabase, adjust the storage folder policy to the new path (`security-engineer`).
   - **Dry run first:** log the count, total size and 10 sample paths, and get the owner's yes before the first real run. Abort if the run would delete more than ~20% of the bucket: that means a wrong join (a renamed column), not garbage. Bucket versioning or the nightly copy (section 3) is the undo.
3. **Storage size on the cost alert** (section 2) and in the monthly cost check.

Supabase: list orphans with a read-only query, then delete through the Storage API. Deleting rows from `storage.objects` with SQL is not the way to remove files (check the current Supabase docs).

```sql
-- Read-only: files in "product-images" older than a day that no product_images row points to
-- storage_path must hold the object name exactly as in storage.objects.name (no bucket prefix, no URL)
select o.name, o.created_at, (o.metadata->>'size')::bigint as bytes
from storage.objects o
where o.bucket_id = 'product-images'
  and o.created_at < now() - interval '1 day'
  and not exists (select 1 from public.product_images p where p.storage_path = o.name)
order by o.created_at
limit 1000;

-- Size per bucket, for the cost check
select bucket_id, count(*) as files, pg_size_pretty(sum((metadata->>'size')::bigint)) as size
from storage.objects group by bucket_id order by sum((metadata->>'size')::bigint) desc;
```

```js
// In the cleanup job (server only, service-role key from the secret store), after the dry run was approved:
for (let i = 0; i < paths.length; i += 100) {
  const { error } = await supabase.storage.from('product-images').remove(paths.slice(i, i + 100));
  if (error) throw error;
}
console.log(`deleted ${paths.length} orphaned files`);
```

Other storage (S3, R2, local disk on a VPS): the same idea; list the keys, compare with the paths in the database, delete in batches, log the counts. Files on a VPS disk also count toward the disk alert.

## 11. Operational tables that grow forever

Some tables get a row per request, webhook, message or job and are never read again after a few days: processed payment webhook events (`payments-engineer`'s `PaymentEvent`), `messages_sent` and sent `outbox` rows (`notifications-engineer`), `idempotency_keys`, rate-limit rows, `job_runs`, the app's own `sessions` table, AI chat logs, events tracked into the database. Nobody prunes them, so on a small plan (Supabase free has a small database limit; check the current plan) they fill the disk in months, backups and restore tests get slow, and nobody can tell whether the orders or the logs ate the space.

1. **A retention period per table, decided when the table is created** and confirmed with the owner (with `privacy-legal` for tables holding personal data), written next to it in the migration or the runbook. The first run on production is a dry-run count (`select count(*) … where <same condition>`) shown to the owner; the delete job is switched on only after the owner says yes:

| Table | Typical retention | Why |
|---|---|---|
| Processed webhook events, idempotency keys | 30–90 days, longer than the provider's retry window | A late retry must still be recognised as a duplicate |
| Rate-limit counters | Hours | Only the current window matters |
| Notification / message logs (`messages_sent`, sent `outbox` rows) | 90 days to 1 year | Support questions ("did the SMS go out?"); they hold phones and emails, so the period is also `privacy-legal`'s |
| Job runs, cron history | 30 days | Debugging recent failures |
| The app's own sessions table | A few days after expiry | Expired rows are useless (Supabase Auth manages its own tables: don't delete from `auth.*` by hand) |
| Audit log, orders, invoices, ledger | **Not pruned here** | Business and legal records (`admin-dashboard`, `erp-engineer`, the accountant; periods in `privacy-legal` rights-retention-consent.md §3) |

2. **Delete in batches, on a schedule, in a quiet hour.** One `DELETE` of a million rows holds locks, bloats the table and can time out. Delete a few thousand rows per run and run it often enough to keep up, at a time outside local 00:00–03:00 (the shared rule) and outside the backup window. Make sure the column you filter on is indexed (`received_at`, `created_at`, `expires_at`).

```sql
-- payments-engineer's PaymentEvent (Prisma, no @@map: the table and columns are quoted, case-sensitive).
-- Adapt the names to your own table. Prune only finished deliveries; keep 'received' and 'error' rows for follow-up.
-- The filter column needs an index. With Prisma add @@index([receivedAt]) to the model (payments-engineer) so migrate
-- doesn't see drift; this SQL line is for tables Prisma doesn't manage:
create index if not exists payment_event_received_at on "PaymentEvent" ("receivedAt");

-- One batch: run every 10 minutes between 03:00 and 04:59 UTC (05:00–06:59 Cairo in winter, 06:00–07:59 in summer time)
delete from "PaymentEvent"
where id in (
  select id from "PaymentEvent"
  where "receivedAt" < now() - interval '90 days'
    and result in ('processed', 'duplicate', 'ignored', 'rejected')
  order by id
  limit 5000
);

-- On Supabase / Postgres with pg_cron (schedules are in UTC unless cron.timezone is set; check the current docs):
select cron.schedule(
  'prune-payment-events',
  '*/10 3-4 * * *',
  $delete from "PaymentEvent" where id in (
      select id from "PaymentEvent" where "receivedAt" < now() - interval '90 days'
        and result in ('processed', 'duplicate', 'ignored', 'rejected') order by id limit 5000)$
);
```

   Without `pg_cron`, the same statement runs from the app's worker or cron (one worker, not every instance). Log the deleted count; alert if a job keeps hitting the batch limit (it isn't keeping up) or stops running (heartbeat).
3. **See which tables are big**, monthly and whenever the database-size alert fires:

```sql
select relname, pg_size_pretty(pg_total_relation_size(relid)) as size
from pg_statio_user_tables
order by pg_total_relation_size(relid) desc
limit 10;
```

   Deleting rows frees space for new rows but usually doesn't shrink the file on disk; `VACUUM FULL` does, but it locks the table: only in a planned window with the owner's yes.

Tested on Postgres 16 with the Prisma-shaped `"PaymentEvent"` table (text cuid ids, quoted `"receivedAt"`): the batch delete removes at most the limit per run, only old rows with a finished `result` (old `received`/`error` rows and recent processed rows stay), and the size query lists the biggest tables. The `cron.schedule` call was not run here (no pg_cron in the test image).

## 12. Redis for job queues (BullMQ)

A queue that loses or repeats jobs is worse than no queue for payroll runs, invoices and messages. Check these whenever BullMQ (or another Redis queue) appears; confirm option names in the current BullMQ docs for the installed version.

- **Redis with `maxmemory-policy noeviction`**, separate from the cache Redis (or at least a separate instance setting; the policy is per instance, not per DB number). Managed and shared Redis often default to an eviction policy that silently deletes job keys under memory pressure. BullMQ prints `IMPORTANT! Eviction policy is allkeys-lru. It should be "noeviction"` on start: treat it as a failure.
- **A `prefix` per environment** (`bull:production`, `bull:staging`) or separate Redis per environment. Staging workers on the same Redis and default prefix take production jobs.
- **A deterministic `jobId`** for anything that must run once: `payroll:{tenantId}:{period}`. A second `add` with the same id while the job still exists is ignored (a double click doesn't run payroll twice). Custom ids can't be plain integers.
- **`attempts` with exponential backoff, and handlers idempotent at the database** (a unique key on what the job produces). A job can still run twice: a worker killed mid-job or an event loop blocked longer than the lock makes it "stalled" and it runs again.
- **Graceful shutdown:** on `SIGTERM`, `await worker.close()` before exit, and give the process manager a stop timeout longer than the longest job (`push-to-deploy.md`).
- **Keep and watch failures:** `removeOnComplete: { age: 7 days }`, `removeOnFail: { age: 30 days }` (not `true`, which deletes the evidence), and an alert on the failed count and on queue depth per queue (section 2).
- **Per-tenant schedules** use `upsertJobScheduler('payslips:{tenantId}', { pattern, tz: tenant.timeZone }, template)` (calling it again updates instead of duplicating) and are removed with `removeJobScheduler` when the tenant leaves. Avoid local 00:00-03:00 (`time-and-timezones.md`).
- **BullMQ 6 with ESM:** install `ioredis` yourself and pass a client instance (`connection: new IORedis(url, { maxRetriesPerRequest: null })`); connection options alone fail to load it.

```js
const connection = new IORedis(process.env.QUEUE_REDIS_URL, { maxRetriesPerRequest: null });
const payroll = new Queue('payroll', { connection, prefix: `bull:${process.env.APP_ENV}` });
await payroll.add('run', { tenantId, period }, {
  jobId: `payroll:${tenantId}:${period}`, attempts: 5, backoff: { type: 'exponential', delay: 10_000 },
  removeOnComplete: { age: 7 * 86400 }, removeOnFail: { age: 30 * 86400 },
});
```

Tested with BullMQ 6.9 and Redis 7: the eviction warning appeared with `allkeys-lru`; two `add` calls with the same `jobId` left one waiting job; a queue with the `staging` prefix saw none of it; a numeric custom id was refused; `upsertJobScheduler` twice kept one scheduler with `tz: 'Africa/Cairo'` (next run 09:00 Cairo = 07:00 UTC) and `removeJobScheduler` removed it. Stalled-job re-runs and `SIGTERM` handling were not run here.
