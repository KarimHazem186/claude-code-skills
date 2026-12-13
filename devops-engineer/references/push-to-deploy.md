# Push to deploy: "git push and it's live", for every target

Read this when the user wants deploys to happen by themselves on `git push`, when they push to two remotes by hand, or when you find a deploy hook/script on a server. Product names and flows below were checked in December 2026; platforms change them, so **check the current docs** before giving exact clicks.

The goal is always the same: **one push to the main branch deploys**, the same way every time, without building in the live folder, with migrations run safely, a health check, and a one-step rollback.

---

## 1. Pick the trigger

| Where the app runs | Best trigger | Why |
|---|---|---|
| Vercel, Netlify, Cloudflare, Railway, Render, Heroku, DigitalOcean App Platform, Amplify, Firebase, Azure Static Web Apps | **The platform's own Git integration** (connect the GitHub repo once) | Builds, previews per PR and rollback are built in; nothing to maintain |
| A VPS (Hetzner, DigitalOcean Droplet, Contabo, Lightsail, any Linux server) | **GitHub Actions on push to `main` → SSH → `deploy.sh` on the server** (recommended default) | Also deploys merged PRs, edits from GitHub's web editor and teammates' pushes; checks run first; logs in one place |
| A VPS, and the owner doesn't want GitHub Actions | **Bare repo on the server + post-receive hook**, with one push going to both remotes (section 4) | Works, but only for pushes from a machine with the extra push URL |
| A VPS where you want a dashboard like a PaaS | **Self-hosted PaaS**: Coolify (GitHub App, PR preview deployments), Dokploy (GitHub provider or webhook), CapRover (official `caprover/deploy-from-github` action) | Ask first: it's another tool to run and update on the server |
| Containers on a VPS that should update when a new image is pushed | Prefer Actions + `docker compose pull && up -d` over SSH. **Watchtower (containrrr/watchtower) was archived in December 2025**; don't add it to new setups | Pull-based updaters can't run migrations or health-gate a deploy |
| Big cloud (ECS, Cloud Run, App Service, Lambda) | GitHub Actions with **OIDC** to the cloud (no long-lived keys), or the cloud's own build trigger | See section 7 |

**Never** leave the user with two manual pushes (`git push origin main` then `git push vps main`): one gets forgotten, and the server silently runs old code.

---

## 2. Recommended for a VPS: GitHub Actions → SSH → deploy.sh

Template: [`templates/github-actions-deploy-vps.yml`](../templates/github-actions-deploy-vps.yml) + [`templates/deploy.sh`](../templates/deploy.sh), server prepared with [`templates/setup-push-to-deploy.sh`](../templates/setup-push-to-deploy.sh) (`BARE_REPO=0`).

How it works:
1. Push to `main` → the `check` job runs install, lint, tests, build.
2. The `deploy` job (in the `production` environment, so its secrets are scoped and can require approval) SSHes to the server as **`deploy`** (not root) with a **deploy-only key** stored in GitHub Secrets, with the server's host key **pinned** (`DEPLOY_KNOWN_HOSTS`, `StrictHostKeyChecking=yes`). Never `StrictHostKeyChecking no`: it lets a fake server receive the code and the commands.
3. On the server, `deploy.sh deploy <sha>` fetches that exact commit (the server has a **read-only deploy key** on the repo), builds it in `releases/<timestamp>/`, runs migrations, switches `current`, restarts, checks `/health`, and rolls back by itself if the check fails.
4. `concurrency: deploy-production` (no cancel) makes a second push wait for the first.
5. A final `curl https://example.com/health` from GitHub confirms the public site (DNS, TLS, proxy) answers.

**Small server (1 GB RAM) or slow builds:** build in CI and ship the result (the commented `deploy-artifact` job: tarball + `deploy.sh deploy --artifact`), or build a Docker image, push it to GHCR and `docker compose pull && up -d` over SSH (recipe "Build an image and deploy to a VPS" in recipes.md). The server then never runs `npm run build`.

**What only the owner does** (list it for them, never handle the keys yourself): create the SSH key pair and put the public half on the server, paste the private half and the host key into GitHub Environment secrets (`gh secret set DEPLOY_SSH_KEY --env production < gh-deploy`), add the server's read-only deploy key on GitHub, and protect `main` so the `check` job is required.

---

## 3. The server deploy script (deploy.sh): what "safe" means

```
/srv/myapp/
├── releases/20261213T101500Z/   one folder per deploy; built here while the old one keeps serving
├── current -> releases/...      the live version; switched with one atomic rename
├── shared/.env                  secrets (chmod 600), symlinked into every release
├── shared/uploads/ (storage/)   user files, symlinked; never inside a release
├── repo.git                     cached mirror of the repo
└── deploy.sh + deploy.env       the script and its settings (APP_NAME, PORT, STACK, RESTART...)
```

| Rule | How deploy.sh does it |
|---|---|
| Never build in the live folder | Each deploy gets a new `releases/<id>`; a failed install/build/migration deletes it and the site never notices |
| Reproducible install | `npm ci` (or `pnpm --frozen-lockfile`, `yarn --immutable`, `composer install --no-dev`, `pip -r requirements.txt` in a venv); fails if there's no lockfile |
| Safe migrations, once per deploy, before the switch | Detected: `prisma migrate deploy`, `drizzle-kit migrate`, `php artisan migrate --force`, `manage.py migrate`, `alembic upgrade head`; override with `MIGRATE_CMD` |
| Health check + automatic rollback | Switch → restart → poll `HEALTH_URL` → on failure switch back, restart, delete the broken release, exit non-zero |
| One deploy at a time | `flock` on `.deploy.lock` (a second deploy waits up to 10 min) |
| Rollback in one command | `deploy.sh rollback` (previous release + restart + health check); `deploy.sh list` shows what's live |
| Not as root | Refuses to run as root; restarts via PM2 (user-level) or a narrow sudoers rule for `systemctl restart <app>` |
| Only the configured branch | The hook deploys only `refs/heads/$BRANCH`; Actions only runs on `main` |
| Disk doesn't fill | Keeps the last `KEEP_RELEASES` (5) |

Tested for real (in a container, Node stack): first push live, failed health check → automatic rollback, failed build → live untouched, prune, manual rollback, two concurrent deploys serialized, other-branch push ignored, PM2 fork and cluster mode serving the new release after the switch. The PHP, Python, Go and `--artifact` paths follow the same steps but weren't run; check the first deploy closely.

**Zero downtime:** with PM2 `exec_mode: 'cluster'` + `instances: 2`, `pm2 reload` replaces workers one by one (the app must keep no state in memory). In fork mode or with systemd, the restart is a second or two of errors; acceptable at Starter level. For true blue-green: two ports and switch the nginx upstream, or containers behind the proxy with a health check.

**A rollback doesn't undo a migration.** That's why migrations must be expand → migrate → contract (section 6).

---

## 4. Keeping the bare repo on the server (no GitHub Actions)

### One push, two remotes

```bash
git remote set-url --add --push origin git@github.com:OWNER/REPO.git      # GitHub, explicitly
git remote set-url --add --push origin deploy@SERVER:/home/deploy/repos/myapp.git
git remote -v      # one (fetch) URL, two (push) URLs
```

The **first** `--add --push` **replaces** the default push URL (which was GitHub), so GitHub must be added as a push URL too, or pushes stop reaching GitHub. Tested: one `git push origin main` updated both. An alias also works (`git config alias.ship '!git push origin main && git push vps main'`), but it's per machine too.

It's a stop-gap: pushes from GitHub's web editor, merged pull requests and teammates without the extra URL don't reach the server. Move to section 2 when anyone else deploys.

### The improved hook

[`templates/setup-push-to-deploy.sh`](../templates/setup-push-to-deploy.sh) creates the `deploy` user, `/srv/myapp/{releases,shared}`, the bare repo `/home/deploy/repos/myapp.git`, and a `post-receive` hook that only calls `deploy.sh deploy <sha>` for the configured branch (`unset GIT_DIR` first, because git sets it inside hooks). It prints the remote commands above.

### Fixing a typical hand-made hook

| Found in the hook / config | Problem | Fix |
|---|---|---|
| `git checkout -f` into the live folder, then `npm install` / build there | Site broken or mixed during the build; a failed build leaves it broken; no rollback | Release folders + `current` symlink (deploy.sh) |
| `npm install` | Ignores the lockfile; different versions than tested | `npm ci` |
| `npx prisma db push` | Can drop columns/data, no migration history (Prisma docs: `db push` is for prototyping) | `prisma migrate deploy` with committed migrations (baseline an existing DB with `prisma migrate diff` + `migrate resolve --applied`; check current Prisma docs) |
| `pm2 restart … \|\| echo "failed"` | A failed restart looks like a successful deploy | Let it fail; health check after restart |
| Runs as root | A bug in the app or a dependency's install script = root on the server | `deploy` user; app runs as that user |
| No lock | Two quick pushes build over each other | `flock` |
| No health check | "Deployed" while the site shows 502 | `HEALTH_URL` check + automatic rollback |
| PM2 `PORT` ≠ nginx `proxy_pass` port (e.g. 3002 vs 3004) | 502 Bad Gateway | One number, used in both (and in `deploy.env`) |
| PM2 `script: 'npm', args: 'run start'` | Signals go to npm, not the app; cluster/zero-downtime reload doesn't work | Run the start file directly (template comments list Next.js, NestJS, Express) |
| Relative log paths in PM2, no `pm2 save` / `pm2 startup` | Logs land in odd places; app doesn't come back after a reboot | Absolute paths in `shared/logs`, `pm2 save` + `pm2 startup` + `pm2-logrotate` |

### Cutting over from the old setup (in this order)

1. Run the setup script; copy the live `.env` and the uploads folder into `/srv/myapp/shared/` and `chown -R deploy:deploy` them.
2. Set `PORT` (the one nginx proxies to), `HEALTH_URL` (a route that **exists**; add `/api/health` or use `/` until then) and, if node came from nvm, `PATH` in `deploy.env` (hooks and SSH commands don't read `.bashrc`).
3. Stop the old process **if it ran as root**: `sudo pm2 delete myapp && sudo pm2 save && sudo pm2 unstartup`. Otherwise it keeps the port, the new app can't start (EADDRINUSE), and every deploy rolls back.
4. Run the first deploy (`deploy.sh deploy main` as `deploy`, or push), check the site, then `pm2 save` + `pm2 startup` as `deploy`.
5. Point nginx at the same port (and reload) if it differed. Keep the old folder until the new setup has run for a few days.

When you fix an existing setup, **keep what works** (PM2, nginx, the server, the domain): change the deploy mechanics, not the hosting. Moving to another platform or Kubernetes is a separate decision for the user.

---

## 5. Stacks and process managers

| Stack | Install / build on deploy | Run it with | Notes |
|---|---|---|---|
| Next.js | `npm ci`, `next build` | PM2 or systemd: `next start`, or `output: 'standalone'` → `node server.js` (copy `.next/static` and `public`) | Standalone is smaller and good for build-in-CI |
| NestJS / Express | `npm ci`, `npm run build` (TS) | PM2 (`dist/main.js`) or systemd | Graceful shutdown on SIGTERM |
| Python (Django / FastAPI) | venv + `pip install -r requirements.txt` (or `uv sync --frozen`), Django `collectstatic` | systemd + gunicorn (Django) / gunicorn with uvicorn workers (FastAPI), bound to 127.0.0.1 | `manage.py migrate --noinput` / `alembic upgrade head` once per deploy; deploy.sh exports `shared/.env` for these (`LOAD_ENV=auto` with `STACK=python`) because they read `os.environ` |
| PHP / Laravel | `composer install --no-dev --optimize-autoloader`, `php artisan config:cache route:cache view:cache` | php-fpm behind nginx; `queue:work` under systemd or Supervisor | `storage` in `shared/`, `php artisan storage:link`; `migrate --force`; reload php-fpm after the switch (OPcache) with `RESTART="sudo systemctl reload php8.3-fpm"` |
| Go / Rust | Build the binary in CI (`go build`, `cargo build --release`) | systemd | Ship the binary as the artifact |
| Java / Spring | Build the jar in CI | systemd `java -jar` | Set `-Xmx` below the server's RAM |
| Static site (React/Vite, Astro) | `npm ci && npm run build` | nginx serves `current/dist` directly (no process) | Or a static host/CDN: simpler and free |
| Anything, several services | Build an image in CI | Docker Compose (`restart: unless-stopped`) | recipes.md sections 1–3 have the Dockerfiles and Compose file |

| Process manager | Use when | Remember |
|---|---|---|
| **PM2** | Node apps on a VPS; you want cluster mode / zero-downtime reload and simple log handling | `pm2 startup` + `pm2 save`, `pm2-logrotate`, run the start file directly, `max_memory_restart` |
| **systemd** | Any language; one service per app; nothing extra to install | `Restart=always`, `User=deploy`, `EnvironmentFile`, logs in `journalctl` |
| **Docker (Compose)** | Several services, or the same image in CI and production | Never publish DB ports; log size limits; pin image tags for rollback |

Templates: [`ecosystem.config.js`](../templates/ecosystem.config.js), [`app.service`](../templates/app.service), [`nginx-site.conf`](../templates/nginx-site.conf).

---

## 6. Databases in the pipeline

**Migration command per tool (production):**

| Tool | Production command | Never in production |
|---|---|---|
| Prisma | `prisma migrate deploy` | `prisma db push`, `migrate dev`, `migrate reset` (MongoDB is the exception: Prisma uses `db push` there) |
| Drizzle | `drizzle-kit migrate` (applies files from `drizzle-kit generate`) | `drizzle-kit push` |
| TypeORM | `typeorm migration:run` (with the data source) | `synchronize: true` |
| Sequelize | `sequelize-cli db:migrate` | `sync({ force/alter })` |
| Django | `manage.py migrate --noinput` | editing applied migrations |
| Laravel | `php artisan migrate --force` | `migrate:fresh`, `migrate:refresh` |
| Alembic | `alembic upgrade head` | autogenerate at deploy time |
| Supabase CLI | `supabase db push` (applies migration files to the linked project) | `supabase db reset` against production |

Rules:
- **Once per deploy, before the new code goes live** (deploy.sh's `migrate` step, a platform's pre-deploy/release command, or a CI step). Not in the app's startup code when several instances start at once.
- **Backward compatible: expand → migrate → contract.** Add columns/tables first; deploy code that works with both shapes; remove the old column in a later deploy. Then a rollback of the code still works with the new schema.
- **Back up before a risky migration** (a big table change, dropping anything): run `backup-db.sh` or take a provider snapshot first.
- Long data backfills run as a separate job, not inside the deploy.

**Managed and serverless databases:**

| Database | Backups you get (check the plan) | What's still on the user |
|---|---|---|
| Supabase | Daily backups on paid plans; PITR as an add-on | Free plan: little or no backup access and the project pauses when idle (check the current plan); use the pooler for serverless; branching for previews |
| Neon | Point-in-time restore window by plan; branches | Use the pooled connection string for serverless; a branch per PR preview |
| PlanetScale | Automatic backups; branches + deploy requests for schema changes | Follow their schema-change flow instead of running migrations straight on main |
| Turso (libSQL) | Check the current plan | Embedded replicas need their own sync settings |
| AWS RDS / Aurora | Automated backups + PITR (retention you set) | Set retention; test a restore to a new instance; RDS Proxy for Lambda |
| MongoDB Atlas | Cloud backups on dedicated tiers | Free/shared tiers: check what's included |

Serverless functions (Vercel, Netlify, Lambda) open many short connections: use the provider's **pooler** URL for the app and the **direct** URL for migrations.

---

## 7. Platforms with built-in push-to-deploy

| Platform | Turn on auto-deploy | Previews | Env vars / secrets | Migrations | Rollback |
|---|---|---|---|---|---|
| **Vercel** | Import the GitHub repo; pushes to the production branch deploy production | Preview Deployment per push/PR | Project → Environment Variables, per environment | CI step or a separate job against the direct DB URL (not in the build if previews share the DB) | Instant Rollback (Hobby: previous deployment only), then `vercel promote` to resume |
| **Netlify** | Link the repo | Deploy Previews per PR, branch deploys | UI/CLI/`netlify.toml`, per deploy context | CI step | Publish an older deploy; lock auto publishing |
| **Cloudflare Workers** (new projects; Pages docs now point new sites here) | Workers Builds: connect GitHub; Worker name must match `wrangler` config | Preview per non-production branch | Variables/secrets per environment (`wrangler secret put`) | D1: `wrangler d1 migrations apply` in CI | `wrangler rollback` / Deployments → Rollback (bindings and data not reverted) |
| **Railway** | GitHub autodeploy (optional "Wait for CI") | PR Environments | Service variables | **Pre-deploy Command** (separate container; failure blocks the deploy) | Rollback on a previous deployment |
| **Render** | Auto-Deploy: on commit / after CI checks pass | Pull Request Previews; Preview Environments (multi-service) | Environment / Env Groups | **Pre-deploy command** (paid services) | Rollback (turns autodeploy off) |
| **Fly.io** | GitHub Action `superfly/flyctl-actions/setup-flyctl` + `flyctl deploy --remote-only` with `FLY_API_TOKEN` (`fly tokens create deploy`) | Check current docs | `fly secrets set` | `[deploy] release_command` in `fly.toml` (failure stops the deploy) | `fly deploy --image <previous image>` (`fly releases --image`) |
| **Heroku** | GitHub integration → Automatic deploys ("Wait for CI") | Review Apps (`app.json`), Pipelines | Config Vars | `release:` line in the `Procfile` (release phase) | Roll back from Activity / CLI (check current docs) |
| **DigitalOcean App Platform** | `deploy_on_push: true` in the app spec (or the UI) | Check current docs | App/component env vars (encrypted option) | Job with `kind: PRE_DEPLOY` | Check current docs |
| **AWS Amplify Hosting** | Connect the repo; branch auto-build | Web previews per PR | Amplify console env vars / secrets | CI step | Check current docs (new projects may use the newer Amplify flow) |
| **AWS App Runner** | **Closed to new customers**; AWS points to **ECS Express Mode** | — | — | — | — |
| **AWS Elastic Beanstalk** | Actions: build a bundle, deploy a new application version | — | `option_settings` environment properties | `container_commands` / `.platform/hooks/predeploy` (run once: leader only) | Deploy the previous application version; immutable or blue/green with CNAME swap |
| **ECS / Fargate** | Actions: `aws-actions/configure-aws-credentials` (OIDC, `id-token: write`) → `amazon-ecr-login` → build/push → `amazon-ecs-render-task-definition` → `amazon-ecs-deploy-task-definition` | Separate service per env | Secrets Manager / SSM referenced in the task definition | One-off task before the service update (`run-task` + wait) | Redeploy the previous task definition revision |
| **Lambda / serverless** | SST (Console Autodeploy, `pr-N` stages), Serverless Framework v4 (needs login/license; paid above a revenue threshold), AWS SAM (`aws-actions/setup-sam`, `sam deploy`) | Stage per PR | SSM / Secrets Manager | Separate CI step or a migration function | Redeploy the previous version/alias |
| **Google Cloud Run** | "Continuous deployment from a Git repository" (Cloud Build trigger / Developer Connect) or `google-github-actions/auth` (Workload Identity Federation) + `deploy-cloudrun` | Tagged revisions with no traffic | Secret Manager mounted as env | A Cloud Run **job** run before the service deploy | Send traffic to the previous revision (`gcloud run services update-traffic --to-revisions REV=100`) |
| **Firebase Hosting** | `firebase init hosting:github` (sets up `FirebaseExtended/action-hosting-deploy`) | Preview channel per PR (expires) | — (static); Functions use secrets | — | Release history → Roll back. Firebase **App Hosting** (SSR apps): automatic rollouts from the live branch, instant rollback |
| **Azure App Service** | Deployment Center generates an Actions workflow (`azure/login` with OIDC + `azure/webapps-deploy`) | Deployment slots (Standard tier and up) | App settings; mark slot-specific ones as "deployment slot setting" | CI step or startup task run once | Swap the slots back |
| **Azure Static Web Apps** | Created with a GitHub Actions workflow (`Azure/static-web-apps-deploy`) | Pre-production environment per PR (public URL even for private repos; limited count on Free) | Application settings | — | Redeploy previous commit |
| **cPanel shared hosting** | Git Version Control with `.cpanel.yml`; push to the cPanel repo deploys, from GitHub: "Update from Remote" + "Deploy HEAD Commit" | — | `.env` on the server outside `public_html` | `php artisan migrate --force` in `.cpanel.yml` if SSH/terminal is allowed | Deploy an older commit |
| **Hostinger (hPanel)** | Advanced → GIT → Connect with GitHub (GitHub App, auto deploy; no build step runs) | — | `.env` on the server | Run by SSH if the plan has it | Redeploy an older commit |
| **FTP-only hosting** | Actions: `SamKirkland/FTP-Deploy-Action` (FTP/FTPS, no SFTP) after building in CI | — | Files on the server, never in the repo | — | Redeploy the previous commit |

On a platform: keep only the CI checks in GitHub Actions; let the platform build and deploy; run migrations in its pre-deploy/release step; set the platform's health check path; turn on "wait for CI" where offered.

---

## 8. Using the templates

| Template | What it is |
|---|---|
| `github-actions-deploy-vps.yml` | Checks + SSH deploy of the pushed commit, pinned host key, concurrency, public health check; optional build-in-CI job |
| `deploy.sh` | Server deploy: releases, `npm ci`/composer/pip by `STACK`, migrate, build, switch, health check, auto-rollback, prune, `rollback`/`list`, `flock` |
| `setup-push-to-deploy.sh` | One-time server setup: deploy user, folders, bare repo + hook (optional), sudoers rule, printed next steps |
| `ecosystem.config.js` | PM2: start file directly, absolute logs, cluster option, memory limit |
| `app.service` | systemd unit: deploy user, `EnvironmentFile`, `Restart=always`, start commands per stack |
| `nginx-site.conf` | www→apex, HTTP→HTTPS, proxy to `__PORT__`, websockets, body size, gzip, static caching, Certbot lines |
| `backup-db.sh` / `restore-db.sh` | Backups and restore tests (operations.md section 3) |
| Dockerfile / Compose | Already in recipes.md sections 1–3 |

**Fill placeholders from the project, never invent them:** `__APP_NAME__` from `package.json` name or the existing PM2/systemd name; `__PORT__` from the existing PM2 `env.PORT` / `.env` / nginx (and make them one number); `__APP_DIR__` from the existing server path the user shared or `/srv/<app>`; `__DOMAIN__` from the nginx `server_name` or ask; `__START_SCRIPT__` from `scripts.start`. `HEALTH_URL` must point at a route that exists (otherwise every deploy rolls back): use the app's health route, add one (recipes.md section 8), or use `/` until it exists. If a value isn't in the repo or the conversation, ask, or leave the placeholder and list it in the owner's steps. In a sourced settings file (`deploy.env`, `backup.env`), quote values with spaces: `CHECK_SQL="select count(*) from orders"`.
