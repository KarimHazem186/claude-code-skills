#!/usr/bin/env node
// spec-check.mjs: part of the product-manager skill.
// READ-ONLY. Scans a project's product documents (PRD.md, specs, backlog, roadmap, docs/**/*.md,
// README.md, CLAUDE.md "## Product profile") for common gaps: no problem statement, no target user,
// no non-goals, no success metric, user stories without a role or without acceptance criteria,
// vague requirements without a number, too many "must" items, TODO/TBD left, no edge/error states.
// For long (often AI-written) specs and BA documents it also flags: the same rule id with two different
// percentages, "Confirmed / مؤكد" with no source or date, legal/compliance claims, over-promises, and
// legal-looking numbers (tax, insurance, brackets, caps) stated with no source or date.
// It never changes a file, never connects to the network and needs no packages.
//
// How to run (Node 18+):
//   node <skill>/scripts/spec-check.mjs [project-folder] [--max=15]
//
// It finds patterns, not judgement: a finding can be a false positive, and a clean result does not
// mean the plan is good. Read the documents yourself.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const MAX = Number((args.find((a) => a.startsWith('--max=')) ?? '--max=15').split('=')[1]) || 15;
const SKIP = new Set(['node_modules', '.git', '.next', '.nuxt', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo', '.svelte-kit', 'vendor', '.venv', 'venv', '__pycache__', '.claude']);
const DOC_DIRS = /^(docs|doc|specs?|product|prd|requirements|planning)(\/|$)/i;
const NOT_PRODUCT = /^(CHANGELOG|LICENSE|CODE_OF_CONDUCT|CONTRIBUTING|SECURITY|HISTORY)(\.|$)/i;

// ------------------------------------------------------------------ collect markdown files
const files = [];
(function walk(dir, depth = 0) {
  if (depth > 8) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, depth + 1); }
    else if (/\.(md|mdx)$/i.test(e.name)) files.push(p);
  }
})(root);
const rel = (f) => path.relative(root, f).split(path.sep).join('/');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

// ------------------------------------------------------------------ patterns
const L = '\\p{L}';
const word = (alts) => new RegExp(`(^|[^${L}])(${alts})(?=$|[^${L}])`, 'iu');
const PRODUCT_NAME = /(prd|brd|spec|requirement|product|feature|backlog|roadmap|mvp|brief|stories|story|scope|business[-_ ]?analysis|blueprint|business[-_ ]?rules|payroll[-_ ]?rules)/i;
const PRODUCT_HEADING = /(user stor|stories|requirement|\bmvp\b|non[- ]?goals?|out of scope|acceptance|problem|north[- ]star|product profile|backlog|roadmap|المشكلة|متطلبات|المتطلبات|قصص المستخدم|خارج النطاق)/iu;
const VAGUE = word('fast|faster|quick|quickly|easy|easily|simple|user[- ]friendly|intuitive|seamless|seamlessly|scalable|robust|modern|etc\\.?|and more|and so on|سهل|سهلة|بسهولة|سريع|سريعة|بسرعة|بسيط|بسيطة|حديث|مودرن|إلخ|الخ|وغيرها|وغيره');
const HAS_NUMBER = /[0-9٠-٩۰-۹]/;
const NO_VAGUE_SECTION = /(problem|why|background|context|vision|non[- ]?goals?|out of scope|won'?t|assumption|open question|risks?|notes?|المشكلة|ليه|خارج النطاق|افتراضات|أسئلة)/iu;
const TODO = /(^|[^\w])(TBD|TBC|TODO|FIXME)([^\w]|$)|\?\?\?/;
const OPEN_Q_SECTION = /(open question|questions|assumption|أسئلة|افتراضات)/iu;
const STORY = /\bas an?\s+[^,.|]{2,60}?,?\s+I\s+(want|need|can|would like|should be able)\b|(بصفتي|بصفتى|كمستخدم|كـ\s*\S+)[^.\n]{0,80}(عايز|عاوز|أريد|اريد|محتاج|أقدر|اقدر|أحب)/iu;
const STORY_SECTION = /(user stor|stories|قصص)/iu;
const AC = /\bgiven\b|\bthen\b|acceptance criteria|\bAC\s*[:\d]|معايير القبول|^\s*[-*]\s*\[[ x]\]/iu;
const CRITERIA_LINE = /\b(given|when|then|and|AC)\b|^\s*[-*]\s*\[[ x]\]/i;
const MUST_SECTION = /(\bmust\b|\bmvp\b|\bv1\b|launch|in[- ]scope|\bP0\b|لازم|أساسي|الأساسيات)/iu;
const NOT_MUST_SECTION = /(non|out of|won'?t|\bnot\b|later|nice|could|should|next|خارج|بعدين|مش)/iu;
const MUST_ROW = /\|\s*(must|must[- ]have|P0)\s*\|/i;
const EDGE = /(edge case|error|empty state|empty|fail|invalid|expired|offline|not found|limit|timeout|unhappy|already|duplicate|cancel|خطأ|غلط|فشل|فاضي|مفيش|حالة|منتهي)/iu;

// long-spec review: claims that need a source, a lawyer or a worked example
// "confirmed" as a status (Status: Confirmed, | Confirmed |, (مؤكد), ✅ Confirmed), not "the booking is confirmed"
const CONF_WORD = '(confirmed|verified|approved|signed[- ]off|final|مؤكد|مؤكدة|مؤكده|معتمد|معتمدة|نهائي)';
const CONFIRMED = new RegExp('((status|state|الحالة|حالة)\\s*\\**\\s*[:：|=-]\\s*\\**\\s*' + CONF_WORD + '|\\|\\s*\\**\\s*' + CONF_WORD + '\\s*\\**\\s*\\||[(\\[]\\s*' + CONF_WORD + '\\s*[)\\]]|✅\\s*' + CONF_WORD + '|(^|[^\\p{L}])(تم التأكيد|تم الاعتماد)(?=$|[^\\p{L}]))', 'iu');
const SOURCE = /(https?:\/\/|\bsource\b|\bper\s|according to|\blaw\s*(no\.?|number|\d)|\barticle\b|\bart\.\s*\d|decree|confirmed by|approved by|signed off by|accountant|lawyer|(?<![\p{L}])[وب]?(المادة|مادة|قانون|قرار|مصدر|المصدر|محاسب|المحاسب|محامي|المحامي|بتاريخ|حسب|طبقا|طبقاً|وفقا|وفقاً)(?![\p{L}])|[0-9٠-٩]{4}-[0-9٠-٩]{2}-[0-9٠-٩]{2}|[0-9٠-٩]{1,2}\/[0-9٠-٩]{1,2}\/[0-9٠-٩]{2,4})/iu;
const LEGAL_CLAIM = word('compliant|compliance with|in compliance|bank[- ]grade|military[- ]grade|legally (approved|binding|valid)|certified|متوافق|متوافقة|مطابق للقانون|مطابقة للقانون|معتمد قانونيا|امتثال كامل');
const OVERPROMISE = word('guarantee|guaranteed|guarantees|100 ?%|real[- ]time|zero[- ]downtime|never fails?|always accurate|error[- ]free|AI predicts|يضمن|مضمون|مضمونة|١٠٠ ?٪|100 ?٪|لحظي|لحظيا|بدون أي أخطاء|بدون اخطاء|دقة كاملة');
const DISCOUNT_LINE = /(coupon|discount|refund|off\b|cashback|خصم|كوبون|استرداد|مرتجع)/iu;
const quoted = (line, idx) => ((line.slice(0, idx).match(/["“”«»]/g) ?? []).length % 2) === 1; // inside "…": an example, not a claim
const LEGAL_NUMBER_CONTEXT = /(\btax|social insurance|insurance (share|cap|ceiling|salary|wage|contribution)|bracket|minimum wage|labou?r law|overtime|end of service|martyrs|ضريب|تأمينات|التأمين الاجتماعي|أجر تأميني|الأجر التأميني|شريحة|شرائح|الحد الأدنى للأجور|قانون العمل|ساعة إضافية|الساعة الإضافية|ساعات إضافية|العمل الإضافي|نهاية الخدمة|الشهداء)/iu;
const PERCENT_OR_AMOUNT = /([0-9٠-٩]+(?:[.,٫][0-9٠-٩]+)?\s*(%|٪|percent|في المائة|بالمائة))|([0-9٠-٩][0-9٠-٩,٬]{2,}\s*(egp|le\b|l\.e|ج\.?م|جنيه|pounds?))/iu;
const RULE_ID = /\b[A-Z]{2,}(?:-[A-Z0-9]{1,8})*-\d{1,4}[a-z]?\b/g;
const PCT_VALUES = /([0-9٠-٩]+(?:[.,٫][0-9٠-٩]+)?)\s*(%|٪)/g;
const toAscii = (x) => x.replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 0x660).replace(/[,٫]/g, '.');
const NO_CLAIM_SECTION = /(open question|assumption|risk|to confirm|to verify|أسئلة|افتراضات|مخاطر|للتأكيد)/iu;

const HEAD_PROBLEM = /(problem|pain|why|المشكلة|الألم|ليه)/iu;
const LINE_PROBLEM = /^\s*[-*]?\s*\**(problem|pain point|المشكلة)\**\s*[:：]/iu;
const HEAD_USER = /((target|primary)\s+users?|personas?|audience|customers?|who is it for|\busers?\b|المستخدم|المستخدمين|العميل|العملاء|الفئة|الجمهور)/iu;
const LINE_USER = /((primary|target)\s+users?|persona|audience|المستخدم الأساسي|الفئة المستهدفة|الجمهور المستهدف)\**\s*[:：]/iu;
const NOT_USER = /(stor|قصص|flow|journey)/iu;
const NONGOALS_HEAD = /(non[- ]?goals?|out of scope|not in scope|won'?t|not now|later|parked|خارج النطاق|مش هنعمل|مش دلوقتي|بعدين)/iu;
const NONGOALS_LINE = /(non[- ]?goals?|out of scope|not in scope|won'?t (have|do|build)|not now|خارج النطاق|مش هنعمل|مش دلوقتي)/iu;
const METRIC = /(metrics?|kpis?|north[- ]star|success|measure|مقياس|مقاييس|مؤشر|مؤشرات|نجاح)/iu;

// ------------------------------------------------------------------ parse
function parse(src) {
  const lines = src.split(/\r?\n/);
  const out = [];
  let inCode = false;
  const stack = []; // headings: {level, text}
  lines.forEach((raw, i) => {
    if (/^\s*(```|~~~)/.test(raw)) { inCode = !inCode; out.push({ i, raw, code: true }); return; }
    if (inCode) { out.push({ i, raw, code: true }); return; }
    const h = raw.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, text: h[2].trim() });
      out.push({ i, raw, heading: { level, text: h[2].trim() }, section: h[2].trim(), path: stack.map((s) => s.text).join(' > ') });
      return;
    }
    const section = stack.length ? stack[stack.length - 1].text : '';
    out.push({ i, raw, section, path: stack.map((s) => s.text).join(' > '), list: /^\s{0,3}([-*+]|\d+[.)])\s+/.test(raw), top: /^\s{0,1}([-*+]|\d+[.)])\s+/.test(raw), table: /^\s*\|/.test(raw) && !/^\s*\|[\s:|-]+\|\s*$/.test(raw) });
  });
  return out;
}

const docs = [];
for (const f of files) {
  const r = rel(f), base = path.basename(r);
  if (NOT_PRODUCT.test(base)) continue;
  const atRoot = !r.includes('/');
  if (!atRoot && !DOC_DIRS.test(r)) continue;
  const src = read(f);
  const parsed = parse(src);
  const headings = parsed.filter((l) => l.heading).map((l) => l.heading.text);
  let kind = null;
  if (/^(CLAUDE|AGENTS)\.md$/i.test(base)) { if (/^##\s+Product profile/im.test(src)) kind = 'profile'; }
  else if (PRODUCT_NAME.test(base) || headings.some((h) => PRODUCT_HEADING.test(h))) kind = 'product';
  if (kind) docs.push({ r, src, parsed, kind });
}

const findings = new Map();
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  findings.get(rule).items.push({ where, text: String(text).replace(/\s+/g, ' ').trim().slice(0, 120) });
}

// ------------------------------------------------------------------ per-document checks
for (const d of docs.filter((x) => x.kind === 'product')) {
  const P = d.parsed;
  const at = (l) => `${d.r}:${l.i + 1}`;
  const content = P.filter((l) => !l.code && !l.heading);

  // vague words in requirement lines (list items and table rows), without a number
  for (const l of content) {
    if (!(l.list || l.table)) continue;
    if (NO_VAGUE_SECTION.test(l.path)) continue;
    const m = l.raw.match(VAGUE);
    if (m && !HAS_NUMBER.test(l.raw)) add('vague-requirement', 'Medium', 'A requirement uses a vague word with no number ("fast", "easy", "etc.", "سهل", "سريع"): nobody can check when it is done. Replace it with a number or a concrete list (e.g. "loads in under 2 s on 4G", "max 3 taps").', at(l), `"${m[2]}" — ${l.raw}`);
  }

  // TODO / TBD left in the document (outside an open-questions section)
  for (const l of content) {
    if (TODO.test(l.raw) && !OPEN_Q_SECTION.test(l.path)) add('todo-left', 'Medium', 'TODO/TBD left inside the requirements: an undecided point hidden in the middle of the spec. Decide it, or move it to an "Open questions" section with who decides and by when.', at(l), l.raw);
  }

  // long-spec review: unsourced "confirmed", legal claims, over-promises, legal numbers without a source
  for (const l of content) {
    if (NO_CLAIM_SECTION.test(l.path)) continue;
    const c = l.raw.match(CONFIRMED);
    if (c && !SOURCE.test(l.raw)) add('confirmed-without-source', 'High', 'Marked "Confirmed / مؤكد" with no source on the line: no law article, no accountant or client name and date, no link. Add the source and date, or downgrade it to "Assumption:" until someone confirms it.', at(l), `"${c[0].trim()}" — ${l.raw}`);
    const lc0 = l.raw.match(LEGAL_CLAIM);
    const lc = lc0 && !quoted(l.raw, lc0.index + lc0[1].length) ? lc0 : null;
    if (lc) add('legal-or-compliance-claim', 'High', 'A legal or compliance claim ("compliant with the labour law / PDPL", "bank-grade encryption", "certified"). Only a lawyer can confirm it: send it to privacy-legal and a lawyer, and keep it out of client-facing text until then.', at(l), `"${lc[2]}" — ${l.raw}`);
    const op0 = l.raw.match(OVERPROMISE);
    const op = op0 && !quoted(l.raw, op0.index + op0[1].length) && !(/100/.test(op0[2]) && DISCOUNT_LINE.test(l.raw)) ? op0 : null;
    if (op && !lc) add('over-promise', 'Medium', 'A promise the system may not keep ("guaranteed", "100%", "real-time", "error-free"). Replace it with a measurable target (e.g. "updates within 1 minute", "matches the accountant\'s sheet for the test month").', at(l), `"${op[2]}" — ${l.raw}`);
    if (LEGAL_NUMBER_CONTEXT.test(l.raw) && PERCENT_OR_AMOUNT.test(l.raw) && !SOURCE.test(l.raw))
      add('legal-number-without-source', 'Medium', 'A tax, insurance, bracket, cap or labour-law number with no source or date on the line. These change by law and by year: add the source (law or decree, accountant) and the date it was checked, keep it as configurable dated data, or mark it "to confirm".', at(l), l.raw);
  }

  // user stories: with a role, and with acceptance criteria
  const storyIdx = [];
  P.forEach((l, k) => { if (!l.code && !l.heading && STORY.test(l.raw)) storyIdx.push(k); });
  for (let s = 0; s < storyIdx.length; s++) {
    const k = storyIdx[s];
    const end = s + 1 < storyIdx.length ? storyIdx[s + 1] : P.length;
    let ok = AC.test(P[k].raw);
    for (let j = k + 1; j < end && !ok; j++) {
      if (P[j].heading && !/(acceptance|criteria|معايير)/iu.test(P[j].heading.text)) break;
      if (AC.test(P[j].raw) || (P[j].heading && /(acceptance|criteria|معايير)/iu.test(P[j].heading.text))) ok = true;
    }
    if (!ok) add('story-without-acceptance-criteria', 'High', 'A user story has no acceptance criteria: "done" is undefined, and it cannot be tested. Add Given / When / Then lines, including the error and edge cases.', at(P[k]), P[k].raw);
  }
  for (const l of content) {
    if (!l.top || !STORY_SECTION.test(l.path) || STORY.test(l.raw) || CRITERIA_LINE.test(l.raw)) continue;
    if (l.raw.replace(/^\s*([-*+]|\d+[.)])\s+/, '').trim().length < 12) continue;
    add('story-without-role', 'Medium', 'An item in the user stories has no role ("As a …, I want …, so that …"): it is unclear who it is for and why. Name the user type from the PRD.', at(l), l.raw);
  }

  // too many "must" items in an MVP / launch scope
  P.forEach((l, k) => {
    if (!l.heading || !MUST_SECTION.test(l.heading.text) || NOT_MUST_SECTION.test(l.heading.text)) return;
    let n = 0;
    for (let j = k + 1; j < P.length && !P[j].heading; j++) if (P[j].top && !P[j].code) n++;
    if (n > 7) add('too-many-musts', 'High', `The MVP / must-have list has more than ~7 items: the first version is probably too big for its date. Keep one core flow; move the rest to Should/Could/Later.`, at(l), `${l.heading.text} — ${n} items`);
  });
  const mustRows = content.filter((l) => l.table && MUST_ROW.test(l.raw));
  if (mustRows.length > 7) add('too-many-musts', 'High', 'The MVP / must-have list has more than ~7 items: the first version is probably too big for its date. Keep one core flow; move the rest to Should/Could/Later.', at(mustRows[0]), `${mustRows.length} rows marked Must/P0`);

  // stories but no edge / error / empty states anywhere
  if (storyIdx.length && !EDGE.test(content.map((l) => l.raw).join('\n')))
    add('no-edge-cases', 'Medium', 'User stories exist but no edge cases, errors or empty states are mentioned: AI will build only the happy path. Add what happens on invalid input, limits, failure and no data.', d.r);
}

// the same rule id with different percentages in different places (e.g. PAY-OT-01 = 135% here, 150% there)
const ruleVals = new Map();
for (const d of docs.filter((x) => x.kind === 'product')) {
  for (const l of d.parsed) {
    if (l.code || l.heading) continue;
    const ids = [...new Set(l.raw.match(RULE_ID) ?? [])];
    const pcts = [...l.raw.matchAll(PCT_VALUES)].map((m) => String(Number(toAscii(m[1]))));
    if (ids.length !== 1 || !pcts.length) continue; // one rule id on the line, with a percentage
    if (!ruleVals.has(ids[0])) ruleVals.set(ids[0], []);
    ruleVals.get(ids[0]).push({ where: `${d.r}:${l.i + 1}`, key: [...new Set(pcts)].sort().join('/') });
  }
}
for (const [id, rows] of ruleVals) {
  const keys = new Set(rows.map((x) => x.key));
  const sets = rows.map((x) => new Set(x.key.split('/')));
  const disjoint = sets.some((a, i) => sets.some((b, j) => j > i && ![...a].some((v) => b.has(v))));
  if (keys.size > 1 && disjoint) add('same-rule-two-values', 'High', 'The same rule id appears with different percentages in different places: one of them is wrong, and the code will follow whichever the AI reads first. Keep one definition and refer to it by id elsewhere.', rows.map((x) => x.where).join(', '), `${id}: ${[...keys].join(' vs ')}`);
}

// ------------------------------------------------------------------ project-level checks
const all = docs.flatMap((d) => d.parsed.filter((l) => !l.code).map((l) => ({ ...l, r: d.r })));
const heads = all.filter((l) => l.heading);
const texts = all.filter((l) => !l.heading);
const anyHead = (re, not) => heads.some((l) => re.test(l.heading.text) && !(not && not.test(l.heading.text)));
const anyLine = (re) => texts.some((l) => re.test(l.raw));
const where = docs.filter((d) => d.kind === 'product').map((d) => d.r).join(', ') || docs.map((d) => d.r).join(', ');

if (docs.length) {
  if (!anyHead(HEAD_PROBLEM) && !anyLine(LINE_PROBLEM)) add('no-problem-statement', 'High', 'No problem statement: features are listed without saying whose pain they solve. Add 1–2 lines: who, what pain, how they handle it today.', where);
  if (!anyHead(HEAD_USER, NOT_USER) && !anyLine(LINE_USER)) add('no-target-user', 'High', 'No target / primary user named: a product for "everyone" is designed for no one. Name one primary user concretely.', where);
  if (!anyHead(NONGOALS_HEAD) && !anyLine(NONGOALS_LINE)) add('no-non-goals', 'Medium', 'No non-goals / out-of-scope list: scope will keep growing. List what this version deliberately does not do.', where);
  if (!anyHead(METRIC) && !anyLine(METRIC)) add('no-success-metric', 'High', 'No success metric: nobody will know if the launch worked. Add one north-star metric with a target and how it is measured.', where);
}

// ------------------------------------------------------------------ report
const order = { High: 0, Medium: 1, Low: 2 };
console.log('spec-check (read-only) — ' + root);
if (!docs.length) {
  console.log('\nNo product document found (PRD.md, docs/*.md with Problem / User stories / MVP headings, or a "## Product profile" in CLAUDE.md).');
  console.log('[Info] Consider a one-page PRD (see the product-manager skill, references/prd-template.md).');
  process.exit(0);
}
console.log('Product documents: ' + docs.map((d) => d.r + (d.kind === 'profile' ? ' (Product profile)' : '')).join(', '));
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable by a script — judge by reading: is the problem real and validated, is the MVP one core flow, do the metrics measure value, does the scope fit the time; in a long or AI-written spec, does every calculation rule have a worked example with numbers, and do two different rule ids say the same thing differently.');
process.exit(0);
