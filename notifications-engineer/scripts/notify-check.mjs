#!/usr/bin/env node
// notify-check.mjs: part of the notifications-engineer skill.
// READ-ONLY. Scans a JS/TS project for messaging mistakes AI-written code often has:
// email/SMS/WhatsApp provider keys in public env vars or hardcoded, mail sent from a free mailbox
// (gmail/yahoo/hotmail/outlook), sends called inline in request handlers with no queue and no
// try/catch, OTP codes made with Math.random or written to logs, OTP/SMS routes with no rate limit or
// country check, password-reset tokens with no expiry or that can be reused, user fields put into
// HTML email unescaped, marketing sends without unsubscribe, bounce/complaint webhooks without a
// signature check, and HTML email without a plain-text part.
// It never changes a file, never uses the network and needs no packages. It prints file:line and
// variable names only, never secret values.
//
// How to run (Node 18+):
//   node <skill>/scripts/notify-check.mjs [project-folder] [--max=15]
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each
// finding before reporting it. DNS records (SPF, DKIM, DMARC), provider dashboards (fraud
// protection, geo permissions, suppression lists) and production env values can't be seen from here.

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
    .replace(/[A-Za-z0-9_\-.]{20,}/g, (w) => (/[a-z]/i.test(w) && /\d/.test(w) ? '***' : w));
}

// Strip comments (keep strings and line numbers) so commented-out code doesn't count.
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));
}
// Blank out plain string literals ('..' and "..") so words inside messages don't count as identifiers.
const noStrings = (s) => s.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, (m) => "'" + ' '.repeat(Math.max(0, m.length - 2)) + "'");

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
// Ranges of every try { … } block, to know whether a call is wrapped.
function tryRanges(src) {
  const out = [];
  for (const m of src.matchAll(/\btry\s*\{/g)) {
    const open = m.index + m[0].length - 1;
    out.push([open, open + callArgs(src, open).length]);
  }
  return out;
}
const inTry = (ranges, idx) => ranges.some(([a, b]) => idx > a && idx < b);

// ------------------------------------------------------------------ patterns
const PROVIDER_VAR = /RESEND|SENDGRID|SEND_GRID|POSTMARK|MAILGUN|BREVO|SENDINBLUE|MAILJET|SPARKPOST|MAILERSEND|SES_|AWS_SECRET|SMTP|TWILIO|VONAGE|NEXMO|INFOBIP|MESSAGEBIRD|PLIVO|SINCH|CEQUENS|WHATSAPP|META_|WA_|VAPID_PRIVATE|ONESIGNAL|FCM_SERVER|NOVU|KNOCK/;
const SECRETISH = /KEY|TOKEN|SECRET|PASS|PRIVATE|AUTH/;
const PUBLIC_PREFIX = /^(NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|PUBLIC_|REACT_APP_|NUXT_PUBLIC_)/;
const FREE_MAIL = /@(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|aol|proton|protonmail|yandex|mail)\.(com|net|me|ru|co\.uk|fr|de|eg)\b/i;

// Provider send calls. Twilio-style messages.create is only counted in files that mention an SMS/WhatsApp provider
// (Anthropic's SDK also has messages.create).
const SEND_RE = /\b(?:emails\s*\.\s*send|emails\s*\.\s*create|batch\s*\.\s*send|sgMail\s*\.\s*send(?:Multiple)?|sendMail|sendEmail(?:WithTemplate)?|sendTransacEmail|send(?:Raw)?Email|sendSms|sendSMS|sendWhatsApp\w*|sendOtp|sendOTP|sendVerification\w*|sendPushNotification|webpush\s*\.\s*sendNotification|SendEmailCommand|SendRawEmailCommand|verifications\s*\.\s*create|messages\s*\.\s*create|sms\s*\.\s*send|messages\s*\.\s*send)\s*\(/g;
const SMS_FILE = /twilio|vonage|nexmo|infobip|messagebird|plivo|sinch|cequens|whatsapp|graph\.facebook\.com|\bsms\b|sendSms|sendSMS/i;
const isSmsSend = (call, src) => /messages\s*\.\s*create|verifications\s*\.\s*create|sms\s*\.\s*send|messages\s*\.\s*send|sendSms|sendSMS|sendWhatsApp|sendOtp|sendOTP|sendVerification/.test(call) && SMS_FILE.test(src);
function sends(src) {
  const out = [];
  SEND_RE.lastIndex = 0;
  for (const m of src.matchAll(SEND_RE)) {
    const call = m[0];
    if (/messages\s*\.\s*(create|send)|verifications/.test(call) && !SMS_FILE.test(src)) continue;
    // skip the function's own definition ("function sendEmail(") and method definitions ("async sendEmail(")
    const before = src.slice(Math.max(0, m.index - 25), m.index);
    const open = m.index + call.length - 1;
    const after = src.slice(open + callArgs(src, open).length, open + callArgs(src, open).length + 60);
    if (/function\s*\*?\s*$/.test(before)) continue;
    if (/(^|\n)\s*(public\s+|private\s+|static\s+)*(async\s+)?$/.test(before) && /^\s*(:\s*[^{;=\n]+)?\{/.test(after)) continue;
    out.push({ index: m.index, call, sms: isSmsSend(call, src) });
  }
  return out;
}

const QUEUE = /\benqueue\w*\s*\(|\bqueue\w*\s*\.\s*(add|send|enqueue)|\binngest\b|\btasks\s*\.\s*trigger|\.trigger\s*\(|\bafter\s*\(|waitUntil\s*\(|\boutbox\b|\bboss\s*\.\s*send|qstash|publishJSON|\bjobs?\s*\.\s*(add|create|insert)|sendMessage\s*\(\s*\{\s*QueueUrl|\bpgmq\b|graphile|\bbullmq\b|addJob\s*\(/i;
const RATE = /rate_?limit|ratelimit|Ratelimit|limiter|throttle|upstash|slowDown|express-rate-limit|tooManyRequests|\b429\b|cooldown|attempts?_?count|resend_after|resendAfter|checkQuota|quota/i;
const COUNTRY = /startsWith\(\s*['"`]\+?20|ALLOWED_(COUNTRIES|PREFIXES|CALLING)|allowed(Countries|Prefixes|CallingCodes)|countryCode|parsePhoneNumber|isValidPhoneNumber|libphonenumber|getCountry|\+20\b|isAllowedNumber|allowedNumber|EGYPT_MOBILE|\^\\\+20|\^\(\\\+20/;
const SIGNATURE = /verify\w*\s*\(|svix|new\s+Webhook\s*\(|constructEvent|signature|timingSafeEqual|validateRequest|createHmac|EventWebhook|x-twilio-signature|SnsMessageValidator|validateWebhook|isValidSignature/i;

const isServerEntry = (r, src) => /(^|\/)route\.[cm]?[jt]s$/.test(r) || /(^|\/)pages\/api\//.test(r) || /^\s*(['"])use server\1/m.test(src.slice(0, 300))
  || /\b(app|router)\.(post|get|all|put|patch)\s*\(/.test(src) || /@(Post|Get|Put|Patch)\s*\(/.test(src) || /(^|\/)supabase\/functions\//.test(r) || /Deno\.serve\s*\(/.test(src);

// Resolve local imports so a route that calls lib/email.ts counts as sending.
const noExt = (r) => r.replace(/\.[cm]?[jt]sx?$/, '').replace(/\/index$/, '');
const byModule = new Map(code.map((c) => [noExt(c.r), c]));
function resolve(r, s) {
  let cands = [];
  if (s.startsWith('@/') || s.startsWith('~/')) cands = [s.slice(2), 'src/' + s.slice(2)];
  else if (s.startsWith('.')) cands = [path.posix.normalize(path.posix.join(path.posix.dirname(r), s))];
  for (const c of cands) { const hit = byModule.get(noExt(c)); if (hit) return hit; }
  return null;
}
function namedImports(r, src) {
  const out = [];
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"`]([^'"`]+)['"`]/g)) {
    const mod = resolve(r, m[2]);
    if (!mod) continue;
    for (const part of m[1].split(',')) {
      const name = part.split(/\s+as\s+/).pop().trim();
      if (name) out.push({ name, mod });
    }
  }
  return out;
}

const sendModules = new Set(code.filter((c) => sends(c.src).length).map((c) => c.r));
const middleware = code.filter((c) => /(^|\/)(src\/)?(middleware|proxy)\.[cm]?[jt]s$/.test(c.r)).map((c) => c.src).join('\n');
const providersSeen = new Set();
for (const [d, n] of [['resend', 'Resend'], ['@sendgrid/mail', 'SendGrid'], ['postmark', 'Postmark'], ['mailgun.js', 'Mailgun'], ['@getbrevo/brevo', 'Brevo'], ['sib-api-v3-sdk', 'Brevo'], ['@aws-sdk/client-ses', 'Amazon SES'], ['@aws-sdk/client-sesv2', 'Amazon SES'], ['nodemailer', 'Nodemailer (SMTP)'], ['twilio', 'Twilio'], ['@vonage/server-sdk', 'Vonage'], ['@infobip-api/sdk', 'Infobip'], ['web-push', 'web-push'], ['@react-email/components', 'React Email'], ['mjml', 'MJML']]) if (deps[d]) providersSeen.add(n);

const OTP_WORD = /\b\w*(otp|verif\w*code|verificationCode|one_?time|pin_?code|sms_?code|login_?code|magic)\w*\b/i;
const USER_FIELD = /(name|firstName|lastName|fullName|displayName|username|email|message|comment|note|notes|address|review|bio|title|body|text|content|description|reason|company)$/i;
const ESCAPED = /escape\w*\(|encode\w*\(|sanitize\w*\(|purify|\besc\(|\bhtmlEscape|\bhe\.encode|xss\(/i;

for (const { r, raw, src } of code) {
  const server = isServerEntry(r, src);
  const s = sends(src);

  // ---------------------------------------------------------------- 1. keys
  for (const m of src.matchAll(/(?:process\.env|import\.meta\.env|Deno\.env\.get\(\s*['"`])\.?(\w+)/g)) {
    const v = m[1];
    if (PUBLIC_PREFIX.test(v) && PROVIDER_VAR.test(v.replace(PUBLIC_PREFIX, '')) && SECRETISH.test(v))
      add('provider-key-public-env', 'Critical', 'A messaging provider key has a public prefix (NEXT_PUBLIC_/VITE_/EXPO_PUBLIC_…): it ships to every visitor, who can send email/SMS on your account and bill. Rename it without the prefix, use it only on the server, and rotate it in the provider dashboard.', `${r}:${lineOf(src, m.index)}`, v);
  }
  for (const m of raw.matchAll(/\b(re_[A-Za-z0-9_]{20,}|SG\.[A-Za-z0-9_\-]{16,}\.[A-Za-z0-9_\-]{16,}|key-[0-9a-f]{32}|xkeysib-[0-9a-f]{32,}|AKIA[0-9A-Z]{16}|SK[0-9a-f]{32})\b/g))
    add('hardcoded-provider-key', 'Critical', 'A messaging provider key is written in the code (value not shown). Rotate it in the provider dashboard now, then read it from a server-only env var.', `${r}:${lineOf(raw, m.index)}`, m[1].slice(0, 3) + '… (hidden)');
  for (const m of raw.matchAll(/\bauthToken\s*[:=]\s*['"`]([0-9a-f]{32})['"`]|twilio\s*\(\s*['"`]AC[0-9a-f]{32}['"`]\s*,\s*['"`]([0-9a-f]{32})['"`]/g))
    add('hardcoded-provider-key', 'Critical', 'A messaging provider key is written in the code (value not shown). Rotate it in the provider dashboard now, then read it from a server-only env var.', `${r}:${lineOf(raw, m.index)}`, 'auth token (hidden)');

  // ---------------------------------------------------------------- 2. from address
  for (const m of src.matchAll(/\b(from|sender|replyFrom|fromEmail|FROM_EMAIL|EMAIL_FROM|MAIL_FROM)\s*[:=]\s*(?:\{\s*email\s*:\s*)?['"`]([^'"`\n]{3,120})['"`]/g)) {
    if (FREE_MAIL.test(m[2])) add('free-mailbox-from', 'High', 'Email is sent "from" a free mailbox (gmail/yahoo/hotmail/outlook…): you can\'t add SPF/DKIM for that domain, so receivers treat it as spoofed and it lands in spam or is rejected. Send from your own (sub)domain, verified with the provider.', `${r}:${lineOf(src, m.index)}`, m[2].replace(/^[^<]*</, '<').replace(/^[^@<]+@/, '…@'));
  }
  for (const m of src.matchAll(/service\s*:\s*['"`](gmail|hotmail|outlook|yahoo)['"`]|host\s*:\s*['"`]smtp\.(gmail|mail\.yahoo|office365|live)\.com['"`]/gi))
    add('free-mailbox-from', 'High', 'Mail goes out through a personal mailbox SMTP (Gmail/Outlook/Yahoo): low daily limits, no domain authentication, and the account can be locked. Use a transactional provider with your own domain.', `${r}:${lineOf(src, m.index)}`, m[0]);

  // ---------------------------------------------------------------- 3. OTP generation and logging
  for (const m of src.matchAll(/Math\.random\s*\(/g)) {
    const ln = lineOf(src, m.index);
    const lines = src.split('\n');
    const ctx = lines.slice(Math.max(0, ln - 3), ln + 1).join('\n');
    if (/otp|code|pin|verif|token|reset|secret/i.test(ctx))
      add('otp-math-random', 'High', 'A code or token is made with Math.random: it is not cryptographically random and can be predicted. Use crypto.randomInt (codes) or crypto.randomBytes (tokens), and store only a hash.', `${r}:${ln}`, 'Math.random');
  }
  for (const m of src.matchAll(/(console\.(log|info|debug|warn|error)|logger\.\w+|log\.\w+)\s*\(([^\n]*)/g)) {
    const a = noStrings(m[3]);
    const hit = a.match(/(?<![.\w])(otp|otpCode|code|verificationCode|verifyCode|smsCode|loginCode|pin|resetToken|resetLink|resetUrl|magicLink|token)\b/);
    if (hit && (OTP_WORD.test(src) || /reset|password|magic/i.test(src)))
      add('secret-code-logged', 'High', 'A verification code, reset token or reset link is written to the logs: anyone who can read logs (hosting dashboard, log tool, a teammate) can take over the account. Log the event and the user id, never the code or link.', `${r}:${lineOf(src, m.index)}`, `${m[1]}(… ${hit[1]} …)`);
  }

  // ---------------------------------------------------------------- 4. reset tokens
  const resety = /reset|password_?reset|passwordReset|recovery/i.test(src + r) && /token/i.test(src);
  if (resety) {
    const insert = src.search(/\.(insert|create|upsert)\s*\(|INSERT\s+INTO/i);
    if (insert >= 0 && !/expir|ttl\b|valid_?until|validUntil|expires/i.test(src))
      add('reset-token-no-expiry', 'High', 'A password-reset (or magic-link) token is stored with no expiry: a link found months later in an old inbox or a forwarded email still works. Store an expires_at (e.g. 15–60 minutes) and reject expired tokens.', `${r}:${lineOf(src, insert)}`, 'no expires_at on the reset token');
    const lookup = src.search(/\.eq\(\s*['"`]\w*token\w*['"`]|where\s*:\s*\{\s*\w*token|WHERE\s+\w*token\w*\s*=|findUnique\(\s*\{\s*where\s*:\s*\{\s*\w*token/i);
    if (lookup >= 0 && !/used_?at|usedAt|consumed|\bused\b|\.delete\s*\(|deleteMany|DELETE\s+FROM|\.remove\s*\(/i.test(src))
      add('reset-token-reusable', 'High', 'A reset token is looked up but never marked used or deleted: the same link can reset the password again (by anyone who gets the email later). Make it single-use: set used_at or delete it in the same step as the password change.', `${r}:${lineOf(src, lookup)}`, 'no used_at/delete after lookup');
    if (!/createHash|hash\w*\s*\(|bcrypt|argon|scrypt|sha256/i.test(src) && insert >= 0 && /randomBytes|randomUUID|nanoid|uuid|Math\.random/.test(src))
      add('reset-token-plain', 'Low', 'The reset token seems to be stored as plain text: a database leak gives working reset links. Store a SHA-256 hash of the token and compare hashes.', `${r}:${lineOf(src, insert)}`, 'stored unhashed');
  }

  // ---------------------------------------------------------------- 5. HTML templates
  const mailish = s.length || /html\s*:|<html|<table|<body|template|email|mail/i.test(r) || /html\s*:\s*[`\w]/.test(src);
  if (mailish && !/\.(tsx|jsx)$/.test(r) || (mailish && /html\s*:\s*`/.test(src))) {
    // variables that already hold an escaped value: const name = escapeHtml(order.customerName)
    const safeVars = new Set([...src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(?:await\s+)?(?:\w+\.)?(?:escape\w*|encode\w*|sanitize\w*|esc|htmlEscape)\s*\(/gi)].map((x) => x[1]));
    for (const t of src.matchAll(/`(?:[^`\\]|\\.)*`/g)) {
      if (!/<[a-zA-Z][^>]*>/.test(t[0])) continue;
      for (const i of t[0].matchAll(/\$\{([^}]*)\}/g)) {
        const expr = i[1].trim();
        if (ESCAPED.test(expr) || safeVars.has(expr)) continue;
        const last = expr.replace(/\?\./g, '.').replace(/\s*\?\?.*$/, '').replace(/\s*\|\|.*$/, '').split('.').pop().replace(/[^\w]/g, '');
        if (USER_FIELD.test(last) && !/^(subject|siteName|appName|brandName|companyName|fromName)$/i.test(last))
          add('unescaped-user-field-in-html', 'High', 'A user-controlled field (name, message, address…) is put into HTML email without escaping: someone who signs up as <a href="evil">Click</a> or <img src=x> gets their HTML into your official emails (phishing in your name). Escape it (escapeHtml) or use React Email/JSX, which escapes by default.', `${r}:${lineOf(src, t.index + i.index)}`, '${' + expr.slice(0, 40) + '}');
      }
    }
  }

  // ---------------------------------------------------------------- 6. sends: text part, marketing, inline
  const marketing = /newsletter|broadcast|campaign|promo|marketing|announce|digest|offers?\b/i.test(r) || /(newsletter|broadcast|campaign|promo|marketing)/i.test(noStrings(src));
  for (const x of s) {
    const open = src.indexOf('(', x.index + x.call.length - 1);
    const a = callArgs(src, open);
    const where = `${r}:${lineOf(src, x.index)}`;
    if (!x.sms && /\bhtml\s*:/.test(a) && !/\btext\s*:|\breact\s*:|TextBody|\bText\s*:\s*\{/.test(a))
      add('html-without-text', 'Medium', 'HTML email with no plain-text part: some clients and spam filters penalise HTML-only mail, and screen readers/watch apps show nothing useful. Add a text version (React Email can render one).', where, x.call.replace(/\s*\($/, ''));
    if (marketing && !x.sms && !/unsubscribe|List-Unsubscribe|unsub/i.test(src))
      add('marketing-no-unsubscribe', 'High', 'A marketing/newsletter send has no unsubscribe: Gmail and Yahoo require one-click unsubscribe (List-Unsubscribe + List-Unsubscribe-Post headers) for bulk marketing mail, and people who can\'t unsubscribe press "spam", which hurts all your mail. Add both headers and a visible unsubscribe link, and honour it quickly.', where, x.call.replace(/\s*\($/, ''));
  }

  // inline sends in request handlers: direct calls, or calls to a local helper that sends
  if (server && !QUEUE.test(src)) {
    const tries = tryRanges(src);
    const hits = s.map((x) => ({ index: x.index, label: x.call.replace(/\s*\($/, '') }));
    for (const { name, mod } of namedImports(r, src)) {
      if (!sendModules.has(mod.r) || QUEUE.test(mod.src)) continue;
      for (const m of src.matchAll(new RegExp(`\\b${name.replace(/[$]/g, '\\$')}\\s*\\(`, 'g'))) hits.push({ index: m.index, label: `${name} (sends via ${mod.r})` });
    }
    for (const h of hits) {
      if (inTry(tries, h.index)) continue;
      add('inline-send-in-request', 'Medium', 'An email/SMS is sent inside the request with no queue and no try/catch: if the provider is slow or down, the user\'s request (order, signup) fails or hangs, and a retry sends it twice. Save the main action first, then send from a background job with retries and an idempotency key (or at least catch the error and retry later).', `${r}:${lineOf(src, h.index)}`, h.label);
    }
  }

  // ---------------------------------------------------------------- 7. OTP / SMS routes: limits and country checks
  if (server) {
    const helperSms = namedImports(r, src).filter(({ mod }) => sends(mod.src).some((x) => x.sms));
    const smsHere = s.some((x) => x.sms) || helperSms.length > 0;
    const otpRoute = /otp|verify|verification|send-?code|phone|sms|magic|login-?code|2fa|mfa/i.test(r) || (OTP_WORD.test(src) && (s.length || helperSms.length));
    // checks often live in an imported helper (lib/otp.ts, lib/phone.ts), not in the route itself
    const scope = src + '\n' + namedImports(r, src).map((h) => h.mod.src).join('\n');
    if ((otpRoute && (s.length || helperSms.length)) || smsHere) {
      if (!RATE.test(scope) && !RATE.test(middleware))
        add('otp-route-no-rate-limit', 'Critical', 'A route that sends codes/SMS has no rate limit: a bot can trigger thousands of messages (SMS pumping), each one billed to you. Add per-number, per-IP and global daily caps plus a resend cooldown before calling the provider.', r);
    }
    if (smsHere && !COUNTRY.test(scope))
      add('sms-no-country-check', 'Medium', 'SMS is sent to any phone number with no country/prefix check: fraudsters use premium and international ranges you don\'t serve to run up your bill. Allow only the countries you serve (e.g. Egyptian mobiles), and enable the provider\'s geo permissions / fraud protection.', r);
  }

  // ---------------------------------------------------------------- 8. delivery webhooks
  if (server && /webhook|hook|callback|events?|bounce|inbound/i.test(r)) {
    const about = /bounce|complain|complaint|suppress|unsubscrib|delivered|deliverability|spam_?report|dropped|undeliver|MessageStatus|message_status|email\.(bounced|complained|delivered)/i;
    const payments = /stripe|paymob|fawry|kashier|paypal|paddle|lemonsqueezy|checkout|payment/i;
    if (about.test(src) && !payments.test(src + r) && !SIGNATURE.test(src))
      add('delivery-webhook-no-signature', 'High', 'A bounce/complaint/status webhook acts on the request without checking the provider\'s signature: anyone can post fake events to unsubscribe or suppress your customers (or mark them delivered). Verify the signature with the provider\'s SDK or documented method before trusting the body.', r);
  }
}

// ------------------------------------------------------------------ env files
for (const f of files.filter((f) => /(^|[\\/])\.env(\.[\w.-]+)?$/.test(f))) {
  read(f).split('\n').forEach((l, i) => {
    const m = l.match(/^\s*(?:export\s+)?(\w+)\s*=\s*(.*)$/);
    if (!m) return;
    if (PUBLIC_PREFIX.test(m[1]) && PROVIDER_VAR.test(m[1].replace(PUBLIC_PREFIX, '')) && SECRETISH.test(m[1]))
      add('provider-key-public-env', 'Critical', 'A messaging provider key has a public prefix: it is bundled into the browser or app for anyone to read. Rename it without the prefix, use it only on the server, and rotate it if it was deployed.', `${rel(f)}:${i + 1}`, m[1]);
    if (/FROM|SENDER/.test(m[1]) && FREE_MAIL.test(m[2]))
      add('free-mailbox-from', 'High', 'The sender address in env is a free mailbox (gmail/yahoo/hotmail/outlook…): it can\'t be authenticated with SPF/DKIM for your app, so mail lands in spam or is rejected. Use an address on your own (sub)domain.', `${rel(f)}:${i + 1}`, m[1]);
  });
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
console.log('notify-check (read-only) — ' + root);
console.log(`Detected: messaging libs: ${[...providersSeen].join(', ') || 'none in package.json'} | files that send: ${sendModules.size} | source files: ${code.length}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm by hand: SPF, DKIM and DMARC records on the sending domain (provider dashboard shows "verified"), staging/dev uses a sandbox or catch-all inbox, the SMS provider\'s geo permissions and fraud protection are on, bounces/complaints are suppressed in the provider, and a usage/spend alert is set.');
process.exitCode = 0;
