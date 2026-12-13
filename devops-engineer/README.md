# devops-engineer

A Claude skill that makes Claude get apps online and keep them running the way a careful DevOps engineer would, sized to the real project and budget.

AI usually stops at "it works on my machine", or jumps to Kubernetes for a 50-user app. This skill makes Claude pick the **simplest setup that keeps the app up, deploys safely and can be restored**, and grow it only when a real trigger appears.

## What it covers

It follows the [roadmap.sh DevOps](https://roadmap.sh/devops) topics, each sized to when it's actually needed:

| Area | Examples |
|---|---|
| **1. Where it runs** | Vercel/Netlify · Railway/Render/Fly · a VPS (Hetzner, DigitalOcean, Contabo) · AWS/Google Cloud/Azure · serverless; the limits that matter (timeouts, websockets, disk) and rough monthly cost |
| **2. Packaging** | Pinned runtime, reproducible builds, Docker done right (multi-stage, non-root, `.dockerignore`), Compose; Kubernetes only with a reason |
| **3. CI/CD and push-to-deploy** | One `git push` and it's live: GitHub Actions → SSH → a safe deploy script on a VPS, or the platform's own Git deploys (Vercel, Netlify, Cloudflare, Railway, Render, Fly.io, Heroku, DigitalOcean, AWS, Google Cloud, Azure, Firebase, cPanel/Hostinger). Never building in the live folder, `npm ci`, safe migrations per ORM (Prisma, Drizzle, TypeORM, Sequelize, Django, Laravel, Alembic), health check, one-step rollback |
| **4. Domain and HTTPS** | DNS records, automatic certificates, Caddy or Nginx, redirects, Cloudflare, email DNS (SPF, DKIM, DMARC) |
| **5. The server** | VPS setup: SSH keys only, firewall, automatic updates, a `deploy` user instead of root, PM2 / systemd / Docker per stack (Node, Next.js, Python, PHP/Laravel, Go, Java, static), log rotation |
| **6. Secrets** | Platform/CI secret stores, separate per environment, app fails fast on a missing variable |
| **7. Monitoring** | Uptime check, error tracking, logs, alerts that reach a person; metrics and tracing at scale |
| **8. Backups and recovery** | Automated MySQL / Postgres / MongoDB backups to Google Drive, S3, Backblaze or R2: encrypted, old copies deleted on both sides, an alert when a backup fails, a **tested** restore. Google Sheets/Excel copies are explained as exports for people, not backups. Zero-downtime deploys, a runbook |

## Ready files

For a VPS the skill copies ready, commented files and fills in the app name, port, folder and domain from your project (it asks when it can't find a value):

| File | What it does |
|---|---|
| GitHub Actions deploy workflow | Push to `main` → checks → SSH to the server (key in GitHub Secrets, server key pinned) → deploy; two pushes never overlap |
| `deploy.sh` | Builds each version in its own folder while the old one keeps serving, runs migrations, switches, checks `/health`, rolls back by itself if the check fails; `deploy.sh rollback` goes back one version |
| Server setup script | Creates a `deploy` user, the folders, and (if you push straight to the server) a safe git hook; prints the commands so one `git push` updates GitHub and the server |
| PM2 config, systemd unit, nginx site | Start command run directly, absolute logs, the same port in the app and nginx, HTTPS redirects, websockets, upload size |
| Backup and restore scripts | MySQL/MariaDB, Postgres or MongoDB; encryption, retention, rclone upload, failure ping, restore into a test database |

The deploy and backup scripts were run for real in throwaway Docker containers (release switch, automatic rollback, PM2 reload, MySQL 8.4 and Postgres 16 dump → restore → row counts).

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
- If needed: how bad downtime is, how deploys should happen (push to GitHub / push to the server / the platform), PM2 or systemd or Docker, where the database lives, the domain and DNS, where secrets are kept, where backups go and how often, who else deploys, the code host, data location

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
- `.env` files committed to git, and secrets with a public prefix (`NEXT_PUBLIC_…SECRET`)
- secrets baked into Docker images or written in compose files
- database ports open to the internet
- destructive migrations in CI (`migrate reset`, `db push --force`)
- dangerous `pull_request_target` workflows, echoed secrets, actions pinned to a branch
- containers running as root, missing `.dockerignore`
- unpinned images and Node versions, no lockfile
- missing restart policy, log limits, health route, env documentation and error tracking
- deploy scripts and git hooks that build in the live folder, use `npm install` or `prisma db push`, hide a failed restart, or SSH with host key checking off
- a PM2 port that doesn't match the nginx `proxy_pass` port (the classic 502), PM2 running `npm` instead of the app, relative log paths
- backup scripts that keep copies only on the server, never delete old remote copies, upload without encryption, or never alert on failure

Backups, alerts, DNS and server settings can't be seen from the repo, so the script reminds you to check them.

## Test results

9 test cases, each answered once with the skill and once without, graded blind. The first 6 were run when the skill was created; the last 3 were added with push-to-deploy and backups:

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
| **Total** | **52/52** | **41/52** |

Without the skill, the CI answer kept `prisma db push` in the production deploy and a third-party action on `@master`. In the push-to-deploy case it also kept `prisma db push`, deployed as root, and gave no trade-off between GitHub Actions and a second push URL; in the hosting case it stated exact prices as facts. In the 3 new cases the blind grader preferred the skill's answer every time. One run found a bug in the `deploy.sh` template (an empty `MIGRATE_CMD=` didn't turn migrations off); it was fixed and the full deploy test (push, shared files, failed build, health-check rollback, manual rollback, pruning, concurrent deploys) passes again. In a trigger test with neutral prompts it was picked for "git push should update my VPS by itself" and "set up a daily database backup to Google Drive". With the skill, runs take longer and use more tokens.

## Files

```
devops-engineer/
├── SKILL.md                    rules, questions, Ops levels, modes, self-check
├── references/
│   ├── hosting.md              hosting families, rough costs, decision guide, platform limits, databases
│   ├── recipes.md              Dockerfiles, Compose, Caddy/Nginx, GitHub Actions/GitLab CI, VPS setup, DNS
│   ├── push-to-deploy.md       git push → live for every platform and stack, deploy script, migrations per ORM, managed DBs
│   └── operations.md           monitoring and alerts, backups, restore drill, Sheets/Excel exports, safe deploys, incidents, runbook
├── templates/
│   ├── github-actions-deploy-vps.yml   push to main → checks → SSH deploy (optional build in CI)
│   ├── deploy.sh                       atomic releases, migrate, health check, auto-rollback, rollback/list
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
