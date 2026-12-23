# devops-engineer

A Claude skill that makes Claude get apps online and keep them running the way a careful DevOps engineer would, sized to the real project and budget.

AI usually stops at "it works on my machine", or jumps to Kubernetes for a 50-user app. This skill makes Claude pick the **simplest setup that keeps the app up, deploys safely and can be restored**, and grow it only when a real trigger appears.

## What it covers

It follows the [roadmap.sh DevOps](https://roadmap.sh/devops) topics, each sized to when it's actually needed:

| Area | Examples |
|---|---|
| **1. Where it runs** | Vercel/Netlify · Railway/Render/Fly · a VPS (Hetzner, DigitalOcean, Contabo) · AWS/Google Cloud/Azure · serverless; the limits that matter (timeouts, websockets, disk) and rough monthly cost |
| **2. Packaging** | Pinned runtime, reproducible builds, Docker done right (multi-stage, non-root, `.dockerignore`), Compose; Kubernetes only with a reason |
| **3. CI/CD and push-to-deploy** | One `git push` and it's live: GitHub Actions → SSH → a safe deploy script on a VPS, or the platform's own Git deploys (Vercel, Netlify, Cloudflare, Railway, Render, Fly.io, Heroku, DigitalOcean, AWS, Google Cloud, Azure, Firebase, cPanel/Hostinger). Never building in the live folder, `npm ci`, safe migrations per ORM (Prisma, Drizzle, TypeORM, Sequelize, Django, Laravel, Alembic), one-step rollback. **No effect on the live site while deploying:** build in GitHub Actions instead of on the server, blue/green behind nginx (the new version is health-checked before it gets a single request), PM2 cluster reload, the same for Docker images; backward-compatible migrations, one background worker so jobs don't run twice, old Next.js chunks kept and a stable Server Actions key ; Dependabot, `npm audit`, secret and image scanning sized to the level |
| **4. Domain and HTTPS** | DNS records, automatic certificates, Caddy or Nginx, redirects, Cloudflare, email DNS (SPF, DKIM, DMARC) |
| **5. The server** | VPS setup: SSH keys only, firewall, automatic updates, a `deploy` user instead of root, PM2 / systemd / Docker per stack (Node, Next.js, Python, PHP/Laravel, Go, Java, static), log rotation. **Time and time zones:** server and database in UTC, the business zone as `Africa/Cairo` (Egypt has DST again), "today" and daily reports in the right zone, cron vs systemd timers vs app schedulers, DST-safe schedules, sortable UTC log and backup names |
| **6. Secrets** | Platform/CI secret stores, separate per environment, app fails fast on a missing variable; `.env` only on the server during deploys; what to rotate, in which order, if a secret is pasted into a chat |
| **7. Monitoring, logs and traffic** | Uptime check, error tracking, logs, alerts that reach a person (on a change of state, not every check); nginx access logs with timings, the real visitor IP behind Cloudflare, log rotation so the disk doesn't fill, who is hitting the server (top IPs, paths, 5xx, bots, scanners) and rate limits; metrics and tracing at scale |
| **8. Backups and recovery** | Automated MySQL / Postgres / MongoDB backups to Google Drive, S3, Backblaze or R2: encrypted, old copies deleted on both sides, an alert when a backup fails, a **tested** restore. Google Sheets/Excel copies are explained as exports for people, not backups. Zero-downtime deploys, a runbook |
| **AWS (EC2, S3 and friends)** | When the app already runs on AWS or has credits: day-one account setup (root MFA and no root keys, people with their own MFA logins, a budget alert, a CloudTrail trail), Lightsail vs EC2 vs Elastic Beanstalk vs ECS (App Runner is closed to new customers), EC2 launched right (gp3 encrypted, security groups that reference each other, Session Manager instead of an open port 22, IMDSv2, an instance role instead of access keys, no secrets in user data, termination protection), VPC and NAT cost, EBS resizing on XFS or ext4, snapshots with retention and a restore drill, public IPv4 charges, ALB + Auto Scaling with real health checks and instance refresh, CloudWatch alarms that reach someone (recover/reboot, memory and disk, log retention), cost levers, and S3 versioning lifecycles, storage classes and their minimums, Object Lock for backups, CloudFront with OAC, bucket creation outside us-east-1 and CORS; access rules stay with security-engineer |
| **Existing Java / enterprise stacks** | When a project already runs them, it reviews and fixes them in place instead of pushing back: Jenkins (no builds on the controller, plugins updated, credentials with `withCredentials`, timeouts, webhooks, deploy only when tests passed, an approval or automatic rollback before production), Maven/Gradle in CI, Java Dockerfiles (`openjdk` is deprecated, JRE, non-root, exec-form entrypoint, JVM memory), Kubernetes and Helm (SHA image tags, requests/limits, probes, `securityContext`, Secrets that are only base64, ConfigMap restarts, Ingress TLS, rollouts and disruption budgets, RBAC, `kubectl` vs GitOps), registries (build once, promote the same image, cleanup), Prometheus/Alertmanager/Grafana (symptom alerts with runbooks, cardinality, private ports, retention), ELK/EFK/Loki (auth, retention, no personal data, correlation id, UTC), Terraform state and Ansible |

## Ready files

For a VPS the skill copies ready, commented files and fills in the app name, port, folder and domain from your project (it asks when it can't find a value):

| File | What it does |
|---|---|
| GitHub Actions deploy workflow | Push to `main` → checks → build in GitHub (or a Docker image to GHCR) → SSH to the server (key in GitHub Secrets, server key pinned) → switch; two pushes never overlap |
| `deploy.sh` | Puts each version in its own folder while the old one keeps serving, runs migrations, starts it next to the live one, checks `/health`, then moves nginx to it (blue/green); a broken version never gets traffic; `deploy.sh rollback` goes back one version the same way |
| `deploy-docker.sh` + compose file | The same blue/green switch for Docker images: pull the commit's tag, migrate, start, check, switch nginx, stop the old one, delete this app's old images |
| Server setup script | Creates a `deploy` user, the folders, and (if you push straight to the server) a safe git hook; prints the commands so one `git push` updates GitHub and the server |
| PM2 config, systemd unit, nginx site | Blue/green slots (or cluster reload), start command run directly, absolute logs with UTC timestamps, a separate worker for jobs, the nginx upstream that deploy.sh switches, HTTPS redirects, websockets, upload size, old Next.js chunks |
| Backup and restore scripts | MySQL/MariaDB, Postgres or MongoDB; encryption, retention, rclone upload, failure ping, restore into a test database |

The deploy and backup scripts were run for real in throwaway Docker containers (release switch, automatic rollback, PM2 reload, MySQL 8.4 and Postgres 16 dump → restore → row counts). Under a constant request loop through nginx, blue/green (PM2 and Docker) dropped **0** requests during a normal deploy, a deploy whose health check failed, a release that crashed on start and a rollback; a plain restart dropped requests every time.

## Ops levels

| Ops level | For | Setup |
|---|---|---|
| **Starter** | MVP, side project, downtime of hours is OK | Managed platform or one VPS, managed DB, daily backups, uptime + error tracking |
| **Production** | Real customers or money | + staging, previews, migrations in CI, tested restore, alerts to a phone, zero-downtime deploys |
| **Scale** | Many services/teams, strict uptime | Managed containers or Kubernetes with someone to run it, IaC, metrics and tracing, GitOps |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "Where should I host this?", "VPS or Vercel?" | Compares 2–3 options with cost, effort and limits, recommends one |
| **Set up** | "Deploy it", "write the Dockerfile and CI", "connect my domain", "set up my VPS" | Writes the files and lists the exact steps only you can do |
| **Review** | "Is it ready for production?", "راجع السيرفر" | Read-only report, then asks what to fix first |
| **Incident** | "The site is down", "502 after deploy" | Restores service first, then finds the cause |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **Where to run it:** managed platform · VPS · big cloud · recommend for me
- **Budget:** free · up to ~$20 · $20–200 · more
- **Who runs it:** nobody, fully managed · me, some Linux · someone on the team
- **Environments:** production only · + staging · + a preview per pull request
- If needed: how bad downtime is, how deploys should happen (push to GitHub / push to the server / the platform), PM2 or systemd or Docker, where the database lives, the domain and DNS, where secrets are kept, where backups go and how often, who else deploys, the code host, data location, Docker or not (or both), the business time zone and whether users span countries

## Safety

- Nothing runs on production without your OK: deploys, migrations, DNS changes, deletes.
- It never asks for your passwords, card details or private keys. It tells you where to paste them.
- It never "fixes" a deploy by weakening security (opening the database port, `chmod 777`, running as root).
- Prices change, so it gives rough costs and tells you to check the provider's page.

## The checking script

[`scripts/deploy-check.mjs`](scripts/deploy-check.mjs) is read-only and needs only Node (no packages). It never prints secret values.

```powershell
node "$HOME\.claude\skills\devops-engineer\scripts\deploy-check.mjs" .
```

It finds:
- `.env` files committed to git, and secrets or server-only provider keys with a public prefix (`NEXT_PUBLIC_…SECRET`, `NEXT_PUBLIC_OPENAI_API_KEY`, `VITE_…_TOKEN`; keys that are public by design, such as Supabase anon/publishable, Mapbox or Mixpanel project tokens, are skipped)
- secrets baked into Docker images or written in compose files
- database ports open to the internet (short, bare-port and long Compose port syntax)
- destructive migrations in CI (`migrate reset`, `db push --force`)
- dangerous `pull_request_target` workflows, echoed secrets, actions pinned to a branch
- containers running as root, missing `.dockerignore`
- unpinned images and Node versions, no lockfile
- missing restart policy, log limits, health route, env documentation and error tracking
- deploy scripts and git hooks that build in the live folder, use `npm install` or `prisma db push`, hide a failed restart, or SSH with host key checking off
- a PM2 port that doesn't match the nginx `proxy_pass` port (the classic 502), PM2 running `npm` instead of the app, relative log paths
- backup scripts that keep copies only on the server, never delete old remote copies, upload without encryption, or never alert on failure
- time-zone traps: 12-hour `%I`/`%p` timestamps in backup names and scripts, `TZ` set to a local zone for the whole app, `toLocaleString()` without a `timeZone` in server code

Backups, alerts, DNS and server settings can't be seen from the repo, so the script reminds you to check them.

## Test results

13 test cases, each answered once with the skill and once without, graded blind. The first 6 were run when the skill was created, the next 3 were added with push-to-deploy and backups, the next 2 with zero-downtime deploys and time zones, one with logs and traffic, and the last one with reviewing n8n workflows:

| Case | With skill | Without |
|---|---|---|
| Hosting plan on a small budget (Arabic) | 6/6 | 5/6 |
| Docker + Postgres on a VPS | 7/7 | 7/7 |
| CI pipeline with safe migrations | 5/5 | 1/5 |
| Production readiness review | 6/6 | 5/6 |
| 502 after a deploy (Arabic) | 5/5 | 4/5 |
| Pushing back on Kubernetes for a small app | 5/5 | 5/5 |
| One `git push` to GitHub updates the VPS (Arabic) | 6/6 | 3/6 |
| Checking a database backup to Google Drive, plus a Google Sheet (Arabic) | 6/6 | 6/6 |
| FastAPI + Postgres: pick a host and set up push-to-deploy | 6/6 | 5/6 |
| The site slows down or drops during each deploy (Arabic) | 7/7 | 7/7 |
| Yesterday's orders in today's report, email at the wrong hour (Arabic) | 5/5 | 5/5 |
| Disk full, slow site and a jump in the SMS bill: who is hitting the server (Arabic) | 6/6 | 5/6 |
| A downloaded n8n support-bot template: ready to run? (Arabic) | 6/6 | 4/6 |
| **Total** | **76/76** | **62/76** |

Without the skill, the CI answer kept `prisma db push` in the production deploy and a third-party action on `@master`. In the push-to-deploy case it also kept `prisma db push`, deployed as root, and gave no trade-off between GitHub Actions and a second push URL; in the hosting case it stated exact prices as facts. In the last 5 cases the blind grader preferred the skill's answer every time, but the last 2 didn't separate on the checklist: without the skill the model also moved the build to CI, used blue/green and fixed the day boundaries in Cairo time. With the skill, the time-zone fix used a systemd timer that follows daylight saving and sortable UTC backup names, and the zero-downtime answer moved the email worker into its own process. The skill's templates were also tested with requests running during the deploy: blue/green (PM2 or Docker) dropped 0 requests in a normal deploy, a failed health check, a crash on start and a rollback, while the old restart mode dropped most requests during the gap. One run found a bug in the `deploy.sh` template (an empty `MIGRATE_CMD=` didn't turn migrations off); it was fixed and the full deploy test (push, shared files, failed build, health-check rollback, manual rollback, pruning, concurrent deploys) passes again. In a trigger test with neutral prompts it was picked for "git push should update my VPS by itself" and "set up a daily database backup to Google Drive". With the skill, runs take longer and use more tokens. In the disk-full case both answers saw that the busiest IPs were Cloudflare's and found the OTP SMS attack; without the skill there was no lasting log rotation or disk alert, it listed `docker image prune -a` (deletes the rollback images) and didn't ask before blocking or deleting. In a trigger test, "who is hitting my server, strange traffic and bots in the logs" picked devops-engineer and "daily visitors and where they come from" went to analytics-engineer. In the n8n template case both answers removed the node that sent customer chats to the template author's server and the free-form SQL; without the skill the chat session id still came from the caller, and the hard-coded key was moved but never rotated. "Found an n8n template for a WhatsApp AI bot, can I import and run it?" picked devops-engineer in a trigger test.

## Files

```
devops-engineer/
├── SKILL.md                    rules, questions, Ops levels, modes, self-check
├── references/
│   ├── hosting.md              hosting families, rough costs, decision guide, platform limits, databases
│   ├── recipes.md              Dockerfiles, Compose, Caddy/Nginx, maintenance page, GitHub Actions/GitLab CI, VPS setup, DNS
│   ├── push-to-deploy.md       git push → live for every platform and stack, deploy script, zero-downtime switch modes, migrations per ORM, generated-SQL review (renames, required fields, enums), reference data and the first owner, managed DBs, secrets during deploys
│   ├── time-and-timezones.md   UTC servers, DB time types, business-zone day boundaries, cron/timers/schedulers and DST, log/backup timestamps, Docker
│   ├── n8n-workflows.md        reviewing n8n/Make/Zapier workflows and templates before running them: data sent elsewhere, open webhooks, caller-controlled IDs, shell/SQL from input, AI with write tools, retired APIs, duplicates
│   ├── logs-and-traffic.md     disk full, nginx log format with timings, real client IP behind Cloudflare, reading traffic, bots and rate limits, alerts on change, log privacy
│   ├── operations.md           monitoring and alerts, log/error floods, backups (incl. Supabase Storage), restore drill, undoing a bad write, Sheets/Excel exports, safe deploys, incidents, runbook, orphaned uploads, pruning operational tables
│   ├── aws.md                  running on AWS: account day one, picking the service, EC2 launch settings, VPC/NAT, EBS and snapshots, public IPv4, ALB + Auto Scaling, CloudWatch, cost, S3 lifecycle/classes/Object Lock/CloudFront, read-only review commands
│   ├── existing-stacks.md      reviewing a stack the team already runs: Jenkins, Maven/Gradle, Java containers, Kubernetes/Helm, registries, Prometheus/Alertmanager/Grafana, ELK/EFK/Loki, Terraform, Ansible
│   └── owner-accounts.md       the owner's checklists: domain renewal and registrar lock, accounts owned by the business with 2FA and recovery codes, spend limits, things that expire
├── templates/
│   ├── github-actions-deploy-vps.yml   push to main → checks → build in CI → SSH switch (or build on server, or Docker/GHCR)
│   ├── deploy.sh                       atomic releases, migrate, blue/green / reload / restart, health check before traffic, rollback/list
│   ├── deploy-docker.sh                blue/green Docker deploys behind nginx, migrations, image pruning, rollback
│   ├── compose.deploy.yml              the app service deploy-docker.sh runs per slot
│   ├── setup-push-to-deploy.sh         deploy user, folders, bare repo + hook, one-push-two-remotes commands
│   ├── ecosystem.config.js             PM2
│   ├── app.service                     systemd
│   ├── nginx-site.conf                 nginx + Certbot
│   ├── backup-db.sh                    MySQL/Postgres/MongoDB backups: encrypt, retention, rclone, alert
│   └── restore-db.sh                   restore into a test database and check it
└── scripts/
    └── deploy-check.mjs        read-only production-readiness checker
```

## Install

Run these from the folder that *contains* the `devops-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\devops-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
