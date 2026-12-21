#!/usr/bin/env node
// hr-check.mjs: part of the hr-payroll-engineer skill.
// READ-ONLY. Scans a JS/TS HR or payroll app (Next.js, Express/Nest, Prisma, Supabase, raw SQL, Mongoose) for the
// payroll mistakes AI-written code often has: salaries as floats; tax or insurance tables hard-coded with no
// effective date; bonuses taxed by annualizing the month (x 12); proration with salary / 30 * days; Math.round in pay
// code; payslips or payroll runs updated or deleted with no status guard; list APIs that return salary fields; and
// bank account changes saved with no approval step; code that clears a time-attendance device's log; and a device
// push receiver (/iclock/cdata) that stores punches without checking the serial against registered devices.
// It never changes a file, never uses the network and needs no packages. It prints file:line and short code hints
// only, never secret or personal values.
//
// How to run (Node 18+):
//   node <skill>/scripts/hr-check.mjs [project-folder] [--max=15]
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
const PAY_NAME = /(salary|salaries|wage|gross|net_?pay|netpay|\bnet\b|net_?amount|netamount|basic|allowance|bonus|deduction|overtime|payslip|payroll|insurance|tax_?amount|taxamount|withholding|\u0645\u0631\u062a\u0628|\u0631\u0627\u062a\u0628)/i;
const PAY_FILE = /(payroll|payslip|salary|salaries|wage|paycheck|\u0645\u0631\u062a\u0628|\u0631\u0648\u0627\u062a\u0628)/i;
const SLIP_MODEL = '(payslip|paySlip|payslipLine|payslipItem|salarySlip|payroll|payrollRun|payrollItem|payrollLine|payrollEntry|payrollRecord|salaryPayment)s?';
const BANK_FIELD = /[{,]\s*(iban|IBAN|bankAccount|bank_account|bankAccountNumber|bank_account_number|accountNumber|account_number|walletNumber|wallet_number)\b\s*[:,}]/;

// ------------------------------------------------------------------ per-file checks
for (const c of code) {
  const { r, src } = c;
  const payFile = PAY_FILE.test(r) || PAY_FILE.test(src);

  // 1. floats on pay: parseFloat(salary...), toFixed on pay lines
  for (const m of src.matchAll(/\bparseFloat\s*\(\s*([^)]{0,80})\)/g))
    if (PAY_NAME.test(m[1]))
      add('float-salary', 'High', 'A pay amount is parsed with parseFloat. Floats lose piasters in sums, proration and tax; payslips stop adding up and the bank total drifts. Keep integer piasters (BigInt) or a Decimal library, with one rounding rule (half away from zero).', `${r}:${lineOf(src, m.index)}`, m[0]);
  for (const m of src.matchAll(/\.toFixed\s*\(/g)) {
    const line = lineAt(src, m.index);
    if (PAY_NAME.test(line) && !/(format|label|display|render|toLocale|`|className|console\.)/i.test(line))
      add('float-salary', 'High', 'A pay amount is rounded with toFixed. It works on floats, rounds inconsistently and returns a string. Compute in integer piasters and format only for display.', `${r}:${lineOf(src, m.index)}`, line.trim());
  }

  // 2. statutory tables hard-coded with no effective date
  for (const m of src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(\[|\{|-?\d)/g)) {
    const name = m[1];
    if (!/(tax|bracket|band|insurance|social|si_?rate|minimum_?wage|min_?wage|overtime|exemption|ceiling|floor_?wage|martyr|contribution)/i.test(name)) continue;
    if (/^(is|has|should|use|set|get|on)[A-Z_]/.test(name)) continue;
    const scalar = m[2] === '-' || /\d/.test(m[2]);
    if (scalar && !(/^[A-Z][A-Z0-9_]+$/.test(name) || /(rate|ceiling|exemption|min_?wage|minimumwage)/i.test(name))) continue;
    const body = scalar ? lineAt(src, m.index) : callArgs(src, m.index + m[0].length - 1);
    if (!/\d\.\d|\d{2,}/.test(body.slice(body.indexOf('=') + 1))) continue;
    const win = src.slice(Math.max(0, m.index - 400), m.index + body.length + 400);
    if (/effective|valid_?from|validFrom|starts?_?on|from_?date|fromDate/i.test(win)) continue;
    add('hardcoded-statutory-values', 'High', `${name} holds tax, insurance or wage values in code with no effective date. When the law or the rate changes, editing it silently changes every past payslip, and nobody can say which rate a month used. Move it to dated rule rows (effective from/to, source, a worked example the accountant signed) and record the rows each run used. Don't type the new values from memory; get them from the accountant.`, `${r}:${lineOf(src, m.index)}`, `${name} = ${m[2]}…`);
  }

  // 3. x 12 near bonus / tax (annualizing the month that contains a lump sum)
  for (const m of src.matchAll(/\*\s*12\b(?!\s*\d)/g)) {
    const win = src.slice(Math.max(0, m.index - 300), m.index + 300);
    if (/bonus|lump|incentive|encash|commission|\u0645\u0643\u0627\u0641\u0623\u0629|\u062d\u0627\u0641\u0632/i.test(win) && /tax|annual|yearly|\u0636\u0631\u064a\u0628/i.test(win))
      add('lump-sum-times-12', 'Medium', 'A month that contains a bonus or other lump sum seems to be annualized (x 12) for tax. That taxes the bonus as if it came every month and over-withholds. Use the marginal method, tax_annual(regular x 12 + lump) - tax_annual(regular x 12), or a year-to-date method with a year-end true-up, as the accountant decides.', `${r}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
  }

  // 4. salary / 30 * days proration
  for (const m of src.matchAll(/\/\s*30(?:\.0+)?\s*\)?\s*\*|\/\s*30(?:\.0+)?\s*\)?\s*;?\s*\n?[^\n]{0,40}\*\s*\w*days/gi)) {
    const win = src.slice(Math.max(0, m.index - 200), m.index + 200);
    if (PAY_NAME.test(win) || /days|absen|prorat/i.test(win))
      add('divide-by-30-proration', 'Medium', 'Pay is prorated as salary / 30 x days. A February hire on the 2nd is underpaid, a leaver on the last day of February loses two days, a full 31-day month pays more than the wage, and more than 30 unpaid days makes pay negative. Pick one documented method with the accountant, pay a full month as exactly the wage, cap at the wage and floor at 0, and test those dates.', `${r}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
  }

  // 5. Math.round in pay code
  if (payFile) {
    for (const m of src.matchAll(/\bMath\.round\s*\(/g)) {
      const line = lineAt(src, m.index);
      if (/(percent|progress|width|height|opacity|px|ms\b|seconds|minutes)/i.test(line)) continue;
      add('math-round-in-pay', 'Low', 'Math.round in pay code rounds -2.5 to -2 (half up toward +infinity), so negative adjustments round the wrong way, and it runs on floats. Use one helper on integer piasters that rounds half away from zero, at named rounding points.', `${r}:${lineOf(src, m.index)}`, line.trim());
    }
  }

  // 6. payslip / payroll rows updated or deleted with no status guard
  const WRITE = new RegExp(`\\b${SLIP_MODEL}\\s*\\.\\s*(update|updateMany|upsert|delete|deleteMany|findByIdAndUpdate|findOneAndUpdate|updateOne|deleteOne|findByIdAndDelete|destroy)\\s*\\(|\\.from\\s*\\(\\s*['"\`](payslips?|payroll\\w*|salary_payments)['"\`]\\s*\\)\\s*\\.\\s*(update|delete|upsert)\\s*\\(|\\b(update|delete\\s+from)\\s+"?(payslips?|payroll_\\w+|payroll|payslip_lines|salary_payments)"?\\b`, 'gi');
  for (const m of src.matchAll(WRITE)) {
    const isSql = /^(update|delete)/i.test(m[0]);
    const a = isSql ? src.slice(m.index, m.index + 400).split(/;|`\s*[,)]/)[0] : callArgs(src, m.index + m[0].length - 1);
    const before = src.slice(Math.max(0, m.index - 700), m.index);
    const guarded = /\bstatus\b/.test(a) && /(draft|calculated|open|pending)/i.test(a)
      || /\bstatus\b[^\n]{0,40}(!==|===|!=|==|\bin\b|includes)[^\n]{0,60}(draft|calculated|open|pending|paid|locked|approved)/i.test(before)
      || /(assert|ensure|require)\w*(Draft|Open|Editable|Unlocked)\w*\s*\(/.test(before);
    const noopUpsert = /upsert/i.test(m[0]) && /\bupdate\s*:\s*\{\s*\}/.test(a);
    if (!guarded && !noopUpsert)
      add('payslip-write-without-status-guard', 'High', 'A payslip or payroll row is updated or deleted with no check that the run is still draft or calculated. After approval or payment, payslips must not change (the bank already paid what they said); corrections go into an adjustment run in the open period. Add the status condition to the write and a DB trigger that refuses it.', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\($/, ''));
  }

  // 7. list APIs returning salary fields
  const isRoute = /(^|\/)(app|pages)\/api\/|(^|\/)(routes?|controllers?|api)\//.test(r) || /\bexport\s+(async\s+)?function\s+GET\b|router\.get\s*\(|app\.get\s*\(/.test(src);
  if (isRoute) {
    for (const m of src.matchAll(/\b(employee|employees|staff|user|users|worker|workers)\s*\.\s*(findMany|find)\s*\(/gi)) {
      const a = callArgs(src, m.index + m[0].length - 1);
      const sel = a.match(/select\s*:\s*\{[\s\S]*?\}/);
      const salaryInSelect = sel && /\b(salary|salaries|basic\w*|gross\w*|net\w*|allowance\w*|iban|bankAccount\w*|bank_account\w*|nationalId|national_id)\s*:\s*true/i.test(sel[0]);
      const includeSalary = /include\s*:\s*\{[^}]*\b(salary\w*|payslips?|bank\w*)\s*:/i.test(a);
      const noSelect = !sel && !/omit\s*:/.test(a) && modelHasSalary(m[1]);
      const roleCheck = /(role|permission|can\(|authorize|hasPermission|requireRole|requirePermission|isPayroll|payroll)/i.test(src.slice(Math.max(0, m.index - 1500), m.index));
      if ((salaryInSelect || includeSalary || noSelect) && !roleCheck)
        add('list-api-returns-salary', 'Critical', 'A list API returns employees with salary or bank fields (selected, included, or the whole row because nothing is selected) and no payroll permission check was found. Every signed-in user can read everyone\'s salary. Select only public fields in list APIs; serve pay data from a separate route checked for a payroll role; mask it in logs and exports.', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\($/, '') + (noSelect ? ' (no select)' : ''));
    }
  }

  // 8. bank account changed with no approval step
  for (const m of src.matchAll(/\.\s*(update|updateMany|upsert|findByIdAndUpdate|findOneAndUpdate|updateOne)\s*\(/g)) {
    const a = callArgs(src, m.index + m[0].length - 1);
    if (!BANK_FIELD.test(a)) continue;
    const win = src.slice(Math.max(0, m.index - 1200), m.index + a.length + 300);
    if (/approv|pending|maker|checker|change_?request|changeRequest|bank_?detail_?request|bankDetailRequest|second_?person|reviewed/i.test(win)) continue;
    add('bank-details-without-approval', 'High', 'An employee\'s bank account or wallet is changed directly. One HR user (or a hijacked account) can redirect a salary the day before payroll. Save the change as a request approved by a second person, apply it from the next run after the cut-off, notify the employee, and make sure whoever changed it can\'t approve or release that run.', `${r}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
  }

  // 9. device push receiver (/iclock/cdata) that stores punches with no registered-serial check
  if (/iclock[\\/]cdata/i.test(r) || /['"`][^'"`\n]*\/iclock\/cdata/i.test(src)) {
    const write = src.match(/\.\s*(create|createMany|insert|insertMany|upsert|save|bulkCreate)\s*\(|\binsert\s+into\b|\bimport_punches\b/i);
    const serialCheck = /(device|terminal|machine)s?\b[\s\S]{0,80}(findUnique|findFirst|findOne|findOneBy|findBy|select|where|get)\b[\s\S]{0,200}\b(serial|sn)\b|\bfrom\s+["`]?(devices|terminals)\b[\s\S]{0,200}\b(serial|sn)\b|(registered|allowed|known|approved|active)\w*(Serial|Device|Sn)s?\b|\b(serial|sn)s?\w*\s*\.\s*(has|includes)\s*\(|activeDeviceBySerial|deviceBySerial/i.test(src);
    if (write && !serialCheck)
      add('device-push-unregistered-serial', 'Medium', 'Candidate: a time-attendance push receiver (/iclock/cdata) stores punches, and no lookup of the SN against registered devices was found. The serial number is printed on the device and is its only identity, so anyone who can reach the URL can post punches for anyone. Store only for registered, active serials (an admin approves new ones), pin the source IP where possible, rate-limit, and reply OK to unknown serials without storing.', `${r}:${lineOf(src, write.index)}`, write[0].replace(/\($/, ''));
  }

  // 10. clearing the device's attendance log from code
  for (const m of src.matchAll(/\b(clear_?[Aa]ttendance(_?[Ll]og)?|clearAttLog|clear_attlog)\s*\(|CMD_CLEAR_ATTLOG|DATA\s+DELETE\s+ATTLOG/g))
    add('device-log-cleared-from-code', 'High', 'Code clears (or queues a delete of) the attendance log on a time-attendance device. That is permanent with no undo: if the upload or the database write failed, those punches are gone. Never clear from the app or the agent; the device keeps its records after export, the import is idempotent, and if the log must be emptied it is done from the device menu by date range, only for a range already stored and verified.', `${r}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
}

// device log cleared from an on-site Python agent (pyzk and similar)
for (const f of files.filter((x) => /\.py$/.test(x) && !isTest(rel(x)))) {
  const src = read(f).replace(/#[^\n]*/g, (m) => ' '.repeat(m.length));
  for (const m of src.matchAll(/\bclear_attendance\s*\(|CMD_CLEAR_ATTLOG|DATA\s+DELETE\s+ATTLOG/g))
    add('device-log-cleared-from-code', 'High', 'An on-site agent clears the attendance log on the device. That is permanent with no undo: if the upload failed, those punches are gone. Never clear from code; the import is idempotent, so pulling the same records again is harmless.', `${rel(f)}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
}

// does the employee-like model carry salary fields?
function modelHasSalary(name) {
  const model = name.replace(/s$/i, '').toLowerCase();
  for (const p of prismaFiles) {
    for (const mm of p.src.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)) {
      if (mm[1].toLowerCase() !== model) continue;
      if (/^\s*(salary|salaries|basic\w*|gross\w*|net\w*|allowance\w*|iban|bankAccount\w*|bank_account\w*)\s+/im.test(mm[2])) return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------ schema: float pay columns
for (const p of prismaFiles) {
  for (const m of p.src.matchAll(/(^|[{\s])(\w+)[ \t]+(Float|Float\?)\b/gm))
    if (PAY_NAME.test(m[2]) || /amount|rate_?amount|total/i.test(m[2]) && /model\s+\w*(Pay|Salary|Slip|Payroll)/i.test(p.src.slice(0, m.index)))
      add('float-salary', 'High', 'A pay field is a Prisma Float (double). Totals, proration and tax lose piasters and the bank file total drifts from the payslips. Use BigInt piasters (or Decimal with a decimal library) and migrate with round(x * 100).', `${p.r}:${lineOf(p.src, m.index + m[1].length)}`, `${m[2]} ${m[3]}`);
}
for (const s of sqlFiles) {
  for (const m of s.src.matchAll(/^\s*[`"]?(\w+)[`"]?\s+(double(\s+precision)?|float[48]?|real)\b/gim))
    if (PAY_NAME.test(m[1])) add('float-salary', 'High', 'A pay column is a floating-point type. Use bigint piasters (or numeric/DECIMAL with a decimal library in JS).', `${s.r}:${lineOf(s.src, m.index + m[0].search(/\S/))}`, `${m[1]} ${m[2]}`);
}
for (const c of code) {
  if (!/Schema\s*\(/.test(c.src)) continue;
  for (const m of c.src.matchAll(/\b(\w+)\s*:\s*\{?\s*type\s*:\s*Number\b/g))
    if (/(salary|wage|gross|net|basic|allowance|bonus|deduction)/i.test(m[1]))
      add('float-salary', 'Medium', 'A Mongoose pay field is a Number (double). Store integer piasters (or Decimal128).', `${c.r}:${lineOf(c.src, m.index)}`, `${m[1]}: Number`);
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };
const orm = [['@prisma/client', 'Prisma'], ['mongoose', 'Mongoose'], ['drizzle-orm', 'Drizzle'], ['@supabase/supabase-js', 'Supabase'], ['knex', 'Knex'], ['typeorm', 'TypeORM'], ['pg', 'pg'], ['mysql2', 'mysql2']].filter(([d]) => deps[d]).map(([, n]) => n);
const dbProvider = (prismaFiles.map((p) => (p.src.match(/provider\s*=\s*"(postgresql|mysql|sqlite|sqlserver|mongodb)"/) ?? [])[1]).find(Boolean)) ?? 'unknown';
const hasRuleTable = [...prismaFiles.map((p) => p.src), ...sqlFiles.map((s) => s.src)].some((s) => /effective_?from|effectiveFrom/i.test(s));
const hasRunStatus = [...prismaFiles.map((p) => p.src), ...sqlFiles.map((s) => s.src)].some((s) => /(payroll|payslip)[\s\S]{0,600}status/i.test(s));
console.log('hr-check (read-only) — ' + root);
console.log(`Detected: data: ${orm.join(', ') || 'none found'} | prisma provider: ${dbProvider} | dated rule/effective_from columns: ${hasRuleTable ? 'yes' : 'none'} | payroll status column: ${hasRunStatus ? 'yes' : 'none'}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm by hand: who may read salary fields and approve or release runs on the server, whether paid runs were already edited or bank files regenerated in the real database (run a read-only query), whether punches were imported twice, and every tax, insurance and labour value with the accountant or lawyer.');
process.exitCode = 0;
