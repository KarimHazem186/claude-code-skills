#!/usr/bin/env node
// admin-check.mjs: part of the admin-dashboard skill.
// READ-ONLY. Scans a JS/TS project (Next.js, Express/Nest, Prisma, Mongoose, Supabase) for back-office
// mistakes AI-written code often has: admin API routes / server actions / pages with no server-side
// session + role check ("dashboard"/"manage" routes only as a Low question), admin pages protected only by a client-side check, role or isAdmin taken from
// the request, request bodies spread into user updates (role escalation), admin endpoints returning
// password hashes / tokens / OTPs, hard deletes of orders / invoices / payments, admin mutations with no
// audit-log write, audit logs that can be edited or deleted, unpaginated admin lists, admin pages
// without noindex, hardcoded admin emails / passwords, and role checks by hardcoded email.
// It never changes a file, never uses the network and needs no packages. It prints file:line and
// short code hints only, never secret or personal values.
//
// How to run (Node 18+):
//   node <skill>/scripts/admin-check.mjs [project-folder] [--max=15]
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each
// finding before reporting it.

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

const SRC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const isTest = (r) => /(\.|-)(test|spec|e2e)\.[cm]?[jt]sx?$|(^|\/)(__tests__|__mocks__|tests?|e2e|cypress|playwright|fixtures?|evals?)\//.test(r);
const code = files.filter((f) => SRC_EXT.test(f) && !/\.d\.ts$|\.min\.js$/.test(f) && !isTest(rel(f)))
  .map((f) => { const raw = read(f); return { f, r: rel(f), raw, src: stripComments(raw) }; });
const sqlFiles = files.filter((f) => /\.sql$/i.test(f) && !isTest(rel(f))).map((f) => ({ r: rel(f), src: read(f).replace(/--[^\n]*/g, (m) => ' '.repeat(m.length)) }));
const prismaSrc = files.filter((f) => /\.prisma$/.test(f)).map(read).join('\n');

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
// The rest of a method chain starting at idx (stops at ; or a blank line or 600 chars).
function chainFrom(src, idx) {
  const rest = src.slice(idx, idx + 600);
  const stop = rest.search(/;|\n\s*\n/);
  return stop === -1 ? rest : rest.slice(0, stop);
}

// ------------------------------------------------------------------ classify files
const ADMIN_PATH = /(^|\/)(\(admin\)|admin|admins|staff|backoffice|back-office|back_office|management|cms)(\/|\.|-|_|$)/i;
// "dashboard" and "manage" are also customer areas in most SaaS templates (app/dashboard, account/manage-subscription):
// treated as admin only when the file shows staff intent (a role comparison, a refund, a write to products/prices/stock/
// settings/roles); otherwise a route with no session check at all is High (no auth), and one with a session check but no
// role check is Low "check: customer or staff area?" when the project has staff roles.
const MAYBE_ADMIN_PATH = /(^|\/)(dashboard|manage)(\/|\.|-|_|$)/i;
const LOGIN_PATH = /(^|\/)(login|signin|sign-in|logout|signout|auth|forgot|reset|verify|2fa|mfa)(\/|\.|$)/i;
const isClient = (src) => /^\s*(['"])use client\1/m.test(src.slice(0, 400));
const isServerActionFile = (src) => /^\s*(['"])use server\1/m.test(src.slice(0, 400));
const isRouteHandler = (r) => /(^|\/)route\.(ts|js|mjs)$/.test(r) || /(^|\/)pages\/api\//.test(r);
const isPage = (r) => /(^|\/)(app|src\/app)\/.*(^|\/)page\.(tsx|jsx|ts|js)$/.test(r) || (/(^|\/)pages\//.test(r) && !/(^|\/)pages\/api\//.test(r) && !/(^|\/)_(app|document)\./.test(r));
const isLayout = (r) => /(^|\/)layout\.(tsx|jsx|ts|js)$/.test(r);
const isExpressRoutes = (src) => /\b(router|app|r)\s*\.\s*(get|post|put|patch|delete|all)\s*\(\s*['"`]/.test(src) || /@Controller\s*\(/.test(src);
const hasInlineServerAction = (src) => /async\s+function\s+\w+\s*\([^)]*\)\s*\{\s*(['"])use server\1/.test(src);

const GUARD_CALL = /\b(requireRole|requireRoles|requireAdmin|requireStaff|requirePermission|requireOwner|requireManager|assertRole|assertPermission|assertAdmin|authorize|checkRole|checkPermission|checkPermissions|verifyAdmin|verifyStaff|withAdmin|withRole|withPermission|withStaff|ensureAdmin|ensureRole|ensureStaff|isAuthorized|hasPermission|adminOnly|staffOnly|protectAdmin|getStaffOrThrow|Roles|Permissions|UseGuards)\s*\(/;
const SESSION_GET = /\b(auth|getServerSession|getSession|getUser|currentUser|getCurrentUser|getToken|verifySession|getIronSession|validateRequest|getStaff|getAuth)\s*\(/;
const ROLE_COMPARE = /\brole\s*(===|!==|==|!=)|(===|!==|==|!=)\s*\w+(\?\.|\.)role\b|\.includes\(\s*[\w?.]*role\b|\bisAdmin\b|\bis_admin\b|\bcan\s*\(\s*[\w?.]+\s*,/;
const hasGuard = (src) => GUARD_CALL.test(src) || (SESSION_GET.test(src) && ROLE_COMPARE.test(src));
const DATA_ACCESS = /\b(prisma|db|tx|knex|sql|pool|supabase|client)\s*\.\s*\w+|\bfrom\s*\(\s*['"`]\w+['"`]\s*\)|\b[A-Z]\w*\.(find|findOne|findById|aggregate|countDocuments)\s*\(|\bfetch\s*\(/;

const adminFiles = code.filter((c) => ADMIN_PATH.test(c.r) && !LOGIN_PATH.test(c.r));
const hasRoleModel = /\b(role|isAdmin|is_admin)\b/.test(prismaSrc)
  || sqlFiles.some(({ src }) => /\b(role|is_admin)\b|create\s+table\s+(if\s+not\s+exists\s+)?[\w."]*staff\b/i.test(src))
  || code.some((c) => /\b(ROLES|requireRole|requirePermission|requireAdmin|requireStaff)\b/.test(c.src));
const maybeAdminFiles = hasRoleModel ? code.filter((c) => !ADMIN_PATH.test(c.r) && MAYBE_ADMIN_PATH.test(c.r) && !LOGIN_PATH.test(c.r)) : [];
// Express/Nest: admin routers protected where they're mounted, e.g. app.use('/admin', requireAdmin, adminRouter)
const mountGuarded = code.some((c) => /\.use\s*\(\s*['"`]\/(api\/)?(admin|staff|dashboard|backoffice)[^'"`]*['"`]\s*,\s*(?!require\s*\()[\w.]*(require|auth|guard|protect|ensure|verify|check|authorize|isAdmin|isStaff)\w*(\s*\([^)]*\))?\s*,/i.test(c.src));
// layouts with a server-side guard, by directory (pages under them get partial credit)
const guardedLayoutDirs = code.filter((c) => isLayout(c.r) && !isClient(c.src) && hasGuard(c.src)).map((c) => path.posix.dirname(c.r));
const underGuardedLayout = (r) => guardedLayoutDirs.some((d) => r.startsWith(d + '/'));
const guardNames = new Set();
for (const c of code) { const m = c.src.match(GUARD_CALL); if (m) guardNames.add(m[1]); }

const SECRET_FIELD = '(password|passwordHash|password_hash|hashedPassword|hashed_password|salt|resetToken|reset_token|resetPasswordToken|otp|otpCode|otp_code|twoFactorSecret|two_factor_secret|totpSecret|totp_secret|mfaSecret|apiKey|api_key|refreshToken|refresh_token)';
const SECRET_FIELD_RE = new RegExp(`\\b${SECRET_FIELD}\\b`);
const userModelHasSecret = (() => {
  const m = prismaSrc.match(/model\s+(User|Users|Staff|Customer|Account|Admin)\s*\{([^}]*)\}/g) ?? [];
  if (m.some((b) => new RegExp(`^\\s*${SECRET_FIELD}\\s`, 'm').test(b))) return true;
  return sqlFiles.some(({ src }) => (src.match(/create\s+table\s+(?:if\s+not\s+exists\s+)?[\w."]*(users|staff|customers|accounts|admins)"?\s*\([\s\S]*?\);/gi) ?? []).some((t) => new RegExp(`\\b${SECRET_FIELD}\\b`, 'i').test(t)));
})();
const mongooseSecretUnhidden = code.some((c) => /new\s+(mongoose\.)?Schema\s*\(/.test(c.src) && new RegExp(`\\b${SECRET_FIELD}\\s*:\\s*(\\{(?![^}]*select\\s*:\\s*false)[^}]*\\}|String)`).test(c.src));

const USER_MODEL = '(user|users|staff|staffMember|profile|profiles|member|members|account|accounts|admin|admins|employee|employees)';
const AUDIT_WRITE = /\b(audit\w*|activityLog|activity_log|logAction|logAdminAction|logChange|recordChange|recordAudit|withAudit|changeLog|change_log|adminLog|admin_log)\b/i;
const MUTATION = /\b(prisma|db|tx|trx)\s*\.\s*(product|products|order|orders|user|users|staff|setting|settings|stock|inventory|price|prices|menuItem|menuItems|menu_item|item|items|coupon|coupons|category|categories|role|roles)\s*\.\s*(update|updateMany|upsert|delete|deleteMany)\s*\(|\b(Product|Order|User|Staff|Setting|Settings|Stock|Inventory|MenuItem|Item|Coupon|Category)\s*\.\s*(findByIdAndUpdate|findOneAndUpdate|updateOne|updateMany|findByIdAndDelete|findOneAndDelete|deleteOne|deleteMany)\s*\(|\.from\s*\(\s*['"`](products|orders|users|profiles|staff|settings|stock|inventory|menu_items|items|coupons|categories|user_roles)['"`]\s*\)[^;]{0,200}?\.(update|delete|upsert)\s*\(/;

// dashboard/manage files that show staff intent are admin files (an admin panel built at app/dashboard is common)
const STAFF_REFUND = /['"`]refunded['"`]|\brefunds\s*\.\s*create\s*\(|\b(issue|create|process|do|make)?refund\w*\s*\(/i;
const staffMutation = (src) => [...src.matchAll(new RegExp(MUTATION.source, 'g'))].some((m) => !/\b(orders?|users?|profiles)\b/i.test(m[0]));
for (const c of code) {
  if (adminFiles.includes(c) || ADMIN_PATH.test(c.r) || !MAYBE_ADMIN_PATH.test(c.r) || LOGIN_PATH.test(c.r)) continue;
  if (ROLE_COMPARE.test(c.src) || STAFF_REFUND.test(c.src) || staffMutation(c.src)) adminFiles.push(c);
}
const sessionLayoutDirs = code.filter((c) => isLayout(c.r) && !isClient(c.src) && (SESSION_GET.test(c.src) || hasGuard(c.src))).map((c) => path.posix.dirname(c.r));
const underSessionLayout = (r) => sessionLayoutDirs.some((d) => r.startsWith(d + '/'));
const middlewareCoversDashboard = code.some((c) => /(^|\/)(src\/)?(proxy|middleware)\.[jt]s$/.test(c.r) && /\/(dashboard|manage)\b/.test(c.src));

// ------------------------------------------------------------------ per-file checks
for (const c of code) {
  const { r, src } = c;
  const client = isClient(src);
  const admin = adminFiles.includes(c);
  const entry = isRouteHandler(r) || isServerActionFile(src) || hasInlineServerAction(src) || isExpressRoutes(src) || isPage(r);
  const guarded = hasGuard(src);

  // ---------------------------------------------------------------- 1. admin entry with no server guard
  if (admin && entry && !client) {
    const route = isRouteHandler(r) || isServerActionFile(src) || hasInlineServerAction(src) || isExpressRoutes(src);
    const coveredByMount = isExpressRoutes(src) && mountGuarded;
    if (route && !guarded && !coveredByMount) {
      const m = src.match(/export\s+(async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)|export\s+(async\s+)?function\s+\w+|\b(router|app)\s*\.\s*(get|post|put|patch|delete)\s*\(|export\s+default/);
      add('admin-route-no-server-check', 'High', 'An admin API route / server action has no server-side session + role check. Hidden links and client checks don\'t stop anyone from calling it directly. Call one guard helper (e.g. requirePermission(\'orders.refund\')) at the top: 401 when signed out, 403 when the role isn\'t allowed; take the actor from the session, never from the request.', `${r}:${m ? lineOf(src, m.index) : 1}`, 'no requireRole/requirePermission or session + role check');
    } else if (isPage(r) && !route && !guarded && !underGuardedLayout(r) && DATA_ACCESS.test(src)) {
      const m = src.match(DATA_ACCESS);
      add('admin-route-no-server-check', 'High', 'An admin page loads data on the server with no session + role check in the page (or a guarded layout above it). Call the guard before loading data; redirect non-staff to the staff login or return notFound().', `${r}:${lineOf(src, m.index)}`, 'admin page loads data with no role check');
    }
  }

  // ---------------------------------------------------------------- 1b. dashboard/manage route: no auth at all (High), or no role check (customer or staff area?)
  const maybeEntry = !admin && !client && !ADMIN_PATH.test(r) && MAYBE_ADMIN_PATH.test(r) && !LOGIN_PATH.test(r) && !guarded
    && (isRouteHandler(r) || isServerActionFile(src) || hasInlineServerAction(src) || isExpressRoutes(src) || (isPage(r) && !underGuardedLayout(r) && DATA_ACCESS.test(src)));
  if (maybeEntry && !SESSION_GET.test(src) && !(isPage(r) && underSessionLayout(r)) && !(isExpressRoutes(src) && mountGuarded) && !middlewareCoversDashboard) {
    const m = src.match(/export\s+(async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)|export\s+(async\s+)?function\s+\w+|\b(router|app)\s*\.\s*(get|post|put|patch|delete)\s*\(|export\s+default/);
    add('dashboard-route-no-auth', 'High', 'A "dashboard" or "manage" route has no session check at all: anyone can call it, whether it is the customer\'s area or the staff\'s. Check the session at the top (401 when signed out); if staff use it, call the guard (requirePermission) too; a customer area then needs owner-only queries.', `${r}:${m ? lineOf(src, m.index) : 1}`, 'no session check');
  } else if (maybeEntry && maybeAdminFiles.includes(c)) {
    add('dashboard-area-check', 'Low', 'A "dashboard" or "manage" route has no role check. Fine if it is the customer\'s own area (a session check and owner-only queries are enough there). If staff use it, it is an admin route: call the guard (requirePermission) at the top.', `${r}:1`, 'check: customer or staff area?');
  }

  // ---------------------------------------------------------------- 2. client-only admin guard
  if (admin && client && (isPage(r) || isLayout(r) || /guard|protect|admin/i.test(path.posix.basename(r)))) {
    const sessionHook = /\b(useSession|useUser|useAuth|useCurrentUser|useStaff|useSupabaseUser|getSession)\s*\(/.test(src);
    const roleCheck = ROLE_COMPARE.test(src);
    const redirect = /router\s*\.\s*(push|replace)\s*\(|\bredirect\s*\(|window\.location|<Navigate\b|return\s+null/.test(src);
    if (sessionHook && roleCheck && redirect) {
      const dir = path.posix.dirname(r);
      const serverGuard = code.some((o) => o !== c && !isClient(o.src) && (isLayout(o.r) || isPage(o.r)) && (dir === path.posix.dirname(o.r) || dir.startsWith(path.posix.dirname(o.r) + '/')) && hasGuard(o.src));
      if (!serverGuard) {
        const m = src.match(ROLE_COMPARE);
        add('client-only-admin-guard', 'High', 'This admin page/layout checks the role only in the browser ("use client" + session hook + redirect). The page bundle, the data it fetches and the APIs behind it are still reachable. Check the role on the server (page data loading + every admin API/action); keep the client check only for hiding UI.', `${r}:${lineOf(src, m.index)}`, 'role checked in a client component only');
      }
    }
  }

  // ---------------------------------------------------------------- 3. role / isAdmin from the request
  for (const m of src.matchAll(/\b(req|request)\s*\.\s*headers\s*(\[\s*['"`]x-[\w-]*(role|admin|user-id|userid)[\w-]*['"`]\s*\]|\.get\s*\(\s*['"`]x-[\w-]*(role|admin|user-id|userid)[\w-]*['"`])|\bheaders\s*\(\s*\)\s*\.get\s*\(\s*['"`]x-[\w-]*(role|admin)[\w-]*['"`]/gi))
    add('role-from-request', 'Critical', 'The role, admin flag or user id is read from a request header. Anyone can send any header. Take identity and role from the verified session only.', `${r}:${lineOf(src, m.index)}`, 'role/user id from a request header');
  if (!guarded) {
    for (const m of src.matchAll(/\b(req\s*\.\s*body|req\s*\.\s*query|body|query|input|payload|params)\s*\??\.\s*(role|isAdmin|is_admin|admin)\b\s*(===|!==|==|!=)|if\s*\(\s*!?\s*(req\s*\.\s*body|req\s*\.\s*query|body|query|payload)\s*\??\.\s*(isAdmin|is_admin|admin)\s*\)|searchParams\s*\.\s*get\s*\(\s*['"`](role|admin|isAdmin)['"`]\s*\)/g))
      add('role-from-request', 'Critical', 'An authorization decision uses a role / isAdmin value that comes from the request (body, query or URL). The caller controls it. Read the role from the session/database on the server.', `${r}:${lineOf(src, m.index)}`, m[0]);
  }

  // ---------------------------------------------------------------- 4. mass assignment into user updates
  const bodyVars = new Set(['req.body', 'request.body']);
  for (const m of src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(?:await\s+)?(?:(?:req|request)\s*\.\s*json\s*\(\s*\)|(?:req|request)\s*\.\s*body\b)/g)) bodyVars.add(m[1]);
  for (const m of src.matchAll(/(?:const|let|var)\s+\{\s*[^}]*\.\.\.(\w+)\s*\}\s*=\s*(?:await\s+)?(?:(?:req|request)\s*\.\s*json\s*\(\s*\)|(?:req|request)\s*\.\s*body\b)/g)) bodyVars.add(m[1]);
  const bv = [...bodyVars].map((v) => v.replace('.', '\\s*\\.\\s*')).join('|');
  const PASS = new RegExp(`(\\bdata\\s*:\\s*(${bv})\\s*[,}]|\\.\\.\\.\\s*(${bv})\\b|^\\(\\s*(${bv})\\s*[,)])`);
  const userCalls = [
    new RegExp(`\\b(prisma|db|tx|trx)\\s*\\.\\s*${USER_MODEL}\\s*\\.\\s*(update|updateMany|upsert|create)\\s*\\(`, 'g'),
    /\b(User|Users|Staff|Profile|Member|Account|Admin|Employee)\s*\.\s*(findByIdAndUpdate|findOneAndUpdate|updateOne|updateMany|create)\s*\(/g,
    /\.from\s*\(\s*['"`](users|profiles|staff|members|accounts|admins|employees|user_roles)['"`]\s*\)[^;]{0,120}?\.(update|upsert|insert)\s*\(/g,
  ];
  for (const re of userCalls) {
    for (const m of src.matchAll(re)) {
      let a = callArgs(src, m.index + m[0].length - 1);
      // Mongoose findByIdAndUpdate(id, body): look at the 2nd argument
      if (/findByIdAndUpdate|findOneAndUpdate|updateOne|updateMany/.test(m[0]) && /^[A-Z]/.test(m[0].trim())) {
        const second = a.slice(1).replace(/^[^,]*,/, '(');
        if (new RegExp(`^\\(\\s*(${bv})\\s*[,)]|^\\(\\s*\\{\\s*\\.\\.\\.\\s*(${bv})\\b|\\$set\\s*:\\s*(${bv})\\b`).test(second)) a = '(' + 'req.body)';
      }
      if (PASS.test(a) || a === '(req.body)')
        add('mass-assignment-role', 'Critical', 'The request body is passed or spread into a user/staff update or create. A caller can add "role": "owner" (or isAdmin, branchId, passwordHash) and escalate. Whitelist the fields this endpoint may change (zod .strict() / pick); change roles only through a dedicated owner-only endpoint with the role rules.', `${r}:${lineOf(src, m.index)}`, `${m[0].replace(/\s+/g, '')}… body passed through`);
    }
  }
  for (const m of src.matchAll(new RegExp(`Object\\.assign\\s*\\(\\s*\\w*(user|staff|profile|member|account)\\w*\\s*,\\s*(${bv})\\s*\\)`, 'gi')))
    add('mass-assignment-role', 'Critical', 'The request body is copied onto a user/staff object (Object.assign). A caller can set role or isAdmin. Copy only whitelisted fields.', `${r}:${lineOf(src, m.index)}`, 'Object.assign(user, body)');

  // ---------------------------------------------------------------- 5. secret fields returned by admin endpoints
  if (admin && !client) {
    for (const m of src.matchAll(new RegExp(`\\bselect\\s*:\\s*\\{[^}]*\\b${SECRET_FIELD}\\s*:\\s*true`, 'g')))
      add('secret-fields-exposed', 'High', 'An admin query selects password hashes, salts, reset tokens, OTPs or 2FA secrets. Nobody in the admin needs them, and exports leak them. Select only the columns the screen shows.', `${r}:${lineOf(src, m.index)}`, 'select includes a secret field');
    if (userModelHasSecret) {
      for (const m of src.matchAll(new RegExp(`\\b(prisma|db|tx)\\s*\\.\\s*${USER_MODEL}\\s*\\.\\s*(findMany|findFirst|findUnique|findUniqueOrThrow|findFirstOrThrow)\\s*\\(`, 'g'))) {
        const a = callArgs(src, m.index + m[0].length - 1);
        if (!/\b(select|omit)\s*:/.test(a))
          add('secret-fields-exposed', 'High', 'An admin endpoint reads users with no select/omit while the user model has a password/token field: the whole row (including the password hash) goes to the response or export. Use select (or omit: { passwordHash: true }).', `${r}:${lineOf(src, m.index)}`, `${m[0].replace(/\s+/g, '')}) without select/omit`);
      }
      for (const m of src.matchAll(/\.from\s*\(\s*['"`](users|staff|customers|accounts|admins)['"`]\s*\)\s*\.\s*select\s*\(\s*(['"`]\*['"`])?\s*\)/g))
        add('secret-fields-exposed', 'High', 'An admin endpoint selects every column of a table that has a password/token column. List the columns instead of *.', `${r}:${lineOf(src, m.index)}`, `select * from ${m[1]}`);
    }
    if (mongooseSecretUnhidden) {
      for (const m of src.matchAll(/\b(User|Users|Staff|Customer|Account|Admin)\s*\.\s*(find|findOne|findById)\s*\(/g)) {
        const chain = chainFrom(src, m.index);
        if (!/\.select\s*\(/.test(chain))
          add('secret-fields-exposed', 'High', 'An admin endpoint reads users with Mongoose and no .select() while the schema doesn\'t hide the password field (select: false). Add select: false on secret fields and .select() the shown fields.', `${r}:${lineOf(src, m.index)}`, `${m[1]}.${m[2]}() without .select()`);
      }
    }
    for (const m of src.matchAll(/select\s+\*\s+from\s+"?(users|staff|customers|accounts|admins)\b/gi))
      if (userModelHasSecret) add('secret-fields-exposed', 'High', 'A raw "select *" on a table with password/token columns in an admin endpoint. List the columns.', `${r}:${lineOf(src, m.index)}`, `select * from ${m[1]}`);
    for (const m of src.matchAll(new RegExp(`['"\`][^'"\`\\n]{0,80}\\b${SECRET_FIELD}\\b[^'"\`\\n]{0,80}['"\`]`, 'g'))) {
      if (/csv|header|columns|fields/i.test(src.slice(Math.max(0, m.index - 120), m.index)) && /,/.test(m[0]))
        add('secret-fields-exposed', 'High', 'An export header/column list includes a password, token or OTP field.', `${r}:${lineOf(src, m.index)}`, 'export columns include a secret field');
    }
  }

  // ---------------------------------------------------------------- 6. hard deletes of orders / invoices / payments
  for (const m of src.matchAll(/\b(prisma|db|tx|trx)\s*\.\s*(order|orders|invoice|invoices|payment|payments|orderItem|orderItems|transaction|transactions)\s*\.\s*(delete|deleteMany)\s*\(|\b(Order|Invoice|Payment|Transaction)\s*\.\s*(deleteOne|deleteMany|findByIdAndDelete|findOneAndDelete|findByIdAndRemove|remove)\s*\(|\.from\s*\(\s*['"`](orders|invoices|payments|order_items|transactions)['"`]\s*\)[^;]{0,200}?\.delete\s*\(|\bdelete\s+from\s+"?(orders|invoices|payments|order_items)\b/gi))
    add('hard-delete-orders', 'Medium', 'Orders / invoices / payments are hard-deleted. They are accounting and tax records: cancel, void or archive instead (status + cancelledAt/archivedAt), keep an audit row with the reason, and anonymize customer details when privacy rules require it.', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\s+/g, '').slice(0, 60));

  // ---------------------------------------------------------------- 7. admin mutation with no audit write
  if (admin && entry && !client) {
    const m = src.match(MUTATION);
    if (m && !AUDIT_WRITE.test(src))
      add('mutation-without-audit', 'Medium', 'An admin endpoint changes orders / products / prices / stock / users / settings with no audit-log write in the same file. Nobody will be able to tell who changed what. Write an audit row (actor, action, target, before/after of changed fields, reason) in the same transaction.', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\s+/g, '').slice(0, 60));
  }

  // ---------------------------------------------------------------- 8. audit log can be edited / deleted; audit outside a transaction
  for (const m of src.matchAll(/\b(prisma|db|tx|trx)\s*\.\s*(auditLog|auditLogs|audit|audits|activityLog|activityLogs|adminLog)\s*\.\s*(update|updateMany|upsert|delete|deleteMany)\s*\(|\b(AuditLog|Audit|ActivityLog|AdminLog)\s*\.\s*(findByIdAndUpdate|findOneAndUpdate|updateOne|updateMany|deleteOne|deleteMany|findByIdAndDelete|findOneAndDelete)\s*\(|\.from\s*\(\s*['"`](audit_logs|audit_log|audits|activity_logs|admin_logs)['"`]\s*\)[^;]{0,200}?\.(update|delete|upsert)\s*\(/g))
    add('audit-log-mutable', 'Medium', 'The app can update or delete audit-log rows. An audit log that can be edited proves nothing. Remove these paths, and protect the table in the DB (revoke update/delete, or a trigger that rejects them). Retention cleanup runs as a separate job/role.', `${r}:${lineOf(src, m.index)}`, m[0].replace(/\s+/g, '').slice(0, 60));
  if (/audit/i.test(r) && isRouteHandler(r)) {
    const m = src.match(/export\s+(async\s+)?function\s+(DELETE|PATCH|PUT)\b/);
    if (m) add('audit-log-mutable', 'Medium', 'An audit-log API route exports a DELETE/PATCH/PUT handler. Audit logs should be append-only from the app.', `${r}:${lineOf(src, m.index)}`, `${m[2]} handler on an audit route`);
  }
  if (admin && entry && MUTATION.test(src)) {
    const aw = src.match(/\b(prisma|db)\s*\.\s*(auditLog|auditLogs|audit|activityLog)\s*\.\s*create\s*\(|\b(AuditLog|ActivityLog)\s*\.\s*create\s*\(|\.from\s*\(\s*['"`](audit_logs|activity_logs)['"`]\s*\)\s*\.\s*insert\s*\(/);
    if (aw && !/\$transaction|withTransaction|startSession|\.transaction\s*\(|\brpc\s*\(/.test(src))
      add('audit-outside-transaction', 'Low', 'The audit row is written separately from the change (no transaction). If one fails, the log and the data disagree. Write both in one transaction (Prisma $transaction, Mongoose session.withTransaction, a Postgres function via rpc()).', `${r}:${lineOf(src, aw.index)}`, 'audit write outside a transaction');
  }

  // ---------------------------------------------------------------- 9. unpaginated admin lists
  if (admin && !client && (entry || /(^|\/)(lib|server|services?|data|queries)\//.test(r))) {
    for (const m of src.matchAll(/\b(prisma|db|tx)\s*\.\s*(\w+)\s*\.\s*findMany\s*\(/g)) {
      const a = callArgs(src, m.index + m[0].length - 1);
      if (!/\b(take|cursor)\s*:/.test(a) && !/\bwhere\s*:\s*\{\s*\w+\s*:\s*\{\s*in\s*:/.test(a))
        add('unpaginated-admin-list', 'Medium', 'An admin list reads rows with no limit (findMany without take). With real data this loads thousands of rows into memory and the browser. Paginate on the server (take/skip or cursor + count), cap the page size, and stream exports with a row limit.', `${r}:${lineOf(src, m.index)}`, `${m[2]}.findMany() without take`);
    }
    for (const m of src.matchAll(/\b([A-Z]\w*)\s*\.\s*find\s*\(/g)) {
      if (/^(Array|Object|Promise|JSON|Math|Date|Number|String|Reflect)$/.test(m[1]) || /^[A-Z0-9_]+$/.test(m[1])) continue; // ROLES.find(...) is an array
      const chain = chainFrom(src, m.index);
      if (!/\.(limit|cursor)\s*\(/.test(chain))
        add('unpaginated-admin-list', 'Medium', 'An admin list reads documents with no limit (Model.find() without .limit()). Paginate on the server (.sort().skip().limit() or a cursor + countDocuments).', `${r}:${lineOf(src, m.index)}`, `${m[1]}.find() without .limit()`);
    }
    for (const m of src.matchAll(/\.from\s*\(\s*['"`](\w+)['"`]\s*\)\s*\.\s*select\s*\(/g)) {
      const chain = chainFrom(src, m.index);
      if (!/\.(range|limit|single|maybeSingle)\s*\(|head\s*:\s*true|\.eq\s*\(\s*['"`]id['"`]/.test(chain))
        add('unpaginated-admin-list', 'Medium', 'An admin list selects rows from Supabase with no range/limit. Use .range(from, to) with { count: \'exact\' } (or estimated) and a stable order.', `${r}:${lineOf(src, m.index)}`, `from('${m[1]}').select() without range`);
    }
  }

  // ---------------------------------------------------------------- 10. hardcoded admin credentials
  const seedLike = /(^|\/)(seed|seeds|prisma\/seed|scripts?\/.*(seed|admin|create|init))/i.test(r) || /seed/i.test(path.posix.basename(r));
  for (const m of src.matchAll(/['"`][\w.+-]*(admin|owner|staff|manager|superuser|root)[\w.+-]*@[\w-]+(\.[\w-]+)+['"`]/gi)) {
    if (/@example\.(com|org|net)['"`]$|@test\.(com|local)['"`]$|@localhost['"`]$/i.test(m[0])) continue;
    if (/process\.env/.test(src.slice(Math.max(0, m.index - 40), m.index))) continue;
    add('hardcoded-admin-credentials', 'High', 'A real-looking admin/owner email is hardcoded in code or a seed. Use env vars or a placeholder (owner@example.com) and let the owner set real accounts.', `${r}:${lineOf(src, m.index)}`);
  }
  // i18n dictionaries ({ password: 'Password' }) are labels, not credentials
  const i18nFile = /(^|\/)(messages|locales?|i18n|lang|translations?|dictionar(y|ies))(\/|\.)/i.test(r);
  for (const m of src.matchAll(/\b(password|pass|pwd|adminPassword|defaultPassword)\s*[:=]\s*['"`](admin|admin123|admin@123|password|password1|password123|123456|12345678|123456789|qwerty|changeme|secret|letmein|owner123|test123)['"`]/gi))
    if (!i18nFile && m[1].toLowerCase() !== m[2].toLowerCase() && !/^[A-Z]/.test(m[2])) add('hardcoded-admin-credentials', 'High', 'A weak default password is hardcoded. Never put staff passwords in code or seeds: create the first owner from env vars or an invite link with a forced reset.', `${r}:${lineOf(src, m.index)}`);
  if (seedLike) {
    for (const m of src.matchAll(/\b(hash|hashSync|bcrypt\.hash|bcrypt\.hashSync|argon2\.hash)\s*\(\s*['"`][^'"`\n]{1,64}['"`]/g))
      add('hardcoded-admin-credentials', 'High', 'A seed hashes a literal password: the plain password lives in the repo. Read it from an env var (or send an invite) and force a change on first sign-in.', `${r}:${lineOf(src, m.index)}`);
  }

  // ---------------------------------------------------------------- 11. role by hardcoded email
  for (const m of src.matchAll(/\.email\s*(===|==|!==|!=)\s*['"`][^'"`\n]+@[^'"`\n]+['"`]|['"`][^'"`\n]+@[^'"`\n]+['"`]\s*(===|==|!==|!=)\s*[\w?.]+\.email\b|\[\s*['"`][^'"`\n]+@[^'"`\n]+['"`][^\]]*\]\s*\.\s*includes\s*\(\s*[\w?.]*email/gi))
    add('role-by-email', 'Medium', 'Admin access is decided by comparing the email to a hardcoded address. Emails change and can sometimes be registered by others before verification; store roles in the database and check permissions, not addresses.', `${r}:${lineOf(src, m.index)}`, 'email compared to a literal address');
}

// ------------------------------------------------------------------ admin pages without noindex
const adminPages = adminFiles.filter((c) => isPage(c.r) || isLayout(c.r));
if (adminPages.length) {
  const noindexed = adminFiles.some((c) => /index\s*:\s*false|noindex/i.test(c.src))
    || code.some((c) => /X-Robots-Tag/i.test(c.src) && /noindex/i.test(c.src))
    || files.some((f) => /next\.config\.[cm]?[jt]s$/.test(f) && /X-Robots-Tag[\s\S]{0,200}noindex/i.test(read(f)));
  if (!noindexed) {
    const dir = path.posix.dirname(adminPages.sort((a, b) => a.r.length - b.r.length)[0].r);
    add('admin-indexable', 'Low', 'Admin pages have no noindex (robots metadata or X-Robots-Tag). Add robots: { index: false, follow: false } to the admin layout, keep admin URLs out of the sitemap and send Cache-Control: private, no-store on admin data.', dir, 'no noindex on admin pages');
  }
}
for (const f of files.filter((f) => /(^|[\\/])(public[\\/])?sitemap[\w.-]*\.(xml|ts|js)$/.test(f) || /(^|[\\/])app[\\/]sitemap\.(ts|js)$/.test(f))) {
  const s = read(f);
  const m = s.match(/\/(admin|dashboard|staff|backoffice)\b/);
  if (m) add('admin-indexable', 'Low', 'The sitemap lists an admin URL. Remove admin routes from the sitemap.', `${rel(f)}:${lineOf(s, m.index)}`, 'admin URL in sitemap');
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
const authLib = [['next-auth', 'Auth.js/NextAuth'], ['@auth/core', 'Auth.js'], ['@supabase/supabase-js', 'Supabase'], ['@supabase/ssr', 'Supabase SSR'], ['@clerk/nextjs', 'Clerk'], ['better-auth', 'Better Auth'], ['lucia', 'Lucia'], ['iron-session', 'iron-session'], ['jsonwebtoken', 'jsonwebtoken'], ['jose', 'jose'], ['passport', 'Passport'], ['@nestjs/passport', 'Nest Passport']].filter(([d]) => deps[d]).map(([, n]) => n);
const orm = [['@prisma/client', 'Prisma'], ['mongoose', 'Mongoose'], ['drizzle-orm', 'Drizzle'], ['@supabase/supabase-js', 'Supabase client'], ['knex', 'Knex'], ['typeorm', 'TypeORM'], ['pg', 'pg']].filter(([d]) => deps[d]).map(([, n]) => n);
const auditModel = /model\s+(AuditLog|Audit|ActivityLog)\b/.test(prismaSrc) || sqlFiles.some((s) => /create\s+table\s+(if\s+not\s+exists\s+)?[\w."]*(audit_logs?|activity_logs?)/i.test(s.src)) || code.some((c) => /model\s*\(\s*['"`](AuditLog|Audit|ActivityLog)['"`]/.test(c.src));
const adminEntries = adminFiles.filter((c) => !isClient(c.src) && (isRouteHandler(c.r) || isServerActionFile(c.src) || isExpressRoutes(c.src) || isPage(c.r))).length;

console.log('admin-check (read-only) — ' + root);
console.log(`Detected: auth: ${authLib.join(', ') || 'none found'} | data: ${orm.join(', ') || 'none found'} | admin files: ${adminFiles.length} (server entry points: ${adminEntries}) | guard helpers seen: ${[...guardNames].slice(0, 6).join(', ') || 'none'} | audit log model: ${auditModel ? 'yes' : 'no'} | proxy/middleware: ${files.some((f) => /(^|[\\/])(src[\\/])?(proxy|middleware)\.[jt]s$/.test(f)) ? 'yes' : 'no'}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
if (adminFiles.length && !auditModel) console.log('\n[info] No audit-log model/table was found. Money, stock, price, role and settings changes should write one (same transaction).');
console.log('\nNot checkable from the repo — confirm by hand: who really has which role in production, whether 2FA is enforced for every staff account, staff session length and sign-out on role change, DB-level grants/RLS on the audit table, CDN/caching rules for admin routes, and what the dashboards count as revenue.');
process.exitCode = 0;
