# Recipes: Docker, CI/CD, proxy, VPS setup, DNS

Read the section you need before writing config. Adapt everything to the project's real scripts, versions, package manager and ports; check the current docs of each tool for version-specific changes.

---

## 1. Dockerfile for Next.js (standalone output)

Requires `output: 'standalone'` in `next.config.*`.

```dockerfile
# syntax=docker/dockerfile:1
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Public build-time variables only (NEXT_PUBLIC_*). Never pass secrets as build args.
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
```

## 2. Dockerfile for a Node API (Express / Fastify / NestJS)

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=4000
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/dist ./dist
COPY --from=build --chown=app:app /app/package.json ./
USER app
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "dist/main.js"]
```

`.dockerignore` (always):

```
.git
node_modules
.next
dist
.env
.env.*
!.env.example
*.log
coverage
```

With pnpm: `corepack enable` and `pnpm install --frozen-lockfile`. With yarn: `yarn install --immutable`.

---

## 3. Docker Compose on one VPS (app + Caddy, DB managed elsewhere)

```yaml
# compose.yaml
services:
  app:
    image: ghcr.io/OWNER/REPO:${APP_TAG:-latest}   # built by CI; pin a tag for rollbacks
    env_file: .env.production                      # on the server only, chmod 600, not in git
    restart: unless-stopped
    expose: ["3000"]                               # only on the Docker network, not the internet
    logging:
      driver: json-file
      options: { max-size: "10m", max-file: "5" }

  caddy:
    image: caddy:2
    restart: unless-stopped
    ports: ["80:80", "443:443", "443:443/udp"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on: [app]

volumes:
  caddy_data:
  caddy_config:
```

If Postgres runs on the same server, add it **without `ports:`** (reachable only from `app`), with a named volume, a healthcheck, and the backup job from operations.md. **Docker-published ports bypass `ufw`**: never publish database or Redis ports, or bind them to `127.0.0.1:5432:5432` for local admin over an SSH tunnel.

## 4. Caddy (automatic HTTPS)

```
# Caddyfile
example.com {
  encode zstd gzip
  reverse_proxy app:3000
  request_body {
    max_size 10MB          # match the app's upload limit
  }
  header {
    Strict-Transport-Security "max-age=31536000; includeSubDomains"
    X-Content-Type-Options "nosniff"
    Referrer-Policy "strict-origin-when-cross-origin"
  }
}

www.example.com {
  redir https://example.com{uri} permanent
}
```

Caddy gets and renews certificates by itself once DNS points to the server and ports 80/443 are open.

## 5. Nginx alternative (with Certbot)

```nginx
server {
  listen 80;
  server_name example.com www.example.com;
  return 301 https://example.com$request_uri;
}

server {
  listen 443 ssl http2;     # works on every nginx (Ubuntu 24.04 ships 1.24); on nginx >= 1.25.1 write
                            # "listen 443 ssl;" + "http2 on;" instead (the old form prints a deprecation warning)
  server_name example.com;
  ssl_certificate     /etc/letsencrypt/live/example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;

  client_max_body_size 10m;
  gzip on;
  gzip_types text/css application/javascript application/json image/svg+xml;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;      # websockets
    proxy_set_header Connection "upgrade";
  }
}
```

`sudo certbot --nginx -d example.com -d www.example.com` then check `systemctl list-timers | grep certbot` (renewal timer).

## 5b. Maintenance page (app down or planned work)

Without this, a crashed app or a deploy gap shows the proxy's bare "502 Bad Gateway" in English. Instead the proxy serves one static page, in Arabic and English, with status **503** and `Retry-After` (tells Google and other clients "temporary, come back later", so pages aren't dropped from search). The page lives outside the app folder and loads nothing from the app (no app CSS, fonts or images), because the app is what's down.

`/var/www/maintenance/maintenance.html`:

```html
<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="60">
<title>الموقع في صيانة قصيرة | Back soon</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f7f7f8; color: #1f2328;
         font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; line-height: 1.6; }
  main { max-width: 32rem; padding: 2rem 1.5rem; text-align: center; }
  h1 { font-size: 1.4rem; margin: 0 0 .5rem; }
  p { margin: 0 0 1.5rem; }
  hr { border: 0; border-top: 1px solid #d0d7de; margin: 1.5rem 0; }
</style>
</head>
<body>
<main>
  <section>
    <h1>الموقع في صيانة قصيرة</h1>
    <p>هنرجع خلال دقايق. الصفحة هتتحدث لوحدها. لو ماوصلكش تأكيد للطلب، راجع طلباتك قبل ما تعيد المحاولة.</p>
  </section>
  <hr>
  <section lang="en" dir="ltr">
    <h1>We'll be right back</h1>
    <p>The site is down for a few minutes. This page refreshes by itself. If you didn't see an order confirmation, check your orders before trying again.</p>
  </section>
</main>
</body>
</html>
```

Change the wording and add the business name and a phone or WhatsApp number if the owner wants one.

**Nginx**, inside the site's `server { }` block: add the `error_page` line and the `location = /maintenance.html` block, and put the `if` line at the **top of your existing `location /`**, keeping all its other lines (`proxy_pass`, `proxy_set_header`, websocket headers):

```nginx
    # App down (nginx's own 502/504) or planned maintenance (503) -> the static page, status 503.
    # The app's own 5xx responses still pass through unchanged (proxy_intercept_errors is off).
    error_page 502 503 504 =503 /maintenance.html;
    location = /maintenance.html {
        root /var/www/maintenance;
        internal;
        charset utf-8;
        # add_header in a location replaces the server-level ones: repeat those you use here
        add_header Retry-After 120 always;
        add_header Cache-Control "no-store" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    }

    location / {
        # Planned maintenance: sudo touch /var/www/maintenance/on   (remove the file to end it)
        if (-f /var/www/maintenance/on) { return 503; }
        proxy_pass http://127.0.0.1:3000;          # ...the rest of your existing location / stays as it is
    }
```

**Caddy** (2.8 or newer for `handle_errors` with status codes), inside the site block, replacing the plain `reverse_proxy` line:

```
	@maintenance file {
		root /srv/maintenance
		try_files on
	}
	handle @maintenance {
		error 503
	}
	handle {
		reverse_proxy app:3000
	}
	handle_errors 502 503 504 {
		root * /srv/maintenance
		rewrite * /maintenance.html
		header Retry-After 120
		header Cache-Control no-store
		file_server {
			status 503
		}
	}
```

With Docker Compose, mount the folder into the Caddy container (`./maintenance:/srv/maintenance:ro`); for planned maintenance create the `on` file in that host folder.

Checked on 2026-12-15 in throwaway containers (nginx:alpine with `nginx -t`, Caddy 2.11 with `caddy validate`): app down → 503 with the page and `Retry-After` for GET and POST; the `on` file → 503 page while the app is up; removing it → the app again; the app's own 503 passes through unchanged. Keep the planned-maintenance switch for real work (a long migration, a server move); turning it on takes the live site down: the owner's call, never Claude's alone; a normal deploy should have no gap at all (section 3b of push-to-deploy.md). API clients and the mobile app get this HTML too: they should treat 503 as "try again later".

---

## 6. GitHub Actions

### CI on every pull request

```yaml
# .github/workflows/ci.yml
name: CI
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7          # same majors as templates/github-actions-deploy-vps.yml; check for newer ones
      - uses: actions/setup-node@v7
        with:
          node-version-file: .nvmrc        # or node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run lint --if-present
      - run: npx tsc --noEmit
      - run: npm test --if-present
      - run: npm run build
        env:
          NEXT_PUBLIC_SITE_URL: https://example.com   # public build vars only
```

Make the `check` job **required** in branch protection for `main`.

### Build an image and deploy to a VPS on merge

```yaml
# .github/workflows/deploy.yml
name: Deploy
on:
  push:
    branches: [main]
concurrency: { group: production, cancel-in-progress: false }
permissions:
  contents: read
  packages: write
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production                 # secrets scoped to this environment; can require approval
    steps:
      - uses: actions/checkout@v7
      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - uses: docker/build-push-action@v7
        with:
          push: true
          tags: ghcr.io/${{ github.repository }}:${{ github.sha }}   # repository name must be lowercase
      # Plain restart: a few seconds of 502s per deploy (Starter only). For zero downtime use
      # deploy-docker.sh (push-to-deploy.md 3b). Server: `docker login ghcr.io` once with a read-only
      # token, or make the package public.
      # Migrations run on the server from the new image, so the production DATABASE_URL stays in the
      # server's .env, not in GitHub. (Exception, if they must run from CI: a migration-only DB user as a
      # `production` environment secret with required reviewers.) The image needs the migrate CLI and the
      # migration files: the Next.js standalone image in section 1 has neither, so copy them in or use a migrate image.
      - name: Deploy on the server
        uses: appleboy/ssh-action@v1          # pin to a commit SHA for sensitive pipelines
        with:
          host: ${{ secrets.DEPLOY_HOST }}
          username: deploy
          key: ${{ secrets.DEPLOY_SSH_KEY }}  # a deploy-only key, not the owner's personal key
          fingerprint: ${{ secrets.DEPLOY_HOST_FINGERPRINT }}  # pins the server's host key (without it the host key isn't checked);
          # value: on the server, `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`; input name and format per the
          # action's current README. Or use the template's known_hosts + StrictHostKeyChecking=yes steps instead.
          script: |
            cd /srv/app
            APP_TAG=${{ github.sha }} docker compose pull app
            APP_TAG=${{ github.sha }} docker compose run --rm --no-deps -T app npx prisma migrate deploy   # or your migrate tool
            APP_TAG=${{ github.sha }} docker compose up -d app
            echo "APP_TAG=${{ github.sha }}" > .last_tag
            docker image prune -f
```

Rollback: `APP_TAG=<previous sha> docker compose up -d app` on the server (keep the last few tags), or re-run the deploy workflow on the previous commit.

**Migrations safety (expand → migrate → contract):** a deploy may add columns/tables and backfill; removing or renaming a column happens in a later deploy, after no running code uses it. Never put `migrate dev` / `db push --force` / `reset` in a production pipeline.

Managed platforms (Vercel, Netlify, Railway, Render) deploy from git by themselves: keep only the CI checks in Actions, and run migrations in the platform's release/pre-deploy command or a separate workflow step.

### GitLab CI equivalent (sketch)

```yaml
stages: [check, deploy]
check:
  stage: check
  image: node:22-alpine
  cache: { paths: [.npm/] }
  script: [npm ci --cache .npm, npm run lint, npx tsc --noEmit, npm test, npm run build]
deploy:
  stage: deploy
  rules: [{ if: '$CI_COMMIT_BRANCH == "main"' }]
  environment: production
  script: [./scripts/deploy.sh]
```

---

## 7. VPS first-time setup (Ubuntu LTS)

The user creates the server and adds **their SSH public key** in the provider's dashboard. Run as root once, then use the admin user:

```bash
# 1. updates + automatic security updates
apt update && apt -y upgrade
apt -y install unattended-upgrades ufw fail2ban
dpkg-reconfigure -f noninteractive unattended-upgrades

# 2. an admin user for the owner (with a password, so sudo works), same SSH key as root
adduser admin                                   # asks for a password: the owner types it
usermod -aG sudo admin
rsync --archive --chown=admin:admin ~/.ssh /home/admin
#    the user CI logs in as gets NO sudo group, only the narrow sudoers rules from
#    templates/setup-push-to-deploy.sh (which also creates it), or by hand:
adduser --disabled-password --gecos "" deploy   # then put the CI deploy key in /home/deploy/.ssh/authorized_keys

# 3. firewall: only SSH, HTTP, HTTPS
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# 4. Docker from Docker's official repository (follow docs.docker.com/engine/install/ubuntu)
#    then: usermod -aG docker deploy
```

Then **open a second terminal and confirm `ssh admin@SERVER` works and `sudo -v` accepts the password** before hardening SSH:

```bash
# /etc/ssh/sshd_config.d/00-hardening.conf   (00- so it loads before a provider's 50-cloud-init.conf: sshd keeps the first value it reads)
PasswordAuthentication no
PermitRootLogin no
KbdInteractiveAuthentication no
```

Check the result with `sudo sshd -T | grep -Ei 'passwordauthentication|permitrootlogin|kbdinteractive'` (all `no`), then `systemctl reload ssh` (service name `ssh` on Ubuntu, `sshd` on others). Keep the provider's web console as a way back in.

Small servers: add 1–2 GB swap. Turn on the provider's automatic snapshots/backups. Set the timezone to UTC and keep `systemd-timesyncd` on.

Without Docker: run the app with systemd (`Restart=always`, `User=deploy`, `EnvironmentFile=/srv/app/.env.production`) or PM2 (`pm2 startup` + `pm2 save`). Ready files: `templates/app.service`, `templates/ecosystem.config.js`, `templates/nginx-site.conf`, and `templates/deploy.sh` + `templates/github-actions-deploy-vps.yml` for push-to-deploy (see push-to-deploy.md).

---

## 8. Env validation and health route

```ts
// lib/env.ts: import this at server startup so a missing variable fails the deploy, not a user request
import { z } from 'zod';
export const env = z.object({
  DATABASE_URL: z.string().url(),
  NEXT_PUBLIC_SITE_URL: z.string().url(),
  SENTRY_DSN: z.string().optional(),
}).parse(process.env);
```

```ts
// app/api/health/route.ts: cheap, no secrets or details in the response
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    await db.execute(sql`select 1`);           // adapt to your client
    return Response.json({ ok: true, version: process.env.APP_VERSION ?? 'dev' });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
```

---

## 9. DNS records

| Purpose | Record | Value |
|---|---|---|
| Apex to a VPS | `A` (+ `AAAA` for IPv6) `@` | server IP |
| `www` | `CNAME www` | `example.com` (or the platform's target) |
| Vercel/Netlify/Render | per the platform's domain screen (`A`/`CNAME`) | platform target |
| Email sender (SPF) | `TXT @` | `v=spf1 include:<provider> ~all` (one SPF record only) |
| DKIM | `TXT`/`CNAME` from the email provider | provider value |
| DMARC | `TXT _dmarc` | `v=DMARC1; p=none; rua=mailto:dmarc@example.com` → move to `quarantine` once reports are clean |
| Certificate authority lock (optional) | `CAA @` | `0 issue "letsencrypt.org"` |

Before moving a live domain: lower TTL to 300 a day ahead, switch, watch traffic on the new host, keep the old one up for a day.

**Dangling records (subdomain takeover):** a `CNAME` for `shop.example.com` that still points at a deleted Vercel/Netlify/Heroku app, S3 bucket or GitHub Pages site can be claimed by anyone who creates a project with that name, and they then serve pages (phishing, cookie theft for `.example.com`) on your subdomain. The same goes for an `A` record pointing at a cloud IP you released.
- When you delete a project, bucket, server or IP, **delete its DNS record in the same step** (DNS record first, then the resource).
- Twice a year, list every record in the DNS dashboard (or `dig` each name), check each target is still a service the business owns, and remove the rest; write the review date in the runbook. Impact and cookie scope are `security-engineer`'s.
