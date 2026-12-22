#!/usr/bin/env node
// track-check.mjs: part of the analytics-engineer skill.
// READ-ONLY. Scans a JS/TS project for product-analytics mistakes AI-written code often has:
// personal data (email, phone, name, address, tokens) in event properties, purchase/signup tracked
// only from the browser, mixed event-naming styles, analytics secrets in client code or public env
// vars, Google/Meta/TikTok tags or PostHog loaded before consent where a consent setup exists,
// analytics running in development without a guard (or guarded only by NODE_ENV, which preview deploys
// also set to production), PostHog in a single-page app counting only the first pageview, analytics
// initialised in more than one place,
// session recording with input masking turned off, and purchase events that can't be deduplicated.
// It never changes a file, never uses the network and needs no packages. It prints file:line and
// variable names only, never secret values.
//
// How to run (Node 18+):
//   node <skill>/scripts/track-check.mjs [project-folder] [--max=15]
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each
// finding before reporting it. Dashboards (which events really arrive, filters, consent settings,
// data retention) can't be seen from the repo.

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

const SRC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|vue|svelte|astro|html)$/;
const isTest = (r) => /(\.|-)(test|spec|e2e)\.[cm]?[jt]sx?$|(^|\/)(__tests__|__mocks__|tests?|e2e|cypress|playwright|fixtures?)\//.test(r);
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length))
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
}
const code = files.filter((f) => SRC_EXT.test(f) && !/\.d\.ts$|\.min\.js$/.test(f) && !isTest(rel(f)))
  .map((f) => { const raw = read(f); return { f, r: rel(f), raw, src: stripComments(raw) }; });

const findings = new Map();
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  const list = findings.get(rule).items;
  if (list.some((i) => i.where === where)) return;
  list.push({ where, why, text: mask(String(text).replace(/\s+/g, ' ').trim()).slice(0, 120) });
}
function mask(t) {
  return t.replace(/\b(phx|phc|sk|whsec|EAA)[A-Za-z0-9_\-]{8,}/g, '$1_*** (hidden)')
    .replace(/[A-Za-z0-9_\-]{24,}/g, (w) => (/[a-z]/.test(w) && /\d/.test(w) ? '***' : w));
}

// Text of a call starting at the "(" index, balanced, string-aware (good enough for heuristics).
function callText(src, open) {
  let depth = 0, q = null;
  for (let i = open; i < src.length && i < open + 4000; i++) {
    const c = src[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return src.slice(open, i + 1); }
  }
  return src.slice(open, open + 400);
}

// ------------------------------------------------------------------ classify
const isClientFile = (r, src) => /^\s*(['"])use client\1/m.test(src.slice(0, 400))
  || /from\s+['"]posthog-js(\/react)?['"]|from\s+['"]mixpanel-browser['"]|from\s+['"]react-ga4['"]|\bwindow\.|\bdocument\./.test(src)
  || /\.(vue|svelte|html|astro)$/.test(r)
  || (/(^|\/)(components|hooks)\//.test(r) && !/['"]use server['"]/.test(src));
const isServerFile = (r, src) => !/^\s*(['"])use client\1/m.test(src.slice(0, 400)) && (
  /from\s+['"]posthog-node['"]|require\(\s*['"]posthog-node['"]\)|mp\/collect|graph\.facebook\.com\/[^'"`]*\/events|business-api\.tiktok\.com|plausible\.io\/api\/event|api(-eu)?\.mixpanel\.com\/(track|import)|['"]use server['"]/.test(src)
  || /(^|\/)(route|middleware)\.[cm]?[jt]s$|(^|\/)pages\/api\/|(^|\/)(server|api|webhooks?)\/|(^|\/)lib\/server\//.test(r));

// Tracking calls: [regex finding the call start, function that returns {name, propsText}]
const TRACKERS = [
  { re: /\bposthog\??\.capture\s*\(/g, kind: 'posthog' },
  { re: /\b(?:ph|client|analytics|\w*[pP]ost[hH]og\w*)\??\.capture(?:Immediate)?\s*\(/g, kind: 'posthog' },
  { re: /\bgtag\s*\(\s*['"]event['"]/g, kind: 'gtag' },
  { re: /\bmixpanel\??\.track\s*\(/g, kind: 'mixpanel' },
  { re: /\bplausible\s*\(/g, kind: 'plausible' },
  { re: /\bumami\??\.track\s*\(/g, kind: 'umami' },
  { re: /\bfbq\s*\(\s*['"]track(?:Custom)?['"]/g, kind: 'fbq' },
  { re: /\bttq\??\.track\s*\(/g, kind: 'ttq' },
  { re: /\banalytics\??\.track\s*\(/g, kind: 'segment' },
  { re: /\btrack(?:Event)?\s*\(\s*['"`]/g, kind: 'wrapper' },
];
function eventsIn(src) {
  const out = [];
  const seen = new Set();
  for (const { re, kind } of TRACKERS) {
    for (const m of src.matchAll(re)) {
      const open = src.indexOf('(', m.index);
      if (seen.has(open)) continue;
      seen.add(open);
      const text = callText(src, open);
      let name = null;
      if (kind === 'gtag' || kind === 'fbq') name = (text.match(/^\(\s*['"][^'"]+['"]\s*,\s*['"]([^'"]+)['"]/) || [])[1];
      else name = (text.match(/^\(\s*['"`]([^'"`$]+)['"`]/) || text.match(/\bevent\s*:\s*['"`]([^'"`]+)['"`]/) || [])[1];
      if (!name && kind === 'posthog' && !/\bevent\s*:/.test(text) && !/^\(\s*['"`]/.test(text)) continue;
      out.push({ kind, name: name ?? null, text, index: m.index, open });
    }
  }
  return out;
}

// Personal data keys (exact names only: plan_name, product_name, email_verified are fine).
const PII_KEYS = 'email|e_mail|user_email|customer_email|phone|phone_number|phoneNumber|mobile|mobile_number|full_name|fullName|first_name|firstName|last_name|lastName|name|address|street|street_address|national_id|nationalId|password|token|access_token|accessToken|refresh_token|card_number|cardNumber|cvv';
const PII_KEY_RE = new RegExp(`[{,]\\s*(?:(['"])(${PII_KEYS})\\1\\s*:|(${PII_KEYS})\\s*(?=[:,}]))`, 'g');
const PII_VALUE_RE = /\.(email|phone|phoneNumber|phone_number|mobile|fullName|full_name|address|password|accessToken|access_token|nationalId|national_id)\b(?!\s*\()/g;
const PERSON_OK = /^(email|name|first_name|firstName|last_name|lastName|full_name|fullName)$/; // tolerated in identify/$set person properties (with a reason), never in event properties

function scanPii(text, r, src, index, scope) {
  for (const m of text.matchAll(PII_KEY_RE)) {
    const key = m[2] ?? m[3];
    const where = `${r}:${lineOf(src, index + m.index + m[0].indexOf(key))}`;
    if (scope === 'event' && key === 'name') {
      // a bare "name" is often a product/plan/course name, not a person: only flag when the value doesn't look like one
      const value = text.slice(m.index + m[0].length).replace(/^\s*:?\s*/, '');
      if (/^['"`]/.test(value) || /^(product|plan|course|item|category|file|page|step|feature|experiment|variant|lesson|service|p|c|i)(\?)?\./.test(value)) continue;
      add('name-in-event', 'Medium', 'An event property called "name" may carry the person\'s name. If it is the user\'s name, remove it; if it is a product/plan name, rename it (product_name, plan) so the tracking plan stays clear.', where, `name: ${value.slice(0, 30)}`);
      continue;
    }
    if (scope === 'person' && PERSON_OK.test(key))
      add('pii-in-person-properties', 'Low', 'A person profile gets email/name. Allowed only if you really need it inside the analytics tool (e.g. to contact users) and your privacy policy says so; otherwise send only the user id and non-personal traits (plan, signup month).', where, key);
    else add('pii-in-event', 'High', scope === 'person'
      ? 'Phone, address, national id, passwords or tokens go to the analytics tool as person properties. Never send these; use the internal user id.'
      : 'Personal data (email, phone, name, address, token…) is sent as an event property. Events are copied to a third party, kept for years and seen by everyone with dashboard access. Send the internal user id and non-personal properties (plan, item count, amount band) instead.', where, key);
  }
  for (const m of text.matchAll(PII_VALUE_RE)) {
    const key = m[1];
    if (scope === 'person' && PERSON_OK.test(key)) continue;
    if (scope === 'person' && /^email$/.test(key)) continue;
    add('pii-in-event', 'High', 'A personal field (user.email, form.phone…) is passed into an analytics call. Send the internal user id instead; never email, phone, name, address or tokens in event properties.', `${r}:${lineOf(src, index + m.index)}`, `.${key}`);
  }
}

// GA4 recommended events and Meta/TikTok standard events keep their own names; PostHog $events are built in.
const GA4_RECOMMENDED = new Set(['sign_up', 'login', 'purchase', 'refund', 'begin_checkout', 'add_to_cart', 'remove_from_cart', 'view_item', 'view_item_list', 'select_item', 'add_payment_info', 'add_shipping_info', 'view_cart', 'add_to_wishlist', 'generate_lead', 'search', 'share', 'select_content', 'tutorial_begin', 'tutorial_complete', 'page_view', 'view_promotion', 'select_promotion', 'earn_virtual_currency', 'spend_virtual_currency', 'join_group', 'level_up', 'post_score', 'unlock_achievement', 'exception', 'screen_view']);
const BUSINESS = /^(purchase|purchased|order_?(completed|paid|placed|created)|checkout_?completed|payment_?(succeeded|completed|success)|sign_?up|signed_?up|user_?signed_?up|signup_?completed|registration_?completed|account_?created|subscription_?(started|created|activated)|subscribed|completeregistration|subscribe|completepayment|placeanorder)$/i;
const normEvent = (n) => {
  const s = n.toLowerCase().replace(/[\s_\-]/g, '');
  if (/^(purchase|purchased|ordercompleted|orderpaid|orderplaced|ordercreated|checkoutcompleted|paymentsucceeded|paymentcompleted|paymentsuccess|completepayment|placeanorder)$/.test(s)) return 'purchase';
  if (/^(signup|signedup|usersignedup|signupcompleted|registrationcompleted|accountcreated|completeregistration)$/.test(s)) return 'signup';
  if (/^(subscriptionstarted|subscriptioncreated|subscriptionactivated|subscribed|subscribe)$/.test(s)) return 'subscription';
  return s;
};
const styleOf = (n) => /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(n) ? 'snake_case'
  : /^[a-z]+([A-Z][a-z0-9]*)+$/.test(n) ? 'camelCase'
  : /^([A-Z][a-z0-9]*)+$/.test(n) ? 'PascalCase'
  : /\s/.test(n) ? 'Words With Spaces'
  : /-/.test(n) ? 'kebab-case'
  : /^[A-Z0-9_]+$/.test(n) ? 'UPPER_CASE' : 'mixed';

// ------------------------------------------------------------------ scan
const ANALYTICS_VAR = /POSTHOG|\bGA4?_|_GA4?_|GOOGLE_ANALYTICS|MEASUREMENT|GTAG|GTM|MIXPANEL|META_|\bFB_|_FB_|FACEBOOK|PIXEL|CAPI|CONVERSIONS|TIKTOK|PLAUSIBLE|UMAMI|SEGMENT|AMPLITUDE/i;
const SECRET_VAR = /SECRET|PERSONAL_API_KEY|PERSONAL_KEY|ACCESS_TOKEN|PRIVATE|SERVICE_ACCOUNT|API_SECRET|ADMIN_KEY/i;
const consentRepo = code.some(({ src, r }) => /gtag\s*\(\s*['"]consent['"]|react-cookie-consent|vanilla-cookieconsent|cookieconsent|@c15t|c15t|klaro|cookiebot|usercentrics|cookiehub|iubenda|onetrust|opt_in_capturing|opt_out_capturing|cookieless_mode/i.test(src) || /consent|cookie-?banner/i.test(r));
const CONSENT_GATE = /consent|cookies?_?accepted|cookiesAccepted|hasConsent|analyticsAllowed|allowAnalytics|opt_?in|opt_out_capturing_by_default|cookieless_mode|analytics_storage|accepted/i;
const ENV_GUARD = /NODE_ENV|VERCEL_ENV|APP_ENV|NEXT_PUBLIC_(APP_)?ENV|import\.meta\.env\.(PROD|DEV|MODE)|isProd|isDev|isProduction|localhost|if\s*\(\s*!\s*[\w.]*(KEY|Key|key|TOKEN|Token|token|_ID|Id)\b|[\w.]*(KEY|TOKEN|_ID)\s*&&|opt_out_capturing\s*\(/;

const inits = { posthog: [], gtagConfig: [], mixpanel: [], fbq: [], ttq: [], plausibleScript: [], nextGA: [], gtm: [] };
const allEvents = [];
let sessionRecording = false;

// server helpers that wrap analytics (e.g. captureServerEvent in lib/posthog-server.ts)
const WRAPPER_SRC = /from\s+['"]posthog-node['"]|require\(\s*['"]posthog-node['"]\)|posthog\.com\/(i\/v0\/e|capture|batch)|\/i\/v0\/e\/|mp\/collect|api(-eu)?\.mixpanel\.com\/(track|import)|plausible\.io\/api\/event/;
const wrappers = new Set();
for (const { r, src } of code) if (WRAPPER_SRC.test(src) && !/(^|\/)(route|page|layout|middleware)\.[cm]?[jt]sx?$|(^|\/)pages\//.test(r))
  for (const m of src.matchAll(/export\s+(?:async\s+)?function\s+([a-z]\w*)|export\s+const\s+([a-z]\w*)\s*=\s*(?:async\s*)?\(/g)) wrappers.add(m[1] || m[2]);
const WRAP_CALL = wrappers.size ? new RegExp(String.raw`\b(${[...wrappers].join('|')})\s*\(\s*(?:[\w.]+\s*,\s*)?(?:\{[^}]*?\bevent\s*:\s*)?['"]([$A-Za-z_][\w$ ]*)['"]`, 'g') : null;

for (const { r, src, raw } of code) {
  const client = isClientFile(r, src);
  const server = isServerFile(r, src);

  // ---------------------------------------------------------------- inits
  for (const m of src.matchAll(/\bposthog\??\.init\s*\(/g)) inits.posthog.push({ r, line: lineOf(src, m.index), src, text: callText(src, src.indexOf('(', m.index)) });
  for (const m of src.matchAll(/\bnew\s+PostHog\s*\(/g)) void m; // server client: fine to have one per server module
  for (const m of src.matchAll(/gtag\s*\(\s*['"]config['"]\s*,\s*([^,)]+)/g)) inits.gtagConfig.push({ r, line: lineOf(src, m.index), id: m[1].trim(), src });
  for (const m of src.matchAll(/\bmixpanel\??\.init\s*\(/g)) inits.mixpanel.push({ r, line: lineOf(src, m.index), src });
  for (const m of src.matchAll(/fbq\s*\(\s*['"]init['"]/g)) inits.fbq.push({ r, line: lineOf(src, m.index), src });
  for (const m of src.matchAll(/\bttq\??\.load\s*\(/g)) inits.ttq.push({ r, line: lineOf(src, m.index), src });
  for (const m of src.matchAll(/<GoogleAnalytics\b/g)) inits.nextGA.push({ r, line: lineOf(src, m.index), src });
  for (const m of src.matchAll(/<GoogleTagManager\b|googletagmanager\.com\/gtm\.js/g)) inits.gtm.push({ r, line: lineOf(src, m.index), src });
  for (const m of src.matchAll(/plausible\.io\/js\/|data-domain=|script\.js[^\n]*data-website-id|data-website-id/g)) inits.plausibleScript.push({ r, line: lineOf(src, m.index), src });

  // ---------------------------------------------------------------- events + PII
  const evs = eventsIn(src);
  // GA4 Measurement Protocol / Meta CAPI / TikTok bodies sent from the server: events: [{ name: 'purchase', ... }]
  if (server && /mp\/collect|graph\.facebook\.com\/[^'"`]*\/events|business-api\.tiktok\.com/.test(src))
    for (const m of src.matchAll(/\b(?:name|event_name|event)\s*:\s*['"]([A-Za-z_]+)['"]/g)) evs.push({ kind: 'server-api', name: m[1], text: '', index: m.index });
  if (server && WRAP_CALL) for (const m of src.matchAll(WRAP_CALL)) evs.push({ kind: 'server-helper', name: m[2], text: callText(src, src.indexOf('(', m.index)), index: m.index });
  for (const ev of evs) {
    allEvents.push({ ...ev, r, line: lineOf(src, ev.index), client, server });
    let text = ev.text;
    // person properties inside a server capture ($set / $set_once) are judged as person data
    text = text.replace(/\$set(_once)?['"]?\s*:\s*\{[^{}]*\}/g, (m) => { scanPii(m.replace(/^[^{]*/, ''), r, src, (ev.open ?? ev.index) + ev.text.indexOf(m) + m.indexOf('{'), 'person'); return ' '.repeat(m.length); });
    // skip the event name itself and the distinctId field (ids are fine)
    text = text.replace(/\b(distinctId|distinct_id|event)\s*:\s*[^,}]+/g, (m) => ' '.repeat(m.length));
    scanPii(text, r, src, ev.open ?? ev.index, 'event');
    if (/location\.href|window\.location\b(?!\.pathname)|searchParams\.toString\(\)|\breq\.url\b|request\.url\b/.test(text)) {
      const mm = text.match(/location\.href|window\.location\b(?!\.pathname)|searchParams\.toString\(\)|\breq\.url\b|request\.url\b/);
      add('full-url-in-event', 'Medium', 'A full URL (with its query string) is sent as an event property. Reset-password links, magic links and payment returns carry tokens in the URL. Send the path only, or strip the query string first.', `${r}:${lineOf(src, (ev.open ?? ev.index) + mm.index)}`, mm[0]);
    }
  }
  // identify() person properties and email as distinct id
  for (const m of src.matchAll(/\b(posthog|mixpanel|analytics)\??\.(identify|people\.set|register|setPersonProperties)\s*\(/g)) {
    const open = src.indexOf('(', m.index);
    const text = callText(src, open);
    const first = (text.match(/^\(\s*([^,)]+)/) || [])[1] ?? '';
    if (m[2] === 'identify' && /email|\.mail\b/i.test(first))
      add('email-as-distinct-id', 'Medium', 'The user is identified by email. Emails change, get typed differently and are personal data that then sits on every event. Identify with the internal user id (the same one the server uses).', `${r}:${lineOf(src, m.index)}`, first);
    scanPii(text.slice(first.length + 1), r, src, open + first.length + 1, m[2] === 'register' ? 'event' : 'person');
  }

  // ---------------------------------------------------------------- secrets
  for (const m of src.matchAll(/process\.env\.((NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_|REACT_APP_)?\w+)|import\.meta\.env\.((VITE_|PUBLIC_)\w+)/g)) {
    const v = m[1] ?? m[3];
    if (!ANALYTICS_VAR.test(v) || !SECRET_VAR.test(v)) continue;
    const pub = /^(NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_|REACT_APP_)/.test(v);
    if (pub || client) add(pub ? 'analytics-secret-public' : 'analytics-secret-in-client', pub ? 'Critical' : 'High', pub
      ? 'An analytics secret (personal API key, Measurement Protocol api_secret, Conversions API access token…) has a public prefix: it ships in the browser bundle. Public project keys (PostHog phc_, GA4 measurement id, pixel id) may be public; secrets never. Rename without the prefix, use it only on the server, rotate it.'
      : 'Client code reads an analytics secret. It must only be used on the server (route handler, server action).', `${r}:${lineOf(src, m.index)}`, v);
  }
  for (const m of raw.matchAll(/\bphx_[A-Za-z0-9]{10,}/g))
    add('hardcoded-analytics-secret', 'Critical', 'A PostHog personal API key (phx_…) is written in the code (value not shown). It can read and change your analytics data. Rotate it in PostHog and keep it in a server-only env var.', `${r}:${lineOf(raw, m.index)}`, 'phx_… (hidden)');
  for (const m of raw.matchAll(/api_secret=([A-Za-z0-9_\-]{8,})/g))
    add('hardcoded-analytics-secret', 'Critical', 'A GA4 Measurement Protocol api_secret is written in the code (value not shown). Rotate it in GA4 and read it from a server-only env var.', `${r}:${lineOf(raw, m.index)}`, 'api_secret=… (hidden)');
  if (client && /mp\/collect|graph\.facebook\.com\/[^'"`]*\/events|business-api\.tiktok\.com/.test(src)) {
    const m = src.match(/mp\/collect|graph\.facebook\.com\/[^'"`]*\/events|business-api\.tiktok\.com/);
    add('server-api-from-client', 'Critical', 'Browser code calls a server-to-server analytics API (GA4 Measurement Protocol / Meta Conversions API / TikTok Events API). Its secret is then visible to everyone and anyone can send fake purchases. Call it from the server after the fact is true.', `${r}:${lineOf(src, m.index)}`, m[0]);
  }
  for (const m of raw.matchAll(/\bphc_[A-Za-z0-9]{10,}/g))
    add('hardcoded-project-key', 'Low', 'The PostHog project key is hardcoded (it is public, not a secret). Read it from an env var so development and production can use different projects.', `${r}:${lineOf(raw, m.index)}`, 'phc_… (hidden)');

  // ---------------------------------------------------------------- session recording masking
  if (/\bsession_recording\s*:|disable_session_recording\s*:\s*false|startSessionRecording|enable_recording_console_log|record_sessions_percent/.test(src)) sessionRecording = true;
  for (const m of src.matchAll(/maskAllInputs\s*:\s*false|maskAllTextInputs\s*:\s*false|maskInputOptions\s*:\s*\{[^}]*password\s*:\s*false|record_mask_text_selector\s*:\s*['"]{2}|maskTextSelector\s*:\s*null/g))
    add('replay-masking-off', 'High', 'Session recording has input masking turned off: typed passwords, card numbers, phone numbers and addresses end up in recordings. Keep inputs masked (the default), and add ph-no-capture / maskTextSelector on pages that show personal data.', `${r}:${lineOf(src, m.index)}`, m[0]);

  // ---------------------------------------------------------------- dedupe: purchase without id
  for (const m of src.matchAll(/gtag\s*\(\s*['"]event['"]\s*,\s*['"]purchase['"]/g)) {
    const t = callText(src, src.indexOf('(', m.index));
    if (!/transaction_id/.test(t)) add('purchase-without-id', 'Medium', 'GA4 purchase sent without transaction_id: refreshes of the thank-you page and retries count as new purchases. Send the order id as transaction_id (never an empty string).', `${r}:${lineOf(src, m.index)}`, "gtag('event','purchase')");
  }
}

// ------------------------------------------------------------------ cross-file checks
let SPA_DEPS = {};
try { const p = JSON.parse(read(path.join(root, 'package.json')) || '{}'); SPA_DEPS = { ...(p.dependencies ?? {}), ...(p.devDependencies ?? {}) }; } catch {}
// 1. business events only from the browser
const serverNames = new Set(allEvents.filter((e) => e.name && e.server && !e.client).map((e) => normEvent(e.name)));
for (const e of allEvents) {
  if (!e.name || !BUSINESS.test(e.name.replace(/\s/g, ''))) continue;
  if (!e.client || e.server) continue;
  if (serverNames.has(normEvent(e.name))) continue;
  const onClick = /onClick|onSubmit|handleClick|handleSubmit|addEventListener\(\s*['"](click|submit)/.test(code.find((c) => c.r === e.r)?.src.slice(Math.max(0, e.index - 600), e.index) ?? '');
  add('business-event-client-only', 'High', `A business-critical event is sent only from the browser${onClick ? ' (on a click/submit)' : ''}: it fires when the user clicks, not when the payment or signup really succeeded, is lost to ad-blockers and counts twice on retries. Send it from the server after the fact is true (verified payment webhook, user row created), with the same user id; keep a client event only for the click itself (e.g. checkout_started).`, `${e.r}:${e.line}`, `${e.kind}: ${e.name}`);
}

// 2. naming styles
const customNames = new Map();
for (const e of allEvents) {
  if (!e.name || e.name.startsWith('$')) continue;
  if (GA4_RECOMMENDED.has(e.name)) continue;
  if (e.kind === 'fbq' || e.kind === 'ttq' || e.kind === 'server-api') continue; // Meta/TikTok standard events are PascalCase by spec
  const s = styleOf(e.name);
  if (!customNames.has(s)) customNames.set(s, []);
  customNames.get(s).push(e);
}
if (customNames.size > 1) {
  for (const [s, list] of customNames) for (const e of list.slice(0, 4))
    add('mixed-event-naming', 'Medium', 'Custom event names use more than one style (e.g. signup_completed, SignUp, "Order Placed"). The same action ends up as several events and funnels break. Pick one scheme (object_action in snake_case: order_completed, project_created) and write it in the tracking plan; GA4 recommended names (sign_up, purchase) stay as Google defines them.', `${e.r}:${e.line}`, `${s}: ${e.name}`);
}
// near-duplicates: same normalised name, different spelling
const byNorm = new Map();
for (const e of allEvents) if (e.name && !e.name.startsWith('$') && e.kind !== 'fbq' && e.kind !== 'ttq' && e.kind !== 'server-api') {
  const n = e.name.toLowerCase().replace(/[\s_\-]/g, '');
  if (!byNorm.has(n)) byNorm.set(n, new Set());
  byNorm.get(n).add(e.name);
}
for (const [, set] of byNorm) if (set.size > 1) {
  const names = [...set];
  const e = allEvents.find((x) => x.name === names[1]);
  add('duplicate-event-spellings', 'Medium', 'The same event is sent under different spellings: dashboards count them as different events. Keep one name.', `${e.r}:${e.line}`, names.join(' / '));
}

// 3. duplicate init
const multi = (list) => [...new Set(list.map((x) => x.r))];
if (multi(inits.posthog).length > 1) for (const x of inits.posthog) add('duplicate-init', 'Medium', 'PostHog is initialised in more than one file. Keep one init (one provider component in the root layout); extra inits can override config and double-send events.', `${x.r}:${x.line}`, 'posthog.init');
const gaIds = new Map();
for (const x of inits.gtagConfig) { const id = x.id.replace(/['"`]/g, ''); if (!gaIds.has(id)) gaIds.set(id, []); gaIds.get(id).push(x); }
for (const [id, list] of gaIds) if (multi(list).length > 1 || (list.length && inits.nextGA.length)) for (const x of [...list, ...inits.nextGA]) add('duplicate-init', 'Medium', 'The same GA4 property is configured in more than one place (gtag config twice, or gtag plus <GoogleAnalytics>/GTM). Every page_view and purchase is counted twice. Keep one.', `${x.r}:${x.line}`, x.id ? `gtag config ${id}` : '<GoogleAnalytics>');
if (inits.gtm.length && (inits.gtagConfig.length || inits.nextGA.length)) for (const x of inits.gtm) add('duplicate-init', 'Medium', 'GTM and a direct GA4 tag are both present: if GTM also has a GA4 tag for the same property, events count twice. Use one of them.', `${x.r}:${x.line}`, 'GTM + gtag');
if (multi(inits.mixpanel).length > 1) for (const x of inits.mixpanel) add('duplicate-init', 'Medium', 'Mixpanel is initialised in more than one file. Keep one init.', `${x.r}:${x.line}`, 'mixpanel.init');
if (multi(inits.fbq).length > 1) for (const x of inits.fbq) add('duplicate-init', 'Medium', 'The Meta pixel is initialised in more than one file: events count twice. Keep one.', `${x.r}:${x.line}`, "fbq('init')");

// 4. consent: only judged when the project has a consent setup
if (consentRepo) {
  const hasConsentDefault = code.some(({ src }) => /gtag\s*\(\s*['"]consent['"]\s*,\s*['"]default['"]/.test(src));
  for (const x of inits.gtagConfig) {
    const iDef = x.src.search(/gtag\s*\(\s*['"]consent['"]\s*,\s*['"]default['"]/);
    const iCfg = x.src.search(/gtag\s*\(\s*['"]config['"]/);
    if (!hasConsentDefault) add('tag-before-consent', 'High', 'The project has a cookie/consent banner, but GA4 is configured without a consent default: it sets cookies before the visitor chooses. Call gtag(\'consent\',\'default\', {… denied}) before gtag(\'config\') and update it from the banner.', `${x.r}:${x.line}`, 'gtag config, no consent default');
    else if (iDef > -1 && iDef > iCfg) add('tag-before-consent', 'High', 'gtag(\'consent\',\'default\') runs after gtag(\'config\'): Google ignores defaults set out of order. Move the default before config.', `${x.r}:${x.line}`, 'consent default after config');
  }
  for (const x of [...inits.fbq, ...inits.ttq]) if (!CONSENT_GATE.test(x.src))
    add('tag-before-consent', 'High', 'The project has a consent banner, but this ad pixel loads without checking it. Load the pixel only after the visitor accepts marketing cookies.', `${x.r}:${x.line}`, x.src.includes('fbq') ? "fbq('init')" : 'ttq.load');
  for (const x of inits.posthog) if (!CONSENT_GATE.test(x.text) && !CONSENT_GATE.test(x.src))
    add('posthog-before-consent', 'Medium', 'The project has a consent banner, but PostHog starts tracking with cookies before the choice. Start opted out (or cookieless) and opt in from the banner, or load it after consent.', `${x.r}:${x.line}`, 'posthog.init');
}

// 5. dev guard
const EXPLICIT_ENV = /VERCEL_ENV|CONTEXT\b|APP_ENV|NEXT_PUBLIC_(APP_)?ENV|import\.meta\.env\.(PROD|MODE)|isProd|isProduction/;
for (const x of [...inits.posthog, ...inits.mixpanel, ...inits.fbq]) {
  if (!ENV_GUARD.test(x.src))
    add('no-env-guard', 'Low', 'Analytics starts in every environment: your own local clicks and test orders go into the production numbers. Start it only when an explicit app environment says production (e.g. NEXT_PUBLIC_APP_ENV=production, set only on the production deployment), or use a separate test project key per environment.', `${x.r}:${x.line}`, 'init without env guard');
  else if (/NODE_ENV/.test(x.src) && !EXPLICIT_ENV.test(x.src))
    add('env-guard-node-env-only', 'Low', 'The analytics guard checks only NODE_ENV. Preview deployments (Vercel, Netlify) are built with NODE_ENV=production, so QA clicks and test orders on preview URLs land in the production project. Guard on an explicit NEXT_PUBLIC_APP_ENV set only on production (or the platform\'s production flag exposed at build time), or use a separate key per environment.', `${x.r}:${x.line}`, 'NODE_ENV-only guard');
}

// 6. PostHog in a single-page app without history-change pageviews
{
  const SPA = ['next', 'react', 'react-dom', 'vue', 'svelte', '@sveltejs/kit', 'react-router', 'react-router-dom', 'vite', 'nuxt', '@angular/core'];
  const spa = SPA.some((d) => SPA_DEPS[d]);
  const manualPageview = code.some(({ src }) => /capture\s*\(\s*['"]\$pageview['"]/.test(src));
  if (spa && !manualPageview) for (const x of inits.posthog)
    if (/from\s+['"]posthog-js['"]|require\(\s*['"]posthog-js['"]\)/.test(x.src) && !/\b(defaults|capture_pageview)\s*:/.test(x.text))
      add('posthog-spa-pageviews', 'Medium', 'posthog.init in a single-page app without defaults or capture_pageview: posthog-js then counts only the first page load, not navigations inside the app (Next.js links, React Router), so pageviews and funnels that start with a pageview look several times too low. Set capture_pageview: \'history_change\' (and capture_pageleave: true), or defaults: \'<the latest date in the PostHog docs>\'. Check current docs.', `${x.r}:${x.line}`, 'posthog.init without defaults/capture_pageview');
}

// ------------------------------------------------------------------ env files
for (const f of files.filter((f) => /(^|[\\/])\.env(\.[\w.-]+)?$/.test(f))) {
  read(f).split('\n').forEach((l, i) => {
    const m = l.match(/^\s*(?:export\s+)?((NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_|REACT_APP_)\w+)\s*=/);
    if (m && ANALYTICS_VAR.test(m[1]) && SECRET_VAR.test(m[1]))
      add('analytics-secret-public', 'Critical', 'An analytics secret has a public prefix in the env file: it ships in the browser bundle. Rename it without the prefix and use it only on the server; rotate it if it was deployed.', `${rel(f)}:${i + 1}`, m[1]);
  });
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
let pkg = {};
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || '{}'); } catch {}
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
const tools = new Set();
for (const [d, n] of [['posthog-js', 'PostHog (web)'], ['posthog-node', 'PostHog (server)'], ['mixpanel-browser', 'Mixpanel'], ['mixpanel', 'Mixpanel (server)'], ['react-ga4', 'GA4'], ['@next/third-parties', '@next/third-parties'], ['next-plausible', 'Plausible'], ['@vercel/analytics', 'Vercel Analytics']]) if (deps[d]) tools.add(n);
if (inits.gtagConfig.length || inits.nextGA.length) tools.add('GA4');
if (inits.fbq.length) tools.add('Meta pixel');
if (inits.ttq.length) tools.add('TikTok pixel');
if (inits.plausibleScript.length) tools.add('Plausible/Umami');
console.log('track-check (read-only) — ' + root);
console.log(`Detected: tools: ${[...tools].join(', ') || 'none found'} | tracking calls: ${allEvents.length} (${allEvents.filter((e) => e.server && !e.client).length} server-side) | consent setup: ${consentRepo ? 'yes' : 'none found'} | session recording config: ${sessionRecording ? 'yes' : 'not found'} | source files: ${code.length}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  const same = items.every((it) => it.why === why);
  console.log(`\n[${severity}] ${rule} — ${items.length} found${same ? '\n  ' + why : ''}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}${same ? '' : '\n      ' + it.why}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
if (!files.some((f) => /tracking[-_ ]?plan|analytics[-_ ]?plan|events?\.(md|ya?ml|json)$/i.test(rel(f))) && allEvents.length)
  console.log('\n[info] No tracking plan file found (e.g. docs/tracking-plan.md): write down each event, when it fires, where (client/server) and its properties.');
console.log('\nNot checkable from the repo: which events really arrive (use PostHog Activity / GA4 DebugView / the tool\'s live view), whether test and production use different projects, data retention and IP settings in the dashboard, and whether ad-blockers drop client events.');
process.exitCode = 0;
