# devops-engineer

A Claude skill that makes Claude get apps online and keep them running the way a careful DevOps engineer would, sized to the real project and budget.

AI usually stops at "it works on my machine", or jumps to Kubernetes for a 50-user app. This skill makes Claude pick the **simplest setup that keeps the app up, deploys safely and can be restored**, and grow it only when a real trigger appears.

## What it covers

It follows the [roadmap.sh DevOps](https://roadmap.sh/devops) topics, each sized to when it's actually needed:

| Area | Examples |
|---|---|
| **1. Where it runs** | Vercel/Netlify · Railway/Render/Fly · a VPS (Hetzner, DigitalOcean, Contabo) · AWS/Google Cloud/Azure · serverless; the limits that matter (timeouts, websockets, disk) and rough monthly cost |
| **2. Packaging** | Pinned runtime, reproducible builds, Docker done right (multi-stage, non-root, `.dockerignore`), Compose; Kubernetes only with a reason |
| **3. CI/CD** | GitHub Actions / GitLab CI: checks on every PR, deploy from `main`, safe database migrations (expand → migrate → contract), one-step rollback |
| **4. Domain and HTTPS** | DNS records, automatic certificates, Caddy or Nginx, redirects, Cloudflare, email DNS (SPF, DKIM, DMARC) |
| **5. The server** | VPS setup: SSH keys only, firewall, automatic updates, services that restart after a reboot, log rotation |
| **6. Secrets** | Platform/CI secret stores, separate per environment, app fails fast on a missing variable |
| **7. Monitoring** | Uptime check, error tracking, logs, alerts that reach a person; metrics and tracing at scale |
| **8. Backups and recovery** | Automated off-server backups, a **tested** restore, zero-downtime deploys, a runbook |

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
- If needed: how bad downtime is, the code host (GitHub/GitLab), Docker or not, data location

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

Backups, alerts, DNS and server settings can't be seen from the repo, so the script reminds you to check them.

## Test results

6 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Hosting plan on a small budget (Arabic) | 6/6 | 5/6 |
| Docker + Postgres on a VPS | 7/7 | 7/7 |
| CI pipeline with safe migrations | 5/5 | 1/5 |
| Production readiness review | 6/6 | 5/6 |
| 502 after a deploy (Arabic) | 5/5 | 4/5 |
| Pushing back on Kubernetes for a small app | 5/5 | 5/5 |
| **Total** | **34/34** | **27/34** |

Without the skill, the CI answer kept `prisma db push` in the production deploy and a third-party action on `@master`. With the skill, runs took longer and used about 30–60% more tokens. Whether it triggers on its own in a fresh session has not been tested yet.

## Files

```
devops-engineer/
├── SKILL.md                    rules, questions, Ops levels, modes, self-check
├── references/
│   ├── hosting.md              hosting families, rough costs, decision guide, platform limits, databases
│   ├── recipes.md              Dockerfiles, Compose, Caddy/Nginx, GitHub Actions/GitLab CI, VPS setup, DNS
│   └── operations.md           monitoring and alerts, backups and restore drill, safe deploys, incidents, runbook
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
