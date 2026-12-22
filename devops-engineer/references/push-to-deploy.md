# Push to deploy: "git push and it's live", for every target

Read this when the user wants deploys to happen by themselves on `git push`, when they push to two remotes by hand, or when you find a deploy hook/script on a server. Product names and flows below were checked in December 2026; platforms change them, so **check the current docs** before giving exact clicks.

The goal is always the same: **one push to the main branch deploys**, the same way every time, without building in the live folder, with migrations run safely, a health check **before users get the new version**, and a one-step rollback. While a deploy runs, the live site must work exactly as before (section 3b).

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
1. Push to `main` → the `check` job runs install, lint, tests.
2. The `deploy` job (in the `production` environment, so its secrets are scoped and can require approval) **builds in GitHub Actions**, packs the result (no `.env`, no `.git`), and SSHes to the server as **`deploy`** (not root) with a **deploy-only key** stored in GitHub Secrets, with the server's host key **pinned** (`DEPLOY_KNOWN_HOSTS`, `StrictHostKeyChecking=yes`). Never `StrictHostKeyChecking no`: it lets a fake server receive the code and the commands.
3. On the server, `deploy.sh deploy --artifact app.tgz` unpacks it into `releases/<timestamp>/`, runs migrations, starts it **next to the live version**, checks `/health`, and only then moves nginx to it (blue/green, section 3b). A release that fails the check never gets a request.
4. `concurrency: deploy-production` (no cancel) makes a second push wait for the first.
5. A final `curl https://example.com/health` from GitHub confirms the public site (DNS, TLS, proxy) answers.

**Build off the live server by default.** `npm ci` + `next build` take most of a 1–2 GB VPS's CPU and RAM for minutes: pages get slow, and the kernel's OOM killer can kill the live app. So the template builds in CI and the server only unpacks and switches. Build on the same OS family and Node major as the server (native modules such as `sharp`, `bcrypt`, Prisma engines). **Build-time values move to GitHub:** the server's `.env` isn't there during a CI build, and `next build`/Vite bake `NEXT_PUBLIC_*`/`VITE_*` into the browser code, so each one must be a GitHub environment **variable** (`vars.*`) passed to the build step, or it ships as `undefined` with no error; build-time secrets (the Server Actions key) are environment secrets. A build that queries the database should stop doing that. Two alternatives in the same workflow file:
- **`deploy-docker`**: build an image in CI, push it to GHCR (tag = git SHA), and `deploy-docker.sh deploy <sha>` on the server (section 3b).
- **`deploy-on-server`** (simplest, the server needs a read-only deploy key on the repo): `deploy.sh deploy <sha>` builds in a new release folder with `nice -n 19 ionice -c3` (lowest CPU and disk priority). On 1–2 GB also set `NODE_OPTIONS=--max-old-space-size=1024` in `deploy.env` and add a 2 GB swap file. Tell the user the risk in one line: the site can still slow down during the build.

**What only the owner does** (list it for them, never handle the keys yourself): create the SSH key pair and put the public half on the server, paste the private half and the host key into GitHub Environment secrets (`gh secret set DEPLOY_SSH_KEY --env production < gh-deploy`), add the server's read-only deploy key on GitHub, and protect `main` so the `check` job is required.

---

## 3. The server deploy script (deploy.sh): what "safe" means

```
/srv/myapp/
├── releases/20261213T101500Z/   one folder per deploy; built here while the old one keeps serving
├── current -> releases/...      the live version; switched with one atomic rename
├── blue, green -> releases/...  blue/green slots (ports 3001/3002), each runs its own release
├── nginx-upstream.conf          one line "server 127.0.0.1:3001;" that deploy.sh rewrites
├── shared/.env                  secrets (chmod 600), symlinked into every release
├── shared/next-assets/          old and new /_next/static files, served by nginx (open tabs keep working)
├── shared/uploads/ (storage/)   user files, symlinked; never inside a release
├── repo.git                     cached mirror of the repo
└── deploy.sh + deploy.env       the script and its settings (APP_NAME, STACK, RESTART, SWITCH_MODE...)
```

| Rule | How deploy.sh does it |
|---|---|
| Never build in the live folder | Each deploy gets a new `releases/<id>`; a failed install/build/migration deletes it and the site never notices |
| Reproducible install | `npm ci` (or `pnpm --frozen-lockfile`, `yarn --immutable`, `composer install --no-dev`, `pip -r requirements.txt` in a venv); fails if there's no lockfile |
| Safe migrations, once per deploy, before the switch | Detected: `prisma migrate deploy`, `drizzle-kit migrate`, `php artisan migrate --force`, `manage.py migrate`, `alembic upgrade head`; override with `MIGRATE_CMD` |
| Health check before users see it | Blue/green: start on the idle slot → poll `HEALTH_PATH` on that port → only then switch nginx; on failure stop the slot, delete the release, exit non-zero (users never noticed). `restart`/`reload` modes: check after the switch, roll back on failure |
| One deploy at a time | `flock` on `.deploy.lock` (a second deploy waits up to 10 min) |
| Rollback in one command | `deploy.sh rollback` (the previous release goes live through the same check and switch); `deploy.sh list` shows what's live and which slot runs what |
| Not as root | Refuses to run as root; PM2 is user-level; narrow sudoers rules for `nginx -t`, `nginx -s reload` and only this app's systemd units |
| Build doesn't slow the site | Default: built in CI (`--artifact`); on the server: `nice -n 19 ionice -c3` |
| Only the configured branch | The hook deploys only `refs/heads/$BRANCH`; Actions only runs on `main` |
| Disk doesn't fill | Keeps the last `KEEP_RELEASES` (5) |

Tested for real (in a container, Node stack): first push live, failed health check → automatic rollback, failed build → live untouched, prune, manual rollback, two concurrent deploys serialized, other-branch push ignored, and the three switch modes below under load. The PHP, Python, Go, systemd-slot and `--artifact` paths follow the same steps but weren't run; check the first deploy closely.

**A rollback doesn't undo a migration.** That's why migrations must be expand → migrate → contract (section 6).

---

## 3b. No effect on the live site while a deploy runs

"When I push and the server builds, the site gets slow or goes down for a bit" has three causes: the **build** eats the server's CPU/RAM (fix: build in CI, section 2), the **restart gap** (the old process stops before the new one listens), and a **broken release** getting traffic before the health check catches it. `SWITCH_MODE` in `deploy.env` picks how a release goes live:

| `SWITCH_MODE` | How | Restart gap | Broken release gets traffic? | Needs |
|---|---|---|---|---|
| **`bluegreen`** (default with PM2/systemd for Node, Python, Go) | Start the new release on the idle slot (3002) while 3001 serves → health-check 3002 directly → rewrite `nginx-upstream.conf` → `nginx -t` + `nginx -s reload` (graceful: in-flight requests finish on the old workers) → wait `DRAIN_SECONDS` → stop the old slot | None | **Never** | PM2 apps `myapp-blue`/`myapp-green` (ecosystem template) or systemd `myapp@blue`/`myapp@green`; nginx `upstream` with the include; sudoers for `nginx -t`/`-s reload` (setup script does it); RAM for two copies for a few seconds |
| `reload` | PM2 cluster (2+ workers), `pm2 reload` swaps workers one by one | None for a good release | Yes, until the health check rolls back. PM2 waits for the new worker's `listening` event (or `process.send('ready')` with `wait_ready`), but when `listen_timeout` expires it kills the old worker **even if the new one crashed** | No state in memory; `listen_timeout` above the real start time |
| `restart` | Switch `current`, restart, check, roll back | A few seconds of 502s on every deploy | Yes, until the rollback | Nothing (default for custom `RESTART` commands, PHP, static) |

Measured in throwaway containers (nginx + PM2 + a test app that takes 2 s to start and 200 ms per request, 4 clients requesting every 50 ms through nginx during each deploy):

| Scenario | PM2 `bluegreen` | PM2 `reload` (cluster ×2) | PM2 `restart` (fork) | Docker blue/green (`deploy-docker.sh`) |
|---|---|---|---|---|
| Normal deploy | **0** failed of 140 | 0 of 124 | 117 of 173 (502) | **0** of 156 |
| New release answers 500 (health check fails) | **0** of 292 | 296 of 424 (500 until the rollback) | 477 of 533 | **0** of 360 |
| New release crashes on start | **0** of 288 | 1077 of 2025 (502: PM2 killed the old worker at `listen_timeout`) | 1065 of 1117 | **0** of 356 |
| `rollback` | **0** of 128 | 0 of 108 | 128 of 168 | **0** of 144 |

So: **`bluegreen` is the default for a single VPS with nginx**; `reload` is fine when the app is stateless and releases are tested; `restart` only where a short gap is acceptable (Starter, internal tools). Moving an existing PM2 setup to blue/green: switch the ecosystem file to the two slot apps, add the `upstream` block and include to the nginx site (`nginx -t`), run the setup script again (it adds the upstream file and the sudoers rule without touching `shared/.env`), deploy once, then `pm2 delete <old app name>` and `pm2 save`.

**Docker path** ([`templates/deploy-docker.sh`](../templates/deploy-docker.sh) + [`templates/compose.deploy.yml`](../templates/compose.deploy.yml), workflow job `deploy-docker`): CI builds and pushes `ghcr.io/owner/repo:<sha>` → the server pulls that tag (skipped if present) → migrations in a one-off container of the NEW image (`docker compose run --rm app <migrate>`) → the same compose file runs as project `myapp-green` on `127.0.0.1:3002` next to `myapp-blue` → health check → nginx upstream switch → drain → `down` the old project → remove images of this app older than the last `KEEP_IMAGES` deploys (never a global `docker image prune -a`: the server may run other things). Rollback = the previous tag through the same switch, no migrations. The database is not in these projects (each slot would get its own): managed, or its own compose project on a shared network. Ready-made alternatives that do the same: **Kamal 2** (kamal-proxy waits for `/up`, then switches and drains), the **docker-rollout** plugin (scales to two containers behind Traefik/nginx-proxy; no `ports`/`container_name`), **Coolify** (rolling updates with a health check, not for Compose apps) and **Dokploy** (needs a health route configured); check their current docs before recommending one.

**What still breaks users during a deploy, and the fix:**

| Problem | What users see | Fix |
|---|---|---|
| Next.js: a tab opened before the deploy asks for the old build's JS chunks, which the new release doesn't have | Blank page, `ChunkLoadError`, buttons that do nothing | nginx serves `/_next/static/` from `shared/next-assets/` first (deploy.sh copies each build there and deletes files older than `NEXT_STATIC_KEEP_DAYS`; Docker: `NEXT_STATIC_PATH` copies them out of the image), falling back to the app. Also set `deploymentId` (or `NEXT_DEPLOYMENT_ID`, e.g. the git SHA) in `next.config`: on a version mismatch the client does a full reload instead of a broken navigation. Platforms: Vercel's Skew Protection. Check the current Next.js docs |
| Next.js Server Actions: each build gets a new encryption key and new action IDs | "Failed to find Server Action" errors right after a deploy | Set `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (base64 AES key, 16/24/32 bytes: `openssl rand -base64 32`) once and keep it the same for every build and instance. It is read at **build** time: when building in CI it is a GitHub environment secret (Docker: a BuildKit `--secret`, never an `ARG`). `deploymentId` covers old tabs calling removed actions |
| A migration that drops or renames a column the old version still reads | Errors from the old slot during the switch, and a rollback that can't work | Expand → deploy → contract: add new columns/tables first, deploy code that works with both shapes, drop the old column in a later deploy. Never drop/rename in the same deploy that stops using it (section 6) |
| Background jobs, queues or cron inside the web app (e.g. a notification sender) | Emails/notifications sent twice while two versions run; a job cut in the middle | ONE worker process outside the web slots: PM2 app `myapp-worker` / systemd `myapp-worker` / compose project `myapp-worker`, restarted once after the switch with `WORKER_RESTART`; it stops on SIGTERM/SIGINT after finishing the current job (`kill_timeout` / `stop_grace_period`). The web slots get `RUN_JOBS=0`. Cron: one schedule in one place (system cron or the worker), never in every instance |
| Sessions or caches kept in the app's memory | Everyone logged out, carts emptied after each deploy | Keep them in Redis or the database (or signed cookies / JWT with a stable secret) so either slot can serve any user |
| Websockets | Connections drop when the old slot stops | Clients reconnect automatically (socket.io does); keep `DRAIN_SECONDS` short and accept one reconnect |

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
| No health check | "Deployed" while the site shows 502 | `HEALTH_PATH` checked on the new version before it gets traffic (blue/green) |
| `pm2 restart` / `systemctl restart` of the only copy | A few seconds of 502s on every push | Blue/green slots behind nginx (section 3b) |
| A notification worker or cron inside the app | Jobs run twice while two versions run | One separate worker process, restarted once per deploy (section 3b) |
| PM2 `PORT` ≠ nginx `proxy_pass` port (e.g. 3002 vs 3004) | 502 Bad Gateway | One number, used in both (and in `deploy.env`) |
| PM2 `script: 'npm', args: 'run start'` | Signals go to npm, not the app; cluster/zero-downtime reload doesn't work | Run the start file directly (template comments list Next.js, NestJS, Express) |
| Relative log paths in PM2, no `pm2 save` / `pm2 startup` | Logs land in odd places; app doesn't come back after a reboot | Absolute paths in `shared/logs`, `pm2 save` + `pm2 startup` + `pm2-logrotate` |

### Cutting over from the old setup (in this order)

1. Run the setup script; copy the live `.env` and the uploads folder into `/srv/myapp/shared/` and `chown -R deploy:deploy` them.
2. Set `HEALTH_PATH` (a route that **exists**; add `/api/health` or use `/` until then), the slot ports (`BLUE_PORT`/`GREEN_PORT`, free on the server) or, with `SWITCH_MODE=restart`, `PORT` (the one nginx proxies to), and, if node came from nvm, `PATH` in `deploy.env` (hooks and SSH commands don't read `.bashrc`).
3. Stop the old process **if it ran as root**: `sudo pm2 delete myapp && sudo pm2 save && sudo pm2 unstartup`. Otherwise it keeps the port, the new app can't start (EADDRINUSE), and every deploy rolls back.
4. Run the first deploy (`deploy.sh deploy main` as `deploy`, or push), check the site, then `pm2 save` + `pm2 startup` as `deploy`.
5. Put the `upstream` block with the include in the nginx site (`proxy_pass http://myapp;`), `sudo nginx -t && sudo systemctl reload nginx`. Keep the old folder until the new setup has run for a few days.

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

**Migration files are the only source of truth.** Tables, columns, indexes, RLS policies, functions and triggers change only through migration files committed to git. A column added in the Supabase table editor or SQL editor, or SQL the AI ran through an MCP server or CLI, exists in one database only: the next deploy fails, or new code hits a missing column in production.
- **Never edit or delete a migration that has run on any shared database** (staging, production, a teammate's dev project), whatever the tool. The tool records it as applied and never runs it again, so production silently keeps the old schema. To change it, add a new migration.
- **Changed something in the dashboard?** Capture it as a new migration before the next deploy, then commit it:
  - Supabase CLI: `supabase db pull` writes the remote schema changes into a new file under `supabase/migrations`; `supabase db diff -f <name>` saves a diff as a migration; `supabase migration list` shows local files next to what each database has applied. Flags for choosing the remote database changed between CLI versions (`--linked` vs `--remote`): check `supabase <command> --help`.
  - Prisma: put the same change in `schema.prisma`, create the migration on the dev database (`prisma migrate dev --name <name>`), then mark it as already applied on the database that has it (`prisma migrate resolve --applied <full_folder_name>`) so deploy doesn't run it twice (Prisma's "patching and hotfixing" guide). `prisma db pull` shows what the database really has; `prisma migrate diff` prints the SQL between two states (its flags changed between major versions: check `--help`).
  - Drizzle: `drizzle-kit pull` to see the real schema, then a new generated migration.
- **Drift check before deploy:** `prisma migrate status` (or `supabase migration list`) against staging/production from CI shows pending, failed or unknown migrations. Anything unexpected: stop and show the user.
- **If Prisma reports drift and offers to reset the database ("all data will be lost"), stop and tell the user.** Accept a reset only on a throwaway local database; on anything else, capture the drift as above.
- RLS policies made in the dashboard are invisible in code review: pull them into a migration too (the policy rules themselves are `security-engineer`'s).

**Big live tables (Speed tier M and up, or any table with a few million rows):** most `ALTER TABLE` statements take Postgres's strongest lock (ACCESS EXCLUSIVE). Even a fast one waits behind a long-running query, and while it waits every read and write on that table queues behind it: the site is down during a "zero-downtime" deploy.

| Change | Safe way (Postgres) |
|---|---|
| Any DDL on a busy table | Start the migration with `SET lock_timeout = '5s';` so it fails fast instead of queueing everyone; retry at a quiet time |
| Add a column | Nullable, or with a constant default (no table rewrite on Postgres 11+). A volatile default (`gen_random_uuid()`, `now()`) rewrites the table: add the column empty, backfill, then set the default |
| Add a foreign key or `CHECK` | `ADD CONSTRAINT … NOT VALID`, then `VALIDATE CONSTRAINT` in a separate statement or migration (validation doesn't block writes) |
| Make a column `NOT NULL` | Add `CHECK (col IS NOT NULL) NOT VALID`, `VALIDATE` it, then `SET NOT NULL` (Postgres 12+ skips the full scan), then drop the check |
| Change a column's type | Usually rewrites the whole table: add a new column, backfill, switch the code, drop the old one later (expand → contract) |
| Add an index | `CREATE INDEX CONCURRENTLY` (not inside a transaction; in Prisma/Drizzle put it in its own migration file; check how your tool runs it) |
| Backfill data | In batches of a few thousand rows, repeated until 0 rows change, as a job outside the deploy |

```sql
SET lock_timeout = '5s';
ALTER TABLE orders ADD CONSTRAINT orders_customer_fk
  FOREIGN KEY (customer_id) REFERENCES customers(id) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT orders_customer_fk;

-- one backfill batch (Postgres UPDATE has no LIMIT); run again until it updates 0 rows
UPDATE orders SET status_v2 = status
WHERE id IN (SELECT id FROM orders WHERE status_v2 IS NULL LIMIT 5000);
```

Tested on Postgres 16. With Prisma or Drizzle, edit the generated SQL migration file before applying it. MySQL behaves differently: add `ALGORITHM=INPLACE, LOCK=NONE` to the `ALTER TABLE` so MySQL refuses instead of locking, and check your version's online DDL docs.

**MySQL (and MariaDB) migrations, three more traps:**
- **Even an instant or online `ALTER` needs a metadata lock.** If any open transaction has read the table (a long report, an idle session left in a transaction), the `ALTER` waits, and every new query on that table queues behind it: the app hangs. `lock_wait_timeout` defaults to one year (31536000). Start each MySQL migration with `SET SESSION lock_wait_timeout = 5;` and retry at a quiet time if it fails.
- **DDL isn't transactional.** A Prisma migration with five statements that fails on the third leaves two applied. Keep one DDL change per migration where you can; if one fails halfway, fix the schema by hand to match the file and mark it with `prisma migrate resolve` (check the current docs), never re-run it blindly.
- **`CHECK` constraints:** Prisma's schema can't express them. Add them in a `prisma migrate dev --create-only` migration (`ALTER TABLE payslips ADD CONSTRAINT payslips_net_nonneg CHECK (net_piasters >= 0);`). MySQL enforces CHECK only from 8.0.16 (older versions parse and ignore it); check later generated migrations don't drop them.
- **Deadlocks are normal in InnoDB** and must be retried, not shown as a 500. Wrap money and stock transactions in a small retry (Prisma reports them as `P2034`, MySQL as error 1213):

```js
export async function withTxRetry(run, attempts = 3) {      // run = () => prisma.$transaction(async (tx) => { … })
  for (let i = 1; ; i++) {
    try { return await run(); }
    catch (e) {
      const retryable = e?.code === 'P2034' || /\b1213\b|deadlock/i.test(String(e?.message));
      if (!retryable || i >= attempts) throw e;
      await new Promise((r) => setTimeout(r, 40 * 2 ** i + Math.random() * 40));
    }
  }
}
```

Tested on MySQL 8.4 with Prisma 6.19: with a transaction holding a read on the table, `ALTER … ALGORITHM=INSTANT` under `lock_wait_timeout = 5` failed after 5 s (error 1205); without it, a plain `SELECT count(*)` from a third session waited 13 s behind the queued `ALTER`; `CHECK (amount_piasters >= 0)` and `CHECK (status in (…))` refused bad rows (error 3819); two transactions updating two rows in opposite order failed one with `P2034`, and with `withTxRetry` both completed. The whole transaction is re-run, so keep its body free of outside calls (send emails after it commits).

**MySQL character set for Arabic:** create the database with `CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci` (MySQL 8 default; MariaDB names differ, check its docs). Databases from cPanel, old MariaDB or a migrated server are often `latin1` or 3-byte `utf8`/`utf8mb3`. Check with `SHOW CREATE DATABASE app;` and `SELECT table_name, table_collation FROM information_schema.tables WHERE table_schema = 'app';`, and insert `'متجر 😀'` in a smoke test. Tested on MySQL 8.4: a `latin1` column refuses the Arabic ("Incorrect string value", or stores `????` when strict mode is off), a `utf8mb3` column takes Arabic but refuses the emoji, and a `mysql` client or import script connected as `latin1` stores double-encoded text silently (`--default-character-set=utf8mb4` on the CLI and in dumps). `_ci` collations make unique keys case-insensitive (`A@example.com` and `a@example.com` collide), which is usually what you want for emails and codes.

**Read every generated migration before it runs anywhere with real data.** Migration tools compare two schemas; they don't know your intent. Open the `.sql` file and look for `DROP COLUMN`, `DROP TABLE`, `DROP TYPE` and `ALTER … TYPE`. Any drop you didn't plan is a stop: fix the migration, don't apply it.
- **A rename in the schema file can become drop + add.** Renaming `phone` to `mobile` in `schema.prisma` is generated as dropping `phone` and adding an empty `mobile` (Prisma's "customizing migrations" guide covers this case; check your SQL), so every customer's phone is gone after `migrate deploy`. Either keep the column and rename only the field (`mobile String? @map("phone")`, no migration at all), or create the migration without applying it (`prisma migrate dev --create-only`), replace the drop/add with `ALTER TABLE "Customer" RENAME COLUMN "phone" TO "mobile";`, then apply. If old and new app versions run together during the deploy, a rename breaks the old one: use expand → contract (add `mobile`, write both, backfill, switch reads, drop `phone` in a later deploy).
- **drizzle-kit asks** whether a column or table was created or renamed from another one when `generate` sees one disappear and one appear. Answer "renamed" for a rename; "created" drops the old one with its data. Read the generated SQL afterwards anyway.
- **A new required field on a table that already has rows** fails ("added the required column … without a default value"). Don't fix it with a reset, `@default("")` or a fake value that hides missing data: add it nullable, backfill real values (in batches on big tables, above), then make it required in a later migration. A constant default is fine only when that default is really true for old rows (e.g. `is_archived false`).
- **Never `prisma db push --accept-data-loss`, `migrate reset` or `drizzle-kit push` against a database with real data**: they apply drops without a migration file to review.

Tested on Postgres 16: `ALTER TABLE … RENAME COLUMN` keeps the values. The Prisma and drizzle-kit behaviour above was not run here; whatever the version does, reading the generated SQL catches it.

**Changing an enum or status set on live data (Postgres).**
- **Adding a value is safe**: `ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'out_for_delivery';`. On Postgres 12+ it may run inside a transaction, but the new value can't be **used** until that transaction commits (Postgres 16: "unsafe use of new value … New enum values must be committed before they can be used"). So put the `ADD VALUE` in its own migration, and any `UPDATE`/insert/default that uses the value in a later one. Before Postgres 12 it can't run inside a transaction block at all.
- **Renaming a value** is `ALTER TYPE … RENAME VALUE 'paid' TO 'payment_received'` (Postgres 10+): instant, but the running app still writes and filters by `'paid'`, so it fails at once. Safer on a live app: add the new value, deploy code that reads both and writes the new one, update the rows in batches, then remove the old one.
- **Removing a value**: Postgres has no `DROP VALUE`. Move every row off it first, then swap the type: create the new enum, `ALTER TABLE orders ALTER COLUMN status TYPE order_status_new USING status::text::order_status_new`, drop the old type, rename the new one. Prisma generates a similar type swap when a value disappears from `schema.prisma`; it fails if any row still holds the value. A `text` column with a `CHECK` constraint is easier to change than an enum.
- Every filter, KPI and job that lists statuses by hand misses the new one: define the groups once (`OPEN_STATUSES`, `RELEASES_STOCK`) in code (`code-quality`). Old mobile builds show a generic label for a status they don't know (`mobile-engineer`).

Tested on Postgres 16: add value then use it in the same transaction (refused), add + commit then use (works), rename value, the type swap after moving the rows.

**MongoDB / Mongoose: old documents don't change when the schema does.** There is no migration step unless you write one. A new `required` field, a default you query on (`find({ status: 'active' })` skips old documents that have no `status`; Mongoose fills defaults on loaded documents, not in queries, aggregations or `.lean()` reads) or a renamed field needs a one-off backfill script; details in `speed-engineer` (references/stacks.md, MongoDB section).

**Reference data and the first owner in production.** `prisma migrate deploy` (and every tool's production command) does not run seeds. Rows production can't work without (roles and permissions, governorates with shipping fees, order statuses, payment methods, the single `settings` row) live only in `prisma/seed.ts`, so production starts empty: checkout finds no shipping zone, every permission check denies, `settings` is null and the page crashes. Then the AI runs the whole dev seed on production, with fake customers and `admin@example.com / 123456`.
- **Split the seeds.** Reference data goes in a migration as idempotent inserts (re-running changes nothing); a later change is a new migration or an admin edit, never a re-seed. The dev seed holds only fake demo data and refuses to run on a non-dev database (`assert-dev-db.mjs` below).

```sql
-- migrations/20261220_reference_governorates.sql
insert into governorates (code, name_ar, shipping_fee_piasters) values
  ('CAI', 'القاهرة', 5000),
  ('GIZ', 'الجيزة', 5000)
on conflict (code) do nothing;
```

- **The first owner account** is created once, by the owner: a one-off script run from their machine or CI with the email as an argument (it creates the user with no password and gives the owner role), or an invite. They set the password through the normal reset/invite link. Never a hard-coded password in the seed or the code, never a public "make me admin" route, never a role field accepted at signup. The script refuses if an owner already exists.

Tested on Postgres 16: the governorates insert run twice leaves 2 rows.

**Production stays out of reach of dev machines, previews and AI agents.** The common way a live database gets wiped: a local `.env` or a linked CLI points at production, and a developer or an AI agent runs `prisma migrate reset`, `supabase db reset --linked`, a seed script or a test suite that empties tables.
- Local `.env` files, preview deployments and the AI agent's environment never hold the production database URL or service-role/secret keys. Previews use a dev database or a per-PR branch (Neon/Supabase branching). On Vercel and similar platforms, check which environments each variable is ticked for: a variable added for all environments reaches every preview.
- The Supabase CLI on a developer's machine is linked to the **dev** project. Production migrations run from CI, which holds the production access token and project ref as secrets.
- Reset and seed scripts refuse to run unless the database is a known dev one:

```js
// scripts/assert-dev-db.mjs: run before any reset/seed/truncate script
const SAFE_HOSTS = ["localhost", "127.0.0.1", "[::1]", "db"]; // "db" = the Compose service name
const DEV_MARKERS = ["your-dev-project-ref"]; // dev Supabase project ref / dev Neon branch host

const raw = process.env.DATABASE_URL ?? "";
let url;
try { url = new URL(raw); } catch { url = null; }
const host = url?.hostname ?? "";
const user = decodeURIComponent(url?.username ?? ""); // Supabase's pooler puts the project ref in the user name
const isDev =
  SAFE_HOSTS.includes(host) ||
  DEV_MARKERS.some((m) => host.includes(m) || user.includes(m));

if (!url || !isDev || process.env.NODE_ENV === "production") {
  console.error(`Refusing: DATABASE_URL host "${host || "(none)"}" is not a known dev database.`);
  process.exit(1);
}
```

```json
"db:reset": "node --env-file=.env scripts/assert-dev-db.mjs && prisma migrate reset",
"db:seed": "node --env-file=.env scripts/assert-dev-db.mjs && prisma db seed"
```

Load the same env file the command itself reads (`--env-file` needs Node 20.6+). It is an allow-list on purpose: matching only the production host fails on Supabase's pooler, whose host name is shared by many projects. Tested with Node 24 against localhost, Compose, direct Supabase and pooler URLs for a dev and a production project, an empty and a malformed URL, and `NODE_ENV=production`.
- **Deletion protection on** where the provider offers it (the owner's step; check its current docs for the name and what it covers): RDS and Cloud SQL "deletion protection", MongoDB Atlas "termination protection", Neon protected branches, bucket versioning on S3 or Backblaze B2 (and object lock for backups; check whether your storage offers them). It stops a deleted database or bucket, not a bad `DELETE` inside it; that is what backups and section 4b of operations.md are for.

**Managed and serverless databases:**

| Database | Backups you get (check the plan) | What's still on the user |
|---|---|---|
| Supabase | Daily backups on paid plans; PITR as an add-on | Free plan: little or no backup access and the project pauses when idle (check the current plan); transaction pooler for serverless, session pooler for migrations and CI (below); branching for previews |
| Neon | Point-in-time restore window by plan; branches | Use the pooled connection string for serverless; a branch per PR preview |
| PlanetScale | Automatic backups; branches + deploy requests for schema changes | Follow their schema-change flow instead of running migrations straight on main |
| Turso (libSQL) | Check the current plan | Embedded replicas need their own sync settings |
| AWS RDS / Aurora | Automated backups + PITR (retention you set) | Set retention; test a restore to a new instance; RDS Proxy for Lambda |
| MongoDB Atlas | Cloud backups on dedicated tiers | Free/shared tiers: check what's included |

Serverless functions (Vercel, Netlify, Lambda) open many short connections: use the provider's **pooler** URL for the app and the **direct** URL for migrations.

**Supabase's direct host (`db.<ref>.supabase.co`) is IPv6-only** unless the paid IPv4 add-on is on. GitHub-hosted runners and many IPv4-only VPSs can't reach it, so `prisma migrate deploy` in CI fails with `ENETUNREACH` or "can't reach database server". Use:
- **App on serverless:** the transaction pooler (pooler host, port 6543), with prepared statements off (Prisma `pgbouncer=true`, postgres.js `prepare: false`; `speed-engineer` stacks.md).
- **Migrations, CI and long-running servers:** the session pooler (pooler host, port 5432), or the direct host only where IPv6 works or the IPv4 add-on is on.
- Copy the exact strings from the project's Connect dialog; host names and options change, so check them there rather than from memory.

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
| `github-actions-deploy-vps.yml` | Checks, then build in CI + upload + switch (default), or build on the server, or build a Docker image to GHCR; pinned host key, concurrency, public health check |
| `deploy.sh` | Server deploy: releases, `npm ci`/composer/pip by `STACK` (or `--artifact`), migrate, `SWITCH_MODE` bluegreen/reload/restart, health check before traffic, rollback, prune, `list`, `flock`, keeps old Next.js chunks, restarts the worker once |
| `deploy-docker.sh` + `compose.deploy.yml` | Blue/green containers: pull the SHA tag, migrate in a one-off container, start on the idle port, check, switch nginx, stop the old, prune this app's old images, `rollback`/`list` |
| `setup-push-to-deploy.sh` | One-time server setup: deploy user, folders, bare repo + hook (optional), nginx upstream file, narrow sudoers rules, printed next steps |
| `ecosystem.config.js` | PM2: blue/green slot apps (or one cluster/fork app), start file directly, absolute logs with ISO UTC timestamps, memory limit, optional separate worker |
| `app.service` | systemd unit: deploy user, `EnvironmentFile`, `Restart=always`, start commands per stack; template-unit notes for blue/green slots |
| `nginx-site.conf` | `upstream` + the one-line include deploy.sh rewrites, www→apex, HTTP→HTTPS, websockets, body size, gzip, `/_next/static` from the shared folder, Certbot lines |
| `backup-db.sh` / `restore-db.sh` | Backups and restore tests (operations.md section 3) |
| Dockerfile / Compose | Already in recipes.md sections 1–3 |

**Fill placeholders from the project, never invent them:** `__APP_NAME__` from `package.json` name or the existing PM2/systemd name; `__PORT__` (reload/restart modes) from the existing PM2 `env.PORT` / `.env` / nginx (and make them one number), blue/green slot ports that are free on the server; `__IMAGE__` = `ghcr.io/<owner>/<repo>` in lowercase; `__APP_DIR__` from the existing server path the user shared or `/srv/<app>`; `__DOMAIN__` from the nginx `server_name` or ask; `__START_SCRIPT__` from `scripts.start`. `HEALTH_PATH` must point at a route that exists (otherwise no deploy goes live): use the app's health route, add one (recipes.md section 8), or use `/` until it exists. If a value isn't in the repo or the conversation, ask, or leave the placeholder and list it in the owner's steps. In a sourced settings file (`deploy.env`, `backup.env`), quote values with spaces: `CHECK_SQL="select count(*) from orders"`.

---

## 9. Secrets during a deploy

- **The app's `.env` lives only on the server**: `/srv/myapp/shared/.env`, owner `deploy`, `chmod 600`, symlinked into each release (Docker: `env_file`). Never in git, the image, a GitHub secret "just in case", the CI log (no `echo`, no `cat .env`, no `set -x` around secrets) or the chat. GitHub holds only what the pipeline itself needs: the deploy SSH key, the pinned host key, the host/user, and what the CI build reads (public `NEXT_PUBLIC_*` values as environment variables, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` as a secret). `NEXT_PUBLIC_*` values are public by design; nothing secret goes there.
- **rclone config** (backups): `chmod 600`, owned by the backup user, with the narrowest scope (Drive `drive.file` in a dedicated folder, an S3/R2 key limited to one bucket). The `age`/`gpg` private key for restores stays off the server.
- **If the user pastes a secret into the chat:** don't repeat it, don't write it into any file, and tell them to rotate it now (it is in the chat history). Rotate in this order and warn about the side effects:

| Secret | Rotate where | Side effect to tell them |
|---|---|---|
| Database password | The DB/provider, then `shared/.env`, then redeploy (or restart both slots) | Short errors if the app runs with the old password between the two steps: change the provider first, update `.env`, deploy right away |
| Auth/session secret (`NEXTAUTH_SECRET`, `AUTH_SECRET`, `JWT_SECRET`, Laravel `APP_KEY`) | `shared/.env` + deploy | Everyone is logged out; Laravel `APP_KEY` also breaks data encrypted with it (re-encrypt first) |
| SMTP / email API key | The provider, then `.env` | Emails fail until the new key is in place |
| VAPID keys (web push) | Generate a new pair, `.env` + deploy | Existing push subscriptions stop working; users must allow notifications again |
| OAuth client secret / refresh tokens (Google, rclone) | Revoke in the provider's console/account, create new ones, update `.env` / `rclone config` | Users or the backup job must sign in / authorize again |
| Payment, AI and other API keys | Roll in the provider dashboard (most allow two active keys for a smooth switch) | Calls fail with the old key once it is revoked |
| Deploy SSH key | New key pair, replace in `authorized_keys` and the GitHub secret, delete the old line | None if done in that order |

  Who could have used it, and what else leaked, is a security incident: hand that part to `security-engineer` (if installed).
