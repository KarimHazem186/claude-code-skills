#!/usr/bin/env node
// prod-check.mjs: part of the production-debugger skill.
// READ-ONLY. Scans a JS/TS project (Next.js, Express/Nest) for the usual reasons a bug shows up only in
// production or a fix "doesn't show" on the live site: local HEAD ahead of the deployed commit, unpushed
// commits, NEXT_PUBLIC_* values or defaults pointing to localhost (baked into the build), env vars used in code
// but missing from .env.example, server logs that print request bodies / users / headers / tokens, Next.js
// caching that can serve stale or shared data, long Cache-Control / immutable on HTML routes, a service worker
// without a versioning or skipWaiting strategy, and imports whose path case doesn't match the file on disk
// (works on Windows/macOS, breaks the Linux build).
// It never changes a file, never uses the network (git is called only with local read-only subcommands, no
// fetch) and needs no packages. It prints file:line, names and short hints only, never env values, secrets or
// personal data.
//
// How to run (Node 18+):
//   node <skill>/scripts/prod-check.mjs [project-folder] [--deployed=<commit>] [--max=15]
//   (--deployed <commit> also works)
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each finding.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
let deployed = null;
const positional = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a.startsWith('--deployed=')) deployed = a.slice(11);
  else if (a === '--deployed') deployed = args[++i] ?? null;
  else if (!a.startsWith('--')) positional.push(a);
}
const root = path.resolve(positional[0] ?? '.');
const MAX = Number((args.find((a) => a.startsWith('--max=')) ?? '--max=15').split('=')[1]) || 15;
const SKIP = new Set(['node_modules', '.git', '.next', '.nuxt', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo', '.svelte-kit', 'vendor', '.venv', 'venv', '__pycache__', '.output', '.expo', '.cache']);

// ------------------------------------------------------------------ files
const files = [];
(function walk(dir, depth = 0) {
  if (depth > 12) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, depth + 1); }
    else if (e.isFile()) files.push(p);
  }
})(root);
const rel = (f) => path.relative(root, f).split(path.sep).join('/');
const read = (f) => { try { const s = fs.statSync(f); return s.size > 1_500_000 ? '' : fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));
}
function callArgs(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length && i < openIdx + 4000; i++) {
    const c = src[i];
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return src.slice(openIdx, i + 1); }
  }
  return src.slice(openIdx, openIdx + 800);
}

const SRC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const isTest = (r) => /(\.|-)(test|spec|e2e)\.[cm]?[jt]sx?$|(^|\/)(__tests__|__mocks__|tests?|e2e|cypress|playwright|fixtures?|evals?)\//.test(r);
const SELF = path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const code = files.filter((f) => SRC_EXT.test(f) && path.resolve(f) !== SELF && !/\.d\.ts$|\.min\.js$/.test(f))
  .map((f) => { const raw = read(f); const r = rel(f); return { f, r, raw, src: stripComments(raw), test: isTest(r) }; });
const appCode = code.filter((c) => !c.test);

let pkg = {};
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || '{}'); } catch {}
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };

const findings = new Map();
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  const list = findings.get(rule).items;
  if (list.some((i) => i.where === where)) return;
  list.push({ where, text: String(text).replace(/\s+/g, ' ').trim().slice(0, 110) });
}
const info = [];

const isClient = (src) => /^\s*(['"])use client\1/m.test(src.slice(0, 400));
const isRouteHandler = (r) => /(^|\/)route\.(ts|js|mjs)$/.test(r) || /(^|\/)pages\/api\//.test(r);
const isServerish = (c) => !isClient(c.src) && (isRouteHandler(c.r) || /^\s*(['"])use server\1/m.test(c.src.slice(0, 400))
  || /(^|\/)(server|api|routes?|controllers?|middleware|lib\/server|services?)\//.test(c.r)
  || /\b(express|fastify|@nestjs|koa|next\/server|server-only)\b/.test(c.src.slice(0, 2000)) || /\(\s*(req|request)\s*[:,)]/.test(c.src) || /(^|\/)(server|index|app|main)\.(ts|js|mjs|cjs)$/.test(c.r));
const PER_USER = /\b(cookies|headers|draftMode)\s*\(\s*\)|\bauth\s*\(\s*\)|getServerSession\s*\(|currentUser\s*\(|getSession\s*\(|\.auth\.getUser\s*\(|searchParams\b/;

// ------------------------------------------------------------------ 1. git: HEAD vs deployed, unpushed, uncommitted
function git(...a) {
  try { return execFileSync('git', ['-C', root, ...a], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 10000 }).trim(); }
  catch { return null; }
}
const norm = (p) => { const r = path.resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
const top = git('rev-parse', '--show-toplevel');
let gitLine = 'git: skipped (not a git repo at this folder, or git not available)';
if (top && norm(top) === norm(root)) {
  const head = git('rev-parse', '--short', 'HEAD');
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const dirty = (git('status', '--porcelain') ?? '').split('\n').filter(Boolean).length;
  const upstream = git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}');
  const unpushed = upstream ? Number(git('rev-list', '--count', '@{u}..HEAD') ?? 0) : null;
  gitLine = `git: HEAD ${head ?? '?'} on ${branch ?? '?'} | uncommitted files: ${dirty} | ${upstream ? `unpushed commits vs ${upstream} (last fetched state): ${unpushed}` : 'no upstream branch set'}`;
  if (dirty) add('uncommitted-changes', 'Medium', 'There are uncommitted changes. A fix that is only in the working folder is not in any deploy. Commit (and push/deploy) before checking production.', 'git status', `${dirty} file(s) changed`);
  if (unpushed) add('unpushed-commits', 'High', `HEAD has commits that are not on ${upstream} (as of the last fetch). Push-to-deploy never saw them, so production can't have them.`, `git ${upstream}..HEAD`, `${unpushed} commit(s) not pushed`);
  if (deployed) {
    if (!/^[\w./-]{4,100}$/.test(deployed) || deployed.startsWith('-')) info.push('--deployed value ignored (expected a commit sha or ref).');
    else if (git('cat-file', '-e', `${deployed}^{commit}`) === null) info.push(`deployed commit ${deployed} not found locally (fetch first, with the user's ok), so HEAD vs deployed was not compared.`);
    else {
      const ahead = Number(git('rev-list', '--count', `${deployed}..HEAD`) ?? 0);
      const behind = Number(git('rev-list', '--count', `HEAD..${deployed}`) ?? 0);
      if (ahead) {
        const subjects = (git('log', '--format=%h %s', '-n', '5', `${deployed}..HEAD`) ?? '').split('\n').filter(Boolean);
        add('head-ahead-of-deployed', 'High', `Production runs ${deployed}; local HEAD is ${ahead} commit(s) ahead. Whatever is in these commits is NOT live: deploy it (and clear caches) before changing code again.`, `git ${deployed}..HEAD`, subjects.join(' | '));
      }
      if (behind) info.push(`deployed commit ${deployed} has ${behind} commit(s) that local HEAD doesn't (someone deployed from another branch or machine).`);
      if (!ahead && !behind) info.push(`HEAD equals the deployed commit ${deployed}.`);
    }
  }
} else if (deployed) info.push('--deployed given, but git could not be used for this folder; compare the commits by hand.');

// ------------------------------------------------------------------ 2. env files: NEXT_PUBLIC_* -> localhost (names only)
const LOCALHOST = /(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])/i;
const envFiles = files.filter((f) => /^\.env(\..+)?$/.test(path.basename(f)));
const PROD_ENV = /^\.env(\.production(\.local)?)?$/;  // .env.local / .env.development are local-only by design
for (const f of envFiles) {
  const base = path.basename(f);
  if (!PROD_ENV.test(base)) continue;
  const lines = read(f).split(/\r?\n/);
  lines.forEach((ln, i) => {
    const m = ln.match(/^\s*(?:export\s+)?(NEXT_PUBLIC_\w+|VITE_\w+|EXPO_PUBLIC_\w+)\s*=\s*(.*)$/);
    if (m && LOCALHOST.test(m[2]))
      add('public-env-localhost', 'High', 'A public build-time variable points to localhost in an env file that is used for builds. NEXT_PUBLIC_* values are inlined into the JS during `next build`, so users\' browsers call their own machine. Set the real URL on the build server (or use a relative /api path), rebuild and redeploy. Value not printed.', `${rel(f)}:${i + 1}`, `${m[1]} points to localhost`);
  });
}
// code defaults: process.env.NEXT_PUBLIC_X ?? 'http://localhost...'
for (const c of appCode) {
  for (const m of c.src.matchAll(/process\.env\.(NEXT_PUBLIC_\w+|VITE_\w+|EXPO_PUBLIC_\w+)\s*(\?\?|\|\|)\s*(['"`])([^'"`\n]*)\3/g))
    if (LOCALHOST.test(m[4]))
      add('public-env-localhost', 'High', 'A public env var falls back to localhost in code. If the variable is missing at build time, the localhost URL is baked into the production bundle. Fail the build when it is missing, or use a relative /api path.', `${c.r}:${lineOf(c.src, m.index)}`, `${m[1]} ${m[2]} localhost`);
}

// ------------------------------------------------------------------ 3. process.env.X used but missing from .env.example (names only)
const exampleFile = ['.env.example', '.env.sample', '.env.template', '.env.dist'].map((n) => path.join(root, n)).find((p) => fs.existsSync(p));
const IGNORE_ENV = /^(NODE_ENV|NEXT_RUNTIME|NEXT_PHASE|NEXT_PUBLIC_VERCEL_\w+|VERCEL\w*|CI|TZ|HOSTNAME|PORT|HOME|PWD|npm_\w+|GITHUB_\w+|RAILWAY_\w+|RENDER\w*|FLY_\w+)$/;
if (exampleFile) {
  const declared = new Set();
  for (const ln of read(exampleFile).split(/\r?\n/)) { const m = ln.match(/^\s*#?\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=/); if (m) declared.add(m[1]); }
  const seen = new Map();
  for (const c of appCode) {
    for (const m of c.src.matchAll(/process\.env\.([A-Z_][A-Z0-9_]*)|process\.env\[\s*['"`]([A-Z_][A-Z0-9_]*)['"`]\s*\]|import\.meta\.env\.([A-Z_][A-Z0-9_]*)/g)) {
      const name = m[1] || m[2] || m[3];
      if (IGNORE_ENV.test(name) || declared.has(name) || seen.has(name)) continue;
      seen.set(name, `${c.r}:${lineOf(c.src, m.index)}`);
    }
  }
  for (const [name, where] of seen)
    add('env-missing-from-example', 'Medium', `The code reads an env var that ${path.basename(exampleFile)} doesn't list. It probably exists only in someone's local .env and was never set on the server (undefined at runtime → "Something went wrong"). Add the name to the example file and set it on the host.`, where, name);
} else info.push('no .env.example found: env vars used in code could not be compared with a list.');

// ------------------------------------------------------------------ 4. server logs printing bodies / users / headers / tokens
const SENSITIVE = /\b(req|request|ctx)\s*\.\s*(body|headers|cookies)\b|\bheaders\s*\(\s*\)|\b(user|session|token|accessToken|refreshToken|idToken|jwt|password|passwd|cookies|authorization|credentials|apiKey|secret)\b(?!\s*\.\s*(id|role|length)\b)(?!\s*\()/;
for (const c of appCode) {
  if (!isServerish(c)) continue;
  const bodyVars = new Set();
  for (const m of c.src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(?:await\s+)?(?:(?:req|request)\s*\.\s*json\s*\(\s*\)|(?:req|request)\s*\.\s*body\b)/g)) bodyVars.add(m[1]);
  for (const m of c.src.matchAll(/\bconsole\s*\.\s*(log|info|debug|warn|error|dir)\s*\(/g)) {
    const a = callArgs(c.src, m.index + m[0].length - 1)
      .replace(/`(?:[^`\\]|\\.)*`/g, (t) => (t.match(/\$\{[^}]*\}/g) ?? []).join(' '))
      .replace(/(['"])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
    const bv = [...bodyVars].find((v) => new RegExp(`\\b${v}\\b(?!\\s*\\.\\s*(id|length)\\b)`).test(a));
    const sm = a.match(SENSITIVE);
    if (sm || bv)
      add('logs-personal-data', 'Medium', 'Server code logs a request body, headers, cookies, a user/session object or a token. Production logs then hold customers\' emails, phones, addresses and session tokens (and anyone reading the logs sees them). Log ids and event names only; mask the rest.', `${c.r}:${lineOf(c.src, m.index)}`, `console.${m[1]}(… ${bv ?? sm[0].replace(/\s/g, '')} …)`);
  }
}

// ------------------------------------------------------------------ 5. Next.js caching that can serve stale or shared data
for (const c of appCode) {
  if (isClient(c.src)) continue;
  const perUser = PER_USER.test(c.src);
  const rv = c.src.match(/export\s+const\s+revalidate\s*=\s*(false|[\d_*\s]+?)\s*(;|\/[\/*]|$)/m);
  if (rv) {
    let n = NaN; try { n = Number(Function(`"use strict";return (${rv[1].replace(/_/g, '')})`)()); } catch {}
    if (rv[1] === 'false' || n >= 3600)
      add('next-long-revalidate', 'Low', `A route is cached for ${n >= 3600 ? Math.round(n / 3600) + ' hour(s)' : 'ever'} (export const revalidate). After a fix or a data change, users keep seeing the old page until it expires, unless the write path calls revalidatePath/revalidateTag.`, `${c.r}:${lineOf(c.src, rv.index)}`, `revalidate = ${rv[1].trim()}`);
  }
  const fs1 = c.src.match(/export\s+const\s+dynamic\s*=\s*['"`]force-static['"`]/);
  if (fs1 && perUser)
    add('next-force-static-per-user', 'Medium', 'The page is force-static but reads cookies, headers, the session or searchParams. It is rendered once at build time, so every user gets the same (often empty or first-user) data. Make it dynamic, or move the per-user part to the client or a dynamic route.', `${c.r}:${lineOf(c.src, fs1.index)}`, "dynamic = 'force-static' + per-user data");
  for (const m of c.src.matchAll(/cache\s*:\s*['"`]force-cache['"`]/g))
    if (isRouteHandler(c.r) || perUser)
      add('next-fetch-force-cache', 'Medium', `fetch with cache: 'force-cache' in ${isRouteHandler(c.r) ? 'an API route' : 'code that reads per-user data'}. The response is stored and reused across requests (and users) until revalidated, so fixes and new data don't show. Use cache: 'no-store' or tag + revalidate.`, `${c.r}:${lineOf(c.src, m.index)}`, "cache: 'force-cache'");
}

// ------------------------------------------------------------------ 6. long Cache-Control / immutable on HTML routes
const ASSET_SRC = /_next\/static|\/static\/|\/assets\/|\/fonts?\/|\/images?\/|\/img\/|\/icons?\/|\\\.\(|\.(png|jpe?g|gif|webp|avif|svg|ico|css|js|woff2?|ttf|mp4|webm)\b|:path\*\.(png|jpe?g|webp|svg|css|js)/i;
function longCache(v) { const m = v.match(/max-age\s*=\s*(\d+)/i); const s = v.match(/s-maxage\s*=\s*(\d+)/i); return /immutable/i.test(v) || (m && Number(m[1]) >= 3600) || (s && Number(s[1]) >= 86400 && !/stale-while-revalidate/i.test(v)); }
for (const c of appCode.filter((x) => /(^|\/)next\.config\.(js|mjs|cjs|ts)$/.test(x.r))) {
  for (const m of c.src.matchAll(/source\s*:\s*(['"`])([^'"`]+)\1/g)) {
    const block = c.src.slice(m.index, m.index + 600).split(/source\s*:/)[1] ?? '';
    const val = block.match(/key\s*:\s*['"`]cache-control['"`]\s*,\s*value\s*:\s*(['"`])([^'"`]+)\1/i) || block.match(/value\s*:\s*(['"`])([^'"`]+)\1\s*,\s*key\s*:\s*['"`]cache-control['"`]/i);
    if (val && longCache(val[2]) && !ASSET_SRC.test(m[2]))
      add('next-config-page-cache', 'Low', 'next.config headers() asks for a long or immutable Cache-Control on page routes. Next.js documents that it overrides Cache-Control for pages in production (check the docs for your version), so this may have no effect on pages, but a CDN or proxy in front, or other routes it matches, can still keep old HTML after a deploy. Check the real response with curl -I; keep long caching only for hashed /_next/static assets.', `${c.r}:${lineOf(c.src, m.index)}`, `source '${m[2]}' → ${val[2].slice(0, 50)}`);
  }
}
for (const f of files.filter((x) => /\.(conf|nginx)$/i.test(x) || /(^|[\\/])(nginx|sites-(available|enabled)|conf\.d)[\\/]/i.test(x) || /Caddyfile$/.test(x))) {
  const src = read(f).replace(/#[^\n]*/g, (m) => ' '.repeat(m.length));
  for (const m of src.matchAll(/location\s+([^{]+)\{([^{}]*)\}/g)) {
    const loc = m[1].trim(); const body = m[2];
    if (ASSET_SRC.test(loc)) continue;
    const exp = body.match(/expires\s+(max|epoch|off|-?\d+)(ms|s|m|h|d|w|M|y)?\s*;/); // nginx: m = minutes, M = months
    const cc = body.match(/add_header\s+Cache-Control\s+(['"]?)([^;'"]+)\1/i);
    const EXP_SECONDS = { ms: 0.001, s: 1, '': 1, m: 60, h: 3600, d: 86400, w: 604800, M: 2592000, y: 31536000 };
    const expLong = exp && (exp[1] === 'max' || (/^\d+$/.test(exp[1]) && Number(exp[1]) * EXP_SECONDS[exp[2] ?? ''] >= 3600));
    if (expLong || (cc && longCache(cc[2])))
      add('html-long-cache', 'Medium', 'nginx caches a page location for a long time (expires / Cache-Control). Users keep the old HTML after a deploy. Long caching only for hashed static assets.', `${rel(f)}:${lineOf(src, m.index)}`, `location ${loc} → ${expLong ? 'expires ' + exp[1] + (exp[2] ?? '') : cc[2].slice(0, 40)}`);
  }
}

// ------------------------------------------------------------------ 7. service worker without versioning / skipWaiting
for (const f of files.filter((x) => /(^|[\\/])(sw|service-worker|serviceWorker)\.(js|mjs|ts)$/.test(x) && !/workbox-|\.min\./.test(x))) {
  const src = stripComments(read(f));
  if (!/addEventListener\s*\(\s*['"`](install|fetch)['"`]|self\.on(install|fetch)|precacheAndRoute|registerRoute/.test(src)) continue;
  const versioned = /\b(CACHE|cache)_?(NAME|VERSION|KEY)\b|['"`][\w-]*v\d+[\w.-]*['"`]|__WB_MANIFEST|BUILD_ID|precacheAndRoute/.test(src);
  const updates = /skipWaiting\s*\(/.test(src) && /clients\s*\.\s*claim\s*\(|caches\s*\.\s*delete\s*\(/.test(src);
  if (!versioned || !updates)
    add('service-worker-stale', 'Low', `A service worker ${!versioned ? 'uses a fixed cache name' : ''}${!versioned && !updates ? ' and ' : ''}${!updates ? 'has no skipWaiting + clients.claim / old-cache cleanup' : ''}. Users who visited before keep getting old cached pages after a deploy. Version the cache per build, delete old caches on activate, and use network-first for HTML.`, `${rel(f)}:1`, path.basename(f));
}

// ------------------------------------------------------------------ 8. import path case doesn't match the file on disk
function readJsonLoose(p) { try { return JSON.parse(read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"])\/\/[^\n]*/g, '$1').replace(/,\s*([}\]])/g, '$1')); } catch { return null; } }
const tsc = readJsonLoose(path.join(root, 'tsconfig.json')) ?? readJsonLoose(path.join(root, 'jsconfig.json'));
const baseUrl = path.resolve(root, tsc?.compilerOptions?.baseUrl ?? '.');
const aliases = Object.entries(tsc?.compilerOptions?.paths ?? {}).filter(([k, v]) => k.endsWith('/*') && Array.isArray(v) && v[0]?.endsWith('/*'))
  .map(([k, v]) => [k.slice(0, -1), path.resolve(baseUrl, v[0].slice(0, -1))]);
const dirCache = new Map();
const ls = (d) => { if (!dirCache.has(d)) { try { dirCache.set(d, fs.readdirSync(d)); } catch { dirCache.set(d, null); } } return dirCache.get(d); };
const EXTS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.css', '.scss', '.module.css'];
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
// Walks the import path segment by segment with the real names from readdir (Windows and macOS lookups ignore
// case, so existsSync can't catch this). Returns { status: 'ok' | 'mismatch' | 'missing', actual }.
function checkCase(startDir, spec) {
  const segs = spec.split('/').filter(Boolean);
  let dir = startDir; const actual = []; let mismatch = false;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s === '.') continue;
    if (s === '..') { dir = path.dirname(dir); actual.push(s); continue; }
    const names = ls(dir); if (!names) return { status: 'missing' };
    if (i === segs.length - 1) {
      for (const e of EXTS) { const ex = names.find((x) => x === s + e); if (ex && isFile(path.join(dir, ex))) return { status: mismatch ? 'mismatch' : 'ok', actual: [...actual, ex] }; }
      for (const e of EXTS) { const ci = names.find((x) => x.toLowerCase() === (s + e).toLowerCase()); if (ci && isFile(path.join(dir, ci))) return { status: 'mismatch', actual: [...actual, ci] }; }
      let d = names.find((x) => x === s && isDir(path.join(dir, x))); let dm = false;
      if (!d) { d = names.find((x) => x.toLowerCase() === s.toLowerCase() && isDir(path.join(dir, x))); dm = !!d; }
      if (!d) return { status: 'missing' };
      const inner = ls(path.join(dir, d)) ?? [];
      for (const e of EXTS.slice(1)) if (inner.includes('index' + e)) return { status: mismatch || dm ? 'mismatch' : 'ok', actual: [...actual, d, 'index' + e] };
      for (const e of EXTS.slice(1)) { const ci = inner.find((x) => x.toLowerCase() === 'index' + e); if (ci) return { status: 'mismatch', actual: [...actual, d, ci] }; }
      return { status: 'missing' };
    }
    let d = names.find((x) => x === s && isDir(path.join(dir, x)));
    if (!d) { d = names.find((x) => x.toLowerCase() === s.toLowerCase() && isDir(path.join(dir, x))); if (d) mismatch = true; }
    if (!d) return { status: 'missing' };
    actual.push(d); dir = path.join(dir, d);
  }
  return { status: 'ok', actual };
}
for (const c of code) {
  const dir = path.dirname(c.f);
  for (const m of c.src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)(['"`])([^'"`\n]+)\1/gm)) {
    const spec = m[2].split('?')[0];
    let start = null, rest = null;
    if (spec.startsWith('./') || spec.startsWith('../')) { start = dir; rest = spec; }
    else { const al = aliases.find(([k]) => spec.startsWith(k)); if (al) { start = al[1]; rest = spec.slice(al[0].length); } }
    if (!start) continue;
    const r = checkCase(start, rest);
    if (r.status === 'mismatch')
      add('import-case-mismatch', 'High', 'An import path differs in upper/lower case from the file on disk. Windows and macOS ignore case, Linux servers do not: the production build fails ("Module not found") or the old build stays live. Make the import match the file name exactly (rename with git mv if the file is wrong).', `${c.r}:${lineOf(c.src, m.index)}`, `'${spec}' but disk has '${r.actual.join('/')}'`);
  }
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
const next = deps.next ? `Next.js ${String(deps.next).replace(/^[\^~]/, '')}` : null;
const hosts = [[fs.existsSync(path.join(root, 'vercel.json')), 'vercel.json'], [files.some((f) => /(^|[\\/])Dockerfile$/.test(f)), 'Dockerfile'], [files.some((f) => /docker-compose\.ya?ml$|compose\.ya?ml$/.test(f)), 'compose'], [files.some((f) => /ecosystem\.config\.(js|cjs)$/.test(f)), 'PM2'], [files.some((f) => /\.service$/.test(f)), 'systemd unit'], [files.some((f) => /[\\/]\.github[\\/]workflows[\\/]/.test(f)), 'GitHub Actions']].filter(([x]) => x).map(([, n]) => n);
const tests = ['vitest', 'jest', '@playwright/test', 'mocha'].filter((d) => deps[d]);
const versionRoute = appCode.some((c) => /(^|\/)api\/(version|health|healthz)\/route\.(ts|js)$/.test(c.r) && /COMMIT|SHA|BUILD_ID|version/i.test(c.src));

console.log('prod-check (read-only) — ' + root);
console.log(`Detected: ${next ?? 'framework: not Next.js or not found'} | deploy files: ${hosts.join(', ') || 'none found'} | tests: ${tests.join(', ') || 'none'} | endpoint showing the deployed commit: ${versionRoute ? 'yes' : 'not found'}`);
console.log(gitLine);
for (const i of info) console.log('note: ' + i);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm on the host: which commit is live and whether the last deploy succeeded, env vars set on the server (names), CDN / browser / service-worker caches (curl -I the page: age, cache-control, x-vercel-cache, cf-cache-status), server logs around the time of the bug, and the production data involved (read-only).');
process.exitCode = 0;
