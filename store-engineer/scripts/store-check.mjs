#!/usr/bin/env node
// store-check.mjs: part of the store-engineer skill.
// READ-ONLY. Scans a JS/TS store (Next.js, Express/Nest, Prisma, Mongoose, Supabase, raw SQL) for selling-logic
// mistakes AI-written code often has: checkout/order routes trusting price, total, discount or shipping from
// the request; stock read then written (oversell); stock restored on cancel/return with no flag or status
// condition (restored twice); order status taken from the body with no transition check; money in floats;
// coupon usage counted outside a transaction or without a limit; order lines without a stored unit price;
// imports that delete everything or "not in file"; courier/payment webhooks with no secret check; and
// hardcoded courier / tax / payment API keys.
// It never changes a file, never uses the network and needs no packages. It prints file:line and short
// code hints only, never secret or personal values.
//
// How to run (Node 18+):
//   node <skill>/scripts/store-check.mjs [project-folder] [--max=15]
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each finding
// before reporting it.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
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
  for (let i = openIdx; i < src.length && i < openIdx + 6000; i++) {
    const c = src[i];
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return src.slice(openIdx, i + 1); }
  }
  return src.slice(openIdx, openIdx + 1500);
}

const SRC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const isTest = (r) => /(\.|-)(test|spec|e2e)\.[cm]?[jt]sx?$|(^|\/)(__tests__|__mocks__|tests?|e2e|cypress|playwright|fixtures?|evals?)\//.test(r);
const SELF = path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const code = files.filter((f) => SRC_EXT.test(f) && path.resolve(f) !== SELF &&!/\.d\.ts$|\.min\.js$/.test(f) && !isTest(rel(f)))
  .map((f) => { const raw = read(f); return { f, r: rel(f), raw, src: stripComments(raw) }; });
const sqlFiles = files.filter((f) => /\.sql$/i.test(f) && !isTest(rel(f))).map((f) => ({ r: rel(f), src: read(f).replace(/--[^\n]*/g, (m) => ' '.repeat(m.length)) }));
const prismaFiles = files.filter((f) => /\.prisma$/.test(f)).map((f) => ({ r: rel(f), src: read(f).replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length)) }));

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

// ------------------------------------------------------------------ classify
const isClient = (src) => /^\s*(['"])use client\1/m.test(src.slice(0, 400));
const isRouteHandler = (r) => /(^|\/)route\.(ts|js|mjs)$/.test(r) || /(^|\/)pages\/api\//.test(r);
const isServerAction = (src) => /^\s*(['"])use server\1/m.test(src.slice(0, 400)) || /async\s+function\s+\w+\s*\([^)]*\)\s*\{\s*(['"])use server\1/.test(src);
const isExpress = (src) => /\b(router|app|r)\s*\.\s*(get|post|put|patch|delete|all)\s*\(\s*['"`]/.test(src) || /@(Post|Patch|Put|Controller)\s*\(/.test(src);
const isEntry = (c) => !isClient(c.src) && (isRouteHandler(c.r) || isServerAction(c.src) || isExpress(c.src));
const SELL_PATH = /(checkout|order|orders|cart|purchase|buy|place-order|placeorder|payment|pay)/i;
const LOCKED = /for\s+update|forUpdate|lockForUpdate|lock\s*:\s*['"`{]/i;   // the row was locked first (a correct pattern)
const lockedBefore = (text, i) => LOCKED.test(text.slice(Math.max(0, i - 800), i));
const TX = /\$transaction|withTransaction|startSession|\.transaction\s*\(|\brpc\s*\(|\bBEGIN\b|\bdb\.tx\s*\(/;

function bodyVars(src) {
  const vars = new Set(['req.body', 'request.body']);
  for (const m of src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(?:await\s+)?(?:(?:req|request)\s*\.\s*json\s*\(\s*\)|(?:req|request)\s*\.\s*body\b|\w+\.parse\s*\(\s*await\s+(?:req|request)\s*\.\s*json\s*\(\s*\)\s*\))/g)) vars.add(m[1]);
  for (const m of src.matchAll(/async\s+function\s+\w+\s*\(\s*(\w+)\s*(?::\s*[\w<>{}\[\],\s]+)?\)/g)) if (isServerAction(src) && !/^(req|request|_)$/.test(m[1])) vars.add(m[1]);
  return vars;
}
const esc = (v) => v.replace('.', '\\s*\\.\\s*');
const MONEY_FIELDS = 'price|unitPrice|unit_price|total|totalPrice|total_price|subtotal|subTotal|grandTotal|amount|discount|discountAmount|shipping|shippingFee|shipping_fee|shippingCost|deliveryFee|delivery_fee|vat|tax';

// ------------------------------------------------------------------ per-file checks
for (const c of code) {
  const { r, src } = c;
  const entry = isEntry(c);
  const sell = SELL_PATH.test(r) || /\b(checkout|placeOrder|createOrder)\b/.test(src);

  // ---------------------------------------------------------------- 1. prices / totals / shipping from the request
  if (entry && sell) {
    const vars = [...bodyVars(src)];
    const bv = vars.map(esc).join('|');
    for (const m of src.matchAll(new RegExp(`\\b(${bv})\\s*\\??\\.\\s*(${MONEY_FIELDS})\\b(?!\\s*\\()`, 'g')))
      add('price-from-client', 'High', 'A checkout/order route reads a price, total, discount, VAT or shipping fee from the request. Anyone can edit the request. Send only ids, quantities, coupon code and address; recompute every amount on the server from the DB (one computeTotals function) in integer piasters.', `${r}:${lineOf(src, m.index)}`, `${m[1].replace(/\s/g, '')}.${m[2]}`);
    const itemVars = new Set();
    for (const m of src.matchAll(new RegExp(`(?:const|let|var)\\s+\\{([^}]*)\\}\\s*(?::\\s*[^=]{1,200})?=\\s*\\(?\\s*(?:await\\s+)?(?:(?:req|request)\\s*\\.\\s*json\\s*\\(\\s*\\)|(?:req|request)\\s*\\.\\s*body\\b|${vars.filter((v) => !v.includes('.')).join('|') || '__none__'}\\b)`, 'g'))) {
      const money = [];
      for (const part of m[1].split(',')) {
        const name = part.split(':')[0].replace(/[\s.=]/g, '');
        if (new RegExp(`^(${MONEY_FIELDS})$`).test(name)) money.push(name);
        if (/^(items|lines|cart|cartItems|products|orderItems|line_items|lineItems)$/.test(name)) itemVars.add(name);
      }
      if (money.length) add('price-from-client', 'High', 'A checkout/order route takes a price, total, discount, VAT or shipping fee out of the request body. Recompute it on the server from the DB.', `${r}:${lineOf(src, m.index)}`, `{ ${money.join(', ')} } from the body`);
    }
    for (const v of vars) if (!v.includes('.')) for (const m of src.matchAll(new RegExp(`\\b${v}\\s*\\??\\.\\s*(items|lines|cart|cartItems|products|orderItems|lineItems)\\b`, 'g'))) itemVars.add(`${v}.${m[1]}`);
    for (const iv of itemVars) {
      const re = new RegExp(`${esc(iv)}\\s*\\??\\.\\s*(map|reduce|forEach|flatMap)\\s*\\(\\s*\\(?\\s*(?:\\w+\\s*,\\s*)?(\\w+)`, 'g');
      for (const m of src.matchAll(re)) {
        const body = callArgs(src, src.indexOf('(', m.index + m[0].indexOf(m[1])));
        const it = m[2];
        const mm = body.match(new RegExp(`\\b${it}\\s*\\.\\s*(price|unitPrice|unit_price|amount)\\b`));
        if (mm) add('price-from-client', 'High', 'Order lines take their price from the items the client sent. Load each product/variant by id and use the DB price.', `${r}:${lineOf(src, m.index)}`, `${it}.${mm[1]} from request items`);
      }
    }
  }

  // ---------------------------------------------------------------- 2. stock read then written
  const STOCK = '(stock|quantity|inventory|stockQuantity|stock_quantity|countInStock|qtyAvailable|available)';
  // 'quantity' / 'available' are also cart fields: for those, only count a match next to a DB write
  const DB_WRITE = /\b(update|updateMany|updateOne|upsert|save|findOneAndUpdate|findByIdAndUpdate|bulkWrite)\s*\(|\.from\s*\(/;
  const dbNear = (i) => DB_WRITE.test(src.slice(Math.max(0, i - 300), i + 300));
  const ambiguous = (s) => /^(quantity|available)$/.test(s);
  if (!isClient(src)) for (const m of src.matchAll(new RegExp(`\\b${STOCK}\\s*:\\s*[\\w.?]+\\.${STOCK}\\s*-\\s*[\\w.]+`, 'g')))
    if (!ambiguous(m[1]) || dbNear(m.index)) add('stock-read-then-write', 'High', 'Stock is computed in JavaScript from a value read earlier and written back. Two orders at the same moment both see "1 left" and both sell it (stock goes negative). Use one atomic conditional update per line: Prisma updateMany({ where: { id, stock: { gte: q } }, data: { stock: { decrement: q } } }) + check count, SQL UPDATE … WHERE stock >= q + rows affected, Mongo findOneAndUpdate({ _id, stock: { $gte: q } }, { $inc: { stock: -q } }); all lines in one transaction.', `${r}:${lineOf(src, m.index)}`, m[0]);
  if (!isClient(src)) for (const m of src.matchAll(new RegExp(`(?:const|let|var)\\s+(\\w+)\\s*=\\s*[\\w.?]+\\.${STOCK}\\s*-\\s*[\\w.]+`, 'g'))) {
    if ((!ambiguous(m[2]) || dbNear(m.index)) && new RegExp(`\\b${STOCK}\\s*:\\s*${m[1]}\\b|\\.${STOCK}\\s*=\\s*${m[1]}\\b`).test(src.slice(m.index)))
      add('stock-read-then-write', 'High', 'A new stock value is computed in JavaScript and saved. Replace with an atomic conditional decrement and check the rows affected.', `${r}:${lineOf(src, m.index)}`, `${m[1]} = x.stock - qty, then saved`);
  }
  if (/\.save\s*\(/.test(src)) {
    for (const m of src.matchAll(new RegExp(`\\.${STOCK}\\s*(-=|=\\s*[\\w.?]+\\.${STOCK}\\s*-)`, 'g')))
      add('stock-read-then-write', 'High', 'Mongoose document stock is decreased in memory and saved (doc.stock -= qty; doc.save()). Parallel orders overwrite each other. Use findOneAndUpdate({ _id, stock: { $gte: q } }, { $inc: { stock: -q } }) and check for null, inside a transaction when several lines are involved.', `${r}:${lineOf(src, m.index)}`, 'doc.stock -= qty … save()');
  }

  // atomic decrement with no condition in the same call (often after an `if (p.stock < q) throw` in JavaScript)
  const STOCK_ONLY = '(stock|inventory|stockQuantity|stock_quantity|countInStock|qtyAvailable)';
  const UNCOND_WHY = 'Stock is decremented with no "enough left" condition in the same update. A JavaScript check before it (if (p.stock < q) throw) doesn\'t help: two orders both pass it and both decrements succeed, so stock goes to -1. Put the condition in the update itself: Prisma updateMany({ where: { id, stock: { gte: q } }, data: { stock: { decrement: q } } }) + count === 1, Mongo filter { _id, stock: { $gte: q } }, SQL … WHERE id = $1 AND stock >= $2 + rows affected. (A CHECK (stock >= 0) constraint makes it fail instead of going negative, on SQL only.)';
  const callBefore = (i, re) => { // the nearest DB write call that starts before i and contains i
    let best = null;
    for (const m of src.slice(Math.max(0, i - 600), i).matchAll(re)) best = Math.max(0, i - 600) + m.index + m[0].length - 1;
    if (best === null) return null;
    const a = callArgs(src, best);
    return best + a.length > i ? a : null;
  };
  if (!isClient(src)) {
    for (const m of src.matchAll(new RegExp(`\\b${STOCK_ONLY}\\s*:\\s*\\{\\s*decrement\\b`, 'g'))) {
      if (lockedBefore(src, m.index)) continue;
      const a = callBefore(m.index, /\b(update|updateMany|upsert)\s*\(/g);
      if (a && !/\bgte?\s*:|\blte?\s*:/.test(a)) add('stock-decrement-unconditional', 'High', UNCOND_WHY, `${r}:${lineOf(src, m.index)}`, `${m[1]}: { decrement } with no gte in where`);
    }
    for (const m of src.matchAll(new RegExp(`\\$inc\\s*:\\s*\\{\\s*['"]?${STOCK_ONLY}['"]?\\s*:\\s*-`, 'g'))) {
      if (lockedBefore(src, m.index)) continue;
      const a = callBefore(m.index, /\b(updateOne|updateMany|findOneAndUpdate|findByIdAndUpdate|update)\s*\(/g);
      if (a && !/\$gte?\b/.test(a)) add('stock-decrement-unconditional', 'High', UNCOND_WHY, `${r}:${lineOf(src, m.index)}`, `$inc: { ${m[1]}: -q } with no $gte in the filter`);
    }
  }
  for (const m of src.matchAll(new RegExp(`\\bset\\s+["\`]?${STOCK_ONLY}["\`]?\\s*=\\s*["\`]?\\1["\`]?\\s*-`, 'gi'))) {
    const stmt = src.slice(m.index, m.index + 400).split(/;|`\s*[,)]/)[0];
    if (!lockedBefore(src, m.index) && !new RegExp(`\\b${m[1]}\\s*>=?|<=?\\s*["'\\x60]?${m[1]}\\b`, 'i').test(stmt)) add('stock-decrement-unconditional', 'High', UNCOND_WHY, `${r}:${lineOf(src, m.index)}`, `SET ${m[1]} = ${m[1]} - … with no ${m[1]} >= in WHERE`);
  }

  // ---------------------------------------------------------------- 3. stock restored with no guard
  const restoreFile = /(cancel|refund|return|restock|reject|expire|release|status)/i.test(r) || /\b(cancel\w*|refund\w*|restock\w*|releaseStock|returnOrder)\s*\(/.test(src);
  if (restoreFile && !isClient(src)) {
    const INC = new RegExp(`\\b${STOCK}\\s*:\\s*\\{\\s*increment\\b|\\$inc\\s*:\\s*\\{\\s*['"]?${STOCK}['"]?\\s*:\\s*(?!-)|\\b${STOCK}\\s*=\\s*${STOCK}\\s*\\+|\\.${STOCK}\\s*\\+=|\\b${STOCK}\\s*:\\s*[\\w.?]+\\.${STOCK}\\s*\\+`, 'g');
    // the guard must be near the increment (the same function), not anywhere in the file
    const guarded = (w) => /stockRestored|stock_restored|restocked|restockedAt|restocked_at/.test(w)
      || /updateMany\s*\(\s*\{\s*where\s*:\s*\{[^}]*\bstatus\b/.test(w)
      || /findOneAndUpdate\s*\(\s*\{[^}]*\bstatus\b/.test(w)
      || /\bwhere\b[^;]{0,200}\bstatus\s*(=|in\b)/i.test(w) && /\b(UPDATE|update)\b/.test(w) && /rowCount|row_count|count/.test(w)
      || /\.eq\s*\(\s*['"`]status['"`]/.test(w)
      || /\.count\s*(===|!==|==|!=)\s*[01]\b|\bcount\s*(===|!==)\s*[01]\b/.test(w);
    const mapLayout = /\b(TRANSITIONS|SIDE_EFFECTS)\b/.test(src) && /updateMany\s*\(\s*\{\s*where\s*:\s*\{[^}]*\bstatus\b/.test(src);
    if (!mapLayout) for (const m of src.matchAll(INC)) if (!guarded(src.slice(Math.max(0, m.index - 1200), m.index + 300)))
      add('stock-restore-unguarded', 'Medium', 'Stock is added back on cancel/return/refund with no flag or status condition. Pressing cancel twice (or a retried request) restores it twice. Restore inside a conditional state change (updateMany({ where: { id, status: from } }) and count === 1) or guard with a stockRestored flag, in the same transaction.', `${r}:${lineOf(src, m.index)}`, m[0]);
  }

  // ---------------------------------------------------------------- 4. order status from the body, no transition check
  if (entry && /order|status|admin/i.test(r)) {
    const bv = [...bodyVars(src)].map(esc).join('|');
    const takesStatus = new RegExp(`\\b(${bv})\\s*\\??\\.\\s*status\\b|(?:const|let|var)\\s+\\{[^}]*\\bstatus\\b[^}]*\\}\\s*=\\s*(?:await\\s+)?((?:req|request)\\s*\\.\\s*(json\\s*\\(\\s*\\)|body)|${[...bodyVars(src)].filter((v) => !v.includes('.')).join('|') || '__none__'}\\b)`).exec(src);
    const writes = /\bstatus\s*[:,}]|\$set\s*:\s*\{[^}]*status|set\s+status\s*=/i.test(src) && /\b(update|updateMany|findByIdAndUpdate|findOneAndUpdate|updateOne|save)\s*\(/.test(src);
    const checked = /TRANSITIONS|transitions|allowedTransitions|ALLOWED|canTransition|nextStatus|transition\s*\(|assertTransition|validTransition/.test(src)
      || /updateMany\s*\(\s*\{\s*where\s*:\s*\{[^}]*\bstatus\s*:/.test(src)
      || /findOneAndUpdate\s*\(\s*\{[^}]*\bstatus\s*:/.test(src)
      || /\.eq\s*\(\s*['"`]status['"`]/.test(src)
      || /where[^;]{0,120}status\s*=\s*\$\d/i.test(src);
    if (takesStatus && writes && !checked)
      add('status-from-body-unchecked', 'High', 'An order status is taken from the request and written with no transition check. An order can jump from pending to delivered, or be cancelled after shipping, and side effects (stock, coupon) are skipped or repeated. Keep one transitions map, read the current status from the DB, and update conditionally (where: { id, status: from }) so two clicks can\'t apply twice.', `${r}:${lineOf(src, takesStatus.index)}`, 'status from the body');
  }

  // ---------------------------------------------------------------- 5. float money in code
  if (!isClient(src) && (sell || /(pricing|price|vat|tax|invoice|total|coupon|shipping)/i.test(r))) {
    for (const m of src.matchAll(/\bparseFloat\s*\(\s*[^)]{0,60}\)/g))
      add('float-money', 'Medium', 'Money is parsed as a float in pricing/checkout code. Floats drift by a piaster (0.1 + 0.2). Keep amounts as integer piasters (or Prisma Decimal) and round once, with one rule.', `${r}:${lineOf(src, m.index)}`, m[0]);
    for (const m of src.matchAll(/\.toFixed\s*\(\s*\d\s*\)/g)) {
      const around = src.slice(Math.max(0, m.index - 120), m.index);
      if (/(price|total|amount|vat|tax|discount|fee|shipping|subtotal)/i.test(around) && !/(format|display|label|toLocale)/i.test(around))
        add('float-money', 'Medium', 'toFixed() is used inside a money calculation. It returns a string and rounds per call, so totals and VAT drift. Compute in integer piasters; format only for display.', `${r}:${lineOf(src, m.index)}`, 'toFixed in a money calculation');
    }
    for (const m of src.matchAll(/\*\s*(0?\.14|1\.14)\b/g))
      add('float-money', 'Low', 'VAT computed by multiplying by 0.14 / 1.14 in floats. Use integers (Math.round(amount * 14 / 100) or * 14 / 114 when prices include VAT), one rounding rule, and the rate from config.', `${r}:${lineOf(src, m.index)}`, m[0]);
  }

  // ---------------------------------------------------------------- 6. coupon usage outside a transaction / without a limit
  const USED = '(usedCount|used_count|timesUsed|times_used|usageCount|usage_count|uses|used|redemptions|redeemedCount)';
  for (const m of src.matchAll(new RegExp(`\\b${USED}\\s*:\\s*\\{\\s*increment\\b|\\$inc\\s*:\\s*\\{\\s*['"]?${USED}['"]?\\s*:|\\b${USED}\\s*:\\s*[\\w.?]+\\.${USED}\\s*\\+\\s*1|\\b${USED}\\s*=\\s*${USED}\\s*\\+\\s*1|\\.${USED}\\s*(\\+=|\\+\\+)`, 'g'))) {
    if (!/coupon|promo|voucher|discount/i.test(src)) continue;
    const before = src.slice(Math.max(0, m.index - 400), m.index + 50);
    const conditional = /\b(lt|lte)\s*:|\$lt\b|\$expr|<\s*\w*(max|limit)/i.test(before) || /where[^;]{0,200}\b\w*used\w*\s*<\s*\w*max/i.test(src);
    const inTx = TX.test(src);
    if (!inTx || !conditional)
      add('coupon-usage-race', 'High', `Coupon usage is incremented ${!inTx ? 'outside a transaction with the order' : 'without a condition on the limit'}. Parallel checkouts all pass a "used < max" check made earlier, so a 10-use coupon gets used hundreds of times. Increment conditionally (where used < maxUses, check count) inside the same transaction that creates the order; give the use back on cancel.`, `${r}:${lineOf(src, m.index)}`, m[0]);
  }

  // ---------------------------------------------------------------- 7. Mongoose order lines without a unit price
  if (/model\s*\(\s*['"`]Order['"`]/.test(src)) {
    const m = src.match(/\b(items|lines|products|orderItems)\s*:\s*\[\s*\{([\s\S]{0,600}?)\}\s*\]/);
    if (m && /\b(quantity|qty)\b/.test(m[2]) && !/\b(price|unitPrice|unit_price|amount|total)\b/.test(m[2]))
      add('order-line-no-price', 'Medium', 'Order lines store the product and quantity but not the price paid. Old orders and invoices change when the product price changes. Store a snapshot on each line: unit price, name, SKU, VAT and discount share.', `${r}:${lineOf(src, m.index)}`, 'order items without unit price');
  }

  // ---------------------------------------------------------------- 8. imports that delete everything / "not in file"
  const importFile = /(import|sync|upload|excel|xlsx|csv|feed|supplier|seed)/i.test(r) || /from\s+['"](xlsx|exceljs|papaparse|csv-parse|csv-parser|fast-csv)['"]|require\(\s*['"](xlsx|exceljs|papaparse|csv-parse)['"]\s*\)/.test(src);
  for (const m of src.matchAll(/\b(\w+)\s*\.\s*(product|products|variant|variants|item|items|Product|Variant|Item)?\s*\.?\s*deleteMany\s*\(/g)) {
    const a = callArgs(src, m.index + m[0].length - 1);
    const all = /^\(\s*(\{\s*\})?\s*\)$/.test(a.replace(/\s+/g, ' ').trim()) || /^\(\s*\{\s*where\s*:\s*\{\s*\}\s*\}\s*\)$/.test(a.replace(/\s+/g, ''));
    const notIn = /\bnotIn\s*:|\$nin\b|\bnot\s*:\s*\{\s*in\b/.test(a);
    const target = /product|variant|item|catalog/i.test(m[0] + a + src.slice(Math.max(0, m.index - 80), m.index));
    if ((all && (importFile || target)) || (notIn && target))
      add('import-deletes', 'High', `${all ? 'deleteMany with no filter' : 'Deleting products that are not in the file'}${importFile ? ' in an import/sync script' : ''}. Orders, invoices and returns point to these products; one bad file wipes the catalog. Never delete missing products: list them, ask, then archive (active = false). Preview → validate → dry run → backup → batches, upsert by SKU.`, `${r}:${lineOf(src, m.index)}`, all ? 'deleteMany({})' : 'deleteMany(notIn file)');
  }
  for (const m of src.matchAll(/\.from\s*\(\s*['"`](products|variants|items)['"`]\s*\)\s*\.\s*delete\s*\(\s*\)([^;]{0,200})/g))
    if (/\.not\s*\(|\.neq\s*\(|\.gte?\s*\(\s*['"`]id/.test(m[2]) || !/\.eq\s*\(|\.in\s*\(|\.match\s*\(/.test(m[2]))
      add('import-deletes', 'High', 'A Supabase delete on products with no narrow filter (or "not in the file"). Archive instead, after showing the list.', `${r}:${lineOf(src, m.index)}`, `from('${m[1]}').delete()`);
  for (const m of src.matchAll(/delete\s+from\s+"?(products|variants|items)"?\s*(;|['"`]|where\s+\w+\s+not\s+in)/gi))
    add('import-deletes', 'High', 'Raw SQL deletes all products or those "not in" a list. Archive instead.', `${r}:${lineOf(src, m.index)}`, m[0]);
  if (importFile && /(product|variant)/i.test(src) && /\.(create|createMany|insertMany|insert)\s*\(/.test(src) && !/upsert|onConflict|on\s+conflict|updateOne[\s\S]{0,200}upsert|bulkWrite|findOneAndUpdate[\s\S]{0,200}upsert/i.test(src)) {
    const m = src.match(/\.(create|createMany|insertMany|insert)\s*\(/);
    add('import-not-idempotent', 'Medium', 'An import creates products without upserting by SKU. Running it twice (or re-uploading the file) duplicates the catalog. Make SKU unique and upsert by SKU.', `${r}:${lineOf(src, m.index)}`, `${m[1]}() without upsert`);
  }

  // ---------------------------------------------------------------- 9. courier / payment webhooks with no secret check
  if (entry && /(webhook|callback|hooks?\/|bosta|aramex|courier|shipping-status|tracking-update|paymob|fawry|kashier|stripe)/i.test(r)) {
    const verified = /timingSafeEqual|createHmac|constructEvent|\bverify\w*\s*\(/.test(src)
      || (/headers\s*(\.\s*get\s*\(\s*|\[\s*)['"`][\w-]*(secret|token|signature|hmac)[\w-]*['"`]/i.test(src) && /process\.env\.\w*(SECRET|TOKEN|HMAC|SIGNATURE)\w*/i.test(src));
    if (!verified) {
      const m = src.match(/export\s+(async\s+)?function\s+POST|\b(router|app)\s*\.\s*post\s*\(|export\s+default/);
      add('webhook-no-secret', 'High', 'A courier/payment webhook route updates orders with no secret or signature check. Anyone who finds the URL can mark orders delivered or paid. Check the provider\'s signature (payments) or the secret header you configured (Bosta documents custom headers, not a signature), compare in constant time, reject otherwise, and make the handler idempotent.', `${r}:${m ? lineOf(src, m.index) : 1}`, 'no signature/secret check');
    }
  }

  // ---------------------------------------------------------------- 10. hardcoded courier / tax / payment keys
  const PLACEHOLDER = /^(|x+|your[\w-]*|changeme|placeholder|test|todo|<[^>]*>|\*+|\.\.\.)$/i;
  for (const m of src.matchAll(/\b([\w]*(bosta|aramex|jnt|mylerz|courier|shipping|eta|tax|einvoice|ereceipt|paymob|fawry|kashier|stripe)[\w]*(key|token|secret|password|pass|pin|apikey))\b\s*[:=]\s*['"`]([^'"`\n]{6,})['"`]/gi)) {
    if (PLACEHOLDER.test(m[4]) || /process\.env|import\.meta\.env/.test(m[4])) continue;
    add('hardcoded-provider-key', 'High', 'A courier, tax-portal or payment credential is written in the code. Move it to an env var (and rotate it if this was ever committed or deployed). Value not printed.', `${r}:${lineOf(src, m.index)}`, `${m[1]} = '…'`);
  }
  if (/bosta|aramex/i.test(src)) {
    for (const m of src.matchAll(/\b(Authorization|AccountPin|Password|UserName)\b['"]?\s*:\s*['"`]([^'"`\n]{6,})['"`]/g)) {
      if (PLACEHOLDER.test(m[2]) || /^(Bearer|Basic)\s*\$\{/.test(m[2])) continue;
      add('hardcoded-provider-key', 'High', 'A courier credential (Authorization header or Aramex ClientInfo) is a literal in the code. Read it from env vars. Value not printed.', `${r}:${lineOf(src, m.index)}`, `${m[1]}: '…'`);
    }
  }
}

// ------------------------------------------------------------------ schema checks (Prisma, SQL)
const MONEY_COL = /^(price|unitPrice|unit_price|total|subtotal|amount|discount|shipping\w*|fee|deliveryFee|vat|tax|cost|compareAtPrice|\w*Price|\w*Total|\w*Amount|\w*Fee)$/;
for (const p of prismaFiles) {
  for (const m of p.src.matchAll(/^\s*(\w+)\s+Float\b/gm))
    if (MONEY_COL.test(m[1])) add('float-money', 'Medium', 'A money field is Float in the Prisma schema. Floats can\'t hold 0.10 exactly; totals and VAT drift. Use Int (piasters) or Decimal.', `${p.r}:${lineOf(p.src, m.index)}`, `${m[1]} Float`);
  for (const m of p.src.matchAll(/model\s+(OrderItem|OrderItems|OrderLine|OrderLines|OrderProduct|LineItem|OrderDetail)\s*\{([^}]*)\}/g))
    if (!/^\s*\w*(price|Price|amount|Amount|total|Total)\w*\s/m.test(m[2]))
      add('order-line-no-price', 'Medium', 'Order lines have no stored unit price; screens and invoices read the current product price. Store a snapshot (unit price, name, SKU, VAT, discount share) when the order is placed.', `${p.r}:${lineOf(p.src, m.index)}`, `model ${m[1]} without a price field`);
}
for (const s of sqlFiles) {
  for (const m of s.src.matchAll(/\bset\s+"?(stock|inventory|stock_quantity|qty_available)"?\s*=\s*"?\1"?\s*-/gi)) {
    const stmt = s.src.slice(m.index, m.index + 400).split(';')[0];
    if (!lockedBefore(s.src, m.index) && !new RegExp(`\\b${m[1]}\\s*>=?|<=?\\s*["'\\x60]?${m[1]}\\b`, 'i').test(stmt))
      add('stock-decrement-unconditional', 'High', 'An SQL function or migration decrements stock with no "stock >= q" in the same UPDATE. A check made before it doesn\'t stop two parallel orders. Add AND stock >= q to the WHERE and check the rows affected (GET DIAGNOSTICS … ROW_COUNT).', `${s.r}:${lineOf(s.src, m.index)}`, `SET ${m[1]} = ${m[1]} - … with no ${m[1]} >= in WHERE`);
  }
  for (const m of s.src.matchAll(/\b(\w*(price|total|amount|fee|discount|vat|cost)\w*)\s+(real|float4?|float8|double\s+precision)\b/gi))
    add('float-money', 'Medium', 'A money column uses a floating-point type. Use integer piasters (int/bigint) or numeric.', `${s.r}:${lineOf(s.src, m.index)}`, `${m[1]} ${m[3]}`);
  for (const m of s.src.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:\w+\.)?"?(order_items|order_lines|order_products|line_items)"?\s*\(([\s\S]*?)\);/gi))
    if (!/\b\w*(price|amount|total)\w*\s+\w+/i.test(m[2]))
      add('order-line-no-price', 'Medium', 'The order lines table has no unit price column. Store the price paid on each line.', `${s.r}:${lineOf(s.src, m.index)}`, `${m[1]} without a price column`);
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
const orm = [['@prisma/client', 'Prisma'], ['mongoose', 'Mongoose'], ['drizzle-orm', 'Drizzle'], ['@supabase/supabase-js', 'Supabase'], ['knex', 'Knex'], ['typeorm', 'TypeORM'], ['pg', 'pg']].filter(([d]) => deps[d]).map(([, n]) => n);
const extras = [['xlsx', 'xlsx'], ['exceljs', 'exceljs'], ['papaparse', 'papaparse'], ['csv-parse', 'csv-parse']].filter(([d]) => deps[d]).map(([, n]) => n);
const sellFiles = code.filter((c) => isEntry(c) && SELL_PATH.test(c.r)).length;
const hasTotalsFn = code.some((c) => /function\s+(computeTotals|calculateTotals|calcTotals|priceCart|computeCart)\b|const\s+(computeTotals|calculateTotals|calcTotals)\s*=/.test(c.src));
const hasStockLedger = prismaFiles.some((p) => /model\s+(StockMovement|InventoryMovement|StockLedger)\b/.test(p.src)) || sqlFiles.some((s) => /create\s+table\s+(if\s+not\s+exists\s+)?[\w."]*(stock_movements|inventory_movements|stock_ledger)/i.test(s.src)) || code.some((c) => /model\s*\(\s*['"`](StockMovement|InventoryMovement)['"`]/.test(c.src));

console.log('store-check (read-only) — ' + root);
console.log(`Detected: data: ${orm.join(', ') || 'none found'} | import libs: ${extras.join(', ') || 'none'} | checkout/order entry points: ${sellFiles} | server totals function: ${hasTotalsFn ? 'yes' : 'not found'} | stock movements ledger: ${hasStockLedger ? 'yes' : 'no'}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm by hand: real stock vs. the DB, courier webhook settings and secrets in the courier dashboard, COD settlements vs. delivered orders, whether VAT registration and ETA e-receipt apply (accountant), and the shipping fees per governorate the owner wants.');
process.exitCode = 0;
