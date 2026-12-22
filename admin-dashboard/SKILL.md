---
name: admin-dashboard
description: Builds and hardens the back office of an AI-built app (store, restaurant, booking, SaaS), sized to the team. ALWAYS use it, even for a quick question, when a cashier can do more than their job, an admin page opens for a customer, nobody knows who cancelled an order or changed a price, the admin table freezes, revenue doesn't match, or the user wants an admin panel, roles or an audit log. Covers staff sign-in with 2FA, a permission matrix, server-side checks on every admin page, API and action, an append-only audit log, user activity timelines, safe deletes and bulk edits, fast server-side tables, exports, KPIs in the business time zone, noindex and Arabic RTL on a phone. Also use for admin reviews. Not needed for general login security (security-engineer), customer-facing pages (ux-designer), analytics funnels (analytics-engineer) or refund flow logic (payments-engineer). Triggers include "admin panel", "staff roles", "audit log", "back office", "لوحة التحكم", "الأدمن", "صلاحيات الموظفين", "مين غيّر السعر".
---

# Admin Dashboard: a back office where every person can do exactly their job, every change has a name on it, and nothing freezes

AI usually builds the admin area as a copy of the customer app with a hidden menu: the role is checked in a client component (`if (session.user.role !== 'admin') router.push('/')`) while the API behind it answers anyone; `PATCH /api/admin/users/[id]` spreads `req.body` into the update so a staff member can make themselves owner; there is one role called "admin" for everyone from the owner to the cashier; nobody can tell who cancelled an order or changed a price; "delete" really deletes orders and invoices; the orders table loads 40,000 rows into the browser; the export returns password hashes; "today's revenue" uses the server's UTC day and counts cancelled orders; the admin pages are indexed by Google; and the menu disappears on a phone in Arabic. This skill makes you build the back office the way a careful senior engineer would, **sized to how many people really work in it**.

Five principles drive every decision:

1. **Hidden is not protected.** Hiding a link or checking a role in the browser protects nothing. Every admin page loads its data on the server after a role check, and every admin API route and server action checks the session and permission on the server itself.
2. **Roles come from real jobs.** Owner, manager, cashier, kitchen, support: each gets the actions their job needs and nothing else (least privilege), written once as a small permission matrix and checked by action name.
3. **Every change has a name, a reason and a before/after.** Money, stock, prices, roles and settings changes write an append-only audit record in the same transaction as the change.
4. **Dangerous actions are slow on purpose.** Confirm with what will happen, ask for a reason, prefer cancel/archive/soft delete, preview counts and dry runs for bulk changes; orders and invoices are never hard-deleted.
5. **Numbers and tables come from the database, done on the server.** Server-side pagination, filters and search; KPIs computed from the DB with business-time-zone days and the same exclusion rules everywhere.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "I want an admin panel / which roles do we need / what should the back office have first" | Ask, pick the admin level, list the first screens and the role matrix, write the decisions down |
| **Build** | "Add staff roles / an audit log / an orders table / a refund button / an export / a dashboard / settings page" | Map what exists, build following the matching reference, then the self-check |
| **Review** | "Check our admin before launch / راجع لوحة التحكم" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "A cashier can refund or see settings / the admin page opens for a customer / I don't know who cancelled this order or changed this price / the orders table takes forever or freezes the browser / dashboard revenue doesn't match / the admin menu doesn't show on mobile in Arabic / after an attack I need to see what this user did" | Find the cause, fix it, add the guard (helper, test, log) that would have caught it |

For a small change (one more admin action, one more column) keep it light: use the existing guard helper, add the permission to the matrix, write the audit record, done.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Admin surface:** folders and routes named `admin`, `dashboard`, `staff`, `backoffice`, `manage`, `pos`; server actions (`"use server"`) used by them; Express/Nest routers mounted under `/admin`.
- **Auth and session:** Auth.js/NextAuth (`auth()`, `getServerSession`), Supabase Auth (`getUser()`, custom claims, `user_roles` table), Clerk, Better Auth, custom JWT/iron-session; where the role lives (users column, separate table, JWT claim, `user_metadata`); `proxy.ts` (older Next.js: `middleware.ts`) and its matcher.
- **Role checks:** a central helper (`requireRole`, `requireAdmin`, `can(`, `authorize(`) or scattered `if (user.role === 'admin')`; checks inside `"use client"` files only; role or `isAdmin` read from the request body, query or headers; `...body` spread into user updates.
- **Data model:** roles/enum, staff vs customers in one table, an `audit_logs`/`AuditLog`/`activity` model, `deletedAt`/`archived` columns, order and payment states, settings table, branch/warehouse columns; cascades (`onDelete: Cascade`, `on delete cascade`) that would wipe orders or invoices when a customer or product is deleted.
- **Dangerous actions:** refund, cancel, delete, price and stock updates, bulk endpoints; `delete`/`deleteMany` on orders, invoices, payments; who can call them.
- **Tables and exports:** `findMany()`/`select('*')`/`find()` without `take`/`limit`/`range`; TanStack Table or DataGrid with all rows passed in; CSV/Excel export routes and which fields they return (password hashes, tokens).
- **Dashboard numbers:** how revenue and order counts are computed, which statuses are excluded, the time zone used for "today", money stored as integers or floats.
- **Privacy of the admin:** `robots` noindex metadata, sitemap entries, cache headers on admin routes, staff login URL, rate limits on staff login.
- **Seeds:** hardcoded admin emails or passwords in `seed.ts`, migrations or code.
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## Admin profile` (and `## Security profile`, `## Architecture`, `## Privacy profile`). If it exists, use it and skip Step 2.

Then run [`scripts/admin-check.mjs`](scripts/admin-check.mjs) (read-only, Node only). It gives candidates, not verdicts: read the code behind each one.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan and Review: ask first. Build and Fix with a concrete request (the user named the jobs or the problem): **state your assumptions in one line and build**, then ask what to adjust. Fix: if the cause is visible (no server check, body spread, client-only guard), **say it and fix it first**.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; "Other" is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line.

Pick the most useful 4 from this pool:

1. **Who works in the admin** — "Who will use the back office?" Options: Just me (the owner) · Me + 1–3 staff · A team with different jobs (cashier, kitchen, support…) · Several branches or warehouses
2. **Jobs to map** — "Which jobs exist?" Options: Owner + manager only · + cashier / sales · + kitchen / warehouse / delivery · + support / content editor
3. **Refunds and cancels** — "Who may refund or cancel a paid order?" Options: Owner only · Owner + manager · Manager up to an amount, owner above it · Help me decide
4. **Second factor** — "How should staff confirm sign-in? (required for every staff account)" Options: Authenticator app (recommended) · Code by email · Whatever the current login library supports
5. **Business time zone** — "Which time zone are your business days in?" Options: Cairo (Africa/Cairo) · Riyadh / Dubai · Another
6. **Devices and language** — "Where will staff use it?" Options: Desktop, English · Desktop, Arabic · Phone/tablet too, Arabic · Both languages
7. **Exports** — "Who may export customer lists?" Options: Owner only · Owner + manager · No customer exports, orders only
8. **Audit log keeping** — "How long should the change history be kept?" Options: 1 year · 3 years · As long as invoices · Use privacy-legal's retention table (audit-log row; IPs follow the log period)

If the user can't be asked or doesn't know: state the assumed answers in one line and continue. Assume **owner + a few staff, roles owner/manager/cashier (the default matrix; add the job roles named), refunds and cancels by owner and manager with a reason, authenticator-app 2FA for every staff account, Africa/Cairo, Arabic + English working on a phone, customer exports owner-only and logged, audit rows about money, payroll and bank details kept as long as those records and sign-ins or page views shorter (privacy-legal to confirm), Admin level Owner (Team when there are 3+ staff or 2+ job types)**.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## Admin profile
- Admin level: Owner | Team | Operations   (decided YYYY-MM-DD)
- Staff: owner (1), manager (1), cashier (3), kitchen (2); branches: 1
- Roles and permissions: lib/auth/permissions.ts (matrix); guard: requireRole()/can() in lib/auth/guard.ts
- Staff sign-in: /staff/login, 2FA for all staff, session 8 h, sign-out on role change; staff(user_id, role, branch_id, active)
- Audit log: audit_logs (append-only, same transaction), viewer /admin/audit (owner + manager), kept: as long as invoices
- Dangerous actions: reason required for refund, cancel, price, stock; orders/invoices never hard-deleted; bulk = dry run + batches
- Tables: server-side pagination/filters in URL; exports owner-only, logged, max 50k rows
- KPIs: from DB, Africa/Cairo days, cancelled/refunded excluded, money in piasters
- Admin is private: noindex, not in sitemap, no public caching
- Always use the `admin-dashboard` skill when adding an admin page, action, role, export or dashboard number.
```

---

## Step 3 — Pick the admin level

Sized by **how many people work in the back office and how many jobs and places they cover**, not by how big the app wants to look. Write it as `Admin level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Owner: you and maybe one helper run everything, so we add a separate staff login with a second code on your phone, check permissions on the server for every admin page and button, keep a history of every money and stock change, and show today's numbers"); never the bare label.

| Admin level | When | What it includes |
|---|---|---|
| **Owner** | One or two people run everything | Staff sign-in with a second factor, one server-side guard on every admin page/API/action, audit log for money, stock and price changes, simple server-paginated tables, today's numbers from the DB, noindex |
| **Team** | Several staff with different jobs | Owner + permission matrix by action, role rules (no self-change, last owner protected, sessions end on change), activity timeline, reasons on dangerous actions, owner-only logged exports, settings history |
| **Operations** | Branches or warehouses, many staff, or B2B customers | Team + per-branch scoping, approval step for big refunds and bulk changes, audit log export and retention job, "view as customer" impersonation (read-only, time-limited, audited; area 6), alerts on unusual admin activity |

Name the trigger that moves the level up (e.g. "when you hire a second cashier or open another branch, it becomes Team / Operations").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Guards, the permission matrix, role rules, staff sign-in and framework patterns (Next.js, Auth.js, Supabase, Prisma, Mongoose, Express) are in [references/access-and-roles.md](references/access-and-roles.md); the audit log, activity timeline, dangerous and bulk actions and settings history in [references/audit-and-dangerous-actions.md](references/audit-and-dangerous-actions.md); tables, exports, KPIs, privacy of the admin and phone/RTL in [references/tables-exports-kpis.md](references/tables-exports-kpis.md). **Read the matching reference before writing code.**

### 1. Server-side checks on every admin entry point

**Why:** Next.js has many entry points (pages, layouts, route handlers, server actions); a hidden link or a layout check doesn't stop any of them, and proxy/middleware matchers miss routes.

**Do:** **one guard helper (`requireRole()` / `requirePermission('orders.refund')`) called at the top of every admin page's data loading, route handler and server action**; it reads the session on the server, loads the current role from the DB (or a fresh claim), returns 401 when signed out and 403 when not allowed (pages: redirect to staff login or `notFound()`). **Never trust `role`, `isAdmin` or `userId` from the body, query or headers**; take the actor from the session. Whitelist updatable fields (zod/pick), never spread `req.body`. Proxy/middleware and layouts are an extra layer only. Supabase: RLS policies use the role claim or an `authorize()` function, and the service-role key never reaches the browser (`security-engineer` owns RLS design).

**Verify:** every file under the admin routes and every admin server action calls the guard; calling an admin API with a customer's session returns 403; sending `role: "owner"` in a body changes nothing.

### 2. Roles from real jobs and a permission matrix

**Why:** one "admin" role means the cashier can refund, change prices and read settings.

**Do:** roles named after jobs (owner, manager, cashier, kitchen, delivery, support, editor); **a matrix of role → allowed actions in one file, checked by action name**, not `role === 'admin'` scattered around; **show the matrix to the owner as a table to confirm**: in Plan mode, or when no jobs are known, ask before building; when the user named the jobs (or in Fix mode), build with a sensible default matrix, show it marked "assumed, confirm or change", and adjust afterwards. UI hides what a role can't do, using the same `can()` function, but the server enforces. **Role rules:** nobody changes their own role, only an owner grants owner, the last owner can't be removed or demoted, every role change is logged, and a changed or removed staff member's sessions end (JWT roles otherwise stay until re-sign-in). Complex multi-tenant models (ABAC, per-resource sharing) go to `system-designer`. **A field hidden from a role (purchase cost, margin) is removed on the server in every output**: API responses, search, profit cards, audit before/after, prints and exports, not just the list column ([references/access-and-roles.md](references/access-and-roles.md) §2a).

**Verify:** each admin action maps to one permission name; a sales rep's API, search, audit and export responses contain no purchase cost; tests for cashier → refund = 403, self role change = 403, demoting the last owner = refused.

### 3. Staff sign-in

**Why:** the staff account can see every customer and move money; it is the account attackers want.

**Do:** **a separate staff login page (not linked from the public site), a second factor for every staff account, no "skip"** (authenticator app or email code, using what the auth library supports; `security-engineer`'s rule), **one `staff(user_id, role, branch_id, active)` table** shared with `erp-engineer` and `security-engineer` (every check reads `active`), the client IP from `X-Real-IP`/`x-real-ip` (never the first `X-Forwarded-For` value), lockout or slow-down after repeated failures, rate limit on staff login, shorter staff sessions, sign-out everywhere on role change or removal, no shared accounts (a shared POS or kitchen tablet: the owner trusts the device once, then each person switches in with a personal PIN). **2FA has a way back:** one-time recovery codes shown at enrolment (stored hashed), and an owner or manager resets another staff member's 2FA as an audited action that ends their sessions; a second owner or offline codes so the only owner never depends on support or a developer turning 2FA off in the database ([references/access-and-roles.md](references/access-and-roles.md) §6). The mechanics (2FA implementation, session, rate limiting) belong to `security-engineer`; this skill makes sure the admin uses them. **Never put real staff emails or passwords in seeds or code**: placeholders and env vars, the owner sets them.

**Verify:** staff login works only for staff; a staff account without 2FA (any role) can't reach any admin page or action; a disabled staff row (`active = false`) is refused; 10 wrong passwords lock or slow the account; a recovery code works once; a 2FA reset by the owner is in the audit log and the person must enrol again.

### 4. Audit log of who changed what

**Why:** "who cancelled this order?" needs an answer that nobody can rewrite.

**Do:** an append-only `audit_logs` table/collection **written in the same transaction as the change**: actor id + role, action name (`order.cancel`), target type + id, **before → after of only the changed fields**, **reason (required for refunds, cancellations, price and stock changes)**, IP and user agent (`X-Real-IP`/`x-real-ip`, never the first `X-Forwarded-For` value) in a separate short-lived table deleted after the log period, time in UTC. **Mask personal data and never store passwords, tokens or secrets.** No update/delete route; protect it in the DB too (insert-only grants or RLS, a trigger that rejects UPDATE/DELETE; on MySQL, `SELECT, INSERT` grants plus `SIGNAL` triggers). **Multi-tenant apps put `tenant_id` on every row and first in every index**, and the viewer filters by the session's tenant. Viewer page for owner/manager: filters by actor, action, target and date (business time zone), server-side pagination, export for owner. **Retention per action category** (money, payroll and bank rows as long as the records they explain; sign-ins and views shorter), periods from `privacy-legal`, kept as data; no rule = keep. **Sensitive records (patient files, children's records): log reads too**, through the one server path that returns the full file (log row and data in one transaction; no direct client select). **Staff assigned to records** (teacher → classes, doctor → patients) are scoped by an assignment table in the same query; **published grades** change only with a separate permission, a reason and an audit row. **User listings or posts** go through a moderation queue (`pending → active`). Details: [references/audit-and-dangerous-actions.md](references/audit-and-dangerous-actions.md) §9–11.

**Verify:** cancel an order → one audit row with before/after and the reason; force the change to fail → no audit row (and vice versa); no route or policy can edit or delete audit rows.

### 5. Activity and security timeline per user

**Why:** after an attack or a complaint the owner needs to see what this account did, in order.

**Do:** per customer or staff member: sign-ins, failed sign-ins, IPs/devices seen, lockouts, password/2FA changes, orders, and admin actions on or by them, **merged from the security log and the audit log, newest first, paginated**, visible to owner/manager only (`users.timeline`); IPs shown, but no tokens or full card data.

**Verify:** a test user's timeline shows a failed login, a successful one and an admin refund in order; a cashier gets 403.

### 6. Dangerous and bulk actions

**Why:** one wrong click on "delete all" or a double refund costs real money and data.

**Do:** confirm with what will happen (count, total money), **require a reason**, prefer **cancel, archive or soft delete over hard delete; orders, invoices and payments are never hard-deleted** (tax and accounting); undo where possible. Bulk actions: **preview count → dry run → export/backup → run server-side in batches**, owner-only, logged. Check cascades first: deleting a customer must never silently delete their orders and invoices. Refunds go through `payments-engineer`'s flow (idempotent, provider-confirmed); cancelling restores stock **exactly once** (state check in the same transaction). Big refunds or bulk changes need a second approver at Operations level. **"View as customer" (impersonation)** is owner/support only, needs a reason, expires (e.g. 30 min), shows a banner, is read-only, never touches email, phone, password, 2FA or payment details, never targets staff, and audits both ids (`actor = staff, on_behalf_of = customer`): [references/access-and-roles.md](references/access-and-roles.md) §7. **Several shops on one platform:** every admin query, export and KPI filters by the shop from the session; the model is `system-designer`'s. **Changing a payee's bank account, IBAN or wallet** (employee, supplier, seller) is a maker-checker request: another person approves the exact value, the holder is told on the old contact, and a change after the pay cutoff applies from the next run; salaries and rate tables change as approved effective-dated rows. **Two staff editing one record:** a `version` check, 0 rows → 409 ([references/audit-and-dangerous-actions.md](references/audit-and-dangerous-actions.md) §2). **A customer's login phone or email** changes only through the separate verified, audited `customers.changeContact` action, never the edit form ([references/access-and-roles.md](references/access-and-roles.md) §6). **B2B SaaS support** uses separate platform staff with a time-limited, owner-granted, read-only grant that shows in the tenant's own audit log, never a hidden membership ([references/access-and-roles.md](references/access-and-roles.md) §7b).

**Verify:** the cancel action run twice restores stock once; saving a stale edit form returns 409 and changes nothing; bulk archive shows the count first and logs one audit row per batch (or per item).

### 7. Tables, search and exports that stay fast

**Why:** loading every order into the browser freezes the page at a few thousand rows and leaks data the user shouldn't see.

**Do:** **server-side pagination, filtering, sorting and search** (`take/skip` or cursor + `count`, `range()` in Supabase), a stable sort (`createdAt desc, id desc`), filters in the URL so links are shareable, indexes for the common admin filters (`speed-engineer`), matching rules for the search box (`search-engineer`). TanStack Table in manual mode (`manualPagination`, `rowCount`). Return only the columns the table shows. **Exports: streamed or a background job with a row limit; exports of personal data are owner-only and logged; never include password hashes, tokens or OTPs.** Amounts as plain numbers (`-1234.50`, Latin digits, currency in the header), dates `YYYY-MM-DD` in Cairo, the `'` formula-injection prefix on text cells only, an ASCII + `filename*=UTF-8''` file name. **Live order screens** (kitchen, cashier) refetch from the DB on every (re)subscribe, when the tab is visible again and on a short poll, remove their channel on cleanup, unlock sound with a tap and keep the screen on where supported ([references/tables-exports-kpis.md](references/tables-exports-kpis.md) §6).

**Verify:** the orders list request returns one page (e.g. 25 rows) with a total; the export contains no secret fields; a cashier can't call it.

### 8. Numbers that match, settings history, private and usable admin

**Why:** a dashboard that says 12,400 while the bank says 10,900 makes the owner stop trusting the whole app.

**Do:** KPIs (orders, revenue, average order) **computed in the DB with day boundaries in the business time zone, cancelled/refunded excluded the same way everywhere, money as integers**, cached briefly if heavy; revenue counts on the day it was paid (COD: collected), refunds on their own date, per currency, and `analytics-engineer` uses the same definition; product analytics (funnels, events) stays with `analytics-engineer`. Settings changes keep history (who, when, before/after) through the audit log. **Admin is private:** `noindex`, not in the sitemap, non-staff get 404 or the staff login, no admin data in public/CDN caches (`Cache-Control: private, no-store`). **Usable by real staff:** Arabic/RTL and English, a visible menu button on phones, tables that scroll or turn into cards, clear empty/error states; looks belong to `ux-designer`.

**Verify:** today's revenue equals a hand-written SQL sum for the Cairo day; admin pages send `noindex`; the menu opens on a 375 px screen in Arabic.

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3.
2. Propose the first screens for this level only (typically: staff sign-in, today's orders and numbers, menu/products and prices, stock, staff and roles, audit log, a simple daily report) and the role matrix as a table for the owner to confirm. Give the trigger for each bigger piece (branches, approvals, impersonation, report builder).
3. Offer to save the profile. Hand the data model to `system-designer` if it's complex.

### Build
1. Step 1 and the profile (offer it if missing; for a concrete request, state assumptions in one line and continue).
2. Read the matching reference; build **only the parts the request covers**, in this order: guard helper + permission matrix → server checks on the routes in scope → audit log write in the same transaction → dangerous-action rules (reason, soft delete, stock once) → server-side tables/exports → KPIs → noindex/private. Use the auth library, ORM and UI kit already in the project; **don't switch libraries or rewrite unrelated admin pages**.
3. Run `scripts/admin-check.mjs` again, then the self-check. Give `qa-engineer` the cases (customer session → 403, cashier refund → 403, self role change refused, last owner protected, cancel twice → stock once, audit row per change).
4. Tell the user what's left outside the code: setting staff passwords and 2FA themselves, confirming the role matrix, the audit retention period.

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/admin-check.mjs`](scripts/admin-check.mjs), then read the real code behind each finding (the script can be wrong). Don't report what is already done right: a route with a proper guard and pagination goes under **Already fine**, with at most one Low hardening line.
3. Report in the user's language:
   - **Profile** (2–4 lines: who works in the admin, auth library, where roles live, admin level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = harm × likelihood: role escalation through the body (mass assignment) or an admin API with no server check are Critical; client-only page guards, exports with password hashes or tokens, customer data export open to all staff, hardcoded admin passwords are High; no audit log for money/stock changes, hard deletes of orders, unpaginated admin lists, KPIs in the wrong time zone are Medium; missing noindex, wording, layout are Low.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
- **A cashier can refund / see settings:** write the matrix by action from the jobs named (show it as a table marked "assumed, confirm or change"), add the one guard to every admin route/action, hide buttons with the same `can()`, log role changes, end sessions on change.
- **Admin page opens for a customer:** move the check to the server (page data + every API/action), return 403/404, keep proxy/middleware as an extra layer only.
- **I don't know who cancelled this order / changed this price:** say plainly that past changes without a log can't be recovered (check DB backups or provider dashboards for clues), then add the audit log in the same transaction, with reasons.
- **The orders table takes forever / the browser freezes:** server-side pagination, filters and search; select only shown columns; index the filters (`speed-engineer`).
- **Dashboard revenue doesn't match:** compare with a hand-written SQL sum; fix the time zone, the status exclusions, float money and double counting of refunds.
- **Admin menu doesn't show on mobile in Arabic:** visible menu button, RTL-aware drawer side, tables that scroll or become cards (`ux-designer` for looks).
- **After an attack I need to see what this user did:** build/run the timeline query (sign-ins, IPs, admin actions); containment (ending sessions, rotating keys) goes to `security-engineer` now.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns the back office as a product: staff roles and the permission matrix applied to every admin page, API and server action, the staff sign-in it requires, the audit log of who changed what, the per-user activity timeline, safe dangerous and bulk actions, admin tables, exports, dashboard numbers and settings history. Auth mechanisms and access control in general stay with `security-engineer`, refunds with `payments-engineer`, product analytics with `analytics-engineer` and looks with `ux-designer`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never weaken an existing auth or permission check to make an admin screen work** (no removed guard, no disabled RLS, no service-role key in the browser, no `if (process.env.NODE_ENV === 'development') return true`). If a check blocks a real need, add the right permission to the matrix instead. Never weaken tests to make something pass.
- **Ask before deleting or bulk-changing real data.** Show what will change (counts, money) first; **never on production without a fresh backup and a dry run**. Prefer archive/anonymize; orders, invoices and payments are never hard-deleted.
- **Never write real staff emails or passwords into seeds or code.** Use placeholders (`owner@example.com`) or env vars; the owner sets real passwords and 2FA themselves. Never ask for passwords or keys in chat.
- **Never print secrets or personal data** (env values, tokens, password hashes, customer phones/emails) in replies, logs or audit records; show names of fields and file:line instead.
- **Push back politely** on oversized back offices for a small team (ERP with dozens of modules (the bookkeeping parts belong to `erp-engineer`, sized there), a BI/report builder, a workflow engine, multi-branch for one shop) and on "delete everything old" buttons: explain what the team needs now and the trigger for the rest, offer the right-sized version **as a plan, and ask before writing files**. Point to `privacy-legal` for retention periods.
- **Ask before** paid tools or services (admin template subscriptions, paid 2FA/SMS, BI tools).
- **Stay inside the request.** Build what was asked, plus only what that part can't be safe without. A first build needs: the server-side guard and the permission check on the routes in scope, the audit write for money/stock/price/role changes it touches, server-side pagination on any list it builds, a reason on dangerous actions, noindex on new admin pages. Next steps unless asked or already present: activity timeline, settings history, exports, KPIs dashboard, approvals, per-branch scoping, impersonation, alerts, Arabic translation of the whole admin. Other gaps go in a short "next steps" list, not into the files; don't rewrite unrelated admin pages or switch the auth library.
- **Don't break the screens that call what you change.** Adding a required field (a reason) or changing what a function returns means updating every caller in the project in the same change, or keeping the old shape working until the UI is updated; if the UI files aren't in the project, keep the field optional for now, log a missing reason as "not given", and say which calls must send it. If a route you touch can run twice at once (double refund, double cancel), fix that too or name it as the first next step.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`, the script's name); say what to do instead.
- Explain each step in one line a non-expert understands ("the audit log is a notebook the app writes in by itself every time someone changes a price, and nobody can erase a page"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Every admin page's data, route handler and server action in scope calls the one server-side guard; 401/403 (or 404/staff login for pages); no role, isAdmin or actor id taken from the request
- [ ] Updates whitelist fields; no `...req.body` into users; no self role change; last owner protected; role changes logged; sessions end on role change
- [ ] Permission matrix by action name, shown to the owner as a table to confirm; UI hides with the same `can()`, server enforces
- [ ] Money, stock, price, role and settings changes write an audit row in the same transaction: actor, action, target, changed fields before/after, reason where required, no secrets or raw personal data; no edit/delete path for audit rows
- [ ] Dangerous actions confirm with counts/money, require a reason, soft delete/cancel instead of hard delete; bulk = preview, dry run, batches, owner-only; stock restored once
- [ ] Lists paginated, filtered and sorted on the server with a stable sort; exports limited, logged, owner-only for personal data, no password/token fields, amounts as plain numbers (no `'` on numbers)
- [ ] KPIs from the DB in the business time zone, same exclusions everywhere, integer money; revenue by paid date with refunds on their date, per currency
- [ ] Payee bank-detail, salary and rate-table changes need a second approver bound to the value; audit rows carry `tenant_id` in multi-tenant apps and have a retention rule per category
- [ ] Admin noindex, not in sitemap, not publicly cached; works in Arabic/RTL on a phone (when in scope)
- [ ] No real staff emails/passwords in code or seeds; no secrets printed
- [ ] Admin level explained in plain words; profile offered; next steps listed, not built
