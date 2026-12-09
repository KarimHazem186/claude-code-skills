#!/usr/bin/env node
// search-check.mjs: part of the search-engineer skill.
// READ-ONLY. Scans a JS/TS project (plus its SQL migrations and Prisma schema) for in-app search
// mistakes AI-written code often has: user text interpolated into PostgREST filter strings
// (.or/.filter) or raw SQL, LIKE/ILIKE searches with no trigram index, Arabic data searched with no
// normalization, regexes (new RegExp, Mongo $regex) built from user input without escaping, search
// engine admin/write keys in public env vars or client files, private fields (email, phone, cost,
// notes) sent to an external index, index sync with no delete, search-as-you-type with no debounce,
// to_tsvector('english', …) on Arabic data, search queries with no limit, exact counts in search,
// and SECURITY DEFINER search functions with no tenant check.
// It never changes a file, never uses the network and needs no packages. It prints file:line and
// variable names only, never secret values.
//
// How to run (Node 18+):
//   node <skill>/scripts/search-check.mjs [project-folder] [--max=15]
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each
// finding before reporting it. Query plans, real row counts, the database locale and what is
// actually stored in an external index can't be seen from here.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const MAX = Number((args.find((a) => a.startsWith('--max=')) ?? '--max=15').split('=')[1]) || 15;
const SKIP = new Set(['node_modules', '.git', '.next', '.nuxt', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo', '.svelte-kit', 'vendor', '.venv', 'venv', '__pycache__', '.output', '.expo', '.cache']);

// ------------------------------------------------------------------ files
const files = [];
(function walk(dir, depth = 0) {
  if (depth > 10) return;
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

const SRC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|vue|svelte)$/;
const isTest = (r) => /(\.|-)(test|spec|e2e)\.[cm]?[jt]sx?$|(^|\/)(__tests__|__mocks__|tests?|e2e|cypress|playwright|fixtures?|evals?)\//.test(r);
const code = files.filter((f) => SRC_EXT.test(f) && !/\.d\.ts$|\.min\.js$/.test(f) && !isTest(rel(f)))
  .map((f) => { const raw = read(f); return { f, r: rel(f), raw, src: stripComments(raw) }; });
const sqlFiles = files.filter((f) => /\.sql$/i.test(f)).map((f) => { const raw = read(f); return { f, r: rel(f), raw, src: raw.replace(/--[^\n]*/g, (m) => ' '.repeat(m.length)) }; });
const prismaFiles = files.filter((f) => /\.prisma$/.test(f)).map((f) => ({ r: rel(f), src: read(f) }));

let pkg = {};
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || '{}'); } catch {}
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };

const findings = new Map();
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  const list = findings.get(rule).items;
  if (list.some((i) => i.where === where)) return;
  list.push({ where, text: mask(String(text).replace(/\s+/g, ' ').trim()).slice(0, 120) });
}

// Never print anything that could be a secret value: auth headers, long key-like tokens.
function mask(t) {
  return t.replace(/\b(Token|Bearer|Basic)\s+[^\s'"`,)]+/gi, '$1 ***')
    .replace(/[A-Za-z0-9_\-.]{20,}/g, (w) => (/[a-z]/i.test(w) && /\d/.test(w) && !/[_.]/.test(w) ? '***' : w));
}

// Strip comments (keep strings and line numbers) so commented-out code doesn't count.
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));
}

// Text of a call's arguments: from the bracket at openIdx to its matching close.
function callArgs(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length && i < openIdx + 6000; i++) {
    const c = src[i];
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return src.slice(openIdx, i + 1); }
  }
  return src.slice(openIdx, openIdx + 1500);
}
// The statement around idx: from the previous ';' (or start) to the next ';' at depth 0.
function statementAt(src, idx) {
  const start = src.lastIndexOf(';', idx);
  let depth = 0, end = src.length;
  for (let i = idx; i < src.length && i < idx + 4000; i++) {
    const c = src[i];
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') { if (depth === 0) { end = i; break; } depth--; }
    else if (c === ';' && depth === 0) { end = i; break; }
  }
  return src.slice(start + 1, end);
}

// Arabic letters, built without escape sequences in this file.
const AR = String.fromCharCode(0x0600) + '-' + String.fromCharCode(0x06FF);
const ARABIC = new RegExp('[' + AR + ']{2,}');

// ------------------------------------------------------------------ project facts
const allSchema = sqlFiles.map((s) => s.src).join('\n') + '\n' + prismaFiles.map((p) => p.src).join('\n') + '\n' + code.filter((c) => /schema|migration|drizzle|db\//i.test(c.r)).map((c) => c.src).join('\n');
const hasTrgmIndex = /gin_trgm_ops|gist_trgm_ops/i.test(allSchema);
const hasNormalize = /normali[sz]e\w*\s*\(|translate\s*\(\s*lower|\bnormalized?_?\w*\s+text\s+generated|_norm\b/i.test(allSchema + '\n' + code.map((c) => c.src).join('\n'));
const dataFiles = files.filter((f) => {
  const r = rel(f);
  return /\.(sql|json|csv|ya?ml)$/i.test(r) && !/package(-lock)?\.json$|tsconfig|\.eslintrc|i18n|locales?\/|messages\/|translations?\//i.test(r)
    || /(^|\/)(seed|seeds|fixtures?|data)\b[^/]*\.[cm]?[jt]s$|(^|\/)(seed|seeds|fixtures?|data)\//i.test(r) && SRC_EXT.test(r);
});
const arabicData = dataFiles.some((f) => ARABIC.test(read(f)));

const ENGINES = [['algoliasearch', 'Algolia'], ['meilisearch', 'Meilisearch'], ['typesense', 'Typesense'], ['@elastic/elasticsearch', 'Elasticsearch'], ['@opensearch-project/opensearch', 'OpenSearch'], ['react-instantsearch', 'InstantSearch'], ['instantsearch.js', 'InstantSearch']];
const DBS = [['@supabase/supabase-js', 'Supabase'], ['prisma', 'Prisma'], ['@prisma/client', 'Prisma'], ['drizzle-orm', 'Drizzle'], ['pg', 'pg'], ['postgres', 'postgres.js'], ['mysql2', 'MySQL'], ['mongoose', 'Mongoose'], ['mongodb', 'MongoDB']];
const enginesSeen = new Set(ENGINES.filter(([d]) => deps[d]).map(([, n]) => n));
const dbsSeen = new Set(DBS.filter(([d]) => deps[d]).map(([, n]) => n));

// ------------------------------------------------------------------ patterns
const PUBLIC_PREFIX = /^(NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_|REACT_APP_|NUXT_PUBLIC_|GATSBY_)/;
const ENGINE_VAR = /ALGOLIA|MEILI|TYPESENSE|ELASTIC|OPENSEARCH|SEARCH/;
const ADMIN_VAR = /ADMIN|MASTER|WRITE|BOOTSTRAP|SECRET|PRIVATE|MANAGE/;
const SEARCH_ONLY_VAR = /(^|_)(SEARCH_ONLY|SEARCHONLY|SEARCH)(_API)?_KEY$|PUBLIC_KEY/;
const NETWORK = /\bfetch\s*\(|\baxios\b|\bsupabase\s*\.\s*(from|rpc)\b|\.rpc\s*\(|\.from\s*\(\s*['"`]|\bsearch(?:SingleIndex|ForHits|ForFacetValues)?\s*(?:<[^>()]*>)?\s*\(\s*\{|\bindex\s*\.\s*search\s*\(|\.search\s*\(\s*\{|\bmutate\s*\(|\bserverSearch\w*\s*\(|\bsearch\w*Action\s*\(/;
const DEBOUNCE = /debounce|useDebounce|useDebounced|setTimeout|useDeferredValue|throttle|useTransition\b.*startTransition|queryHook/i;
const INDEX_WRITE = /\b(saveObjects?|partialUpdateObjects?|addOrUpdateObject|addDocuments(?:InBatches)?|updateDocuments(?:InBatches)?)\s*\(|\bdocuments\s*\(\s*\)\s*\.\s*(upsert|create|import|update)\s*\(|\.index\s*\(\s*\{\s*index\s*:/;
const INDEX_DELETE = /\b(deleteObjects?|deleteBy|clearObjects|deleteDocuments?|deleteAllDocuments|deleteByQuery|replaceAllObjects)\s*\(|\bdocuments\s*\(\s*[^)\s][^)]*\)\s*\.\s*delete\s*\(|\.delete\s*\(\s*\{\s*index\s*:|\baction\s*:\s*['"`]delete['"`]/;
const isBackfill = (r) => /(^|\/)scripts?\//.test(r) || /reindex|backfill|seed/i.test(r);
const SENSITIVE_KEY = /^(email|e_?mail|emailAddress|email_address|phone|phoneNumber|phone_number|mobile|whatsapp|address|street|password\w*|cost|cost_?price|costPrice|cost_cents|costCents|purchase_?price|purchasePrice|supplier\w*|margin|internal\w*|notes?|private\w*|national_?id|nationalId|ssn|token|secret)$/i;
const USERISH = /\breq\b|\brequest\b|query|search|params|body|\bq\b|term|keyword|input|value|text|filter/i;
const ESCAPED_RE = /escape\w*\(|escapeRegExp|escapeStringRegexp|_\.escapeRegExp|\bquote\w*\(|sanitize\w*\(|replace\(\s*\/\[\.\*\+\?\^\$\{\}\(\)\|\[\\\]\\\\\]\/g/;
const SEARCH_OP = /\.ilike\s*\(|\.like\s*\(|\.textSearch\s*\(|\.or\s*\(\s*[`'"][^`'"]*\b(ilike|like|fts|wfts|plfts)\b|\.rpc\s*\(\s*['"`]\w*search/gi;

const isClient = (r, src) => /^\s*(['"])use client\1/m.test(src.slice(0, 400)) || /\.(vue|svelte)$/.test(r)
  || (/(^|\/)(components?|hooks|src\/(pages|views|routes))\//.test(r) && /\.(tsx|jsx)$/.test(r) && !/^\s*(['"])use server\1/m.test(src.slice(0, 300)));

for (const { r, raw, src } of code) {
  const client = isClient(r, src);

  // ---------------------------------------------------------------- 1. PostgREST filter strings
  for (const m of src.matchAll(/\.(or|filter|and|not)\s*\(/g)) {
    const open = m.index + m[0].length - 1;
    const a = callArgs(src, open);
    const firstArgTpl = /^\(\s*`/.test(a) && /\$\{/.test(a.split('`').slice(0, 2).join('`') + '`');
    const firstArgConcat = /^\(\s*['"`][^'"`]*['"`]\s*\+\s*[\w.(]/.test(a) || /^\(\s*[\w.]+\s*\+\s*['"`]/.test(a);
    if (m[1] === 'filter' && !/^\(\s*[`'"]/.test(a)) continue; // Array.prototype.filter(fn)
    if (firstArgTpl || firstArgConcat)
      add('postgrest-filter-interpolation', 'High', 'User text is put inside a PostgREST filter string (.or/.filter/.not). Supabase passes these "as-is": a comma, dot or parentheses in the search text breaks the query, and text like "x,cost_price.lt.100" adds conditions on columns the UI never exposes. Use an RPC function with the query as an argument, or a single-column .ilike() on a normalized column with an escaped pattern.', `${r}:${lineOf(src, m.index)}`, `.${m[1]}(\`…\${…}…\`)`);
  }

  // ---------------------------------------------------------------- 2. raw SQL with user text
  for (const m of src.matchAll(/(\$queryRawUnsafe|\$executeRawUnsafe|sql\s*\.\s*raw|\.whereRaw|\.orWhereRaw|\.havingRaw|\.query|\.execute|\.raw|\.unsafe)\s*\(/g)) {
    const open = m.index + m[0].length - 1;
    const a = callArgs(src, open);
    const firstArg = a.slice(1).split(/,\s*\[/)[0];
    const isSqlText = /\b(select|where|like|ilike|match|from|insert|update|delete)\b/i.test(firstArg);
    const interp = (/`[^`]*\$\{[^`]*`/.test(firstArg)) || /['"`]\s*\+\s*[\w.(]/.test(firstArg) || /[\w)]\s*\+\s*['"`]/.test(firstArg);
    const unsafeFn = /Unsafe|sql\s*\.\s*raw|\.unsafe/.test(m[1]);
    if ((isSqlText || unsafeFn) && interp)
      add('sql-string-interpolation', 'Critical', 'A SQL string is built by pasting values into it (template literal or +). If any of them is the search text, anyone can change the query (SQL injection): read other tenants\' rows or worse. Use bound parameters: Prisma $queryRaw`…${q}…` (tagged, not Unsafe), sql`…` tagged templates, or query(text, [values]).', `${r}:${lineOf(src, m.index)}`, m[1] + '(`…${…}…`)');
  }

  // ---------------------------------------------------------------- 3. LIKE searches without a trigram index / without normalization
  const likeSites = [];
  for (const m of src.matchAll(/\.(ilike|like)\s*\(\s*['"`](\w+)['"`]/g)) likeSites.push({ index: m.index, label: `.${m[1]}('${m[2]}', …)`, col: m[2] });
  for (const m of src.matchAll(/\b(I?LIKE)\s+(?:'%'\s*\|\||\$\d|'%|\?|:\w+)/gi)) likeSites.push({ index: m.index, label: m[0].trim(), col: '' });
  for (const m of src.matchAll(/\bcontains\s*:\s*[\w.`$]/g)) {
    const around = src.slice(Math.max(0, m.index - 200), m.index + 200);
    if (/mode\s*:\s*['"`]insensitive['"`]/.test(around)) likeSites.push({ index: m.index, label: "contains + mode: 'insensitive'", col: '' });
  }
  for (const s of likeSites) {
    if (!hasTrgmIndex)
      add('like-search-no-trigram-index', 'Medium', 'A LIKE/ILIKE "contains" search with no pg_trgm GIN index anywhere in the migrations: Postgres reads every row on every search (fine for a few thousand rows, seconds at 100k+). Add a generated normalized column with a gin_trgm_ops index, and check EXPLAIN shows it being used.', `${r}:${lineOf(src, s.index)}`, s.label);
    if (arabicData && !hasNormalize && !/_?norm/i.test(s.col))
      add('arabic-search-not-normalized', 'Medium', 'The data has Arabic text but search compares the raw column: «احمد» won\'t find «أحمد», «مدرسه» won\'t find «مدرسة», «مستشفي» won\'t find «مستشفى». Add one normalize function (alef forms, ى/ي, ة/ه, tashkeel, tatweel, digits) used for a generated column AND for the query.', `${r}:${lineOf(src, s.index)}`, s.label);
    // unescaped LIKE wildcards in a template pattern: `%${q}%`
    const near = src.slice(s.index, s.index + 200);
    const tpl = near.match(/`%?\$\{\s*([\w.]+)\s*\}%?`/);
    if (tpl && !/escape|esc\b|sanitize|safe/i.test(tpl[1]) && !new RegExp(`(?:const|let)\\s+${tpl[1].split('.')[0].replace(/\W/g, '')}\\s*=\\s*\\w*(?:escape|esc)\\w*\\s*\\(`, 'i').test(src))
      add('like-wildcards-unescaped', 'Low', 'The search text goes into a LIKE pattern without escaping % and _: a search for "100%" or "a_b" matches the wrong rows. Escape \\, % and _ before adding the surrounding %.', `${r}:${lineOf(src, s.index)}`, tpl[0]);
  }

  // ---------------------------------------------------------------- 4. regex from user input
  const safeVars = new Set([...src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(?:\w+\.)?(?:escape\w*|escapeRegExp|escapeStringRegexp|quote\w*)\s*\(/gi)].map((x) => x[1]));
  for (const m of src.matchAll(/new\s+RegExp\s*\(/g)) {
    const a = callArgs(src, m.index + m[0].length - 1);
    const first = a.slice(1).split(',')[0].trim();
    if (/^['"`/]/.test(first) && !/\$\{/.test(first)) continue; // literal pattern
    if (ESCAPED_RE.test(first) || safeVars.has(first.replace(/[^\w]/g, ''))) continue;
    if (USERISH.test(first))
      add('regex-from-user-input', 'High', 'A regex is built from user input without escaping: characters like ( [ * + make it error or match everything, and a crafted pattern can hang the server (ReDoS). Escape it first (q.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")), cap the length, or use text search instead.', `${r}:${lineOf(src, m.index)}`, `new RegExp(${first.slice(0, 40)})`);
  }
  for (const m of src.matchAll(/\$regex\s*:\s*([^,}\n]+)/g)) {
    const v = m[1].trim();
    if (/^\/|^['"]/.test(v) && !/\$\{/.test(v)) continue;
    if (ESCAPED_RE.test(v) || safeVars.has(v.replace(/[^\w]/g, ''))) continue;
    if (USERISH.test(v))
      add('regex-from-user-input', 'High', 'A MongoDB $regex is built from user input without escaping: it can error, match everything, scan the whole collection or hang (ReDoS). Escape the text, anchor it (^) when possible, cap the length, or use $text / Atlas Search.', `${r}:${lineOf(src, m.index)}`, `$regex: ${v.slice(0, 40)}`);
  }

  // ---------------------------------------------------------------- 5. engine keys
  for (const m of src.matchAll(/(?:process\.env|import\.meta\.env)\.(\w+)|(?:process\.env|import\.meta\.env)\[\s*['"`](\w+)['"`]\s*\]/g)) {
    const v = m[1] ?? m[2];
    const bare = v.replace(PUBLIC_PREFIX, '');
    if (!ENGINE_VAR.test(bare)) continue;
    if (PUBLIC_PREFIX.test(v) && ADMIN_VAR.test(bare))
      add('search-admin-key-public', 'Critical', 'A search engine admin/write key has a public prefix: it ships to every visitor, who can then read every index, change settings or delete all records. Rotate it in the engine dashboard now, keep admin keys server-only, and give the browser a search-only or scoped key.', `${r}:${lineOf(src, m.index)}`, v);
    else if (client && ADMIN_VAR.test(bare))
      add('search-admin-key-public', 'Critical', 'A client-side file reads a search engine admin/write key: it ends up in the browser bundle (or is undefined there and someone will "fix" it with a public prefix). Use admin keys only in server code and jobs.', `${r}:${lineOf(src, m.index)}`, v);
  }

  // ---------------------------------------------------------------- 6. what gets indexed
  if (INDEX_WRITE.test(src) || /replaceAllObjects\s*\(/.test(src)) {
    const perLine = new Map();
    for (const m of src.matchAll(/(?<![\w$.])([A-Za-z_]\w*)\s*:(?!:)/g)) {
      if (!SENSITIVE_KEY.test(m[1])) continue;
      if (/^\s*(string|number|boolean|Date|null|undefined|any|unknown|bigint|Record<|Array<)\b/.test(src.slice(m.index + m[0].length, m.index + m[0].length + 20))) continue; // a TS type, not a value
      const lineText = src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index));
      if (/select\s*\(|filters?\s*:|restrictions|attributesTo|searchableAttributes|['"`]\s*$/.test(lineText.slice(0, lineText.indexOf(m[1])))) continue;
      const ln = lineOf(src, m.index);
      perLine.set(ln, [...(perLine.get(ln) ?? []), m[1]]);
    }
    for (const [ln, names] of perLine)
      add('private-field-indexed', 'High', 'A private field (email, phone, address, cost price, supplier, notes…) is written into a search index. Anyone holding a search key for that index can read it. Map rows with an explicit list of public fields; keep private data out of the index (admin search goes through a server route).', `${r}:${ln}`, names.join(', '));
    for (const m of src.matchAll(/[{,]\s*\.\.\.\s*(\w+)\s*[,}]/g)) {
      if (/^(row|rows|product|item|doc|record|customer|order|data|p|r|x|o|c|u|user|entity)$/i.test(m[1]))
        add('whole-row-indexed', 'Medium', 'A whole database row is spread into a search document: every column, including ones added later (cost price, notes, emails), goes into the index. Pick the public fields explicitly.', `${r}:${lineOf(src, m.index)}`, `{ ...${m[1]} }`);
    }
  }

  // ---------------------------------------------------------------- 7. search-as-you-type with no debounce
  if (client && !DEBOUNCE.test(src)) {
    const handlers = [];
    for (const m of src.matchAll(/\bon(Change|Input|KeyUp)\s*=\s*\{/g)) handlers.push({ index: m.index, body: callArgs(src, m.index + m[0].length - 1) });
    let hit = null;
    for (const h of handlers) {
      if (NETWORK.test(h.body)) { hit = h; break; }
      const called = h.body.match(/\b(\w+)\s*\(|\{\s*(\w+)\s*\}/);
      const fnName = called && (called[1] ?? called[2]);
      if (fnName && !/^(set\w+|e|event|preventDefault)$/.test(fnName)) {
        const def = src.match(new RegExp(`(?:function\\s+${fnName}\\s*\\(|(?:const|let)\\s+${fnName}\\s*=)`));
        if (def) {
          const brace = src.indexOf('{', def.index);
          if (brace > 0 && NETWORK.test(callArgs(src, brace))) { hit = h; break; }
        }
      }
    }
    if (!hit && handlers.length) {
      for (const m of src.matchAll(/useEffect\s*\(/g)) {
        const a = callArgs(src, m.index + m[0].length - 1);
        const depsList = (a.match(/\[\s*([^\]]*)\]\s*\)\s*$/) || [])[1] || '';
        if (/\b(query|search\w*|term|q|keyword|text|input)\b/i.test(depsList) && NETWORK.test(a)) { hit = { index: m.index }; break; }
      }
    }
    if (hit)
      add('search-no-debounce', 'Medium', 'The search box sends a request on every keystroke with no debounce and no cancel: typing one word fires 5–10 requests, and a slow older response can replace the newer results. Debounce ~250–300 ms, cancel the previous request (AbortController), and require a minimum length.', `${r}:${lineOf(src, hit.index)}`, 'onChange → request');
  }

  // ---------------------------------------------------------------- 8. limits and counts (supabase chains, prisma, mongo)
  for (const m of src.matchAll(SEARCH_OP)) {
    if (/\.rpc\s*\(/.test(m[0])) continue;
    const st = statementAt(src, m.index);
    if (!/\.from\s*\(/.test(st)) continue;
    if (!/\.(limit|range|single|maybeSingle)\s*\(|head\s*:\s*true/.test(st))
      add('search-no-limit', 'Medium', 'A search query has no limit: a short or common search returns every matching row (thousands), slow to send and render. Add .limit(20) (or .range) and paginate with "load more".', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\s+/g, ''));
    if (/count\s*:\s*['"`]exact['"`]/.test(st))
      add('exact-count-in-search', 'Low', 'The search asks for an exact count on every request: Postgres counts all matching rows each time, often slower than the search itself. Drop it, use count: "estimated"/"planned", or fetch limit + 1 rows to know if there is a next page.', `${r}:${lineOf(src, m.index)}`, "count: 'exact'");
  }
  for (const m of src.matchAll(/\.findMany\s*\(/g)) {
    const a = callArgs(src, m.index + m[0].length - 1);
    if (/contains\s*:|search\s*:/.test(a) && !/\btake\s*:/.test(a))
      add('search-no-limit', 'Medium', 'A Prisma search (contains/search) has no take: every matching row is returned. Add take: 20 and paginate.', `${r}:${lineOf(src, m.index)}`, 'findMany without take');
  }
  for (const m of src.matchAll(/\.find\s*\(\s*\{[^;]*?\$(regex|text)/g)) {
    const st = statementAt(src, m.index);
    if (!/\.limit\s*\(/.test(st))
      add('search-no-limit', 'Medium', 'A MongoDB search ($regex/$text) has no .limit(): every match is returned. Add .limit(20) and paginate.', `${r}:${lineOf(src, m.index)}`, `find({ $${m[1]} })`);
  }

  // ---------------------------------------------------------------- 9. english config on Arabic data (in code)
  if (arabicData) {
    for (const m of src.matchAll(/(to_tsvector|to_tsquery|plainto_tsquery|websearch_to_tsquery|phraseto_tsquery)\s*\(\s*'english'|config\s*:\s*['"`]english['"`]/g)) {
      const lineText = src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index));
      if (/_en\b|english|En\b/.test(lineText.replace(m[0], ''))) continue;
      add('english-config-on-arabic', 'Medium', 'Full-text search uses the english config, but the data has Arabic text: English stemming and stop words do nothing useful for Arabic. Use \'simple\' on normalized text for names and titles (or \'arabic\', tested, for long Arabic text).', `${r}:${lineOf(src, m.index)}`, m[0]);
    }
  }
}

// ------------------------------------------------------------------ SQL files
for (const { r, src } of sqlFiles) {
  if (arabicData) {
    for (const m of src.matchAll(/(to_tsvector|to_tsquery|plainto_tsquery|websearch_to_tsquery|phraseto_tsquery)\s*\(\s*'english'/gi)) {
      const lineText = src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index));
      if (/_en\b/.test(lineText)) continue;
      add('english-config-on-arabic', 'Medium', 'Full-text search uses the english config, but the data has Arabic text: English stemming and stop words do nothing useful for Arabic. Use \'simple\' on normalized text for names and titles (or \'arabic\', tested, for long Arabic text).', `${r}:${lineOf(src, m.index)}`, m[0]);
    }
  }
  // functions: security definer search, missing limit
  for (const m of src.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([\w."]+)/gi)) {
    const rest = src.slice(m.index);
    const endBody = rest.search(/\$\$\s*;|\$function\$\s*;|\$\w*\$\s*(language|;)/i);
    const fn = rest.slice(0, endBody > 0 ? endBody + 400 : 3000);
    const searches = /\bi?like\b|@@|similarity\s*\(|word_similarity|<->|\bmatch\b.*\bagainst\b/i.test(fn);
    if (!searches) continue;
    if (/\bi?like\b/i.test(fn)) {
      if (!hasTrgmIndex)
        add('like-search-no-trigram-index', 'Medium', 'A LIKE/ILIKE "contains" search with no pg_trgm GIN index anywhere in the migrations: Postgres reads every row on every search (fine for a few thousand rows, seconds at 100k+). Add a generated normalized column with a gin_trgm_ops index, and check EXPLAIN shows it being used.', `${r}:${lineOf(src, m.index)}`, m[1]);
      if (arabicData && !hasNormalize)
        add('arabic-search-not-normalized', 'Medium', 'The data has Arabic text but search compares the raw column: «احمد» won\'t find «أحمد», «مدرسه» won\'t find «مدرسة», «مستشفي» won\'t find «مستشفى». Add one normalize function (alef forms, ى/ي, ة/ه, tashkeel, tatweel, digits) used for a generated column AND for the query.', `${r}:${lineOf(src, m.index)}`, m[1]);
    }
    if (/security\s+definer/i.test(fn) && !/auth\.uid\s*\(|auth\.jwt\s*\(|request\.jwt|current_setting\s*\(\s*'request/i.test(fn) && !/\b(is_published|is_active|published|deleted_at\s+is\s+null|status\s*=)/i.test(fn))
      add('security-definer-search', 'High', 'A search function runs as SECURITY DEFINER with no auth.uid()/tenant check and no visibility filter inside: it skips RLS, so any caller can search every tenant\'s and every hidden row. Make it SECURITY INVOKER, or filter by the caller\'s tenant explicitly inside.', `${r}:${lineOf(src, m.index)}`, m[1]);
    if (/returns\s+(setof|table)/i.test(fn) && !/\blimit\b/i.test(fn))
      add('search-no-limit', 'Medium', 'A search function returns rows with no LIMIT: a common word returns every match. Add a capped limit (e.g. least(p_limit, 50)) and an offset or keyset.', `${r}:${lineOf(src, m.index)}`, m[1]);
  }
}

// ------------------------------------------------------------------ index sync: deletes
{
  const writers = code.filter((c) => INDEX_WRITE.test(c.src) && !isBackfill(c.r));
  const deletes = code.some((c) => INDEX_DELETE.test(c.src) && !isBackfill(c.r));
  if (writers.length && !deletes) {
    for (const w of writers) {
      const m = w.src.match(INDEX_WRITE);
      add('index-sync-no-delete', 'High', 'Records are added/updated in the search index, but nothing ever deletes from it: deleted, unpublished or out-of-stock items stay searchable forever. On delete, unpublish and soft delete, remove the document by id (from the same job/outbox), and make the backfill able to drop stale documents.', `${w.r}:${lineOf(w.src, m.index)}`, m[0].replace(/\s*\($/, ''));
    }
  }
}

// ------------------------------------------------------------------ env files
for (const f of files.filter((f) => /(^|[\\/])\.env(\.[\w.-]+)?$/.test(f))) {
  read(f).split('\n').forEach((l, i) => {
    const m = l.match(/^\s*(?:export\s+)?(\w+)\s*=/);
    if (!m || !PUBLIC_PREFIX.test(m[1])) return;
    const bare = m[1].replace(PUBLIC_PREFIX, '');
    if (!ENGINE_VAR.test(bare)) return;
    if (ADMIN_VAR.test(bare))
      add('search-admin-key-public', 'Critical', 'A search engine admin/write key has a public prefix in an env file: it is bundled into the browser for anyone to read. Rename it without the prefix, use it only on the server, and rotate it if it was deployed.', `${rel(f)}:${i + 1}`, m[1]);
    else if (/KEY|TOKEN/.test(bare) && !SEARCH_ONLY_VAR.test(bare))
      add('search-key-check-scope', 'Low', 'A search engine key is public (fine only if it is a search-only key and every document it can read is public). Confirm in the engine dashboard that it can only search; use scoped/secured keys or tenant tokens for per-tenant data.', `${rel(f)}:${i + 1}`, m[1]);
  });
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
console.log('search-check (read-only) — ' + root);
console.log(`Detected: data libs: ${[...dbsSeen].join(', ') || 'none in package.json'} | search engines: ${[...enginesSeen].join(', ') || 'none'} | trigram index in migrations: ${hasTrgmIndex ? 'yes' : 'no'} | Arabic in data files: ${arabicData ? 'yes' : 'no'} | normalize function: ${hasNormalize ? 'yes' : 'no'} | source files: ${code.length}, SQL files: ${sqlFiles.length}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm by hand: EXPLAIN ANALYZE of the real search query on realistic data (index used?), that pg_trgm produces trigrams for Arabic in this database (select show_trgm(\'أحمد\') is not {}), RLS policies on the searched tables, which fields the live external index actually holds, the scope of every key in the engine dashboard, and that deleted items are gone from the index.');
process.exitCode = 0;
