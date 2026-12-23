# Where to run it: hosting options compared

Read this in Plan mode, or before choosing or changing where an app runs.

**Prices and free tiers change often.** The numbers below are rough orders of magnitude to compare options, not quotes. Always tell the user to check the provider's current pricing page before deciding.

---

## 1. The four families

| Family | Examples | You manage | Good for | Watch out |
|---|---|---|---|---|
| **Frontend / serverless platform** | Vercel, Netlify, Cloudflare Pages/Workers | Code only | Next.js, static sites, APIs made of short functions | Function time limits, no long-lived connections (websockets) on most plans, bandwidth/function overage costs, Vercel's free Hobby plan is for non-commercial use |
| **App platform (PaaS)** | Railway, Render, Fly.io, Heroku, DigitalOcean App Platform, Google Cloud Run | Code + a little config | Long-running servers (Express, NestJS), workers, cron, websockets, Docker images | Free tiers sleep or are limited; usage-based bills can grow; region choice is limited |
| **VPS** | Hetzner, DigitalOcean Droplets, Contabo, Linode/Akamai, Vultr, AWS Lightsail | Everything on the server: OS updates, firewall, SSH, Docker, proxy, backups, monitoring | Cheapest steady cost, full control, several services on one machine | You are the ops team; one machine = one point of failure; your time costs money |
| **Big cloud** | AWS, Google Cloud, Azure, Alibaba Cloud | As much or as little as you choose (managed containers, functions, managed DBs) | Scale level, compliance, many services, credits for startups | Complexity and surprise costs (NAT gateway, load balancers, egress, logs ingestion); needs IaC to stay sane |

---

## 2. Rough monthly cost for a small production app (verify current prices)

| Setup | Rough monthly cost | Effort |
|---|---|---|
| Vercel (Hobby/Pro) + Supabase or Neon (free/Pro) | $0 for testing; ~$20–50 for a real commercial app | Lowest |
| Railway or Render: web + worker + managed Postgres | ~$5–30 | Low |
| One VPS (2 vCPU / 4 GB) with Docker Compose + Caddy + managed DB | ~$5–15 VPS + DB tier | Medium (you run the server) |
| One VPS running the DB too | ~$5–15 | Medium-high (you also own DB backups and updates) |
| AWS: ECS Fargate + RDS + ALB + NAT | Often $80–200+ before traffic | High; justify it |
| AWS Lightsail / small EC2 + RDS | ~$15–60 | Medium |

Big-cloud traps to mention: NAT gateway hourly + per-GB charges, idle load balancers, egress, CloudWatch/log ingestion, unattached volumes and snapshots, forgotten test resources. Set a **budget alert** on day one. On AWS, the day-one account setup, choosing between Lightsail, EC2, Elastic Beanstalk and ECS, and how to run EC2, EBS, ALB/Auto Scaling, CloudWatch and S3 are in aws.md (App Runner is closed to new customers; every public IPv4 address is billed per hour).

**Every usage-billed platform, not only big clouds** (Vercel, Netlify, Supabase, Firebase, Cloudflare, Railway, Render): a bot hitting an open function, the image optimizer or a public bucket can run up the bill overnight. On day one the owner turns on the platform's spending limit where it exists (Vercel Spend Management with pause, the Supabase spend cap) and a budget alert where it doesn't (Firebase/Google Cloud budgets alert but don't stop spending), and knows where the attack/bot mode switch is. The checklist is in owner-accounts.md section 3; check each provider's current settings and pricing.

---

## 3. Choosing (decision guide)

1. **Is it mostly a Next.js / frontend app with a managed DB (Supabase/Neon/Firebase)?** → Vercel or Netlify. Add a small PaaS service later only for long jobs or websockets.
2. **Is there a separate long-running backend (Express, NestJS, Go, FastAPI), workers, websockets or cron?** → Railway / Render / Fly for low effort, or a VPS with Docker Compose if the budget is tight and someone knows basic Linux.
3. **Strict budget, several small services, owner comfortable with Linux?** → one VPS (Hetzner/DigitalOcean) + Docker Compose + Caddy + managed or carefully backed-up DB.
4. **Compliance, many services, a team, startup credits, or a hard uptime target?** → big cloud with managed services (ECS Fargate / Cloud Run / App Service, RDS / Cloud SQL), IaC from day one. Already on AWS with one server? Keep it and fix it with aws.md rather than moving.
5. **Data residency** (a country or region by law or contract) → pick a provider with a region there first; that often decides everything else.

Avoid moving from a managed platform to Kubernetes "to be ready for scale". The usual path is: platform → platform with more instances / bigger DB → managed containers on a big cloud. Kubernetes only with a platform team.

---

## 4. Platform limits that change the design

| Need | Vercel/Netlify functions | PaaS (Railway/Render/Fly/Cloud Run) | VPS |
|---|---|---|---|
| Request longer than ~60 s / long jobs | ❌ use a queue + worker elsewhere | ✅ worker service | ✅ |
| Websockets / server-sent events for long | ❌ (use a realtime service: Supabase Realtime, Pusher, Ably) | ✅ (check plan) | ✅ |
| Cron | ✅ (platform cron, limited) | ✅ | ✅ (cron/systemd timers) |
| Writing files to local disk | ❌ (read-only / ephemeral) | ⚠️ ephemeral unless a volume | ✅ but back it up; prefer object storage |
| Large uploads through the server | ❌ body size limits; upload straight to storage with signed URLs | ⚠️ | ✅ set proxy limits |
| Background workers | ❌ | ✅ | ✅ |

---

## 5. Databases and storage

| Need | Managed choices | Self-hosted (only with backups + updates owned) |
|---|---|---|
| Postgres | Supabase, Neon, AWS RDS/Aurora, Google Cloud SQL, Azure Database, DigitalOcean Managed DB, Railway/Render Postgres | Postgres container with a volume + scheduled `pg_dump` to object storage |
| MySQL | PlanetScale, RDS, Cloud SQL, DigitalOcean | MySQL container + `mysqldump` |
| MongoDB | MongoDB Atlas | mongod container + `mongodump` (replica set for production) |
| Redis | Upstash, Redis Cloud, ElastiCache, Railway | Redis container (not exposed publicly) |
| Files | S3, Cloudflare R2 (no egress fees), Supabase Storage, Google Cloud Storage, Backblaze B2 | Disk (single server only, and backed up) |

Keep the app and the database in the **same region** (latency on every query). Serverless platforms don't pick it for you: Vercel functions run in a US region unless you set one (check the current docs), so a Supabase project in Frankfurt adds roughly 90 ms to every query, and a page with 8 sequential queries waits over 700 ms before doing any work. Set the function region to the database's region (Vercel: project settings → Functions, or `"regions"` in `vercel.json`; Netlify and others have their own setting), then time a trivial query (`select 1`) from a deployed function to confirm. Free database tiers may pause when idle; don't use them for production.

---

## 6. Separate frontend and backend

If `system-designer` decided on a separate backend (Express/Fastify/NestJS/other):

- Common pairing: frontend on Vercel/Netlify, backend on Railway/Render/Fly/VPS, DB managed, same region.
- Use subdomains of one domain (`app.example.com`, `api.example.com`) so cookies can be shared with `Domain=.example.com` if needed, and CORS lists the exact frontend origin.
- Each part has its own pipeline and health check; deploy the backend first when an API change is backward compatible, and keep old endpoints working until the frontend (and mobile apps) are updated.
