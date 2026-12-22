#!/usr/bin/env node
// booking-check.mjs: part of the booking-engineer skill.
// READ-ONLY. Scans a JS/TS booking app (Next.js, Express/Nest, Prisma, Supabase, raw SQL, Mongoose) for the
// booking mistakes AI-written code often has: "is the slot free?" read then insert with no database constraint
// (double booking); no exclusion constraint / unique slot index on the bookings table; slot times built with
// new Date(date + time) or setHours on the server (server time zone), and as candidates new Date(y, m, d, hh, mm)
// and dayjs / date-fns parsing with no zone nearby; hard-coded +2 / +02:00 / 2h-in-ms offsets
// (wrong since Egypt brought summer time back); booking times stored as timestamp without time zone;
// reminders scheduled with setTimeout/setInterval in the API process; public cancel/reschedule routes that take
// only an id; and cancel handlers that delete the booking row.
// It never changes a file, never uses the network and needs no packages. It prints file:line and short code
// hints only, never secret or personal values.
//
// How to run (Node 18+):
//   node <skill>/scripts/booking-check.mjs [project-folder] [--max=15]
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

// ------------------------------------------------------------------ classify
const isClient = (src) => /^\s*(['"])use client\1/m.test(src.slice(0, 400));
const isRouteHandler = (r) => /(^|\/)route\.(ts|js|mjs)$/.test(r) || /(^|\/)pages\/api\//.test(r);
const isServerAction = (src) => /^\s*(['"])use server\1/m.test(src.slice(0, 400)) || /async\s+function\s+\w+\s*\([^)]*\)\s*\{\s*(['"])use server\1/.test(src);
const isExpress = (src) => /\b(router|app|r)\s*\.\s*(get|post|put|patch|delete|all)\s*\(\s*['"`]/.test(src) || /@(Get|Post|Patch|Put|Delete|Controller)\s*\(/.test(src);
const isEntry = (c) => !isClient(c.src) && (isRouteHandler(c.r) || isServerAction(c.src) || isExpress(c.src));
const BOOK_WORD = /(booking|appointment|reservation|slot|availability|schedule|calendar|reminder|حجز)/i;
const MODEL = '(?:[Bb]ooking|[Aa]ppointment|[Rr]eservation)s?';
const TABLE = '(?:bookings|appointments|reservations|booking|appointment|reservation)';

// ------------------------------------------------------------------ schema: is there a constraint?
let hasExclusion = false;
const uniqueSlot = [];
for (const s of sqlFiles) {
  if (/exclude\s+using\s+gist/i.test(s.src)) hasExclusion = true;
  for (const m of s.src.matchAll(new RegExp(`create\\s+unique\\s+index[^;]*?\\bon\\s+(?:\\w+\\.)?"?${TABLE}"?\\s*(?:using\\s+\\w+\\s*)?\\(([^)]*)\\)`, 'gi')))
    if (/start|slot|date|time|begin/i.test(m[1])) uniqueSlot.push(`${s.r}:${lineOf(s.src, m.index)}`);
  for (const m of s.src.matchAll(new RegExp(`create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?(?:\\w+\\.)?"?${TABLE}"?\\s*\\(([\\s\\S]*?)\\);`, 'gi')))
    for (const u of m[1].matchAll(/\bunique\s*\(([^)]*)\)/gi))
      if (/start|slot|date|time|begin/i.test(u[1])) uniqueSlot.push(`${s.r}:${lineOf(s.src, m.index + m[0].indexOf(u[0]))}`);
}
for (const p of prismaFiles) {
  for (const m of p.src.matchAll(new RegExp(`model\\s+${MODEL}\\s*\\{([^}]*)\\}`, 'g'))) {
    for (const u of m[1].matchAll(/@@unique\s*\(\s*(?:fields\s*:\s*)?\[([^\]]*)\]/g))
      if (/start|slot|date|time|begin/i.test(u[1])) uniqueSlot.push(`${p.r}:${lineOf(p.src, m.index + m[0].indexOf(u[0]))}`);
    for (const u of m[1].matchAll(/^\s*(\w*(start|slot|Start|Slot)\w*)\s+\w+[^\n]*@unique\b/gm)) uniqueSlot.push(`${p.r}:${lineOf(p.src, m.index + m[0].indexOf(u[0]))}`);
  }
}
for (const c of code) {
  if (new RegExp(`${MODEL}Schema|model\\s*\\(\\s*['"\`]${MODEL}['"\`]`).test(c.src))
    for (const m of c.src.matchAll(/\.index\s*\(\s*\{([^}]*)\}\s*,\s*\{[^}]*unique\s*:\s*true/g))
      if (/start|slot|date|time/i.test(m[1])) uniqueSlot.push(`${c.r}:${lineOf(c.src, m.index)}`);
}
const hasConstraint = hasExclusion || uniqueSlot.length > 0;

const bookingModelSql = sqlFiles.filter((s) => new RegExp(`create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?(?:\\w+\\.)?"?${TABLE}"?\\s*\\(`, 'i').test(s.src));
const bookingModelPrisma = prismaFiles.filter((p) => new RegExp(`model\\s+${MODEL}\\s*\\{`).test(p.src));
const bookingModelMongo = code.filter((c) => new RegExp(`model\\s*\\(\\s*['"\`]${MODEL}['"\`]`).test(c.src));
const hasBookingModel = bookingModelSql.length + bookingModelPrisma.length + bookingModelMongo.length > 0;

// ------------------------------------------------------------------ per-file checks
const READ_RE = new RegExp(`\\b${MODEL}\\s*\\.\\s*(findFirst|findUnique|findMany|findOne|find|count|exists)\\s*\\(|\\.from\\s*\\(\\s*['"\`]${TABLE}['"\`]\\s*\\)\\s*\\.\\s*select\\s*\\(|\\bselect\\b[^;'"\`]{0,200}\\bfrom\\s+"?${TABLE}"?\\b`, 'g');
const WRITE_RE = new RegExp(`\\b${MODEL}\\s*\\.\\s*(create|insert|insertOne|insertMany|createMany)\\s*\\(|\\.from\\s*\\(\\s*['"\`]${TABLE}['"\`]\\s*\\)\\s*\\.\\s*insert\\s*\\(|\\binsert\\s+into\\s+"?${TABLE}"?\\b|new\\s+${MODEL}\\s*\\(`, 'i');

for (const c of code) {
  const { r, src } = c;
  const client = isClient(src);
  const entry = isEntry(c);
  const bookingFile = BOOK_WORD.test(r) || new RegExp(MODEL).test(src);

  // ---------------------------------------------------------------- 1. read-then-insert without a constraint
  if (!client && bookingFile && !hasConstraint) {
    for (const m of src.matchAll(READ_RE)) {
      const after = src.slice(m.index, m.index + 3000);
      const w = WRITE_RE.exec(after);
      if (w) {
        add('read-then-insert', 'High', 'The code checks "is this slot free?" and then inserts the booking, and no exclusion constraint or unique slot index exists in the schema or migrations. Two customers pressing Book at the same second both pass the check and both get the slot (even inside a transaction). Add a DB constraint (Postgres: btree_gist + EXCLUDE USING gist (resource_id WITH =, blocked WITH &&) WHERE status IN (\'held\',\'confirmed\'); fixed slots: a partial unique index on (resource_id, starts_at)) and turn 23P01/23505 into a friendly "just taken" 409.', `${r}:${lineOf(src, m.index)}`, `${m[0].replace(/\($/, '')} … then ${w[0].replace(/\($/, '')}`);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- 3. new Date(date + time) / setHours on the server
  if (!client) {
    for (const m of src.matchAll(/new\s+Date\s*\(/g)) {
      const a = callArgs(src, m.index + m[0].length - 1).slice(1, -1).trim();
      if (!a) continue;
      const tpl = /^`[^`]*\$\{[^}]+\}[T ]\$\{[^}]+\}[^`]*`$/.test(a) && !/(Z|[+-]\d\d:?\d\d)`$/.test(a) && !/\$\{[^}]*(offset|tz|zone)[^}]*\}`$/i.test(a);
      const concat = /^[^,]+\+\s*['"`][T ]['"`]\s*\+\s*[^,]+$/.test(a) && !/['"`]\s*\+\s*['"`]?Z['"`]|[+-]\d\d:?\d\d['"`]\s*$/.test(a);
      const literal = /^['"]\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d)?['"]$/.test(a);
      if (tpl || concat || literal)
        add('server-zone-date', 'High', 'A booking time is built from a date and a time with new Date(…) and no time zone. On the server this uses the server\'s zone (UTC on Vercel and most hosts), so "10:00" becomes 12:00 or 13:00 Cairo, and it shifts again on DST days. Build the instant from the wall-clock time in Africa/Cairo with a tz library (date-fns-tz fromZonedTime, Luxon, Temporal) and store timestamptz.', `${r}:${lineOf(src, m.index)}`, `new Date(${a.slice(0, 60)})`);
    }
    if (bookingFile) {
      for (const m of src.matchAll(/\.setHours\s*\(/g))
        add('server-zone-date', 'High', 'setHours() on the server sets the hour in the server\'s zone, not Cairo\'s. Slots built this way are 2–3 hours off on a UTC server. Build slot instants with a tz library in Africa/Cairo.', `${r}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
      // candidates: the local-zone multi-argument Date constructor, and dayjs / date-fns parsing with no zone nearby
      const WHY_C = 'A booking time may be built in the server\'s zone: new Date(y, m, d, hh, mm), or dayjs / date-fns parse of a date and time with no time zone nearby. On a UTC host "10:00" becomes 12:00 or 13:00 Cairo. Check it; build the instant from the wall-clock time in Africa/Cairo (date-fns-tz fromZonedTime, dayjs.tz, Luxon with zone, Temporal).';
      const zoned = (i) => /\.tz\s*\(|fromZonedTime|zonedTimeToUtc|\bzone\s*:|setZone\s*\(|toZonedDateTime|Africa\/Cairo|BUSINESS_TZ/.test(src.slice(Math.max(0, i - 800), i + 800));
      for (const m of src.matchAll(/new\s+Date\s*\(/g)) {
        const a = callArgs(src, m.index + m[0].length - 1).slice(1, -1);
        let depth = 0, commas = 0;
        for (const ch of a) { if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) depth--; else if (ch === ',' && depth === 0) commas++; }
        if (commas >= 3 && !/Date\.UTC\s*\(/.test(a) && !zoned(m.index))   // 4+ arguments: an hour is set (new Date(y, m + 1, 0) is a date helper)
          add('server-zone-date-candidate', 'Medium', WHY_C, `${r}:${lineOf(src, m.index)}`, `new Date(${a.replace(/\s+/g, ' ').slice(0, 60)})`);
      }
      for (const m of src.matchAll(/\bdayjs\s*\(\s*(`[^`]*\$\{[^}]+\}[T ]\$\{[^}]+\}[^`]*`|[^()]*?\+\s*['"`][T ]['"`]\s*\+)/g))
        if (!zoned(m.index)) add('server-zone-date-candidate', 'Medium', WHY_C, `${r}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
      for (const m of src.matchAll(/\bdayjs\s*\([^()]*\)\s*\.\s*(hour|set)\s*\(/g))
        if (!zoned(m.index)) add('server-zone-date-candidate', 'Medium', WHY_C, `${r}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
      if (/from\s+['"]date-fns(\/[\w]+)?['"]|require\(\s*['"]date-fns/.test(src))
        for (const m of src.matchAll(/(?<![\w.$])(parseISO|parse)\s*\(/g))
          if (!zoned(m.index)) add('server-zone-date-candidate', 'Medium', WHY_C, `${r}:${lineOf(src, m.index)}`, lineAt(src, m.index).trim());
    }
  }

  // ---------------------------------------------------------------- 4. hard-coded +2 offsets
  for (const m of src.matchAll(/['"`][^'"`\n]*?(\+0?2:?00|GMT\s*\+\s*0?2\b|UTC\s*\+\s*0?2\b|Etc\/GMT-2\b)[^'"`\n]*['"`]/g)) {
    if (/^['"`]\s*\+\s*0?2\s*['"`]$/.test(m[0]) || /\d{4}-\d\d-\d\d/.test(m[0]) && isTest(r)) continue;
    add('fixed-offset', 'High', 'A fixed +2 offset (Cairo winter time) is hard-coded. Egypt has summer time again since 2023 (UTC+3 from late April to late October), so every summer time is an hour off. Use the Africa/Cairo zone with a tz library; never a fixed offset.', `${r}:${lineOf(src, m.index)}`, m[1]);
  }
  const MS2 = /\b2\s*\*\s*60\s*\*\s*60\s*\*\s*1000\b|\b2\s*\*\s*3600\s*\*\s*1000\b|\b2\s*\*\s*3_?600_?000\b|\b7_?200_?000\b|\b120\s*\*\s*60\s*\*\s*1000\b/g;
  for (const m of src.matchAll(MS2)) {
    const line = lineAt(src, m.index);
    if (/offset|\btz\b|timezone|time_zone|cairo|egypt|\blocal|\butc|gmt/i.test(line))
      add('fixed-offset', 'High', 'Two hours in milliseconds is used as a time-zone offset. It is wrong during Egypt\'s summer time (UTC+3). Format and compute in Africa/Cairo with a tz library.', `${r}:${lineOf(src, m.index)}`, line.trim());
  }
  for (const m of src.matchAll(/\bget(UTC)?Hours\s*\(\s*\)\s*\+\s*2\b|\bsetHours\s*\([^)]*\+\s*2\s*\)/g))
    add('fixed-offset', 'High', 'Hours are shifted by a fixed 2 to get Cairo time. Wrong in summer (UTC+3). Use Africa/Cairo with a tz library.', `${r}:${lineOf(src, m.index)}`, m[0]);

  // ---------------------------------------------------------------- 6. setTimeout / setInterval reminders
  if (!client) {
    for (const m of src.matchAll(/\b(setTimeout|setInterval)\s*\(/g)) {
      const a = callArgs(src, m.index + m[0].length - 1);
      const around = src.slice(Math.max(0, m.index - 200), m.index) + a;
      if (/remind|reminder|notify|sendSms|sendSMS|sendWhatsApp|sendWhatsapp|sendEmail|sendMail|sendMessage|whatsapp|twilio/i.test(around))
        add('timer-reminders', 'Medium', `Reminders are scheduled with ${m[1]} in the app process. They are lost on every restart or deploy, run twice with two instances, and never run on serverless. Store due reminders in a table (unique per booking per kind) and send them from a scheduled job or queue (notifications-engineer owns the sending).`, `${r}:${lineOf(src, m.index)}`, `${m[1]}(… reminder …)`);
    }
  }

  // ---------------------------------------------------------------- 7. public cancel/reschedule by id only
  if (entry && /(cancel|reschedule|إلغاء)/i.test(r + ' ' + (src.match(/@(Post|Patch|Get|Put|Delete)\s*\(\s*['"`][^'"`]*['"`]/g) ?? []).join(' ') + ' ' + (src.match(/\b(router|app)\s*\.\s*\w+\s*\(\s*['"`][^'"`]*['"`]/g) ?? []).join(' '))) {
    const takesId = /params\s*\)?\s*\.\s*(id|bookingId)\b|\{\s*(id|bookingId)\s*\}\s*=\s*(await\s+)?(params|req\.params|ctx\.params|context\.params)|searchParams\s*\.\s*get\s*\(\s*['"`](id|bookingId)['"`]|@Param\s*\(\s*['"`]id['"`]|req\.(query|body)\.(id|bookingId)/.test(src);
    const guarded = /token|signature|signed|hmac|verify\w*\s*\(|timingSafeEqual|\bauth\s*\(|getSession|getServerSession|getUser|currentUser|\brequire[A-Z]\w*\s*\(|session|cookies\s*\(|jwt|clerk|@UseGuards/i.test(src);
    if (takesId && !guarded) {
      const m = src.match(/export\s+(async\s+)?function\s+(POST|GET|PATCH|PUT|DELETE)|\b(router|app)\s*\.\s*\w+\s*\(|@(Post|Patch|Get|Put|Delete)\s*\(|export\s+default/);
      add('public-cancel-by-id', 'High', 'A cancel/reschedule route acts on a booking id from the URL or body with no token or sign-in check. Anyone can change the number and cancel other customers\' bookings. Require the customer\'s session (owner check) or a random/signed token from the message link, expiring at the booking start.', `${r}:${m ? lineOf(src, m.index) : 1}`, 'id only, no token/auth');
    }
  }

  // ---------------------------------------------------------------- 8. cancel deletes the row
  if (!client && /cancel/i.test(r + ' ' + src)) {
    const DEL = new RegExp(`\\b${MODEL}\\s*\\.\\s*(delete|deleteMany|deleteOne|findByIdAndDelete|findOneAndDelete|destroy)\\s*\\(|\\.from\\s*\\(\\s*['"\`]${TABLE}['"\`]\\s*\\)\\s*\\.\\s*delete\\s*\\(|\\bdelete\\s+from\\s+"?${TABLE}"?\\b`, 'gi');
    for (const m of src.matchAll(DEL))
      add('cancel-deletes', 'Low', 'Cancelling deletes the booking row. History, no-show counts, refunds and reports lose it. Set status = \'cancelled\' with a condition on the current status (so it runs once); the constraint ignores cancelled rows, so the slot is free again.', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\($/, ''));
  }
}

// ------------------------------------------------------------------ 2. no constraint at all
if (hasBookingModel && !hasExclusion) {
  const where = bookingModelSql[0]?.r ?? bookingModelPrisma[0]?.r ?? bookingModelMongo[0]?.r ?? '';
  if (uniqueSlot.length)
    add('slot-unique-only', 'Info', 'A unique index on the booking start was found. That prevents two bookings at exactly the same start (fine for fixed slots of one length), but not overlaps when services have different lengths or buffers. For variable lengths use btree_gist + EXCLUDE on a tstzrange; and make sure the index only covers active statuses, or cancelled bookings keep blocking.', uniqueSlot[0], 'unique slot index');
  else if (!findings.has('read-then-insert'))
    add('no-booking-constraint', 'Medium', 'The bookings table has no exclusion constraint and no unique index on resource + start. Nothing in the database stops two overlapping bookings. Postgres: CREATE EXTENSION btree_gist; EXCLUDE USING gist (resource_id WITH =, blocked WITH &&) WHERE (status IN (\'held\',\'confirmed\')); Prisma: add it with migrate dev --create-only.', where, 'no EXCLUDE / unique slot index');
  else
    add('no-booking-constraint', 'Medium', 'The bookings table has no exclusion constraint and no unique index on resource + start (see read-then-insert above).', where, 'no EXCLUDE / unique slot index');
}

// ------------------------------------------------------------------ 5. naive timestamps on booking columns
const TIME_COL = /^(starts?_?at|ends?_?at|start|end|start_time|end_time|starts?|ends?|slot\w*|date_?time|scheduled_?at|booked_?for|appointment_?(at|time|date)|expires_?at|from|to|startsAt|endsAt|startTime|endTime|scheduledAt|expiresAt|slotStart|slotEnd|datetime)$/i;
for (const s of sqlFiles) {
  for (const m of s.src.matchAll(new RegExp(`create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?(?:\\w+\\.)?"?${TABLE}"?\\s*\\(([\\s\\S]*?)\\);`, 'gi'))) {
    for (const col of m[1].matchAll(/^\s*"?(\w+)"?\s+(timestamp(?:\s*\(\d\))?(?:\s+without\s+time\s+zone)?)(?!\s*(?:tz|with\s+time\s+zone)|tz)/gim))
      if (TIME_COL.test(col[1]) && !/with\s+time\s+zone|tz/i.test(col[2]))
        add('naive-timestamp', 'Medium', 'A booking time column is timestamp without time zone. It stores a wall-clock time with no zone, so code on a UTC server and code in the browser read it differently, and fixed offsets creep in. Use timestamptz (convert existing Cairo wall-clock values with USING col AT TIME ZONE \'Africa/Cairo\', after a backup).', `${s.r}:${lineOf(s.src, m.index + m[0].indexOf(col[0]) + col[0].search(/\S/))}`, `${col[1]} ${col[2]}`);
  }
  for (const m of s.src.matchAll(new RegExp(`alter\\s+table\\s+(?:\\w+\\.)?"?${TABLE}"?[^;]*?(?:add\\s+column|alter\\s+column)\\s+"?(\\w+)"?\\s+(?:type\\s+)?(timestamp(?:\\s*\\(\\d\\))?(?:\\s+without\\s+time\\s+zone)?)(?!\\s*(?:tz|with\\s+time\\s+zone)|tz)`, 'gi')))
    if (TIME_COL.test(m[1]))
      add('naive-timestamp', 'Medium', 'A booking time column is changed to timestamp without time zone. Use timestamptz.', `${s.r}:${lineOf(s.src, m.index)}`, `${m[1]} ${m[2]}`);
}
for (const p of prismaFiles) {
  const pg = /provider\s*=\s*["'](postgresql|postgres|cockroachdb)["']/.test(p.src);
  for (const m of p.src.matchAll(new RegExp(`model\\s+${MODEL}\\s*\\{([^}]*)\\}`, 'g'))) {
    for (const f of m[1].matchAll(/^\s*(\w+)\s+DateTime\??([^\n]*)$/gm)) {
      if (!TIME_COL.test(f[1])) continue;
      const at = `${p.r}:${lineOf(p.src, m.index + m[0].indexOf(f[0]) + f[0].search(/\S/))}`;
      if (/@db\.Timestamp\b(?!tz)/.test(f[2]))
        add('naive-timestamp', 'Medium', 'A booking time field is DateTime @db.Timestamp (without time zone). Use @db.Timestamptz(3) and migrate existing values with USING … AT TIME ZONE \'Africa/Cairo\' if they hold Cairo wall-clock times.', at, `${f[1]} DateTime @db.Timestamp`);
      else if (pg && !/@db\.Timestamptz/.test(f[2]))
        add('prisma-datetime-default', 'Low', 'A booking time field is a plain DateTime, which Prisma maps to timestamp(3) without time zone on Postgres. Fine while every write is a real instant (Date objects), but prefer @db.Timestamptz(3) for booking times so raw SQL and other tools read them right.', at, `${f[1]} DateTime`);
    }
  }
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 };
const orm = [['@prisma/client', 'Prisma'], ['mongoose', 'Mongoose'], ['drizzle-orm', 'Drizzle'], ['@supabase/supabase-js', 'Supabase'], ['knex', 'Knex'], ['typeorm', 'TypeORM'], ['pg', 'pg']].filter(([d]) => deps[d]).map(([, n]) => n);
const tzLibs = [['date-fns-tz', 'date-fns-tz'], ['luxon', 'Luxon'], ['@js-temporal/polyfill', 'Temporal polyfill'], ['dayjs', 'dayjs (needs the timezone plugin)'], ['moment-timezone', 'moment-timezone'], ['@date-fns/tz', '@date-fns/tz']].filter(([d]) => deps[d]).map(([, n]) => n);
const bookingEntries = code.filter((c) => isEntry(c) && BOOK_WORD.test(c.r)).length;
const constraintText = hasExclusion ? 'EXCLUDE (gist)' : uniqueSlot.length ? 'unique slot index only' : hasBookingModel ? 'none found' : 'no bookings table found';

console.log('booking-check (read-only) — ' + root);
console.log(`Detected: data: ${orm.join(', ') || 'none found'} | tz library: ${tzLibs.join(', ') || 'none'} | booking entry points: ${bookingEntries} | double-booking constraint: ${constraintText}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm by hand: existing overlapping bookings in the real DB, the server\'s TZ setting, working hours / holidays / Ramadan hours the owner wants, whether reminders really arrive (provider logs), and the cancellation policy text.');
process.exitCode = 0;
