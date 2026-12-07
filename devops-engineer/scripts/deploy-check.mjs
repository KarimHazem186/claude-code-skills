#!/usr/bin/env node
// deploy-check.mjs: part of the devops-engineer skill.
// READ-ONLY. Scans a project for common deployment and production-readiness problems:
// env/secrets handling, runtime pinning, Dockerfile and Compose mistakes, CI/CD pipeline risks,
// health checks and error tracking. It never changes a file, never connects to a server and
// needs no packages. It never prints secret values (only file:line and the variable name).
//
// How to run (Node 18+):
//   node <skill>/scripts/deploy-check.mjs [project-folder] [--max=15]
//
// It finds patterns, not everything: backups, alerts, DNS and server settings live outside the
// repo and must be checked by hand. A finding can be a false positive; read the file first.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const MAX = Number((args.find((a) => a.startsWith('--max=')) ?? '--max=15').split('=')[1]) || 15;
const SKIP = new Set(['node_modules', '.git', '.next', '.nuxt', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo', '.svelte-kit', 'vendor', '.venv', 'venv', '__pycache__']);

const files = [];
(function walk(dir, depth = 0) {
  if (depth > 8) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, depth + 1); }
    else files.push(p);
  }
})(root);
const rel = (f) => path.relative(root, f).split(path.sep).join('/');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const exists = (r) => fs.existsSync(path.join(root, r));
const byName = (re) => files.filter((f) => re.test(rel(f)));

const findings = new Map();
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  findings.get(rule).items.push({ where, text: String(text).replace(/\s+/g, ' ').trim().slice(0, 140) });
}
const SECRETY = /(SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|API_KEY|ACCESS_KEY|SERVICE_ROLE|DATABASE_URL|DB_URL|DSN|CREDENTIALS)/i;

// ------------------------------------------------------------------ detect
let pkg = {};
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || '{}'); } catch {}
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
const isNext = Boolean(deps.next);
const hosting = [
  ['vercel.json', 'Vercel'], ['netlify.toml', 'Netlify'], ['fly.toml', 'Fly.io'], ['render.yaml', 'Render'],
  ['railway.json', 'Railway'], ['railway.toml', 'Railway'], ['Procfile', 'Heroku-style Procfile'], ['app.yaml', 'Google App Engine'],
  ['serverless.yml', 'Serverless Framework'], ['ecosystem.config.js', 'PM2'], ['Caddyfile', 'Caddy'],
].filter(([f]) => exists(f)).map(([, n]) => n);
const dockerfiles = byName(/(^|\/)Dockerfile(\.[\w-]+)?$/);
const composeFiles = byName(/(^|\/)(docker-)?compose(\.[\w-]+)?\.ya?ml$/);
const workflows = byName(/^\.github\/workflows\/.+\.ya?ml$/).concat(byName(/(^|\/)\.gitlab-ci\.yml$/), byName(/(^|\/)bitbucket-pipelines\.yml$/), byName(/(^|\/)Jenkinsfile$/), byName(/^\.circleci\/config\.yml$/));
const iac = byName(/\.tf$|(^|\/)Pulumi\.ya?ml$|(^|\/)cdk\.json$|(^|\/)template\.ya?ml$/);
const k8s = byName(/(^|\/)(k8s|kubernetes|helm|charts)\//);
const nginx = byName(/nginx.*\.conf$|(^|\/)nginx\/.+\.conf$/);
const lockfile = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock'].find(exists);

// ------------------------------------------------------------------ 1. env and secrets
const gitignore = read(path.join(root, '.gitignore'));
const envFiles = files.filter((f) => /^\.env(\..+)?$/.test(path.basename(f)) && !/\.(example|sample|template)$/.test(f));
let tracked = [];
try { tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n'); } catch {}
for (const f of envFiles) {
  const r = rel(f);
  if (tracked.includes(r)) add('env-file-in-git', 'Critical', 'A real .env file is committed to git: every secret in it must be rotated, then the file removed from git and ignored.', r);
}
if (pkg.name !== undefined || envFiles.length) {
  if (!/(^|\n)\s*\.env/.test(gitignore)) add('env-not-ignored', 'High', '.gitignore does not cover .env files: a secret can be committed by accident. Add ".env*" and "!.env.example".', '.gitignore');
}
// env vars used in code vs documented
const codeFiles = files.filter((f) => /\.(ts|tsx|js|mjs|cjs|jsx|vue|svelte|py|go)$/.test(f) && !/(\.test\.|\.spec\.|__tests__)/.test(f));
const used = new Map();
for (const f of codeFiles) {
  read(f).split('\n').forEach((l, i) => {
    for (const m of l.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)|process\.env\[['"]([A-Z][A-Z0-9_]+)['"]\]|import\.meta\.env\.([A-Z][A-Z0-9_]+)|os\.environ(?:\.get)?\(?\[?['"]([A-Z][A-Z0-9_]+)['"]|os\.Getenv\("([A-Z][A-Z0-9_]+)"\)/g)) {
      const name = m.slice(1).find(Boolean);
      if (!['NODE_ENV', 'PORT', 'HOSTNAME', 'CI', 'VERCEL', 'VERCEL_ENV', 'VERCEL_URL', 'NEXT_RUNTIME', 'NEXT_PHASE', 'TZ'].includes(name) && !used.has(name)) used.set(name, `${rel(f)}:${i + 1}`);
    }
    if (/(NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_)\w*(SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|DATABASE_URL)/.test(l))
      add('secret-in-public-env', 'Critical', 'A secret-looking variable has a public prefix: it is bundled into the browser code for anyone to read.', `${rel(f)}:${i + 1}`, l.match(/(NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_)\w+/)[0]);
  });
}
const exampleFile = ['.env.example', '.env.sample', '.env.template'].find(exists);
if (used.size) {
  if (!exampleFile) add('no-env-example', 'Medium', 'No .env.example: the next person (or server) won\'t know which variables to set. List every variable with a placeholder.', '(project root)', [...used.keys()].slice(0, 12).join(', '));
  else {
    const doc = read(path.join(root, exampleFile));
    for (const [name, where] of used) if (!new RegExp(`(^|\\n)\\s*(export\\s+)?${name}\\s*=`).test(doc)) add('env-var-undocumented', 'Medium', `Variable used in code but missing from ${exampleFile}: a deploy without it may fail at runtime.`, where, name);
  }
  const hasEnvSchema = codeFiles.some((f) => /createEnv\(|envSchema|z\.object\([^)]*process\.env|\.parse\(process\.env\)|envalid|@t3-oss\/env/.test(read(f)));
  if (!hasEnvSchema && used.size >= 3) add('no-env-validation', 'Low', 'Env vars are not validated at startup: a missing one fails on a user request instead of failing the deploy. Validate with a schema at boot.', '(code)');
}

// ------------------------------------------------------------------ 2. runtime and build
if (pkg.name !== undefined) {
  if (!lockfile) add('no-lockfile', 'High', 'No lockfile: each install can pull different versions, so builds are not reproducible. Commit package-lock.json / pnpm-lock.yaml / yarn.lock.', 'package.json');
  const pinned = pkg.engines?.node || exists('.nvmrc') || exists('.node-version') || exists('.tool-versions') || dockerfiles.some((f) => /FROM\s+node:\d/.test(read(f)));
  if (!pinned) add('node-not-pinned', 'Medium', 'Node version not pinned (engines, .nvmrc or a Docker tag): the host may build with a different Node and break.', 'package.json');
  if (!pkg.scripts?.build && isNext) {
    const platformBuilds = hosting.some((h) => /Vercel|Netlify/.test(h));
    add('no-build-script', platformBuilds ? 'Low' : 'High', platformBuilds ? 'No "build" script: the platform preset runs next build, but CI, Docker and other hosts need "build": "next build".' : 'No "build" script in package.json: CI, Docker and most hosts can\'t build the app.', 'package.json');
  }
}

// ------------------------------------------------------------------ 3. Dockerfile
const dockerignore = read(path.join(root, '.dockerignore'));
for (const f of dockerfiles) {
  const src = read(f), r = rel(f), lines = src.split('\n');
  if (!dockerignore) add('no-dockerignore', 'High', 'No .dockerignore: .env files, .git and node_modules can end up inside the image.', r);
  else if (!/(^|\n)\s*\.env/.test(dockerignore)) add('dockerignore-misses-env', 'High', '.dockerignore does not exclude .env files: secrets can be baked into the image.', '.dockerignore');
  // Earlier build stages (FROM node:22 AS deps) can be reused as a base (FROM deps AS build): not an image tag.
  const stages = new Set([...src.matchAll(/^\s*FROM\s+(?:--platform=\S+\s+)?\S+\s+AS\s+(\S+)/gim)].map((m) => m[1].toLowerCase()));
  lines.forEach((l, i) => {
    const n = `${r}:${i + 1}`;
    const from = l.match(/^\s*FROM\s+(?:--platform=\S+\s+)?([^\s]+)/i);
    if (from && !/^(scratch|\$\{?\w+\}?)$/.test(from[1]) && !stages.has(from[1].toLowerCase())) {
      const image = from[1];
      if (!image.includes(':') && !image.includes('@')) add('image-not-pinned', 'Medium', 'Base image without a tag uses "latest": builds change without warning. Pin a version (node:22-alpine).', n, l);
      else if (/:latest$/.test(image)) add('image-not-pinned', 'Medium', 'Base image pinned to "latest": builds change without warning. Pin a version.', n, l);
    }
    if (/^\s*(ARG|ENV)\s+\w*/i.test(l) && SECRETY.test(l.split(/\s+/)[1] ?? '') && !/NEXT_PUBLIC_|VITE_/.test(l))
      add('secret-in-image', 'Critical', 'Secret passed as ARG/ENV in the Dockerfile: it stays in the image history. Pass secrets at runtime (env vars) or with BuildKit --secret.', n, (l.split(/\s+/)[1] ?? '').replace(/=.*/, ''));
    if (/^\s*RUN\s+.*\bnpm install\b(?!\s+-g)/.test(l)) add('npm-install-in-build', 'Low', 'npm install in the image build: use npm ci so the lockfile is respected.', n, l);
  });
  if (!/^\s*USER\s+(?!root\b)\S+/im.test(src) && !/distroless.*nonroot|chainguard/i.test(src)) add('container-runs-as-root', 'High', 'The container runs as root: a bug in the app gives an attacker root in the container. Add a non-root USER.', r);
  if (!/HEALTHCHECK/i.test(src)) add('no-healthcheck', 'Low', 'No HEALTHCHECK in the image (fine if the platform or compose defines one).', r);
  if (isNext && !/standalone/.test(src)) {
    const conf = byName(/(^|\/)next\.config\.(js|mjs|ts|cjs)$/).map(read).join('\n');
    if (!/output\s*:\s*['"]standalone['"]/.test(conf)) add('next-not-standalone', 'Medium', 'Next.js in Docker without output: "standalone": the image carries all node_modules (large, slow deploys).', r);
  }
}

// ------------------------------------------------------------------ 4. Compose
for (const f of composeFiles) {
  const src = read(f), r = rel(f), lines = src.split('\n');
  lines.forEach((l, i) => {
    const n = `${r}:${i + 1}`;
    const port = l.match(/^\s*-\s*["']?(?:(\d+\.\d+\.\d+\.\d+):)?(\d+):(\d+)/);
    if (port && ['5432', '3306', '27017', '6379', '9200', '5672', '15672', '8080'].includes(port[3]) && port[1] !== '127.0.0.1')
      add('db-port-public', 'Critical', 'A database/cache/admin port is published on all interfaces: Docker bypasses ufw, so it is open to the internet. Remove the port or bind to 127.0.0.1.', n, l);
    if (/^\s*image:\s*\S+:latest\s*$/.test(l) || /^\s*image:\s*[^:\s]+\s*$/.test(l)) add('compose-image-latest', 'Low', 'Image without a fixed tag: a restart can pull a different version and rollbacks are unclear. Use a version or the git SHA.', n, l);
    const kv = l.match(/^\s*-?\s*([A-Z][A-Z0-9_]*)\s*[:=]\s*["']?([^"'\s$#{][^"'\s]*)["']?\s*$/);
    if (kv && SECRETY.test(kv[1]) && kv[2].length >= 6 && !/^(changeme|example|placeholder|xxx+|your[-_]?)/i.test(kv[2]))
      add('secret-in-compose', 'High', 'A secret value is written in the compose file (in git). Use env_file pointing to a file that is not in git, or the platform\'s secrets.', n, kv[1]);
  });
  const services = (src.match(/^\s{2}[\w-]+:\s*$/gm) ?? []).length;
  if (services && !/restart:\s*(always|unless-stopped|on-failure)/.test(src)) add('no-restart-policy', 'Medium', 'No restart policy: after a crash or a server reboot the app stays down. Add restart: unless-stopped.', r);
  if (!/max-size/.test(src)) add('logs-unbounded', 'Low', 'No log size limit: container logs can fill the disk. Set logging options max-size / max-file.', r);
}

// ------------------------------------------------------------------ 5. CI/CD
if (!workflows.length && !hosting.some((h) => /Vercel|Netlify|Render|Railway/.test(h)))
  add('no-ci', 'Medium', 'No CI pipeline found: nothing checks a change (lint, types, tests, build) before it goes live.', '(project root)');
for (const f of workflows) {
  const src = read(f), r = rel(f);
  src.split('\n').forEach((l, i) => {
    const n = `${r}:${i + 1}`;
    if (/prisma\s+migrate\s+(dev|reset)|db\s+push\s+.*--(force|accept-data-loss)|migrate\s+reset|drizzle-kit\s+push|supabase\s+db\s+reset/.test(l))
      add('destructive-migration-in-ci', 'Critical', 'A development/destructive migration command runs in the pipeline: it can drop or reset production data. Use migrate deploy / generated migrations.', n, l);
    if (/^\s*-?\s*uses:\s*[\w.-]+\/[\w./-]+@(main|master|HEAD)\s*$/.test(l)) add('action-not-pinned', 'Medium', 'Third-party action pinned to a branch: its code can change under you. Pin a version tag (or a commit SHA for sensitive pipelines).', n, l);
    if (/\bnpm install\b(?!\s+-g)/.test(l)) add('npm-install-in-ci', 'Low', 'npm install in CI: use npm ci for reproducible installs.', n, l);
    if (/echo\s+.*\$\{\{\s*secrets\./.test(l)) add('secret-echoed', 'High', 'A secret is echoed in the pipeline: it can leak into logs. Pass it as an env var to the step instead.', n, l.replace(/secrets\.\w+/g, 'secrets.***'));
  });
  if (/pull_request_target/.test(src) && /ref:\s*\$\{\{\s*github\.event\.pull_request\.head/.test(src))
    add('pr-target-checkout', 'Critical', 'pull_request_target checks out the PR\'s code with repository secrets: anyone opening a PR can steal them.', r);
  if (/\.github\/workflows/.test(r) && !/^\s*permissions\s*:/m.test(src)) add('workflow-permissions', 'Low', 'No permissions: block in the workflow: the token gets broad default rights. Set the minimum (contents: read).', r);
}

// ------------------------------------------------------------------ 6. health, errors, proxy
const hasHealth = files.some((f) => /(^|\/)(app|pages|src\/app|src\/pages)\/api\/(health|healthz|status)(\/|\.)/.test(rel(f)))
  || codeFiles.some((f) => /['"`]\/(api\/)?(health|healthz|status)['"`]/.test(read(f)));
if (pkg.name !== undefined && !hasHealth) add('no-health-route', 'Medium', 'No health route (/health or /api/health): uptime checks and container health checks have nothing reliable to call.', '(code)');
if (pkg.name !== undefined && !Object.keys(deps).some((d) => /^@sentry\/|^@bugsnag\/|^@rollbar|^@highlight-run|^posthog|^@datadog|^newrelic|^@honeybadger/.test(d)))
  add('no-error-tracking', 'Low', 'No error-tracking package found: production errors are only visible if someone reads the logs. Consider Sentry or similar (ask before adding).', 'package.json');
for (const f of nginx) {
  const src = read(f), r = rel(f);
  if (/listen\s+443/.test(src) && /ssl_protocols[^;]*TLSv1(\.1)?\b(?!\.[23])/.test(src)) add('old-tls', 'High', 'Old TLS versions enabled (TLSv1/1.1). Allow TLSv1.2 and TLSv1.3 only.', r);
  if (/proxy_pass/.test(src) && !/client_max_body_size/.test(src)) add('nginx-body-size', 'Low', 'No client_max_body_size: Nginx rejects uploads over 1 MB by default. Match the app\'s upload limit.', r);
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
console.log('deploy-check (read-only) — ' + root);
console.log(`Detected: ${pkg.name !== undefined ? 'Node project' + (isNext ? ' (Next.js)' : '') : 'no package.json'} | lockfile: ${lockfile ?? 'none'} | hosting files: ${hosting.join(', ') || 'none'} | Dockerfiles: ${dockerfiles.length} | compose: ${composeFiles.length} | CI files: ${workflows.length} | IaC: ${iac.length ? 'yes' : 'no'} | Kubernetes: ${k8s.length ? 'yes' : 'no'}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm by hand: database backups and a tested restore, uptime check and alerts, HTTPS renewal, firewall/SSH on servers, who can roll back and how.');
