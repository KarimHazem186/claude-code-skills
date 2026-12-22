#!/usr/bin/env node
// pay-check.mjs: part of the payments-engineer skill.
// READ-ONLY. Scans a JS/TS project for money-flow mistakes AI-written code often has:
// prices/totals taken from the browser, orders marked paid on a success/return page or in client
// code, webhook/callback routes (including Supabase Edge Functions) without signature or HMAC checks,
// webhooks without a uniqueness check on the provider transaction/event id,
// JSON parsed before a raw-body signature check, Float money columns, money tables without a
// currency, secret/live keys in client code or NEXT_PUBLIC_* vars, and card numbers/CVV in logs,
// forms or the database schema.
// It never changes a file, never uses the network and needs no packages. It prints file:line and
// variable names only, never secret values.
//
// How to run (Node 18+):
//   node <skill>/scripts/pay-check.mjs [project-folder] [--max=15]
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each
// finding before reporting it. Provider dashboards (callback URL, delivery logs, enabled methods)
// can't be seen from the repo.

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

const SRC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const isTest = (r) => /(\.|-)(test|spec|e2e)\.[cm]?[jt]sx?$|(^|\/)(__tests__|__mocks__|tests?|e2e|cypress|playwright|fixtures?)\//.test(r);
const code = files.filter((f) => SRC_EXT.test(f) && !/\.d\.ts$|\.min\.js$/.test(f) && !isTest(rel(f)))
  .map((f) => ({ f, r: rel(f), src: read(f) }));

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
    .replace(/[A-Za-z0-9_\-]{20,}/g, (w) => (/[a-z]/.test(w) && /\d/.test(w) ? '***' : w)); // keeps ENV_VAR_NAMES, hides key-like values
}

// Strip comments (keep strings and line numbers) so commented-out code doesn't count.
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));
}

// ------------------------------------------------------------------ classify files
const isClient = (src) => /^\s*(['"])use client\1/m.test(src.slice(0, 300));
const isPage = (r) => /(^|\/)app\/.*\/?page\.[jt]sx?$|(^|\/)page\.[jt]sx?$/.test(r) || (/(^|\/)(src\/)?pages\//.test(r) && !/(^|\/)pages\/api\//.test(r));
// Supabase Edge Functions (supabase/functions/<name>/index.ts with Deno.serve / serve) are route handlers too
const isEdgeFn = (r, src) => /(^|\/)supabase\/functions\//.test(r) && /\b(Deno\.)?serve\s*\(/.test(src);
const isRouteHandler = (r, src) => /(^|\/)route\.[cm]?[jt]s$/.test(r) || /(^|\/)pages\/api\//.test(r) || /\b(app|router)\.(post|get|all)\s*\(/.test(src) || /@(Post|Get)\s*\(/.test(src) || isEdgeFn(r, src);
const WEBHOOK_PATH = /(webhook|callback|notif|ipn|hook)/i;
// Only payment-related files count (a Clerk/GitHub/Resend webhook or a /notifications route is not this skill's business).
const PAY_CONTEXT = /billing|session_id|paymob|kashier|fawry|stripe|paddle|lemon_?squeezy|lemonsqueezy|payment|\border\b|\borders\b|transaction|invoice|subscription|checkout|refund|amount_cents|hmac/i;
const isWebhook = (r, src) => PAY_CONTEXT.test(r + '\n' + src) && (
  (WEBHOOK_PATH.test(r) && isRouteHandler(r, src) && (/(^|\/)pages\/api\//.test(r) || isEdgeFn(r, src) || /\bPOST\b|\b(app|router)\.post\s*\(|@Post/.test(src)))
  || /\b(app|router)\.post\s*\(\s*['"`][^'"`]*(webhook|callback|notif|ipn)/i.test(src));
const VERIFY = /timingSafeEqual|constructEvent|constructEventAsync|webhooks\.(unwrap|unmarshal)\s*\(|subtle\.(verify|sign)\s*\(|verify(Signature|Webhook|Hmac|Callback|Paymob|Kashier|Fawry|Paddle|Stripe)\w*\s*\(|validateSignature|checkSignature|isValidSignature|\b(?!jwt\b|jose\b)[A-Za-z_]\w*\.verify\s*\(/i;
const exportsGet = (src) => /export\s+(async\s+)?function\s+GET\b|export\s+const\s+GET\b|\.get\s*\(\s*['"`]|@Get\s*\(/.test(src);

const PROVIDER_CREATE = /intention|unifiedcheckout|payment_keys|ecommerce\/orders|paymob|kashier|fawry|checkout\.sessions\.create|paymentIntents\.create|payment_intents|createPayment|initiatePayment|createCheckout|amount_cents|lemonsqueezy|paddle/i;
const MONEY = '(total|amount|price|totalPrice|totalAmount|amountCents|amount_cents|totalCents|amountPiasters|amount_piasters|totalPiasters|total_piasters|subtotal|grandTotal|finalPrice|finalAmount)';
const PAID_WRITE = /\b(status|paymentStatus|payment_status|orderStatus|order_status|state)\s*:\s*['"`](paid|PAID|Paid|succeeded|SUCCEEDED|completed|COMPLETED)['"`]|\b(is_?[pP]aid|paid|isPro|is_pro|isPremium|is_premium)\s*:\s*true\b|\b(plan|tier|subscriptionStatus|subscription_status)\s*:\s*['"`](pro|premium|plus|business|paid|active)['"`]/;
const DB_WRITE = /\.(update|updateMany|upsert|save|findOneAndUpdate|findByIdAndUpdate|updateOne)\s*\(|\.from\([^)]*\)\s*\.update\(|UPDATE\s+\w+\s+SET/i;

// Payment-related env var names (Firebase/Maps "API keys" are public by design and are devops-engineer's business).
const PAY_VAR = /PAYMOB|KASHIER|FAWRY|STRIPE|PADDLE|LEMON|PAYMENT|PAY_|CHECKOUT|HMAC|WEBHOOK|MERCHANT/i;

const providersSeen = new Set();
let webhookCount = 0;

for (const { r, src: raw } of code) {
  const src = stripComments(raw);
  for (const [name, re] of [['Paymob', /paymob/i], ['Kashier', /kashier/i], ['Fawry', /fawry/i], ['Stripe', /\bstripe\b/i], ['Paddle', /paddle/i], ['Lemon Squeezy', /lemonsqueezy|lemon-squeezy/i]])
    if (re.test(src)) providersSeen.add(name);
  const client = isClient(src);
  const webhook = isWebhook(r, src);
  if (webhook) webhookCount++;

  // ---------------------------------------------------------------- 1. amount from the browser
  const SAVES_ORDER = /\b(order|booking|invoice|payment)s?\.(create|insert|upsert)\s*\(|from\(\s*['"`](orders|bookings|invoices|payments)['"`]\s*\)\s*\.(insert|upsert)\s*\(|new\s+Order\s*\(/i;
  const adminOrRefund = /(^|\/)admin\//.test(r) || /refund/i.test(r) || /requireRole|requireAdmin|isAdmin|role\s*===?\s*['"]admin/.test(src);
  if (!webhook && !adminOrRefund && (PROVIDER_CREATE.test(src) || SAVES_ORDER.test(src))) {
    const hits = [];
    for (const m of src.matchAll(new RegExp(`\\b(body|input|args|form|req\\.body|request\\.body|ctx\\.request\\.body|params)\\??\\.${MONEY}\\b`, 'g'))) hits.push(m);
    for (const m of src.matchAll(new RegExp(`(formData|searchParams|query)\\.get\\(\\s*['"\`]${MONEY}['"\`]`, 'g'))) hits.push(m);
    for (const m of src.matchAll(/const\s*\{([^}]*)\}\s*=\s*(await\s+)?(req|request)\.(json\(\)|body)|const\s*\{([^}]*)\}\s*=\s*(body|input|req\.body|request\.body)\b/g)) {
      const names = (m[1] ?? m[5] ?? '').split(',').map((s) => s.trim().split(/[:=\s]/)[0]);
      if (names.some((n) => new RegExp(`^${MONEY}$`).test(n))) hits.push(m);
    }
    for (const m of hits) add('client-amount', 'Critical', 'The payment or order amount comes from the browser request: anyone can change it and pay 1 EGP. Accept only product ids and quantities, compute the total on the server from the database, and send the provider the amount stored on the order.', `${r}:${lineOf(src, m.index)}`, m[0]);
  }
  // Client code that talks to the provider with an amount (secret calls from the browser)
  if (client && /amount_cents|amountCents|unit_amount/.test(src) && /fetch\([^)]*(paymob|kashier|fawry|stripe)\.|accept\.paymob|api\.stripe\.com/i.test(src)) {
    const m = src.match(/fetch\(/);
    add('client-calls-provider', 'Critical', 'Client code calls the payment provider directly with an amount: the amount and any key used are under the user\'s control. Create the payment on the server.', `${r}:${lineOf(src, m.index)}`, 'fetch(<provider API>)');
  }

  // ---------------------------------------------------------------- 2. paid set on a return page / client / GET
  const adminish = /(^|\/)admin\//.test(r) || /requireRole|requireAdmin|isAdmin|role\s*===?\s*['"]admin/.test(src);
  const m2 = src.match(PAID_WRITE);
  if (m2 && DB_WRITE.test(src) && !adminish && PAY_CONTEXT.test(r + '\n' + src)) {
    const where = `${r}:${lineOf(src, m2.index)}`;
    if (client) add('paid-in-client', 'Critical', 'Client-side code marks the order/payment as paid: anyone can do the same from the browser console. Only the server sets paid, from a verified webhook or a server-to-server status query.', where, m2[0]);
    else if (isPage(r)) add('paid-on-return-page', 'Critical', 'A page (success/return/thank-you) marks the order as paid: the customer\'s browser coming back proves nothing and the URL can be opened by hand. Show the status from the database; let the verified webhook set paid.', where, m2[0]);
    else if (isRouteHandler(r, src) && !isEdgeFn(r, src) && exportsGet(src) && !/export\s+(async\s+)?function\s+POST|export\s+const\s+POST|\.post\s*\(|@Post/.test(src) && /searchParams|req\.query|request\.query|query\./.test(src))
      add('paid-on-redirect-get', 'High', 'A GET handler (the browser redirect back from the provider) marks the order as paid. The redirect can be skipped or replayed; even a valid HMAC on it should only decide what to show. Set paid from the server-to-server callback (POST) or a status query.', where, m2[0]);
  }

  // ---------------------------------------------------------------- 3-5. webhooks
  if (webhook) {
    // signature-ish calls only: jwt.verify( or verifyOrder( don't verify a webhook
    const verifies = VERIFY.test(src) || /createHmac/.test(src);
    const mentionsSig = /hmac|signature/i.test(src);
    if (!verifies) {
      add('webhook-no-verification', 'Critical', mentionsSig
        ? 'Webhook/callback route reads a signature/HMAC but never computes or verifies it: anyone can POST "payment succeeded". Verify it per the provider\'s docs before trusting the body.'
        : 'Webhook/callback route has no signature or HMAC verification: anyone who finds the URL can mark orders paid. Verify the provider signature/HMAC before trusting anything.', r);
    } else {
      // HMAC keyed with an API/secret key instead of the webhook/HMAC secret (Kashier is an exception: it signs with the Payment API key)
      for (const m of src.matchAll(/createHmac\(\s*['"`]\w+['"`]\s*,\s*process\.env\.(\w+)/g)) {
        const v = m[1];
        if (/API_?KEY|SECRET_?KEY|PRIVATE_?KEY/i.test(v) && !/HMAC|WEBHOOK|SIGNING|WHSEC|ENDPOINT/i.test(v) && !/kashier/i.test(src + r))
          add('webhook-wrong-secret', 'High', 'The webhook HMAC is keyed with an API/secret key variable. Most providers sign callbacks with a separate secret (Paymob: the HMAC secret from the dashboard; Stripe: the endpoint signing secret). With the wrong key every real callback fails verification and orders stay unpaid. Check the provider docs.', `${r}:${lineOf(src, m.index)}`, `process.env.${v}`);
      }
      if (/createHmac/.test(src) && !VERIFY.test(src)) {
        const m = src.match(/(===|!==)\s*\w*(hmac|sig|signature)\w*|\w*(hmac|sig|signature)\w*\s*(===|!==)/i);
        if (m) add('webhook-plain-compare', 'Low', 'Signature compared with ===: use crypto.timingSafeEqual (after checking both lengths match) to avoid timing leaks.', `${r}:${lineOf(src, m.index)}`, m[0]);
      }
    }
    // 4. idempotency
    // a uniqueness signal, not just a transaction id in a variable
    if (!/upsert|onConflict|ON\s+CONFLICT|P2002|23505|duplicate|dedupe|idempot|already\s*processed|processed_?events|find(Unique|First)\w*\s*\(\s*\{\s*where\s*:\s*\{[^}]*\b\w*(tx|transaction|event)\w*id\b|\.eq\s*\(\s*['"`]\w*(tx|transaction|event)_?id['"`]/i.test(src))
      add('webhook-no-idempotency', 'High', 'Webhook doesn\'t look idempotent: no check on the provider transaction/event id. Providers retry and send duplicates, so the same payment can be applied twice (double fulfilment, double credit). Store the provider tx/event id with a unique constraint and make a repeat a no-op.', r);
    // 5. raw body for header-signature providers
    // Kashier is left out on purpose: it signs fields listed in `signatureKeys`, not the raw body.
    const headerSig = /stripe-signature|paddle-signature|x-signature|x-hub-signature|webhook-signature|svix-signature|constructEvent/i.test(src);
    if (headerSig) {
      const usesRaw = /\.text\(\)|arrayBuffer\(\)|express\.raw|bodyParser\.raw|rawBody|getRawBody|buffer\(req\)|bodyParser\s*:\s*false/i.test(src);
      const m = src.match(/(req|request)\.json\(\)|JSON\.stringify\(\s*(req\.body|body|request\.body)\s*\)/);
      if (m && !usesRaw) add('webhook-parsed-before-verify', 'High', 'This provider signs the raw request body (signature in a header), but the handler parses JSON first (or re-stringifies it). Re-serialized JSON rarely matches byte for byte, so verification fails or gets "fixed" by removing it. Read the raw body (req.text() / express.raw / bodyParser:false), verify, then JSON.parse.', `${r}:${lineOf(src, m.index)}`, m[0]);
      else if (/(^|\/)pages\/api\//.test(r) && !/bodyParser\s*:\s*false/.test(src)) add('webhook-parsed-before-verify', 'High', 'Pages Router API route with a header signature but without `export const config = { api: { bodyParser: false } }`: Next.js parses the body before you can verify the raw bytes.', r);
    }
  }

  // ---------------------------------------------------------------- 8. secrets in client code
  if (client) {
    for (const m of src.matchAll(/process\.env\.((NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_)?\w*(SECRET|HMAC|PRIVATE|API_KEY|SECRET_KEY|WEBHOOK)\w*)/g)) {
      if (!PAY_VAR.test(m[1]) || /PUBLISHABLE|PUBLIC_KEY$/.test(m[1])) continue;
      const pub = !!m[2];
      add(pub ? 'secret-in-public-env' : 'secret-in-client', pub ? 'Critical' : 'High', pub
        ? 'A payment secret-looking variable with a public prefix is used in client code: it is bundled into the browser for anyone to read. Only publishable/public keys may be public; secret keys, HMAC and webhook secrets stay on the server.'
        : 'Client code reads a secret env var. In Next.js it\'s undefined in the browser (so someone may "fix" it by adding NEXT_PUBLIC_). Move the call to the server.', `${r}:${lineOf(src, m.index)}`, m[1]);
    }
  }
  for (const m of raw.matchAll(/\b(?:[a-z]{2,4}_)?(sk_live|rk_live|whsec)_[A-Za-z0-9]{8,}/g))
    add('hardcoded-secret-key', 'Critical', 'A live secret key / webhook secret is written in the code (value not shown). Rotate it in the provider dashboard, then read it from a server-only env var.', `${r}:${lineOf(raw, m.index)}`, `${m[1]}_… (hidden)`);
  for (const m of raw.matchAll(/\b(?:[a-z]{2,4}_)?sk_test_[A-Za-z0-9]{8,}/g))
    add('hardcoded-test-key', 'Medium', 'A test secret key is written in the code (value not shown): move it to an env var so live keys never end up in code the same way.', `${r}:${lineOf(raw, m.index)}`, 'sk_test_… (hidden)');

  // ---------------------------------------------------------------- 9. card data
  for (const m of src.matchAll(/(console\.(log|info|warn|error|debug)|logger\.\w+|log\.\w+)\s*\(([^\n]*)/g)) {
    if (/card_?number|cardNumber|\bcvv2?\b|\bcvc\b|security_?code|securityCode|card\.number/i.test(m[3]))
      add('card-data-logged', 'Critical', 'Card number / CVV goes into a log. Never log, store or send card data; let the provider\'s hosted page or iframe take the card.', `${r}:${lineOf(src, m.index)}`, m[1]);
  }
  for (const m of src.matchAll(/name\s*=\s*\{?\s*['"`](card_?number|cardNumber|cvv2?|cvc|card-number|security_?code)['"`]/gi))
    add('custom-card-form', 'High', 'Your own form collects card number/CVV: card data passes through your app (big PCI scope, breach risk). Use the provider\'s hosted checkout, iframe or SDK fields instead.', `${r}:${lineOf(src, m.index)}`, m[1]);
}

// ------------------------------------------------------------------ env files: secrets with a public prefix
for (const f of files.filter((f) => /(^|[\\/])\.env(\.[\w.-]+)?$/.test(f))) {
  read(f).split('\n').forEach((l, i) => {
    const m = l.match(/^\s*(?:export\s+)?((NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_)\w*(SECRET|HMAC|PRIVATE|API_KEY|SECRET_KEY|WEBHOOK)\w*)\s*=/);
    if (m && PAY_VAR.test(m[1]) && !/PUBLISHABLE|PUBLIC_KEY$/.test(m[1].replace(/^(NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_)/, '')))
      add('secret-in-public-env-file', 'Critical', 'A payment secret-looking variable has a public prefix: it is bundled into the browser for anyone to read. Rename it without the prefix and use it only on the server; rotate it if it was deployed.', `${rel(f)}:${i + 1}`, m[1]);
  });
}

// ------------------------------------------------------------------ schema: money types, currency, card columns
const MONEY_COL = /^(\w*(price|amount|total|cost|fee|balance|subtotal|tax|vat|refund|payout|commission|discount|credit|wallet)\w*)$/i;
const MONEY_MODEL = /^(?!.*(item|line|lineitem)s?$).*(order|payment|transaction|invoice|charge|payout)/i; // line items inherit the order's currency
for (const f of files.filter((f) => /\.prisma$/.test(f))) {
  const src = read(f);
  for (const mm of src.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)) {
    const [, model, body] = mm;
    const base = lineOf(src, mm.index);
    let hasMoney = false;
    body.split('\n').forEach((l, i) => {
      const m = l.match(/^\s*(\w+)\s+(\w+)(\??)/);
      if (!m) return;
      const [, field, type] = m;
      if (MONEY_COL.test(field)) {
        if (/^(Int|BigInt|Decimal|Float)$/.test(type)) hasMoney = true;
        if (type === 'Float') add('float-money', 'High', 'Money stored as Float: binary floating point can\'t represent 0.10 exactly, so totals and refunds drift by piasters. Use integer minor units (Int: piasters/cents) or Decimal.', `${rel(f)}:${base + i}`, `${model}.${field} Float`);
      }
      if (/^(card_?number|cardNumber|cvv2?|cvc|pan|security_?code|securityCode|cardExpiry|card_?expiry)$/i.test(field))
        add('card-data-in-db', 'Critical', 'The database schema has a card number/CVV/expiry column. Never store card data; store only the provider\'s token, card brand and last 4 digits.', `${rel(f)}:${base + i}`, `${model}.${field}`);
    });
    if (hasMoney && MONEY_MODEL.test(model) && !/^\s*\w*currency\w*\s+/im.test(body))
      add('missing-currency', 'Medium', 'A money table has amounts but no currency column: once a second currency (or a provider reporting in another unit) appears, amounts become ambiguous. Store the currency next to every amount.', `${rel(f)}:${base}`, model);
  }
}
for (const f of files.filter((f) => /\.sql$/.test(f))) {
  const src = read(f);
  for (const m of src.matchAll(/["`]?(\w*(price|amount|total|cost|fee|balance|subtotal|refund|payout|commission)\w*)["`]?\s+(real|double precision|float4|float8|float)\b/gi))
    add('float-money', 'High', 'Money column with a floating-point SQL type: use bigint (minor units) or numeric(12,2).', `${rel(f)}:${lineOf(src, m.index)}`, `${m[1]} ${m[3]}`);
  for (const m of src.matchAll(/["`]?(card_?number|cvv2?|cvc|security_?code)["`]?\s+(text|varchar|char|character)/gi))
    add('card-data-in-db', 'Critical', 'A card number/CVV column in SQL. Never store card data; store the provider token and last 4 only.', `${rel(f)}:${lineOf(src, m.index)}`, m[1]);
}
for (const { r, src } of code) {
  for (const m of src.matchAll(/(\w*(price|amount|total|cost|fee|balance|subtotal)\w*)\s*:\s*(real|doublePrecision|float)\s*\(/gi))
    add('float-money', 'High', 'Money column with a floating-point type (Drizzle real/doublePrecision): use integer minor units or numeric.', `${r}:${lineOf(src, m.index)}`, m[1]);
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
let pkg = {};
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || '{}'); } catch {}
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
for (const [d, n] of [['stripe', 'Stripe'], ['@paddle/paddle-node-sdk', 'Paddle'], ['@lemonsqueezy/lemonsqueezy.js', 'Lemon Squeezy']]) if (deps[d]) providersSeen.add(n);
const orm = deps['@prisma/client'] || deps.prisma ? 'Prisma' : deps['@supabase/supabase-js'] ? 'Supabase' : deps['drizzle-orm'] ? 'Drizzle' : deps.mongoose ? 'Mongoose' : 'unknown';
console.log('pay-check (read-only) — ' + root);
console.log(`Detected: providers: ${[...providersSeen].join(', ') || 'none found'} | webhook/callback routes: ${webhookCount} | ORM: ${orm} | source files: ${code.length}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
if (webhookCount === 0 && providersSeen.size) console.log('\n[info] A payment provider is used but no webhook/callback route was found: how does the app learn a payment succeeded? (A success page is not proof.)');
console.log('\nNot checkable from the repo — confirm in the provider dashboard and production: the callback/webhook URL points to production (not localhost or a preview), delivery logs show 2xx, test vs live keys per environment, enabled payment methods, and that pending orders without a webhook get queried and expired.');
process.exitCode = 0;
