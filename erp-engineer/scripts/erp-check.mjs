#!/usr/bin/env node
// erp-check.mjs: part of the erp-engineer skill.
// READ-ONLY. Scans a JS/TS back office (Next.js, Express/Nest, Prisma, Supabase, raw SQL, Mongoose) for the
// bookkeeping mistakes AI-written code often has: balances / remaining / stock written from a value read earlier
// (lost updates) instead of an atomic increment or documents; money split with toFixed or stored as floats;
// due dates moved with setMonth(+n) in schedule code; receipts, payments, cheques, invoices, expenses or stock movements deleted;
// posted documents edited in place (Prisma/Mongoose and supabase-js); SQL functions that read a balance into a
// variable and write it back; cheques recorded as cleared/paid on entry; profit from the product's current
// cost; stock added when a purchase order is created; and no lock date / closed period anywhere.
// It never changes a file, never uses the network and needs no packages. It prints file:line and short code
// hints only, never secret or personal values.
//
// How to run (Node 18+):
//   node <skill>/scripts/erp-check.mjs [project-folder] [--max=15]
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each finding before
// reporting it.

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
const lineAt = (src, idx) => { const s = src.lastIndexOf('\n', idx - 1) + 1; const e = src.indexOf('\n', idx); return src.slice(s, e === -1 ? src.length : e); };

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
const code = files.filter((f) => SRC_EXT.test(f) && path.resolve(f) !== SELF && !/\.d\.ts$|\.min\.js$/.test(f) && !isTest(rel(f)))
  .map((f) => { const raw = read(f); return { f, r: rel(f), raw, src: stripComments(raw) }; });
const sqlFiles = files.filter((f) => /\.sql$/i.test(f) && !isTest(rel(f))).map((f) => ({ r: rel(f), src: read(f).replace(/--[^\n]*/g, (m) => ' '.repeat(m.length)) }));
const prismaFiles = files.filter((f) => /\.prisma$/.test(f) && !isTest(rel(f))).map((f) => ({ r: rel(f), src: read(f).replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length)) }));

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

// ------------------------------------------------------------------ vocab
const BAL = '(balance|balancePiasters|balance_piasters|remaining|remainingAmount|remaining_amount|outstanding|amountDue|amount_due|due|credit|creditBalance|paidAmount|paid_amount|amountPaid|amount_paid|stock|qty|quantity|onHand|on_hand|cashBalance|cash_balance)';
const DOC = '(receipt|payment|cheque|check|invoice|expense|stockMovement|stock_movement|movement|ledgerEntry|ledger_entry|ledger|installment|transaction|creditNote|credit_note|supplierInvoice|supplier_invoice|purchaseInvoice|purchase_invoice)s?';
const DOC_TABLE = '(receipts|payments|cheques|checks|invoices|expenses|stock_movements|movements|ledger_entries|ledger|installments|transactions|credit_notes|supplier_invoices|purchase_invoices)';
const MONEY_NAME = /(amount|price|balance|total|cost|paid|remaining|due|piasters|fee|discount|installment|salary|value)/i;
const SCHEDULE_WORD = /(install|schedule|split|plan|\u0642\u0633\u0637|\u0623\u0642\u0633\u0627\u0637|\u062a\u0642\u0633\u064a\u0637)/i;
const CHEQUE_WORD = /(cheque|\u0634\u064a\u0643)/i;
const REPORT_WORD = /(profit|margin|report|dashboard|\u0631\u0628\u062d|\u0623\u0631\u0628\u0627\u062d)/i;

const isClient = (src) => /^\s*(['"])use client\1/m.test(src.slice(0, 400));

// ------------------------------------------------------------------ per-file checks
for (const c of code) {
  const { r, src } = c;
  const client = isClient(src);

  // 1. read-then-write of a balance-like field: { balance: c.balance - amount } / x.balance -= y / remaining: a - b inside a write
  const lastIdx = (s, re) => { let i = -1; for (const x of s.matchAll(re)) i = x.index; return i; };
  for (const m of src.matchAll(new RegExp(`\\b${BAL}\\s*:\\s*([A-Za-z_$][\\w$]*(?:!?\\??\\.[A-Za-z_$][\\w$]*)*?)!?\\??\\.\\1\\s*[-+]\\s*[^,}\\n]+`, 'g'))) {
    const before = src.slice(Math.max(0, m.index - 300), m.index);
    const lastWrite = lastIdx(before, /data\s*:\s*\{|\$set\s*:|\.(update|create|upsert|insert|save)\w*\s*\(|\bnew\s+[A-Z]\w*\s*\(/g);
    const lastResp = lastIdx(before, /\.(json|send|render)\s*\(|\breturn\s*\{|\bres\.\w+\s*\(/g);
    if (lastWrite === -1 || lastResp > lastWrite) continue;   // a response or a display object, not a write
    add('read-then-write-balance', 'High', `A balance-like field is written from a value that was read earlier ({ ${m[1]}: x.${m[1]} ± … }). Two requests at the same moment both read the old value and one change is lost (a receipt vanishes, stock goes wrong). Post a document and update the cache with an atomic increment in the same transaction (Prisma { increment }, SQL ${m[1]} = ${m[1]} + $1, Mongo $inc), or derive it from the ledger.`, `${r}:${lineOf(src, m.index)}`, m[0]);
  }
  for (const m of src.matchAll(new RegExp(`\\.${BAL}\\s*(-=|\\+=)`, 'g'))) {
    const after = src.slice(m.index, m.index + 600);
    if (/\.save\s*\(|\.update|\.set\s*\(|\$set|update\w*\s*\(/.test(after) || /\.save\s*\(/.test(src))
      add('read-then-write-balance', 'High', `${m[1]} is changed in memory (x.${m[1]} ${m[2]} …) and saved back. Two requests at once lose one change. Use an atomic $inc / { increment } / SQL ${m[1]} = ${m[1]} + $1 inside the posting transaction.`, `${r}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
  }
  // the same through a variable: const nb = c.balance - amount; … update({ data: { balance: nb } })
  for (const m of src.matchAll(new RegExp(`\\b${BAL}\\s*:\\s*([A-Za-z_$][\\w$]*)\\s*[,}\\n]`, 'g'))) {
    const before = src.slice(0, m.index).split('\n').slice(-10).join('\n');
    const esc = m[2].replace(/\$/g, '\\$');
    const assign = new RegExp(`\\b${esc}\\s*=\\s*[^;\\n]*\\b[A-Za-z_$][\\w$]*!?\\??\\.${BAL}\\s*[-+]`).exec(before);
    if (!assign) continue;
    const near = src.slice(Math.max(0, m.index - 300), m.index);
    const lastWrite = lastIdx(near, /data\s*:\s*\{|\$set\s*:|\.(update|create|upsert|insert|save)\w*\s*\(/g);
    const lastResp = lastIdx(near, /\.(json|send|render)\s*\(|\breturn\s*\{|\bres\.\w+\s*\(/g);
    if (lastWrite === -1 || lastResp > lastWrite) continue;
    add('read-then-write-balance', 'High', `${m[1]} is written from a variable computed from a value read earlier (${m[2]} = x.${m[1]} ± …). Two requests at the same moment both read the old value and one change is lost. Post a document and update the cache with an atomic increment in the same transaction (Prisma { increment }, SQL ${m[1]} = ${m[1]} + $1, Mongo $inc), or derive it from the ledger.`, `${r}:${lineOf(src, m.index)}`, m[0].replace(/[,}\n]$/, ''));
  }
  for (const m of src.matchAll(/\b(remaining|remainingAmount|remaining_amount|outstanding|amountDue|amount_due)\s*:\s*[A-Za-z_$][\w$.?]*\s*-\s*[A-Za-z_$][\w$.?]*/g)) {
    const before = src.slice(Math.max(0, m.index - 300), m.index);
    if (/\b(data\s*:|\$set|\.update|\.create|\.insert|\.upsert)/.test(before))
      add('read-then-write-balance', 'High', `${m[1]} is stored as a computed number (${m[0].slice(0, 40)}). It goes stale when a document is edited or two payments land at once. Store documents and derive the open amount (total − sum of allocations), or update it atomically in the same transaction.`, `${r}:${lineOf(src, m.index)}`, m[0]);
  }

  // 2. toFixed on money in schedule/split code; parseFloat on money input
  if (!client || SCHEDULE_WORD.test(r)) {
    for (const m of src.matchAll(/\.toFixed\s*\(/g)) {
      const line = lineAt(src, m.index);
      const win = src.slice(Math.max(0, m.index - 800), m.index + 200);
      const numeric = /(Number|parseFloat|\+)\s*\(\s*[^;]*$/.test(line.slice(0, line.indexOf('.toFixed'))) || /=\s*\+?\s*\(?[^;'"`]*\.toFixed/.test(line);
      if ((SCHEDULE_WORD.test(r) || SCHEDULE_WORD.test(win)) && (numeric || /amount|installment|part|share|each|per/i.test(line)) && !/format|label|display|render|toLocale|`|className/i.test(line))
        add('tofixed-money', 'Medium', 'Money is split or rounded with toFixed in schedule/split code. toFixed works on floats and returns a string; the parts don\'t add up to the total (100000/3 → 3 × 33333.33 = 99999.99). Work in integer piasters: base = floor(total / n), remainder on the last part.', `${r}:${lineOf(src, m.index)}`, line.trim());
    }
  }
  for (const m of src.matchAll(/\bparseFloat\s*\(\s*([^)]{0,80})\)/g))
    if (MONEY_NAME.test(m[1]) && !client)
      add('float-money', 'Medium', 'A money value is parsed with parseFloat. Floats lose piasters in sums and splits. Parse to integer piasters (validate at most 2 decimals, convert Arabic digits) or use a Decimal type.', `${r}:${lineOf(src, m.index)}`, m[0]);

  // 3. setMonth(+n) for due dates
  for (const m of src.matchAll(/\.set(UTC)?Month\s*\(/g)) {
    const a = callArgs(src, m.index + m[0].length - 1);
    const win = src.slice(Math.max(0, m.index - 800), m.index + 800);
    const scheduleish = SCHEDULE_WORD.test(r) || /due/i.test(r) || (!client && (SCHEDULE_WORD.test(win) || /\bdue/i.test(win)));
    if (/\+/.test(a) && scheduleish)
      add('setmonth-due-dates', 'Medium', 'Due dates are moved with setMonth(getMonth() + n). On the 29th–31st this overflows (Jan 31 + 1 month = Mar 3), and chaining it drifts every later date. Compute start + i months with the day clamped to the month\'s last day, from the start date each time, and store a date column (YYYY-MM-DD) in Cairo days.', `${r}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
  }

  // 4. deleting money / stock documents
  const DEL = new RegExp(`\\b${DOC}\\s*\\.\\s*(delete|deleteMany|deleteOne|findByIdAndDelete|findOneAndDelete|findByIdAndRemove|remove|destroy)\\s*\\(|\\.from\\s*\\(\\s*['"\`]${DOC_TABLE}['"\`]\\s*\\)\\s*\\.\\s*delete\\s*\\(|\\bdelete\\s+from\\s+"?${DOC_TABLE}"?\\b`, 'gi');
  for (const m of src.matchAll(DEL)) {
    const args_ = src.slice(m.index, m.index + 400);
    if (/status\s*:\s*['"]draft['"]|status\s*=\s*'draft'|\.eq\(\s*['"]status['"]\s*,\s*['"]draft['"]/.test(args_)) continue;   // deleting drafts is fine
    add('deletes-money-documents', 'High', 'A receipt, payment, cheque, invoice, expense or stock movement is deleted. The money or stock disappears with no trace, the customer\'s statement changes and the accountant\'s numbers stop matching. Posted documents are cancelled by a reversing document (with a reason and the user), never deleted; only drafts may be deleted.', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\($/, ''));
  }

  // 5. editing posted documents in place (amount/date/total) with no draft condition
  for (const m of src.matchAll(new RegExp(`\\b${DOC}\\s*\\.\\s*(update|updateMany|findByIdAndUpdate|findOneAndUpdate|updateOne)\\s*\\(`, 'g'))) {
    const a = callArgs(src, m.index + m[0].length - 1);
    if (/\b(amount|amountPiasters|amount_piasters|total|date|documentDate|document_date)\b\s*:/.test(a) && !/\bstatus\s*:/.test(a) && !/\b(cancel|void|revers)/i.test(a))
      add('edits-posted-documents', 'Medium', 'A money document\'s amount or date is updated in place with no "only while draft" condition. Posted documents must be immutable (a DB trigger) and corrected by a new document; otherwise last month\'s numbers change after the accountant closed them. Allow edits with where { status: "draft" } only.', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\($/, ''));
  }
  for (const m of src.matchAll(new RegExp(`\\.from\\s*\\(\\s*['"\`]${DOC_TABLE}['"\`]\\s*\\)\\s*\\.\\s*update\\s*\\(`, 'g'))) {
    const a = callArgs(src, m.index + m[0].length - 1);
    const chain = src.slice(m.index + m[0].length - 1 + a.length, m.index + m[0].length - 1 + a.length + 300);
    const guarded = /\.(eq|in)\s*\(\s*['"]status['"]/.test(chain.split(/;|\n\s*\n/)[0]);
    if (/\b(amount|amountPiasters|amount_piasters|total|date|documentDate|document_date)\b\s*[:,}]/.test(a) && !/\bstatus\s*:/.test(a) && !/\b(cancel|void|revers)/i.test(a) && !guarded)
      add('edits-posted-documents', 'Medium', 'A money document\'s amount or date is updated in place with no "only while draft" condition. Posted documents must be immutable (a DB trigger) and corrected by a new document; otherwise last month\'s numbers change after the accountant closed them. Allow edits with .eq("status", "draft") only.', `${r}:${lineOf(src, m.index)}`, `.from('${m[1]}').update`);
  }

  // 6. cheques recorded as cleared / paid on entry
  if (CHEQUE_WORD.test(r) || CHEQUE_WORD.test(src)) {
    for (const m of src.matchAll(/\b(status\s*:\s*['"](cleared|paid|collected)['"]|paid\s*:\s*true|isPaid\s*:\s*true)/g)) {
      const win = src.slice(Math.max(0, m.index - 600), m.index + 200);
      if (CHEQUE_WORD.test(win) && /\.(create|insert|insertOne|upsert)\s*\(|\bnew\s+[A-Z]\w*\s*\(|\.update\w*\s*\(/.test(win) && !/(clear|deposit|bank|webhook)/i.test(r))
        add('cheque-paid-on-entry', 'Medium', 'A cheque (or the sale it pays) is marked cleared/paid when it is entered. A post-dated cheque is not cash until the bank clears it; when it bounces, the debt must come back. Record the cheque as in_hand with the receipt, move it through deposited → cleared/bounced, and post a bounce document instead of deleting anything.', `${r}:${lineOf(src, m.index)}`, m[0]);
    }
  }

  // 7. profit from current cost: price minus the item's CURRENT cost column, in report/profit code
  if (REPORT_WORD.test(r) || /profit|margin/i.test(src)) {
    for (const m of src.matchAll(/\b([A-Za-z_$][\w$]*)\??\.(cost_price|costPrice|purchasePrice|purchase_price|buyPrice|buy_price)\b/g)) {
      const line = lineAt(src, m.index);
      const lineStart = src.lastIndexOf('\n', m.index - 1) + 1;
      const before = src.slice(lineStart, m.index);
      if (!/(price|total|amount|revenue|sale)\w*["'`]?\s*-\s*[\w$.?"]*$/i.test(before)) continue;   // needs "price - x.cost" arithmetic
      if (/^(line|item_?line|orderLine|order_line|saleLine|sale_line|snapshot)$/i.test(m[1])) continue;
      add('profit-from-current-cost', 'Medium', `Profit is computed as price minus the item's current ${m[2]}. Every new purchase (or repair cost added) changes past profit. Snapshot unit_cost (moving average at the time) on each sale line and compute profit from the snapshots; serialized items (a car) carry their own cost built from cost documents.`, `${r}:${lineOf(src, m.index)}`, line.trim());
    }
  }

  // 8. stock added when a purchase order is created
  const PO_CREATE = /\b(purchaseOrder|purchase_order|PurchaseOrder|po)s?\s*\.\s*(create|insert|insertOne)\s*\(|\.from\s*\(\s*['"`]purchase_orders['"`]\s*\)\s*\.\s*insert\s*\(|insert\s+into\s+"?purchase_orders"?/g;
  for (const m of src.matchAll(PO_CREATE)) {
    const fnEnd = src.indexOf('\nexport', m.index + 10);
    const body = src.slice(Math.max(0, m.index - 1200), fnEnd === -1 ? m.index + 2500 : Math.min(fnEnd, m.index + 2500));
    if (/(stock|qty|quantity|onHand)\s*:\s*\{\s*increment|(stock|qty|quantity)\s*:\s*[\w.]+\.(stock|qty|quantity)\s*\+|\$inc\s*:\s*\{\s*(stock|qty|quantity)|set\s+(stock|qty|quantity)\s*=\s*(stock|qty|quantity)\s*\+|status\s*:\s*['"](in_stock|available)['"]/.test(body) && !/goods_?receipt|goodsReceipt|received/i.test(body))
      add('stock-on-po', 'High', 'Stock goes up in the same handler that creates a purchase order. A PO is a promise; the goods may arrive partly, late or never. Stock and average cost change only when a goods receipt is posted (received ≤ ordered).', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\($/, ''));
  }
}

// ------------------------------------------------------------------ schema: float money columns
for (const p of prismaFiles) {
  for (const m of p.src.matchAll(/(^|[{\s])(\w+)[ \t]+Float\b\??/gm))
    if (MONEY_NAME.test(m[2])) add('float-money', 'Medium', 'A money field is a Prisma Float (double). Sums and splits lose piasters. Use Int/BigInt piasters (or Decimal) and migrate with round(x * 100).', `${p.r}:${lineOf(p.src, m.index + m[1].length)}`, `${m[2]} Float`);
}
for (const s of sqlFiles) {
  for (const m of s.src.matchAll(/^\s*"?(\w+)"?\s+(double\s+precision|float8?|real|float4)\b/gim))
    if (MONEY_NAME.test(m[1])) add('float-money', 'Medium', 'A money column is a floating-point type. Use bigint piasters (or numeric).', `${s.r}:${lineOf(s.src, m.index + m[0].search(/\S/))}`, `${m[1]} ${m[2]}`);
}
for (const s of sqlFiles) {
  for (const m of s.src.matchAll(new RegExp(`\\bset\\s+${BAL}\\s*=\\s*([A-Za-z_]\\w*)\\s*[-+]`, 'gi'))) {
    const v = m[2];
    if (v.toLowerCase() === m[1].toLowerCase()) continue;                              // balance = balance + x is atomic
    const rest = s.src.slice(m.index + m[0].length, m.index + m[0].length + 120).split(/[,;]|\bwhere\b/i)[0];
    if (new RegExp(`\\b${m[1]}\\b`, 'i').test(rest)) continue;                          // balance = v + balance is atomic too
    // the variable must hold a value read from that column (select … balance … into v, or v := (select … balance …))
    if (!new RegExp(`\\bselect\\s+[^;]*\\b${m[1]}\\b[^;]*\\binto\\s+(?:\\w+\\s*,\\s*)*${v}\\b|\\b${v}\\s*:=\\s*\\(?\\s*select\\b[^;]*\\b${m[1]}\\b`, 'i').test(s.src)) continue;
    add('read-then-write-balance', 'High', `A SQL function reads ${m[1]} into a variable and writes back ${v} ± … . Two calls at once both read the old value and one change is lost. Write ${m[1]} = ${m[1]} + $1 in one statement (or derive it from the ledger).`, `${s.r}:${lineOf(s.src, m.index)}`, m[0]);
  }
}
for (const c of code) {
  if (!/Schema\s*\(/.test(c.src)) continue;
  for (const m of c.src.matchAll(/\b(\w+)\s*:\s*\{?\s*type\s*:\s*Number\b/g))
    if (MONEY_NAME.test(m[1]) && /(paid|remaining|balance|installment|amount)/i.test(m[1]) && /\.toFixed\s*\(|parseFloat|\/\s*\d/.test(c.src))
      add('float-money', 'Low', 'A Mongoose money field is a Number (double) and the code divides or uses toFixed on it. Store integer piasters (or Decimal128).', `${c.r}:${lineOf(c.src, m.index)}`, `${m[1]}: Number`);
}

// ------------------------------------------------------------------ lock date / closed period anywhere
const hasDocs = prismaFiles.some((p) => new RegExp(`model\\s+(Receipt|Payment|Invoice|Expense|Cheque|SupplierInvoice|Document)s?\\s*\\{`).test(p.src))
  || sqlFiles.some((s) => new RegExp(`create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?(?:\\w+\\.)?"?(receipts|payments|invoices|expenses|cheques|documents|supplier_invoices)"?\\s*\\(`, 'i').test(s.src))
  || code.some((c) => /model\s*\(\s*['"`](Receipt|Payment|Invoice|Expense|Cheque|Document)['"`]/.test(c.src));
const lockRe = /lock_?date|lockDate|locked_?until|lockedUntil|closed_?period|closedPeriod|period_?lock|periodLock|period_?close|periodClose|fiscal_?lock|close_?date/i;
const hasLock = [...code.map((c) => c.src), ...sqlFiles.map((s) => s.src), ...prismaFiles.map((p) => p.src)].some((s) => lockRe.test(s));
if (hasDocs && !hasLock)
  add('no-lock-date', 'Info', 'Money documents exist but no lock date or closed period was found. After the accountant closes a month or files VAT, anyone can still add, backdate or change documents in it. Add a lock_date setting enforced by a DB trigger (refuse inserts dated on/before it and changes to posted rows), with who may move it audited.', '(project)', 'no lock_date / closed period');

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };
const orm = [['@prisma/client', 'Prisma'], ['mongoose', 'Mongoose'], ['drizzle-orm', 'Drizzle'], ['@supabase/supabase-js', 'Supabase'], ['knex', 'Knex'], ['typeorm', 'TypeORM'], ['pg', 'pg']].filter(([d]) => deps[d]).map(([, n]) => n);
const hasTrigger = sqlFiles.some((s) => /create\s+(or\s+replace\s+)?trigger/i.test(s.src));
console.log('erp-check (read-only) — ' + root);
console.log(`Detected: data: ${orm.join(', ') || 'none found'} | money documents: ${hasDocs ? 'yes' : 'none found'} | lock date: ${hasLock ? 'found' : 'none'} | SQL triggers: ${hasTrigger ? 'yes' : 'none'}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm by hand: whether stored balances already differ from the documents in the real DB (run a read-only comparison), who may post, cancel, backdate and approve on the server, whether the accountant has closed periods, and what the bank and the accountant say about cheques, financing and tax.');
process.exitCode = 0;
