#!/usr/bin/env node
// privacy-check.mjs: part of the privacy-legal skill.
// READ-ONLY. Scans a JS/TS project (plus its SQL migrations, Prisma schema and public files) for
// personal-data handling mistakes AI-written code often has: national ID / card number / CVV columns,
// personal data in log calls, analytics and ad tags (GA4, Meta Pixel, TikTok, Hotjar, Clarity, PostHog)
// loaded with no consent check, cookie banners with "accept" but no "reject", no account-deletion
// code while users exist, analytics identify/events carrying email or phone, personal fields sent to
// AI APIs, no privacy/terms page, OTP/verification/token tables with no expiry or cleanup, and
// personal-data exports placed in public folders or built in client code.
// It also prints an inventory of personal-data columns (table and column NAMES only).
// It never changes a file, never uses the network and needs no packages. It prints file:line, table,
// column and variable names only, never secret or personal values.
//
// How to run (Node 18+):
//   node <skill>/scripts/privacy-check.mjs [project-folder] [--max=15]
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each
// finding before reporting it. Provider regions, retention settings in dashboards, signed DPAs and
// what processors really hold can't be seen from here.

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
const htmlFiles = files.filter((f) => /\.html?$/i.test(f) && !isTest(rel(f))).map((f) => { const raw = read(f); return { f, r: rel(f), raw, src: raw }; });
const sqlFiles = files.filter((f) => /\.sql$/i.test(f) && !isTest(rel(f))).map((f) => { const raw = read(f); return { r: rel(f), src: raw.replace(/--[^\n]*/g, (m) => ' '.repeat(m.length)) }; });
const prismaFiles = files.filter((f) => /\.prisma$/.test(f)).map((f) => ({ r: rel(f), src: read(f) }));

let pkg = {};
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || '{}'); } catch {}
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };

const findings = new Map();
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  const list = findings.get(rule).items;
  if (list.some((i) => i.where === where)) return;
  list.push({ where, text: String(text).replace(/\s+/g, ' ').trim().slice(0, 100) });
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
// Remove the static text of string literals (keep ${…} expressions of template literals), so a
// message like 'invalid email' doesn't count as logging an email.
function codeOnly(s) {
  return s.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''")
    .replace(/`(?:[^`\\]|\\.)*`/g, (t) => ' ' + (t.match(/\$\{[^}]*\}/g) ?? []).join(' ') + ' ');
}

// ------------------------------------------------------------------ personal-data columns
const PII_COL = /(e_?mail|phone|mobile|whatsapp|^tel$|telephone|full_?name|first_?name|last_?name|display_?name|user_?name|^name$|(payer|customer|recipient|billing|shipping)_?name|address|street|^city$|governorate|postal_?code|^zip|birth|^dob$|gender|national_?id|^nid$|^ssn$|passport|^ip$|ip_?address|last_?ip|^lat$|^lng$|latitude|longitude|location|avatar|photo|card_?number|card_?no|^pan$|cvv|cvc|iban|bank_?account)/i;
const NATIONAL_ID_COL = /^(national_?id\w*|nid|ssn|passport_?(no|number)?)$/i;
const CARD_COL = /^(card_?number|card_?no|pan|cvv|cvc|card_?cvv|security_?code)$/i;
const ID_LIKE = /(_id|Id)$/;

const tables = new Map(); // table -> { cols: Set, where }
function addCol(table, col, where) {
  if (!tables.has(table)) tables.set(table, { cols: new Map(), where });
  tables.get(table).cols.set(col, where);
}
for (const { r, src } of sqlFiles) {
  for (const m of src.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)\s*\(/gi)) {
    const table = m[1].replace(/"/g, '').split('.').pop();
    const body = callArgs(src, m.index + m[0].length - 1);
    let offset = m.index + m[0].length;
    for (const line of body.slice(1).split('\n')) {
      const cm = line.match(/^\s*"?([a-zA-Z_][\w]*)"?\s+[a-zA-Z]/);
      if (cm && !/^(constraint|primary|unique|foreign|check|exclude)$/i.test(cm[1])) addCol(table, cm[1], `${r}:${lineOf(src, offset)}`);
      offset += line.length + 1;
    }
  }
  for (const m of src.matchAll(/alter\s+table\s+(?:only\s+)?([\w."]+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?"?(\w+)"?/gi))
    addCol(m[1].replace(/"/g, '').split('.').pop(), m[2], `${r}:${lineOf(src, m.index)}`);
}
for (const { r, src } of prismaFiles) {
  for (const m of src.matchAll(/model\s+(\w+)\s*\{([^}]*)\}/g)) {
    let offset = m.index + m[0].indexOf('{') + 1;
    for (const line of m[2].split('\n')) {
      const cm = line.match(/^\s*(\w+)\s+[A-Z]\w*[?\[\]]*/);
      if (cm && !line.trim().startsWith('@@')) addCol(m[1], cm[1], `${r}:${lineOf(src, offset)}`);
      offset += line.length + 1;
    }
  }
}
const inventory = [];
for (const [table, { cols }] of tables) {
  const pii = [...cols.keys()].filter((c) => PII_COL.test(c) && (!ID_LIKE.test(c) || NATIONAL_ID_COL.test(c)));
  if (pii.length) inventory.push(`${table}: ${pii.join(', ')}`);
  for (const [c, where] of cols) {
    if (CARD_COL.test(c))
      add('card-data-stored', 'Critical', 'A card number / CVV column is stored by the app. Card data must never touch your database: use the payment provider\'s hosted page and keep only its token/reference and the last 4 digits. Storing CVV is never allowed.', where, `${table}.${c}`);
    else if (NATIONAL_ID_COL.test(c))
      add('national-id-stored', 'High', 'A national ID / passport column is stored. Collect it only if a feature truly needs it; then encrypt it, limit and log access, mask it in the UI and never log it. Otherwise remove the column.', where, `${table}.${c}`);
  }
}
const allSchema = sqlFiles.map((s) => s.src).join('\n') + '\n' + prismaFiles.map((p) => p.src).join('\n');
const usersExist = [...tables.keys()].some((t) => /^(users?|profiles?|customers?|accounts?|members?|clients?)$/i.test(t))
  || deps['@supabase/supabase-js'] || deps['next-auth'] || deps['@clerk/nextjs'] || deps['better-auth'] || deps['lucia'];

// ------------------------------------------------------------------ patterns
const LOG_CALL = /\b(console\s*\.\s*(log|info|warn|error|debug)|logger\s*\.\s*(log|info|warn|error|debug|trace|fatal)|log\s*\.\s*(info|warn|error|debug)|Sentry\s*\.\s*(captureMessage|setContext|setExtra))\s*\(/g;
const PII_WORD = /\breq\.body\b|\brequest\.body\b|\bbody\b|\buser\b|\bprofile\b|\bcustomer\b|\b\w*email\w*\b|\b\w*phone\w*\b|\bmobile\b|\bpassword\w*\b|\b\w*token\b|\bnational_?id\b|\bnationalId\b|\baddress\b|\botp\b|\bcode\b/i;
const MASKED = /mask\w*\s*\(|redact\w*|\bhash\w*\s*\(|anonymi[sz]e\w*\s*\(|\blast4\b|\bsafeUser\b|\bpublicUser\b/i;
const TRACKERS = [
  [/googletagmanager\.com|\bgtag\s*\(|<GoogleAnalytics\b|<GoogleTagManager\b|\bReactGA\.initialize/, 'Google Analytics / Tag Manager'],
  [/connect\.facebook\.net|\bfbq\s*\(|ReactPixel\.init|<FacebookPixel\b|<MetaPixel\b/, 'Meta Pixel'],
  [/analytics\.tiktok\.com|\bttq\s*\.\s*(load|page|track)/, 'TikTok Pixel'],
  [/static\.hotjar\.com|\bhj\s*\(\s*['"]|Hotjar\.init|@hotjar\//, 'Hotjar'],
  [/clarity\.ms|\bclarity\s*\(\s*['"]|Clarity\.init/, 'Microsoft Clarity'],
  [/\bposthog\s*\.\s*init\s*\(/, 'PostHog'],
  [/snap\.licdn\.com|\b_linkedin_partner_id\b|snaptr\s*\(|sc-static\.net/, 'LinkedIn / Snap pixel'],
];
const CONSENT = /consent|cookieChoice|cookie_choice|cookiesAccepted|analyticsAllowed|allowTracking|hasOptedIn|opt_?in|optIn|opt_out_capturing_by_default|cookieless_mode|persistence\s*:\s*['"]memory['"]|analytics_storage|ad_storage/i;
const AI_CALL = /\b(chat\s*\.\s*completions\s*\.\s*create|responses\s*\.\s*create|messages\s*\.\s*create|generateText|streamText|generateObject)\s*\(/g;
const PII_FIELD = /\.(email|phone\w*|mobile|address\w*|national_?id|nationalId|full_?name|fullName|birth_?date|birthDate|dob)\b|\$\{\s*(email|phone|address|nationalId|fullName)\s*\}/i;
const DELETE_ACCOUNT = /delete_?(user|account|me|my_?account|profile)\b|deleteUser\s*\(|deleteAccount|delete-account|account\/delete|auth\.admin\.deleteUser|remove_?account|closeAccount|erase_?user|anonymi[sz]e_?user/i;
const BANNER_FILE = /cookie|consent|gdpr/i;
const BANNER_TEXT = /cookie|cookies|consent|كوكيز|الكوكيز|ملفات تعريف الارتباط|ملفات الارتباط/i;
const ACCEPT_TEXT = />\s*(Accept|Allow|Agree|I agree|Got it|OK|Okay|موافق|أوافق|اوافق|قبول|موافقة|تمام|حسنا)[^<>]{0,30}</i;
const REJECT_TEXT = /reject|decline|deny|refuse|necessary only|essential only|only necessary|only essential|رفض|ارفض|أرفض|الضرورية فقط|الأساسية فقط|لا أوافق|لا اوافق/i;

for (const { r, src } of code) {
  const client = /^\s*(['"])use client\1/m.test(src.slice(0, 400));

  // ---------------------------------------------------------------- personal data in logs
  for (const m of src.matchAll(LOG_CALL)) {
    const a = callArgs(src, m.index + m[0].length - 1);
    const c = codeOnly(a).replace(/\b(user|profile|customer)\s*\??\.\s*(id|role|created_at|createdAt)\b|\b\w+(Id|_id|Count|_count)\b|\berror\.code\b|\berr\.code\b|\bstatus\s*code\b/gi, ' ');
    const hit = c.match(PII_WORD);
    if (hit && !MASKED.test(a))
      add('pii-in-logs', 'High', 'A log call includes personal data or secrets (request body, user/profile object, email, phone, password, token, OTP). Logs are kept, copied to log services and read by many people. Log ids, not identities; mask email/phone (a***@x.com) or use a logger with redaction.', `${r}:${lineOf(src, m.index)}`, `${m[1].replace(/\s+/g, '')}(… ${hit[0]} …)`);
  }

  // ---------------------------------------------------------------- tracking with no consent check
  if (!/\.(test|spec)\./.test(r)) {
    for (const [re, name] of TRACKERS) {
      const m = src.match(re);
      if (m && !CONSENT.test(src))
        add('tracking-without-consent', 'High', 'An analytics/ads tag loads with no consent check in the same file: it tracks visitors before they choose. For EU visitors this needs prior opt-in, and the Egyptian 2026 guidance describes prior consent for cookies/SDKs too. Load it only after the visitor accepts that category (or use a consent mode that sends no identifiers first).', `${r}:${lineOf(src, m.index)}`, name);
    }
  }

  // ---------------------------------------------------------------- cookie banner with no reject
  if (/\.(tsx|jsx|vue|svelte)$/.test(r) && (BANNER_FILE.test(r) || BANNER_TEXT.test(src)) && ACCEPT_TEXT.test(src) && BANNER_TEXT.test(src) && !REJECT_TEXT.test(src)) {
    const m = src.match(ACCEPT_TEXT);
    add('banner-no-reject', 'Medium', 'A cookie/consent banner has an accept button but no reject option. Refusing must be as easy as accepting (a "Reject all" button next to "Accept all" on the first layer), with categories unticked and a way to change the choice later.', `${r}:${lineOf(src, m.index)}`, 'accept button, no reject');
  }

  // ---------------------------------------------------------------- analytics identify with PII
  for (const m of src.matchAll(/\b(identify|people\s*\.\s*set|setPersonProperties|setUserProperties|setUser|register|capture|track|alias)\s*\(/g)) {
    const before = src.slice(Math.max(0, m.index - 30), m.index);
    if (!/(posthog|mixpanel|analytics|amplitude|segment|gtag|ga|Sentry|heap|plausible|umami|ph|client)\s*\??\.\s*$/i.test(before)) continue;
    const a = callArgs(src, m.index + m[0].length - 1);
    const hit = codeOnly(a).match(/\b(email|e_mail|phone\w*|mobile|full_?name|fullName|address|national_?id|nationalId)\b/i);
    if (hit && !MASKED.test(a))
      add('analytics-pii', 'High', 'An analytics identify/event sends personal data (email, phone, name, address) to the analytics provider. Identify by your internal user id only; keep contact details in your database.', `${r}:${lineOf(src, m.index)}`, `${m[1]}(… ${hit[1]} …)`);
  }

  // ---------------------------------------------------------------- personal data to AI providers
  const aiFile = /from\s+['"](openai|@anthropic-ai\/sdk|ai|@ai-sdk\/[\w-]+)['"]|require\(\s*['"](openai|@anthropic-ai\/sdk)['"]\s*\)/.test(src);
  if (aiFile) {
    for (const m of src.matchAll(AI_CALL)) {
      // the call itself plus template-literal prompts built in the same file
      const a = callArgs(src, m.index + m[0].length - 1);
      const prompts = (src.match(/`(?:[^`\\]|\\.)*`/g) ?? []).filter((t) => /\$\{/.test(t)).join('\n');
      const hit = (a + '\n' + prompts).match(PII_FIELD);
      if (hit)
        add('pii-to-ai', 'Medium', 'Personal fields (email, phone, address, name, national ID) appear to go into a prompt sent to an AI provider. Send only what the feature needs (replace identities with placeholders), check the provider\'s retention/training settings, and name the provider in the privacy policy.', `${r}:${lineOf(src, m.index)}`, `${m[1].replace(/\s+/g, '')} with ${hit[0].replace(/[${}\s]/g, '')}`);
    }
  }

  // ---------------------------------------------------------------- client-side personal data export
  if (client && /text\/csv|\.csv['"`]|download\s*=|new\s+Blob\s*\(/.test(src) && /\.(from|select)\s*\([^)]*\b(email|phone)\b/.test(src)) {
    const m = src.match(/text\/csv|\.csv['"`]|new\s+Blob\s*\(/);
    add('client-pii-export', 'Medium', 'A client component appears to fetch customer emails/phones and build a file export in the browser. Exports of personal data belong in a server route that checks the admin role and logs who exported what.', `${r}:${lineOf(src, m.index)}`, 'export built in a client component');
  }
}

// ------------------------------------------------------------------ html files: tags with no consent
for (const { r, src } of htmlFiles) {
  if (/^(public\/)?(privacy|terms|cookies?)/i.test(r)) continue;
  for (const [re, name] of TRACKERS) {
    const m = src.match(re);
    if (m && !CONSENT.test(src))
      add('tracking-without-consent', 'High', 'An analytics/ads tag loads with no consent check in the same file: it tracks visitors before they choose. Load it only after the visitor accepts that category.', `${r}:${lineOf(src, m.index)}`, name);
  }
}

// ------------------------------------------------------------------ no account deletion
const allCode = code.map((c) => c.src).join('\n') + '\n' + allSchema;
const hasDelete = DELETE_ACCOUNT.test(allCode) || files.some((f) => /delete[-_]?account|account[\\/]delete/i.test(rel(f)));
if (usersExist && !hasDelete)
  add('no-account-deletion', 'High', 'Users can create accounts but no account-deletion route, action or function was found. People have the right to have their data deleted, and Google Play and Apple require in-app account deletion. Add a server-side delete that also cleans files and processors and anonymizes orders.', 'project', 'no delete-account code found');

// ------------------------------------------------------------------ no privacy / terms page
const routeFiles = files.map(rel).filter((r) => /^(src\/)?(app|pages)\/|^public\/.*\.html?$|^[^/]+\.html?$/.test(r));
const hasPrivacy = routeFiles.some((r) => /privacy|khosousia|خصوصية|legal/i.test(r));
const hasTerms = routeFiles.some((r) => /terms|conditions|tos\b|shorout|legal/i.test(r));
if (code.length && routeFiles.length && !hasPrivacy)
  add('no-privacy-page', 'Low', 'No privacy policy page route was found (e.g. app/privacy/page.tsx). Write one from the data inventory, in the users\' language, with version and date.', 'project', 'no /privacy route');
if (code.length && routeFiles.length && !hasTerms)
  add('no-terms-page', 'Low', 'No terms of use page route was found (e.g. app/terms/page.tsx).', 'project', 'no /terms route');

// ------------------------------------------------------------------ OTP / token tables with no expiry or cleanup
for (const [table, { cols, where }] of tables) {
  if (!/(otp|verification|verify|one_?time|reset|magic|codes?$|tokens?$|sessions?$)/i.test(table)) continue;
  const names = [...cols.keys()];
  const hasExpiry = names.some((c) => /expir|valid_until|ttl/i.test(c));
  if (!hasExpiry) {
    add('otp-no-expiry', 'Medium', 'A table of codes/tokens/sessions has no expiry column: codes stay valid and stored forever. Add expires_at, check it on use, and delete expired or used rows with a scheduled job.', where, table);
  } else {
    const t = table.replace(/[^\w]/g, '');
    const cleanup = new RegExp(`delete\\s+from\\s+(\\w+\\.)?"?${t}"?|from\\s*\\(\\s*['"\`]${t}['"\`]\\s*\\)[\\s\\S]{0,200}?\\.delete\\s*\\(|\\b${t}\\s*\\.\\s*deleteMany\\s*\\(|cron\\.schedule[\\s\\S]{0,300}${t}`, 'i');
    if (!cleanup.test(allCode))
      add('otp-no-cleanup', 'Low', 'Codes/tokens have an expiry column but nothing deletes old rows: expired codes pile up with phone numbers/emails next to them. Add a scheduled cleanup (pg_cron or a protected cron route).', where, table);
  }
}

// ------------------------------------------------------------------ personal data files in public folders
for (const f of files) {
  const r = rel(f);
  if (!/^(public|static|assets)\//.test(r) || !/\.(csv|json|sql|xlsx?)$/i.test(r) || /manifest|site\.webmanifest|locales?\//i.test(r)) continue;
  const head = read(f).slice(0, 2000);
  if (/\b(e-?mail|phone|mobile|national_?id|address)\b/i.test(head) || /@[\w-]+\.[a-z]{2,}/i.test(head) || /\.xlsx?$/i.test(r))
    add('public-pii-export', 'Critical', 'A data file with personal-data fields sits in a public folder: anyone can download it by URL. Remove it from the deploy (and from git history), check access logs, and treat it as a possible breach.', r, 'file in public folder');
}
for (const f of files.filter((f) => /(^|[\\/])\.env(\.[\w.-]+)?$/.test(f))) {
  read(f).split('\n').forEach((l, i) => {
    const m = l.match(/^\s*(?:export\s+)?((?:NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_|REACT_APP_)\w*(EXPORT|DUMP|BACKUP|CUSTOMERS?_(CSV|SHEET|URL))\w*)\s*=/);
    if (m) add('public-pii-export', 'Critical', 'A public env var points to a data export/backup: its value is bundled into the browser. Keep export/backup locations server-only.', `${rel(f)}:${i + 1}`, m[1]);
  });
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
const PROCESSORS = [['@supabase/supabase-js', 'Supabase'], ['resend', 'Resend'], ['@sendgrid/mail', 'SendGrid'], ['nodemailer', 'SMTP'], ['twilio', 'Twilio'], ['posthog-js', 'PostHog'], ['posthog-node', 'PostHog'], ['mixpanel-browser', 'Mixpanel'], ['@vercel/analytics', 'Vercel Analytics'], ['@next/third-parties', 'Google tags'], ['react-ga4', 'GA4'], ['react-facebook-pixel', 'Meta Pixel'], ['@sentry/nextjs', 'Sentry'], ['@sentry/node', 'Sentry'], ['openai', 'OpenAI'], ['@anthropic-ai/sdk', 'Anthropic'], ['cloudinary', 'Cloudinary'], ['next-cloudinary', 'Cloudinary'], ['uploadthing', 'UploadThing'], ['algoliasearch', 'Algolia'], ['stripe', 'Stripe'], ['googleapis', 'Google APIs'], ['@aws-sdk/client-s3', 'AWS S3']];
const seen = new Set(PROCESSORS.filter(([d]) => deps[d]).map(([, n]) => n));
const envNames = files.filter((f) => /(^|[\\/])\.env(\.[\w.-]+)?$/.test(f)).flatMap((f) => read(f).split('\n').map((l) => (l.match(/^\s*(?:export\s+)?(\w+)\s*=/) ?? [])[1]).filter(Boolean));
for (const [re, n] of [[/PAYMOB/, 'Paymob'], [/FAWRY/, 'Fawry'], [/KASHIER/, 'Kashier'], [/WHATSAPP|WA_/, 'WhatsApp'], [/META_PIXEL|FB_PIXEL|FACEBOOK_PIXEL/, 'Meta Pixel'], [/GA_|GTAG|GA4|MEASUREMENT_ID/, 'Google Analytics'], [/TIKTOK/, 'TikTok'], [/POSTHOG/, 'PostHog'], [/RESEND/, 'Resend'], [/CLOUDINARY/, 'Cloudinary'], [/OPENAI/, 'OpenAI'], [/SENTRY/, 'Sentry'], [/GOOGLE_DRIVE|GDRIVE/, 'Google Drive']])
  if (envNames.some((v) => re.test(v))) seen.add(n);

console.log('privacy-check (read-only) — ' + root);
console.log(`Detected: processors (packages/env names): ${[...seen].join(', ') || 'none found'} | tables with personal data: ${inventory.length} | users/accounts: ${usersExist ? 'yes' : 'no'} | account deletion code: ${hasDelete ? 'yes' : 'no'} | privacy page: ${hasPrivacy ? 'yes' : 'no'} | terms page: ${hasTerms ? 'yes' : 'no'} | source files: ${code.length}, SQL files: ${sqlFiles.length}`);
if (inventory.length) {
  console.log('\n[info] personal-data columns (names only; start the data inventory from these):');
  for (const line of inventory.slice(0, 40)) console.log('  - ' + line);
}
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm by hand: each provider\'s data region and retention settings in its dashboard, signed DPAs, what processors already hold (email audiences, analytics persons), backup retention, server log retention, whether tags really wait for consent in the browser (Network tab after "Reject all"), and the company details the legal pages need.');
process.exitCode = 0;
