# Operations: monitoring, logs, alerts, backups, recovery, runbook

Read this before setting up monitoring, backups or zero-downtime deploys, and in Review and Incident modes.

---

## 1. Monitoring by Ops level

| What | Starter | Production | Scale |
|---|---|---|---|
| Uptime check on `/health` from outside | ✅ UptimeRobot, Better Stack, platform check | ✅ every 1 min, 2 regions | ✅ + synthetic user journeys |
| Error tracking (frontend + backend) | ✅ Sentry (or similar) with release version | ✅ + alert on new/regressed issues | ✅ |
| Logs | Platform logs | Structured JSON in one searchable place, 7–30 days (Better Stack, Axiom, Grafana Loki, CloudWatch, Papertrail, Elastic) | Central logging per service, retention by policy |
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
| Cost | Monthly forecast above budget |

Send to a channel someone watches (phone push, Telegram, Slack, email for low priority). Every alert says what's wrong and links to the runbook step. Remove alerts nobody acts on.

Logs: JSON lines with `time`, `level`, `msg`, `requestId`, `userId` (an ID, not an email), `route`, `durationMs`. No passwords, tokens, card data or full request bodies.

---

## 3. Backups

| Data | How | Retention |
|---|---|---|
| Managed Postgres/MySQL (Supabase, Neon, RDS, Cloud SQL…) | Turn on the provider's automatic backups; PITR for Production level when money/orders are involved. Also a periodic logical export (`pg_dump`) to separate storage if the plan's backups are short or you want provider independence | 7 daily + 4 weekly at least |
| Self-hosted Postgres | Nightly `pg_dump -Fc` to object storage (different provider/region from the server), encrypted | 7 daily + 4 weekly + 3 monthly |
| MongoDB | Atlas backups, or `mongodump --archive --gzip` | same |
| Uploaded files | Bucket versioning or replication; or a nightly `rclone sync` to another bucket | Versions kept 30 days |
| Server config | In git (compose, Caddyfile, scripts); secrets in the secret store, not the backup | — |

Self-hosted example (cron or a systemd timer on the server):

```bash
#!/usr/bin/env bash
set -euo pipefail
STAMP=$(date -u +%Y%m%d-%H%M)
docker compose exec -T db pg_dump -U app -Fc app > /tmp/app-$STAMP.dump
rclone copy /tmp/app-$STAMP.dump remote:backups/app/      # remote = object storage configured on the server
rm /tmp/app-$STAMP.dump
curl -fsS -m 10 "$HEALTHCHECK_PING_URL" > /dev/null       # heartbeat: alert if this stops arriving
```

Use a heartbeat monitor (Healthchecks.io, Better Stack heartbeat, Cronitor) so a silent backup failure becomes an alert.

## 4. Restore drill (do it, then write the date in the Ops profile)

1. Create a scratch database (new Supabase/Neon branch, a local container, or a temporary RDS restore).
2. Restore the latest backup: `pg_restore --no-owner -d "$SCRATCH_URL" app-YYYYMMDD.dump` (or the provider's "restore to new instance").
3. Check: row counts of the main tables, the newest order/user timestamp, that the app can start against it (staging).
4. Time it. That's your real recovery time; tell the user.
5. Delete the scratch database.

---

## 5. Safe deploys

- **Zero downtime:** managed platforms do it by default. With Compose on one server: start the new container, wait for its health check, then switch the proxy (or run two replicas behind Caddy/Nginx). At Scale: rolling updates with readiness probes.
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
   - DNS → check records with `dig`/`nslookup`, remember TTL.
4. **Communicate:** a short status note to users if it's long.
5. **After:** cause, fix, and the alert/check that would have caught it earlier. A 5-line note.

---

## 7. Runbook template (keep it in the repo, e.g. `docs/runbook.md`)

```markdown
# Runbook: <app>

## Where things are
- Hosting: … (dashboard link)   DB: … (dashboard link)   DNS: …   Monitoring: …   Error tracking: …
- Server (if any): ssh deploy@… ; app in /srv/app ; compose file + Caddyfile in git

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
