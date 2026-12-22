#!/usr/bin/env node
// test-check.mjs: part of the qa-engineer skill.
// READ-ONLY. Scans a project's tests for common problems that make tests useless or flaky:
// no runner or no tests, tests without assertions, focused/skipped tests, snapshot-only or
// mock-only tests, mocking the module under test or the database layer (own db module, Prisma,
// Supabase, Drizzle, Mongoose), sleeps and fragile selectors in E2E, real
// network calls, production URLs/keys in tests, uncontrolled time/randomness, Playwright config
// gaps and a 100% coverage threshold. It never changes a file, never runs the tests, uses no
// network and needs no packages. It never prints secret values (only file:line and the kind).
//
// How to run (Node 18+):
//   node <skill>/scripts/test-check.mjs [project-folder] [--max=15]
//
// It finds patterns, not everything: whether a test would fail when the feature breaks can only
// be proven by running it against broken code. A finding can be a false positive; read the file.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const MAX = Number((args.find((a) => a.startsWith('--max=')) ?? '--max=15').split('=')[1]) || 15;
const SKIP = new Set(['node_modules', '.git', '.next', '.nuxt', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo', '.svelte-kit', 'vendor', '.venv', 'venv', '__pycache__', 'playwright-report', 'test-results', '.pytest_cache']);

const files = [];
(function walk(dir, depth = 0) {
  if (depth > 10) return;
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
const byName = (re) => files.filter((f) => re.test(rel(f)));
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

const findings = new Map();
const REDACT = [/\b(sk|rk|pk)_(live|test)_[A-Za-z0-9]{6,}/g, /\bAKIA[0-9A-Z]{16}\b/g, /\bgh[pousr]_[A-Za-z0-9]{20,}/g, /\bxox[baprs]-[A-Za-z0-9-]{10,}/g, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, /(\/\/[^:/\s'"`]+:)[^@\s'"`]+@/g];
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  let t = String(text);
  for (const re of REDACT) t = t.replace(re, (m, p1) => (typeof p1 === 'string' && p1.startsWith('//') ? p1 + '***@' : '***'));
  findings.get(rule).items.push({ where, text: t.replace(/\s+/g, ' ').trim().slice(0, 140) });
}

// ------------------------------------------------------------------ detect
let pkg;
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || 'null'); } catch { pkg = null; }
const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) };
const has = (re) => Object.keys(deps).some((d) => re.test(d));
const pyProject = read(path.join(root, 'pyproject.toml')) + read(path.join(root, 'requirements.txt')) + read(path.join(root, 'requirements-dev.txt'));
const runners = [
  has(/^vitest$/) && 'Vitest', has(/^jest$|^ts-jest$|^@jest\//) && 'Jest', has(/^mocha$/) && 'Mocha', has(/^ava$/) && 'AVA',
  has(/^@playwright\/test$/) && 'Playwright', has(/^cypress$/) && 'Cypress', /\bpytest\b/.test(pyProject) && 'pytest',
].filter(Boolean);
const isPython = Boolean(pyProject) || files.some((f) => f.endsWith('.py'));

const TEST_RE = /(\.(test|spec|cy)\.[cm]?[jt]sx?$)|(^|\/)__tests__\/.+\.[cm]?[jt]sx?$|(^|\/)(e2e|tests?)\/.+\.(spec|test|e2e)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|(^|\/)[^/]+_test\.py$/;
const testFiles = files.filter((f) => TEST_RE.test(rel(f)));
const jsTests = testFiles.filter((f) => !f.endsWith('.py'));
const pyTests = testFiles.filter((f) => f.endsWith('.py'));
const isE2E = (f, src) => /@playwright\/test|cypress|\bcy\.|\bpage\.goto\(/.test(src) || /(^|\/)(e2e|playwright|cypress)\//.test(rel(f));
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));

// ------------------------------------------------------------------ 1. setup
if (pkg) {
  const script = pkg.scripts?.test ?? '';
  if (!runners.length && !isPython) add('no-test-runner', 'High', 'No test runner installed (Vitest, Jest, Playwright...): nothing protects money, logins or data from regressions. Start with Vitest + one Playwright flow.', 'package.json');
  if (!script) add('no-test-script', 'Medium', 'No "test" script in package.json: CI and other developers have no standard way to run the tests.', 'package.json');
  else if (/no test specified|exit 1/.test(script)) add('no-test-script', 'Medium', 'The "test" script is the npm placeholder: "npm test" fails or runs nothing.', 'package.json', script);
}
if ((pkg || isPython) && !testFiles.length) add('no-test-files', 'High', 'No test files found (*.test.*, *.spec.*, __tests__/, e2e/, test_*.py): every change ships untested.', '(project)');

// ------------------------------------------------------------------ 2. JS/TS test files
const ASSERT = /\bexpect\s*[.(]|\bassert\s*[.(]|\.expect\s*\(|\.should\b|\bshould\s*\(|\bt\.(is|deepEqual|true|false|throws|like|truthy|falsy)\s*\(|\bcy\.[\s\S]{0,200}?\.should\(|\bgetBy\w+\(|\bfindBy\w+\(|\bexpectTypeOf\b/;
const TEST_START = /(?<![\w.$])(it|test)(?:\.(only|concurrent|fails|skip|todo|fixme))?\s*\(\s*['"`]|(?<![\w.$])(it|test)\.each\b/g;
const SECRET_PATTERNS = [
  [/\bsk_live_[A-Za-z0-9]{8,}/, 'Stripe live secret key (sk_live_)'],
  [/\brk_live_[A-Za-z0-9]{8,}/, 'Stripe live restricted key (rk_live_)'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key id'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
];
function jwtRole(tok) {
  try { return JSON.parse(Buffer.from(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')).role; } catch { return undefined; }
}
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|[\w.-]+\.(test|local|localhost|example|invalid)|(www\.)?example\.(com|org|net)|[\w.-]+\.example\.(com|org|net))$/i;
const BENIGN_HOST = /^(www\.w3\.org|schemas\.\w+|json-schema\.org|github\.com\/[\w-]+\/[\w-]+\/(issues|pull))/i;

for (const f of jsTests) {
  const raw = read(f), src = strip(raw), r = rel(f), lines = raw.split('\n');
  const e2e = isE2E(f, raw);
  const usesMsw = /from\s+['"](msw|msw\/node|nock)['"]|require\(['"](msw|nock)['"]\)|setupServer\(|\bnock\(/.test(raw);
  const controlsTime = /useFakeTimers|setSystemTime|mockdate|MockDate|timekeeper|clock\.(install|setFixedTime)|sinon\.useFakeTimers/.test(raw);
  const seeded = /faker\.seed\(|seedrandom|\.seed\(\d/.test(raw);

  // helper functions that assert (expectTotal(), assertOwner()) count as assertions when called
  const helpers = [...src.matchAll(/(?:function\s+(\w+)\s*\(|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>)/g)]
    .map((m) => ({ name: m[1] || m[2], idx: m.index }))
    .filter(({ idx }) => ASSERT.test(src.slice(idx, idx + 600).split(/\n(?:function|const|let|it|test|describe)\b/)[0]))
    .map((h) => h.name);
  const ASSERT_HERE = new RegExp(ASSERT.source + String.raw`|(?<![\w.$])(expect|assert|verify)\w*\s*\(` + (helpers.length ? String.raw`|(?<![\w.$])(` + helpers.join('|') + String.raw`)\s*\(` : ''));
  // per-test assertion check
  const starts = [...src.matchAll(TEST_START)].map((m) => m.index);
  if (!starts.length && !/describe\s*\(/.test(src) && raw.trim()) {
    if (!ASSERT.test(src)) add('no-assertions', 'High', 'Test file without any assertion: it passes whatever the code does.', r);
  }
  starts.forEach((s, i) => {
    const body = src.slice(s, starts[i + 1] ?? src.length);
    const head = body.slice(0, 120);
    if (/^(it|test)\.(skip|todo|fixme)/.test(head)) return;
    if (/^(it|test)\s*\(\s*['"`][^'"`]*['"`]\s*\)/.test(head)) return; // test('name') = todo
    if (!ASSERT_HERE.test(body)) add('no-assertions', 'High', 'Test with no assertion (no expect/assert): it passes even when the feature is broken.', `${r}:${lineOf(src, s)}`, lines[lineOf(src, s) - 1]);
    else {
      const matchers = [...body.matchAll(/\bexpect(?:\.soft)?\s*\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)\s*(?:\.\s*(?:not|resolves|rejects)\s*)*\.\s*(\w+)/g)];
      if (matchers.length && matchers.every((m) => /^(toMatchSnapshot|toMatchInlineSnapshot|toMatchFileSnapshot|toHaveScreenshot)$/.test(m[2])) && !e2e)
        add('snapshot-only', 'Medium', 'Test only compares a snapshot: snapshots get updated blindly and rarely state what is correct. Assert the values that matter.', `${r}:${lineOf(src, s)}`, lines[lineOf(src, s) - 1]);
      if (matchers.length && matchers.every((m) => /^(toHaveBeenCalled|toHaveBeenCalledWith|toHaveBeenCalledTimes|toBeCalled|toBeCalledWith|toHaveBeenLastCalledWith|toHaveBeenNthCalledWith)$/.test(m[2])))
        add('mock-only-assertions', 'Medium', 'Test only checks that mocks were called, never a real result (value, DB row, response): it can pass while the feature is broken.', `${r}:${lineOf(src, s)}`, lines[lineOf(src, s) - 1]);
    }
  });

  // mocking the module under test
  const base = path.basename(f).replace(/\.(test|spec|e2e)\.[cm]?[jt]sx?$/, '').toLowerCase();
  for (const m of src.matchAll(/\b(vi|jest)\.(mock|doMock)\(\s*['"]([^'"]+)['"]/g)) {
    const target = m[3];
    if (!/^[.@~/]/.test(target)) continue; // packages (stripe, next/headers) are external
    const tb = path.basename(target).replace(/\.[cm]?[jt]sx?$/, '').toLowerCase();
    const tb2 = tb === 'index' ? path.basename(path.dirname(target)).toLowerCase() : tb;
    if (tb2 === base) add('mocks-module-under-test', 'High', 'The test mocks the very module it is supposed to test: it tests the mock, not the code.', `${r}:${lineOf(src, m.index)}`, m[0]);
  }

  // mocking the data layer (own db module, Prisma, Supabase, Drizzle, Mongoose) in a test of local code
  const DATA_PKG = /^(@prisma\/client|prisma|drizzle-orm(\/.*)?|mongoose|@supabase\/(supabase-js|ssr))$/;
  const DATA_SEG = /(^|\/)(db|database|prisma|supabase|drizzle|mongoose)(\/|\.[cm]?[jt]s$|$)/;
  const mockedData = [...src.matchAll(/\b(vi|jest)\.(mock|doMock)\(\s*['"]([^'"]+)['"]/g)]
    .filter((m) => DATA_PKG.test(m[3]) || (/^[.@~/]/.test(m[3]) && DATA_SEG.test(m[3].replace(/^@\//, ''))));
  // component render tests (Testing Library, *.test.tsx) mock the browser client by design
  const componentTest = /\.(test|spec)\.[jt]sx$/.test(f) || /['"]@testing-library\//.test(raw);
  if (mockedData.length && !e2e && !componentTest) {
    const mocked = new Set(mockedData.map((m) => m[3]));
    const localImports = [...src.matchAll(/\bfrom\s+['"]([.@~/][^'"]*)['"]|\bimport\s*\(\s*['"]([.@~/][^'"]*)['"]/g)]
      .map((m) => m[1] || m[2])
      .filter((p) => !mocked.has(p) && !DATA_SEG.test(p.replace(/^@\//, '')) && !/(^|\/)(test|tests|__tests__|__mocks__|fixtures?|mocks?|setup)(\/|$)/.test(p));
    if (localImports.length) for (const m of mockedData) {
      const tb = path.basename(m[3]).replace(/\.[cm]?[jt]sx?$/, '').toLowerCase();
      if (tb === base) continue; // already reported as mocks-module-under-test
      add('mocks-data-layer', 'High', 'The test mocks the database layer of the code it tests: the real query (its where clause, ownership filter, constraints) is never run, so an IDOR or a wrong query passes green. Use a real test database; mock only external services.', `${r}:${lineOf(src, m.index)}`, m[0]);
    }
  }

  lines.forEach((l, i) => {
    const n = `${r}:${i + 1}`;
    const code = strip(l);
    if (/(?<![\w$])(it|test|describe|context|suite)\.only\s*\(|(?<![\w.$])(fit|fdescribe)\s*\(/.test(code))
      add('focused-test', 'High', '.only / fit / fdescribe left in: every other test in the file (or suite) is silently not run.', n, l);
    if (/(?<![\w$])(it|test|describe|context|suite)\.skip\s*\(|(?<![\w.$])(xit|xdescribe|xtest)\s*\(|\btest\.fixme\s*\(/.test(code))
      add('skipped-test', 'Medium', 'Skipped test: whatever it guarded is unprotected. Fix it or delete it with a reason; keep a skip only with an issue link and a date.', n, l);
    if (/expect\s*\(\s*(true|1|'[^']*'|"[^"]*")\s*\)\s*\.\s*(toBe|toEqual|toBeTruthy)\s*\(\s*(true|1|'[^']*'|"[^"]*")?\s*\)/.test(code) && !/expect\s*\(\s*(true|1)\s*\)\s*\.\s*toBe\s*\(\s*(false|0)\s*\)/.test(code))
      add('always-true-assertion', 'High', 'Assertion that can never fail (expect(true).toBe(true)): it checks nothing.', n, l);
    if (e2e && /\bwaitForTimeout\s*\(|\bcy\.wait\s*\(\s*\d|new Promise\s*\(\s*\(?\s*\w*\s*\)?\s*=>\s*setTimeout|\bsleep\s*\(\s*\d/.test(code))
      add('e2e-sleep', 'Medium', 'Fixed sleep in an E2E test: too short in CI (flaky), too long locally (slow). Use web-first assertions (await expect(locator).toBeVisible()) or wait for the response.', n, l);
    if (!e2e && /new Promise\s*\(\s*\(?\s*\w*\s*\)?\s*=>\s*setTimeout\s*\([^,]+,\s*\d{3,}/.test(code))
      add('test-sleep', 'Low', 'Real sleep in a unit/integration test: slow and timing-dependent. Use fake timers or await the actual work.', n, l);
    if (/:nth-child\(|:nth-of-type\(|\bxpath=|\.locator\(\s*['"`]\/\/|\bcy\.xpath\(|\.(nth|first|last)\(\s*\d*\s*\)\.click/.test(code) || /\.(locator|\$|\$\$|get)\(\s*['"`][^'"`]*(\s*>\s*[^'"`>]+){3,}['"`]/.test(code) || /\.(locator|get)\(\s*['"`](\.[\w-]+\s+){3,}/.test(code))
      add('fragile-selector', 'Low', 'Fragile selector (nth-child, XPath, long CSS chain): breaks on harmless layout changes. Use getByRole / getByLabel / getByText, or data-testid.', n, l);
    for (const m of code.matchAll(/https?:\/\/([^\s'"`/:?#)]+)(:\d+)?([^\s'"`)]*)/g)) {
      const host = m[1];
      if (LOCAL_HOST.test(host) || BENIGN_HOST.test(host + m[3])) continue;
      if (usesMsw) continue; // URLs intercepted by MSW / nock
      if (/\.supabase\.co$/.test(host)) add('hosted-db-in-tests', 'High', 'Tests point at a hosted Supabase project: if it is production, tests read or write real users\' data. Use Supabase local (supabase start) or a separate test project.', n, host);
      else add('real-network-in-tests', 'Medium', 'Test calls a real external URL: slow, flaky and may hit production or a paid API. Mock external APIs at the network edge (MSW) or use the provider\'s test mode.', n, host);
    }
    for (const [re, kind] of SECRET_PATTERNS) if (re.test(l)) add('live-secret-in-tests', 'Critical', 'A live/production secret is written in a test file: rotate it, remove it, and use test keys from .env.test / CI secrets.', n, kind);
    for (const m of l.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g))
      if (jwtRole(m[0]) === 'service_role') add('live-secret-in-tests', 'Critical', 'A Supabase service-role key is hard-coded in a test: rotate it if it is a real project\'s key; tests read keys from .env.test. Note: tests that act as a user must not use it (it bypasses RLS).', n, 'service_role JWT');
    if (/\b(Math\.random\(\)|Date\.now\(\)|new Date\(\s*\))/.test(code) && /\bexpect\s*\(/.test(code) && !controlsTime && !seeded)
      add('uncontrolled-time-random', 'Low', 'The expected value depends on the real clock or Math.random: the test can fail at midnight, month end or by chance. Freeze time (vi.useFakeTimers + setSystemTime) or inject the value.', n, l);
  });
  if (/@faker-js\/faker|from ['"]faker['"]/.test(raw) && !seeded && /\bexpect\s*\([^)]*faker\./.test(src))
    add('uncontrolled-time-random', 'Low', 'faker used in assertions without faker.seed(): a failure can\'t be reproduced.', r);
}

// ------------------------------------------------------------------ 3. Python tests
for (const f of pyTests) {
  const raw = read(f), r = rel(f), lines = raw.split('\n');
  const defs = [...raw.matchAll(/^(\s*)(async\s+)?def\s+(test_\w+)\s*\(/gm)];
  defs.forEach((d, i) => {
    const body = raw.slice(d.index, defs[i + 1]?.index ?? raw.length);
    if (!/\bassert\b|pytest\.raises|\.assert\w*\(|self\.assert\w+\(|expect\(/.test(body)) add('no-assertions', 'High', 'Test with no assertion: it passes even when the feature is broken.', `${r}:${lineOf(raw, d.index)}`, d[3]);
  });
  lines.forEach((l, i) => {
    const n = `${r}:${i + 1}`;
    if (/@pytest\.mark\.skip\b|@unittest\.skip|pytest\.skip\(/.test(l)) add('skipped-test', 'Medium', 'Skipped test: whatever it guarded is unprotected.', n, l);
    if (/\btime\.sleep\(\s*[\d.]+\s*\)/.test(l)) add('test-sleep', 'Low', 'time.sleep in a test: slow and timing-dependent. Wait for the condition or freeze time (freezegun / time-machine).', n, l);
    if (/^\s*assert\s+(True|1)\s*(#.*)?$/.test(l)) add('always-true-assertion', 'High', 'assert True can never fail: it checks nothing.', n, l);
    for (const [re, kind] of SECRET_PATTERNS) if (re.test(l)) add('live-secret-in-tests', 'Critical', 'A live/production secret is written in a test file: rotate it and use test keys from env.', n, kind);
  });
}

// ------------------------------------------------------------------ 4. Playwright config
const pwConfigs = byName(/(^|\/)playwright\.config\.[cm]?[jt]s$/);
if (has(/^@playwright\/test$/) && !pwConfigs.length) add('playwright-no-config', 'Medium', 'Playwright installed but no playwright.config: no baseURL, no webServer, no projects for mobile.', 'package.json');
for (const f of pwConfigs) {
  const src = strip(read(f)), r = rel(f);
  if (!/\bwebServer\s*:/.test(src)) add('playwright-no-webserver', 'Medium', 'No webServer in playwright.config: tests assume the app is already running (fails in CI, or silently tests whatever runs on that URL). Add webServer with the start command and URL.', r);
  if (!/forbidOnly/.test(src)) add('playwright-no-forbidonly', 'Low', 'No forbidOnly: a test.only left in will make CI run one test and pass. Add forbidOnly: !!process.env.CI.', r);
  const m = src.match(/baseURL\s*:\s*['"`](https?:\/\/[^'"`]+)['"`]/);
  if (m) {
    const host = m[1].replace(/^https?:\/\//, '').split(/[/:]/)[0];
    if (!LOCAL_HOST.test(host) && !/(^|[.-])(staging|stage|dev|test|qa|preview|sandbox)([.-]|$)/i.test(host))
      add('e2e-against-production', 'High', 'E2E baseURL is hard-coded to what looks like a production host: tests create real orders/users. Point it at localhost, a preview or a staging environment.', `${r}:${lineOf(src, m.index)}`, host);
  }
  const rt = src.match(/retries\s*:\s*(?:process\.env\.CI\s*\?\s*)?(\d+)/);
  if (rt && Number(rt[1]) > 2) add('retries-hide-flaky', 'Low', `retries: ${rt[1]} hides flaky tests. Keep 0-2 to collect a trace, and fix every test that needed a retry.`, `${r}:${lineOf(src, rt.index)}`);
}

// ------------------------------------------------------------------ 5. coverage thresholds
const covConfigs = byName(/(^|\/)(vitest|vite|jest)\.config\.[cm]?[jt]s$|(^|\/)package\.json$/).filter((f) => !/node_modules/.test(f));
for (const f of covConfigs) {
  const src = read(f), r = rel(f);
  const block = src.match(/(thresholds|coverageThreshold)\s*["']?\s*:\s*\{[\s\S]{0,400}?\}/);
  if (block && (/\b(lines|statements|functions|branches)\s*["']?\s*:\s*100\b/.test(block[0]) || /\b100\s*:\s*true/.test(block[0])))
    add('coverage-100', 'Medium', 'Coverage threshold set to 100%: it pushes toward shallow tests written to hit lines (snapshots, mocks) instead of tests that catch bugs. Use coverage to find untested risky code; a floor on critical folders is enough.', `${r}:${lineOf(src, block.index)}`);
}

// ------------------------------------------------------------------ 6. test env pointing at a remote DB
for (const f of byName(/(^|\/)\.env\.test(\.local)?$/)) {
  read(f).split('\n').forEach((l, i) => {
    const m = l.match(/^\s*(?:export\s+)?(DATABASE_URL|DB_URL|POSTGRES_URL|DIRECT_URL|MONGODB_URI|MONGO_URL|SUPABASE_URL|NEXT_PUBLIC_SUPABASE_URL)\s*=\s*['"]?([^'"\s#]+)/);
    for (const [re, kind] of SECRET_PATTERNS) if (re.test(l)) add('live-secret-in-tests', 'Critical', 'A live key is in the test env file: tests must use test keys (sk_test_, local Supabase keys).', `${rel(f)}:${i + 1}`, kind);
    if (!m) return;
    let host = '';
    try { host = new URL(m[2]).hostname; } catch { host = (m[2].match(/@([^:/?]+)/) ?? [])[1] ?? ''; }
    if (host && !LOCAL_HOST.test(host) && !/^(db|postgres|mongo|supabase[\w-]*)$/.test(host))
      add('test-env-remote-db', 'High', 'The test environment points at a remote database: if it is shared or production, tests overwrite real data (and resets wipe it). Use a local or a dedicated test database, and add a guard that refuses non-test URLs.', `${rel(f)}:${i + 1}`, m[1] + ' (remote host)');
  });
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
const e2eCount = jsTests.filter((f) => isE2E(f, read(f))).length;
console.log('test-check (read-only) — ' + root);
console.log(`Detected: ${pkg ? 'Node project' : 'no package.json'}${isPython ? ' + Python' : ''} | runners: ${runners.join(', ') || 'none'} | test files: ${testFiles.length} (E2E: ${e2eCount}, Python: ${pyTests.length}) | Playwright config: ${pwConfigs.length ? 'yes' : 'no'}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const sev of ['Critical', 'High', 'Medium', 'Low']) {
  const group = sorted.filter(([, v]) => v.severity === sev);
  if (!group.length) continue;
  console.log(`\n=== ${sev} ===`);
  for (const [rule, { why, items }] of group) {
    console.log(`\n[${sev}] ${rule} — ${items.length} found\n  ${why}`);
    for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
    if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
  }
}
console.log('\nNot checkable from the files — prove by running: does each important test FAIL when the feature is broken (run it before the fix, or break the code and revert)? Do permission tests run as a normal user, not with an admin/service-role key? Is the test database separate from production?');
process.exitCode = 0;
