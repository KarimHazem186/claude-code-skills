#!/usr/bin/env node
// deploy-check.mjs: part of the devops-engineer skill.
// READ-ONLY. Scans a project for common deployment and production-readiness problems:
// env/secrets handling, runtime pinning, Dockerfile and Compose mistakes, CI/CD pipeline risks,
// health checks and error tracking, push-to-deploy scripts and git hooks (building in the live folder,
// prisma db push, npm install, SSH without host key checks), PM2 vs nginx ports and backup scripts
// (off-server copy, remote retention, encryption, failure alert), and time-zone traps (12-hour %I/%p timestamps,
// TZ set to a local zone for the whole app, toLocaleString without timeZone in server code). It never changes a file, never connects to a server and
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

// Printed lines come from scripts that may hold inline credentials: mask URL passwords, -p<password>
// and KEY=value style secrets before printing anything.
const redact = (t) => t
  .replace(/(:\/\/[^:/\s]+:)[^@\s]+@/g, '$1***@')
  .replace(/(\s-p)(?![\s$])\S+/g, '$1***')
  .replace(/(\b\w*(?:PASS(?:WORD)?|SECRET|TOKEN|API_KEY|PWD)\w*\s*[=:]\s*)['"]?[^\s'"]+/gi, '$1***');
const findings = new Map();
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  findings.get(rule).items.push({ where, text: redact(String(text)).replace(/\s+/g, ' ').trim().slice(0, 140) });
}
const SECRETY = /(SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|API_KEY|ACCESS_KEY|SERVICE_ROLE|DATABASE_URL|DB_URL|DSN|CREDENTIALS)/i;
// Browser-exposed env names. Always secret: SECRET/SERVICE_ROLE/PRIVATE/PASSWORD/DATABASE_URL.
// Server-only providers or *_TOKEN: secret unless the name says it is a public kind of key.
const PUBLIC_VAR = /\b(?:NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_)[A-Z0-9_]+/g;
const PUBLIC_SECRET = /SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|DATABASE_URL/;
const PUBLIC_SERVER_ONLY = /OPENAI|ANTHROPIC|GEMINI|GROQ|DEEPSEEK|RESEND|TWILIO|SENDGRID|MAILGUN|PAYMOB|_TOKEN$/;
// browser-by-design project tokens (Mixpanel, Cesium ion); not SENTRY: a public SENTRY_AUTH_TOKEN is a real leak (the DSN isn't a _TOKEN)
const KNOWN_PUBLIC = /ANON|PUBLISHABLE|MAPS|MAPBOX|FIREBASE_API_KEY|MIXPANEL|CESIUM/;
const DB_PORTS = ['5432', '3306', '27017', '6379', '9200', '5672', '15672', '8080'];
const LOOPBACK = /^(127\.0\.0\.1|::1|\[::1\]|localhost)$/;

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
const nginx = files.filter((f) => /nginx.*\.conf$|(^|\/)nginx\/.+\.conf$/.test(rel(f))
  || (/(\.conf|(^|\/)sites-(available|enabled)\/[^/]+)$/.test(rel(f)) && /\bserver\s*\{/.test(read(f)) && /proxy_pass|listen\s+\d/.test(read(f))));
// Deploy scripts and git hooks (server-side), PM2 configs, backup scripts
const hooks = byName(/(^|\/)(post-receive|post-update|pre-receive)$/);
const shellScripts = byName(/\.(sh|bash)$/);
const deployScripts = [...new Set(hooks.concat(shellScripts.filter((f) => /deploy|setup|release|hook|ship|update|provision/i.test(path.basename(f)) || /post-receive|pm2 (restart|reload|start)|\bgit\b[^\n]*\bcheckout\s+-f\b/.test(read(f)))))];
const pm2Files = byName(/(^|\/)(ecosystem|pm2)\.config\.(js|cjs|mjs|json)$/);
const backupScripts = shellScripts.filter((f) => /backup/i.test(path.basename(f)) || /\b(mysqldump|mariadb-dump|pg_dump|pg_dumpall|mongodump)\b/.test(read(f)));
// Lines that are code: drop full-line comments (# or //) and trailing " # comment" parts.
const codeLines = (src) => src.split('\n').map((raw, i) => ({ raw, i, l: raw.replace(/\s+#\s.*$/, '') })).filter((x) => !/^\s*(#|\/\/)/.test(x.raw));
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
  // PM2 ecosystem files read deploy settings (e.g. SWITCH_MODE from deploy.sh), not app variables
  if (/(^|\/)(ecosystem|pm2)\.config\.(js|cjs|mjs)$/.test(rel(f))) continue;
  read(f).split('\n').forEach((l, i) => {
    for (const m of l.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)|process\.env\[['"]([A-Z][A-Z0-9_]+)['"]\]|import\.meta\.env\.([A-Z][A-Z0-9_]+)|os\.environ(?:\.get)?\(?\[?['"]([A-Z][A-Z0-9_]+)['"]|os\.Getenv\("([A-Z][A-Z0-9_]+)"\)/g)) {
      const name = m.slice(1).find(Boolean);
      if (!['NODE_ENV', 'PORT', 'HOSTNAME', 'CI', 'VERCEL', 'VERCEL_ENV', 'VERCEL_URL', 'NEXT_RUNTIME', 'NEXT_PHASE', 'TZ'].includes(name) && !used.has(name)) used.set(name, `${rel(f)}:${i + 1}`);
    }
    for (const v of new Set(l.match(PUBLIC_VAR) ?? [])) {
      if (PUBLIC_SECRET.test(v) || (PUBLIC_SERVER_ONLY.test(v) && !KNOWN_PUBLIC.test(v)))
        add('secret-in-public-env', 'Critical', 'A secret-looking variable or a server-only provider key (OpenAI, Gemini, Resend, Twilio, a *_TOKEN…) has a public prefix: it is bundled into the browser code for anyone to read and use on your bill. Move the call to the server and rotate the key.', `${rel(f)}:${i + 1}`, v);
    }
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
  const indent = (x) => x.match(/^\s*/)[0].length;
  // the key a list item belongs to (ports:, expose:, …): nearest earlier line with less indentation
  // (YAML allows the list at the same indentation as its key: "ports:\n- 5432")
  const parentKey = (i) => {
    for (let j = i - 1; j >= 0; j--) {
      if (!lines[j].trim() || /^\s*#/.test(lines[j])) continue;
      const d = indent(lines[j]) - indent(lines[i]);
      if (d < 0 || (d === 0 && !/^\s*-/.test(lines[j]))) return (lines[j].match(/^\s*-?\s*([\w-]+):/) ?? [])[1];
    }
  };
  lines.forEach((l, i) => {
    const n = `${r}:${i + 1}`;
    // list items (- "5432:5432") and inline lists (ports: ["5432:5432", "80:80"]); a bare "5432" publishes a random host port on all interfaces
    const inline = l.match(/^\s*ports:\s*\[([^\]]*)\]/);
    const ports = inline
      ? [...inline[1].matchAll(/["']?(?:(\d+\.\d+\.\d+\.\d+):)?(?:(\d+):)?(\d+)(?:\/\w+)?["']?\s*(?:,|$)/g)]
      : [l.match(/^\s*-\s*["']?(?:(\d+\.\d+\.\d+\.\d+):)?(\d+):(\d+)/)
         || (/^\s*-\s*["']?\d+(\/\w+)?["']?\s*$/.test(l) && parentKey(i) === 'ports' && [l, undefined, undefined, l.match(/\d+/)[0]])].filter(Boolean);
    if (ports.some((port) => DB_PORTS.includes(port[3]) && port[1] !== '127.0.0.1'))
      add('db-port-public', 'Critical', 'A database/cache/admin port is published on all interfaces: Docker bypasses ufw, so it is open to the internet. Remove the port or bind to 127.0.0.1.', n, l);
    // long syntax: - target: 5432 / published: 5432 / host_ip: 127.0.0.1 (keys in any order)
    const item = l.match(/^(\s*)-\s+[\w-]+:/);
    if (item && parentKey(i) === 'ports') {
      const block = [l.replace(/^(\s*)-/, '$1 ')];
      for (let j = i + 1; j < lines.length && (!lines[j].trim() || indent(lines[j]) > item[1].length); j++) block.push(lines[j]);
      const get = (k) => (block.join('\n').match(new RegExp(`^\\s*${k}:\\s*["']?([^"'\\s#]+)`, 'm')) ?? [])[1];
      if (DB_PORTS.includes(get('target')) && !LOOPBACK.test(get('host_ip') ?? ''))
        add('db-port-public', 'Critical', 'A database/cache/admin port is published on all interfaces: Docker bypasses ufw, so it is open to the internet. Remove the port or bind to 127.0.0.1.', n, `target: ${get('target')}${get('published') ? ', published: ' + get('published') : ''} (no host_ip: 127.0.0.1)`);
    }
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

// ------------------------------------------------------------------ 5b. push-to-deploy scripts, PM2, ports, backups
const DESTRUCTIVE = /prisma\s+migrate\s+(dev|reset)|db\s+push\s+.*--(force|accept-data-loss)|migrate\s+reset|drizzle-kit\s+push|supabase\s+db\s+reset/;
for (const f of [...new Set(deployScripts.concat(workflows))]) {
  const r = rel(f), isWorkflow = workflows.includes(f);
  for (const { l, i } of codeLines(read(f))) {
    const n = `${r}:${i + 1}`;
    if (/prisma\s+db\s+push\b/.test(l) && !(isWorkflow && DESTRUCTIVE.test(l)))
      add('prisma-db-push-deploy', 'High', 'prisma db push in a deploy script/hook/pipeline: it can drop columns or data to match the schema and keeps no migration history. Commit migrations and run prisma migrate deploy.', n, l);
    if (!isWorkflow && DESTRUCTIVE.test(l))
      add('destructive-migration-in-deploy', 'Critical', 'A development/destructive migration command runs on deploy: it can drop or reset production data.', n, l);
    if (!isWorkflow && /\bnpm\s+(install|i)\b(?!\s+(-g|--global)\b)/.test(l))
      add('npm-install-in-deploy-script', 'Medium', 'npm install in a deploy script: it ignores the lockfile, so production gets different versions than you tested. Use npm ci.', n, l);
    if (/StrictHostKeyChecking\s*[= ]\s*no\b|UserKnownHostsFile\s*[= ]\s*\/dev\/null/i.test(l))
      add('ssh-host-key-not-checked', 'High', 'SSH deploy with host key checking off: a fake server could receive your code and commands. Pin the server key (known_hosts from a GitHub secret) and use StrictHostKeyChecking=yes.', n, l);
  }
}
for (const f of deployScripts) {
  const src = read(f), code = codeLines(src).map((x) => x.l).join('\n'), r = rel(f);
  const inPlace = /\bgit\b[^\n]*\bcheckout\s+-f\b|\bgit\b[^\n]*--work-tree[^\n]*\bcheckout\b|\bgit\s+reset\s+--hard\b|\bgit\s+pull\b/.test(code);
  const builds = /\b(npm|pnpm|yarn)\s+(install|i|ci|run\s+build|build)\b|composer\s+install|pip\s+install|next\s+build/.test(code);
  const releases = /releases\/|ln\s+-s[fnT]*\s|mv\s+-T|current\b.*->|--artifact|docker\s+compose\s+(pull|up)/.test(code);
  if (inPlace && builds && !releases)
    add('build-in-live-folder', 'High', 'The deploy updates and builds inside the live folder (checkout -f / pull, then install/build): during the build the site is broken or mixed, a failed build leaves it broken, and there is no rollback. Build in a new release folder and switch a symlink (or build in CI).', r);
  if (/\|\|\s*(echo|true|:)\b/.test(code) && /pm2\s+(restart|reload|start)|systemctl\s+restart/.test(code)
      && codeLines(src).some(({ l }) => /(pm2\s+(restart|reload|start)|systemctl\s+restart)[^\n]*\|\|\s*(echo|true|:)/.test(l)))
    add('restart-failure-ignored', 'Medium', 'A failed restart is swallowed (|| echo / || true): the deploy reports success while the site is down. Let it fail and check a health URL after the restart.', r);
}
const pm2Ports = new Map();
for (const f of pm2Files) {
  const r = rel(f);
  for (const { l, i } of codeLines(read(f))) {
    const n = `${r}:${i + 1}`;
    if (/\bscript\s*:\s*['"](npm|yarn|pnpm)['"]/.test(l))
      add('pm2-script-npm', 'Medium', 'PM2 runs the app through npm (script: "npm"): signals go to npm instead of your app, so graceful/zero-downtime reloads and cluster mode don\'t work. Point script at the start file (e.g. node_modules/next/dist/bin/next with args "start", or dist/main.js).', n, l);
    for (const m of l.matchAll(/\bPORT['"]?\s*:\s*['"]?(\d{2,5})\b/g)) pm2Ports.set(m[1], n);
  }
}
const proxyPorts = new Map();
for (const f of nginx) {
  for (const { l, i } of codeLines(read(f))) {
    const m = l.match(/proxy_pass\s+https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0):(\d+)/) || l.match(/^\s*server\s+(?:localhost|127\.0\.0\.1):(\d+)/);
    if (m) proxyPorts.set(m[1], `${rel(f)}:${i + 1}`);
  }
}
if (pm2Ports.size === 1 && proxyPorts.size && !proxyPorts.has([...pm2Ports.keys()][0])) {
  const [port, where] = [...pm2Ports.entries()][0];
  add('pm2-nginx-port-mismatch', 'High', `PM2 starts the app on port ${port} but nginx proxies to ${[...proxyPorts.keys()].join(', ')}: nginx gets "connection refused" and users see 502 Bad Gateway. Use one port in both.`, where, `nginx: ${[...proxyPorts.values()].join(', ')}`);
}
for (const f of pm2Files) {
  // relative = a quoted path that doesn't start with "/", a __PLACEHOLDER__ or ${...}
  const hit = codeLines(read(f)).find(({ l }) => /\b(out_file|error_file|log_file)\s*:\s*['"`](?!\/|__|\$\{)/.test(l));
  if (hit) add('pm2-relative-logs', 'Low', 'PM2 log paths are relative: they end up wherever PM2 was started. Use absolute paths (and pm2-logrotate).', `${rel(f)}:${hit.i + 1}`, hit.l);
}
for (const f of backupScripts) {
  const code = codeLines(read(f)).map((x) => x.l).join('\n'), r = rel(f);
  const uploads = /rclone\s+(copy|copyto|move)\b|aws\s+s3\s+(cp|mv)\b|gsutil\s+cp\b|s3cmd\s+put\b|rsync\s/.test(code);
  if (!uploads) { if (!/rclone\s+sync\b/.test(code)) add('backup-only-local', 'Medium', 'The backup script keeps dumps only on this server: if the disk or server is lost, the backups go with it. Copy them off the server (rclone to Drive/S3/R2/B2).', r); continue; }
  if (!/rclone\s+(delete|purge)\b|--min-age|--max-age|lifecycle|find\s+.*-delete[\s\S]*rclone\s+sync/.test(code))
    add('backup-no-remote-retention', 'Low', 'Backups are copied off the server but old remote copies are never deleted: the remote fills up and old customer data stays forever. Add e.g. rclone delete --min-age 30d after the upload (or a bucket lifecycle rule).', r);
  if (!/\bage\s+(-r|-R|--recipient|-e)|\bgpg\b|openssl\s+enc|\bcrypt\b|--sse|server-side-encryption/.test(code))
    add('backup-not-encrypted', 'Low', 'Database dumps are uploaded without encryption: anyone with access to the Drive/bucket (or a leaked token) can read every customer record. Encrypt before upload (age/gpg with only the public key on the server) or use an rclone crypt remote.', r);
  if (!/curl\s|wget\s|hc-ping|healthchecks|mail\s|sendmail|telegram/i.test(code))
    add('backup-no-failure-alert', 'Low', 'Nothing alerts when the backup fails: it can stop for months unnoticed. Ping a heartbeat URL (Healthchecks.io-style) on success and on failure.', r);
}

// ------------------------------------------------------------------ 5c. time and time zones
// 12-hour clock (%I, %l, %p) in a `date +FORMAT` of a shell script or crontab: names don't sort, repeat
// every 12 hours (a later backup overwrites an earlier one) and don't say which zone.
const cronFiles = byName(/(^|\/)crontab(\.[\w-]+)?(\.txt)?$|(^|\/)cron\.d\/[^/]+$/);
for (const f of [...new Set(shellScripts.concat(hooks, cronFiles))]) {
  for (const { l, i } of codeLines(read(f))) {
    if (/\bdate\b[^\n]*\s['"]?\+['"]?[^\s'"]*%[Ilp]/.test(l)) {
      const backup = backupScripts.includes(f) || /backup|dump/i.test(l);
      add('twelve-hour-timestamp', backup ? 'Medium' : 'Low', 'A date format uses the 12-hour clock (%I/%p): file names stop sorting, a backup 12 hours later can overwrite an earlier one, and the zone is unclear. Use ISO 8601 UTC: date -u +%Y%m%dT%H%M%SZ.', `${rel(f)}:${i + 1}`, l);
    }
  }
}
// TZ set to a non-UTC zone for the whole app (Dockerfile ENV, compose, PM2 env, systemd Environment=)
const UTCISH = /^(:?UTC0?|Etc\/UTC|Etc\/GMT|GMT|Universal|Zulu|)$/i;
const tzTargets = [...dockerfiles, ...composeFiles, ...pm2Files, ...byName(/\.service$/)];
for (const f of tzTargets) {
  for (const { l, i } of codeLines(read(f))) {
    const m = l.match(/^\s*ENV\s+TZ[=\s]\s*["']?([^"'\s]+)/i) || l.match(/^\s*-?\s*["']?TZ["']?\s*[:=]\s*["']?([^"'\s,]+)/) || l.match(/^\s*Environment=["']?TZ=([^"'\s]+)/)
      || (pm2Files.includes(f) && l.match(/\bTZ['"]?\s*:\s*['"]([^'"]+)['"]/));
    if (m && !UTCISH.test(m[1]) && !/^\$|^__/.test(m[1]))
      add('app-tz-not-utc', 'Low', `TZ=${m[1]} for the whole app: server-side dates, logs and "today" logic now depend on this setting and break when it changes (another server, a container without it, DST). Keep the app in UTC and convert to the user's/business zone (IANA name) when displaying or computing day boundaries. Fine only for a tool that truly needs local time.`, `${rel(f)}:${i + 1}`, l);
  }
}
// toLocale*String() without a timeZone in server-only code: formats in the SERVER's zone (UTC on a server)
const serverOnly = (f) => /(^|\/)(api|server|scripts|jobs|cron|workers?)\/|(^|\/)route\.(t|j)sx?$|\.server\.(t|j)sx?$/.test(rel(f)) || /^\s*['"]use server['"]/.test(read(f));
for (const f of codeFiles.filter((x) => /\.(ts|tsx|js|mjs|cjs)$/.test(x) && serverOnly(x))) {
  for (const { l, i } of codeLines(read(f))) {
    const m = l.match(/\.toLocale(?:Date|Time)?String\(\s*(?:['"][\w-]+['"]|undefined|\[[^\]]*\])?\s*(?:,\s*\{[^}]*\})?\s*\)/);
    if (m && !/timeZone/.test(m[0]))
      add('server-tolocale-no-timezone', 'Low', 'toLocaleString/DateString/TimeString without a timeZone in server code: it prints the server\'s zone (UTC on a server, Cairo on your laptop), so emails, PDFs and reports show the wrong time or day. Pass { timeZone: <the user\'s or business IANA zone> }.', `${rel(f)}:${i + 1}`, m[0]);
  }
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
console.log(`Detected: ${pkg.name !== undefined ? 'Node project' + (isNext ? ' (Next.js)' : '') : 'no package.json'} | lockfile: ${lockfile ?? 'none'} | hosting files: ${hosting.join(', ') || 'none'} | Dockerfiles: ${dockerfiles.length} | compose: ${composeFiles.length} | CI files: ${workflows.length} | IaC: ${iac.length ? 'yes' : 'no'} | Kubernetes: ${k8s.length ? 'yes' : 'no'} | deploy scripts/hooks: ${deployScripts.length} | PM2: ${pm2Files.length} | nginx: ${nginx.length} | backup scripts: ${backupScripts.length}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm by hand: database backups and a tested restore, uptime check and alerts, HTTPS renewal, firewall/SSH on servers, who can roll back and how.');
