# Guards, the permission matrix, role rules and staff sign-in

Read this before adding or reviewing any admin page (and staff 2FA recovery, shared POS tablets with PINs, support changing a customer's login contact), route handler, server action or Express/Nest admin route, before writing roles or a permission matrix, before changing who can do what, and before touching the staff login. Framework APIs change: the patterns below were checked against current docs in December 2026, and anything marked "check current docs" must be confirmed for the project's version before you rely on it. Never invent an API.

---

## 1. Where checks must live (Next.js App Router)

Next.js has many entry points, and each one is reachable on its own:

| Entry point | Reachable how | Check needed |
|---|---|---|
| `page.tsx` (Server Component) | Direct URL, prefetch, RSC payload | Guard before loading data |
| `layout.tsx` | Doesn't re-render on client navigation; doesn't stop child segments from rendering | **Not a security boundary.** Fine for showing the user's name |
| `route.ts` (Route Handler) | Any HTTP client | Guard at the top of every exported method |
| `"use server"` actions | Any HTTP POST with the action id; the button being hidden changes nothing | Guard at the top of every action |
| `proxy.ts` (called `middleware.ts` before Next.js 16; check current docs) | Runs on matched routes | Optimistic redirect only; matchers miss routes, and a 2025 Next.js advisory showed middleware could be bypassed on unpatched versions |
| `"use client"` components | The user's browser | **Never** a security check; UI only |

The Next.js docs say to treat route handlers and server actions like public API endpoints and to keep checks close to the data (a data access layer). So:

```ts
// lib/auth/guard.ts — server only
import 'server-only'
import { cache } from 'react'
import { can, type Permission } from './permissions'

export class AuthError extends Error { constructor(public status: 401 | 403) { super(String(status)) } }

// getStaff(): read the session on the server, then load the CURRENT role from the DB
// (or a claim you know is fresh) from the one staff table (§5: staff(user_id, role, branch_id, active)).
// Return { id: user_id, role, branchId, active } or null; return null when the session's sessionVersion ≠ the
// DB's sessionVersion (role changed or staff removed).
export const getStaff = cache(async () => { /* auth() / supabase.auth.getUser() / your session */ })

export async function requirePermission(permission: Permission) {
  const staff = await getStaff()
  if (!staff || !staff.active) throw new AuthError(401)   // a disabled staff member (active = false) is not staff
  if (!can(staff.role, permission)) throw new AuthError(403)
  return staff // the actor: always from here, never from the request
}
```

- **Route handler:** `try { const staff = await requirePermission('orders.refund') } catch (e) { return e instanceof AuthError ? new Response(null, { status: e.status }) : … }`.
- **Server action:** same call on the first line; return a typed error instead of throwing to the UI.
- **Page:** call it before loading data; on 401 `redirect('/staff/login')`, on 403 `notFound()` (so non-staff don't learn the page exists) or a "no access" page for staff.
- React `cache` only dedupes within one render; route handlers and actions run the guard each time, which is what you want.
- **Express/Nest:** one middleware/guard (`requirePermission('orders.refund')`, a Nest `@Permissions()` decorator + guard) on every admin router, mounted per route, plus a test that lists admin routes without it.

## 2. Never trust the request for identity or role

- The actor (`staffId`, `role`, `branchId`) comes from the session only. Ignore `role`, `isAdmin`, `userId`, `x-user-role` from body, query or headers.
- **No mass assignment:** whitelist the fields an endpoint may change (`z.object({ name, phone }).strict()` or pick), never `data: { ...req.body }` / `findByIdAndUpdate(id, req.body)`. A role change is its own endpoint with its own permission (`staff.changeRole`) and the role rules below.
- Return only the columns the screen needs (Prisma `select`/`omit`, Supabase `select('id,name')`, Mongoose `.select('-passwordHash')`); never send password hashes, reset tokens or OTPs to the client.

## 2a. Hidden fields (purchase cost, margin): removed on the server in every output

"Sales reps don't see purchase cost" is usually done by removing the column from the list, while the cost still reaches them through the detail API, global search, margin or gross profit (price − margin = cost), the audit trail's before/after values, journal lines (cost of sales), the print/PDF view and exports. Hiding is a server rule:

- **One map of hidden fields per role and entity**, next to the permission matrix, used by every query and output: the list and detail `select`, search results, KPI and profit cards, audit before/after, prints, PDFs and exports. Also hide what the field can be **derived from** (margin, profit, cost-of-sales lines).
- Build the `select` from the role where you can (the field never leaves the database); run `redact()` on anything assembled afterwards (audit entries, snapshots stored as JSON, export rows).

```ts
// lib/auth/hidden-fields.ts: next to permissions.ts
const HIDDEN: Record<string, Record<string, string[]>> = {
  sales:   { product: ['purchaseCost', 'margin', 'grossProfit', 'supplierPrice'] },
  cashier: { product: ['purchaseCost', 'margin', 'grossProfit', 'supplierPrice'], order: ['profit'] },
};
export function redact<T extends Record<string, unknown> | null>(role: string, entity: string, obj: T): T {
  const hidden = HIDDEN[role]?.[entity] ?? [];
  if (!hidden.length || obj == null) return obj;
  const out: Record<string, unknown> = { ...obj };
  for (const f of hidden) delete out[f];
  return out as T;
}
export function redactAuditDiff<E extends { before: any; after: any }>(role: string, entity: string, e: E): E {
  return { ...e, before: redact(role, entity, e.before), after: redact(role, entity, e.after) };
}
```

  Tested with node (JS version): a sales rep's product loses `purchaseCost` and `margin`; an owner's is returned unchanged; an audit diff of a cost change shows the sales rep an empty before/after (the entry still shows who changed the product and when).
- **Test as that role against the API**, not the UI: call the detail route, search, the audit timeline and the export with a sales rep's session and search the JSON/CSV for the cost value.

## 3. The permission matrix

One file, roles from real jobs, permissions named `area.action`. Show it to the owner as a table: in Plan mode, or when the jobs are unknown, ask before building; when the user named the jobs (or in Fix mode), build with this default, mark the table "assumed, confirm or change", and adjust afterwards.

```ts
// lib/auth/permissions.ts
export const ROLES = ['owner', 'manager', 'cashier', 'kitchen', 'delivery'] as const
export type Role = typeof ROLES[number]
const MATRIX = {
  'orders.view':      ['owner', 'manager', 'cashier', 'kitchen', 'delivery'],
  'orders.create':    ['owner', 'manager', 'cashier'],
  'orders.cancel':    ['owner', 'manager'],
  'orders.refund':    ['owner', 'manager'],
  'orders.updateStatus': ['owner', 'manager', 'kitchen', 'delivery'],
  'menu.editPrices':  ['owner', 'manager'],
  'stock.adjust':     ['owner', 'manager'],
  'staff.manage':     ['owner'],
  'settings.edit':    ['owner'],
  'audit.view':       ['owner', 'manager'],
  'customers.export': ['owner'],
  'customers.changeContact': ['owner', 'manager'], // login phone/email: verified, audited flow (§6), not the edit form
  'users.timeline':   ['owner', 'manager'],
} as const satisfies Record<string, readonly Role[]>
export type Permission = keyof typeof MATRIX
export const can = (role: Role, p: Permission) => (MATRIX[p] as readonly Role[]).includes(role)
```

How to show it to the owner (one table, ✅/—, roles as columns, actions in plain words in their language). Use the same `can()` in the UI to hide buttons and menu items; the server check stays.

Scoping beyond role (Operations level): a manager of branch A sees only branch A → every query filters by `staff.branchId` from the session, not from the URL. **The same rule for people assigned to records, at any level:** a teacher reads and writes only students in classes assigned to them (`teacher_classes(teacher_id, class_id)`), a doctor sees only patients with a booking with them unless the owner grants more, a driver only orders assigned to them. The scope comes from an assignment table in the DB, joined in the same query or update as the action (`… WHERE id = $1 AND EXISTS (select 1 from students s join teacher_classes tc using (class_id) where s.id = grades.student_id and tc.teacher_id = $me)`, 0 rows → 403/404), and in RLS when the client reads directly; never from a class id or patient id in the URL. Assignments are changed by owner/manager only and audited. Published grades and medical-file reads: [audit-and-dangerous-actions.md](audit-and-dangerous-actions.md) §9–10. A multi-tenant SaaS (many companies, per-resource sharing, ABAC) → `system-designer` for the model.

## 4. Role rules (Team level and up)

Enforce in the role-change endpoint, in one transaction, and log the change in the audit log:

1. Nobody changes their own role (`target.id === actor.id` → 403).
2. Only an owner grants or removes `owner`.
3. The last owner can't be demoted, disabled or deleted (count owners inside the transaction; refuse if it would reach 0).
4. A manager can't grant a role above their own.
5. After a role change or removal, **end that person's sessions**: database sessions → delete their rows; JWT sessions → bump a `sessionVersion`/`tokenVersion` column the guard compares, because a JWT keeps the old role until it expires (Auth.js with the JWT strategy needs a new sign-in to pick up a role change; check current docs). Supabase: role claims from the custom access token hook update only when a new token is issued, so also sign the user out (admin API) and keep the guard reading the role from the DB for money actions.
6. Removing staff = disable (keep the row for the audit log), never delete.

## 5. Library notes (check current docs for your version)

- **Auth.js / NextAuth v5:** put `role` on the session through the `jwt` and `session` callbacks (JWT strategy) or the `session` callback with a database adapter; read it on the server with `auth()`. `useSession()` in the client is for UI only.
- **One staff table for every skill:** `staff(user_id uuid primary key references auth.users, role text not null, branch_id bigint references branches, active boolean not null default true)` (Prisma: `userId @id`, `branchId BigInt?`), the same shape `erp-engineer` and `security-engineer` query (`where user_id = … and active`); `branch_id` is `bigint` like erp's and booking's branches. Disabling staff sets `active = false` (§4 rule 6); every check reads `active`. Don't add a second `user_roles` table next to it.
- **Supabase:** keep that `staff` table with RLS on and no write policies for `anon`/`authenticated` (otherwise users can grant themselves roles). Add a `user_role` claim from `staff.role` (only while `active`) with a Custom Access Token Hook; RLS policies call an `authorize('orders.refund')` function that reads `auth.jwt() ->> 'user_role'`. **Never store roles in `user_metadata`** (users can edit it). The service-role key bypasses RLS: server only, and then `auth.uid()` is null, so pass the actor explicitly to audit writes. RLS design → `security-engineer`.
- **Prisma:** the role column is an enum; role checks happen in your guard, not in the schema. Prisma 7 removed `$use` middleware (client extensions replace it).
- **Mongoose:** `role: { type: String, enum: ROLES, required: true }`; never `findByIdAndUpdate(id, req.body)`; use `select: false` on `passwordHash` in the schema.

## 6. Staff sign-in

The mechanics are `security-engineer`'s; make sure the admin uses them:

- A separate staff login route (`/staff/login`), not linked from the public site, that only accepts staff accounts. Customers who sign in at the normal login never get admin access because of a URL.
- **Second factor for every staff account** (owner, manager, cashier, kitchen, delivery: `security-engineer`'s rule for staff), set up at the first sign-in, with no "skip": an authenticator app (TOTP) or an email code, whatever the auth library supports (Supabase MFA, Clerk, Better Auth plugins, Auth.js with a provider; check current docs). The guard refuses every admin page and action until the session passed 2FA (Supabase: assurance level `aal2`); a staff member without a phone uses the email code. Disabling it for one person is an owner action, audited.
- Lockout or growing delay after repeated failures, a rate limit on the staff login route, a generic error message.
- Staff sessions shorter than customers' (e.g. 8–12 hours, idle timeout), "sign out everywhere" on role change, password reset or removal.
- **Recovery when the phone is lost.** At enrolment show one-time recovery codes (e.g. 10), stored hashed like passwords; each works once and is marked used, and the person can generate a new set (which voids the old one) after signing in. An owner or manager can **reset another staff member's 2FA** (`staff.reset2fa`): an audited action with a reason that ends that person's sessions and forces a new enrolment at the next sign-in; nobody resets their own, and a manager can't reset an owner. Recommend **two owner accounts** (or the owner's recovery codes kept offline), so a lost phone on a sale day never ends with a developer turning 2FA off in the database or support doing it after a WhatsApp message; both are takeover paths.
- No shared logins ("cashier@" used by three people): every person their own account, or the audit log means nothing.
- **Shared POS or kitchen tablets.** Full 2FA at every shift change is impractical, which is how shops end up with one shared login. Instead: the owner (or a manager) signs in once on the device with 2FA and marks it **trusted** (a `trusted_devices` row with a long random device token in an `HttpOnly` cookie, listed and revocable in settings). On a trusted device each staff member switches in with a **personal PIN** (4–6 digits, stored hashed, lockout after a few wrong tries, never shown on screen), the session auto-locks after a short idle time, and every action is audited to that PIN's staff member and the device. Money actions above a limit (refund, void, discount) still need a manager PIN. The PIN works only on trusted devices, never on the staff login page.
- **A customer's login phone or email** (`customers.changeContact`) is never a field in the general customer edit form. Support uses a separate action that verifies the customer on the old contact or the email on file (`security-engineer`'s "my number changed" flow), records a reason in the audit log, notifies the old contact and ends the customer's sessions. A caller saying "my number changed" is not proof: otherwise the caller receives the OTPs and takes the account and its stored credit.
- **Seeds:** the first owner comes from env vars (`OWNER_EMAIL`, a one-time invite link) or a placeholder `owner@example.com` with a forced reset; never a real email or a password like `admin123` in code. Creating the first owner on production (a one-off script or an invite, never a hard-coded password, refused if an owner exists) is in `devops-engineer` push-to-deploy.md §6.

## 7. "View as customer" (impersonation)

Build it only when support really needs to see what a customer sees (Operations level). Done carelessly, it lets any staff member take over a customer's account, and the customer gets blamed for what staff did.

- **Who:** owner and a `support` role only (`users.impersonate` in the matrix). **Never impersonate staff or owners** of the same business; the target must be a customer account. (A B2B SaaS, where every user is some tenant's staff, uses §7b instead.)
- **Start:** the staff member types a reason (ticket number or a sentence); the server checks the permission, writes an audit row `impersonation.start` with the reason, and creates a separate impersonation session (e.g. `impersonation_sessions`: `id, staff_id, customer_id, reason, started_at, expires_at, ended_at`). Keep the staff member's own session; don't sign them in as the customer with the customer's credentials.
- **Time-limited:** e.g. 30 minutes, then it ends by itself; "Stop viewing" ends it early (`impersonation.end` in the audit log).
- **Read-only by default.** The guard sees the impersonation session and refuses every write. If support needs a write (fix an address, resend a receipt), allow only named actions from a short list.
- **Never while impersonating:** changing email, phone, password or 2FA; seeing saved cards or payment details; paying, placing orders or redeeming credit; exporting; creating API keys. Refuse them on the server, not just by hiding buttons.
- **A visible banner** on every page: "You are viewing as <customer> — read-only — ends in 24 min — Stop".
- **Audit both ids** on every action and page of personal data viewed during it: `actor_id = staff`, `on_behalf_of = customer`, `impersonation_id`. The customer's activity timeline shows these as staff actions, never as the customer's own.
- **Consent and privacy:** whether customers must be told or must agree (B2B contracts, health data) is a `privacy-legal` question; ask it once and record the answer in the Admin profile.
- Don't "become" the customer by signing in as them (an admin-generated magic link, a password reset, a token signed with the auth secret): that session has the customer's full rights and no record of who is behind it. Read the customer's data on the server with the guard's impersonation context and an explicit `customer_id` filter.

## 7b. B2B SaaS: platform support access to a tenant

In a SaaS sold to companies (HR, ERP, booking for clinics), every user is a tenant's staff, so §7's "customers only" rule would block all support, and "just add support to the tenant" gives the platform permanent hidden access to every company's data.

- **Platform staff are their own identity:** a `platform_staff` table with its own sign-in and 2FA, never a membership row inside a tenant, and never visible in the tenant's staff list.
- **Access to tenant X is granted by X's owner:** an "allow support for 72 hours" switch, or a request from support that X's owner approves. It **expires on its own** (`support_grants: tenant_id, platform_staff_id, granted_by, reason, expires_at, revoked_at`); the guard checks a live grant on every request.
- **Read-only by default.** Writes only from a short named list the owner agreed to (fix an import, re-run a failed job). **Still blocked:** revealing encrypted fields (national ID, bank details), exports, payroll and bank-file actions, changing users, roles, email or 2FA.
- **The tenant sees it:** every action appears in **the tenant's own audit log** as "Platform support (name)" with the grant id, next to the platform's log, and a banner shows in the tenant's admin while a grant is live. Whether the contract or the DPA must say this is a `privacy-legal` question.
- Platform admin screens that list tenants (billing, plan, usage) show counts and status, never the tenants' records.

## 8. Tests to hand to qa-engineer

Customer session → every admin API 403 · signed out → 401 · cashier → refund/settings 403 · body with `role: "owner"` → role unchanged · self role change → 403 · demote the last owner → refused · removed staff's old session → rejected · each admin route file calls the guard (a simple test that greps route files) · while impersonating: change email/password → refused, any write not on the list → refused, session expired after the limit → refused, audit row has both staff and customer ids · impersonating a staff account → refused · recovery code used twice → refused · 2FA reset by an owner → audit row, old sessions rejected, re-enrolment required · PIN on an untrusted device → refused, 5 wrong PINs → locked · stale edit form (old version) → 409, row unchanged · customer phone change from the general edit form → field ignored · B2B SaaS: platform staff with no live grant → 403 on tenant data; with a grant → read works, export and reveal refused, the action shows in the tenant's audit log; an expired grant → refused.
