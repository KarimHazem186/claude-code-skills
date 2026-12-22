# admin-dashboard

A Claude skill that makes Claude build and harden the back office of an app made with AI (a store, restaurant, booking app or SaaS admin) the way a careful senior engineer would: staff sign-in with a second factor, roles that match real jobs, permission checks on the server for every admin page, API and server action, an audit log of who changed what, a per-user activity timeline, safe refunds, cancellations, deletes and bulk edits, fast server-side tables and exports, dashboard numbers that match the database, settings history, and an admin that works in Arabic and on a phone. It is sized to how many people really work in the back office.

AI usually builds the admin as a copy of the customer app with a hidden menu: the role is checked in a client component while the API behind it answers anyone; a user-update endpoint spreads the request body so a staff member can make themselves owner; one "admin" role covers everyone from the owner to the cashier; nobody can tell who cancelled an order or changed a price; "delete" really deletes orders and invoices; the orders table loads every row into the browser; the customer export includes password hashes; "today's revenue" uses the server's UTC day and counts cancelled orders; and the menu disappears on a phone in Arabic. This skill makes Claude **check every admin entry point on the server with one guard, write roles as a small permission matrix the owner confirms, log money, stock, price and role changes in the same transaction, slow dangerous actions down with reasons, previews and dry runs, and keep tables, exports and numbers on the server**.

It uses the auth library, ORM and UI already in the project (Auth.js, Supabase, Clerk, Prisma, Mongoose, Express/Nest), doesn't invent APIs, and says "check current docs" where library details change between versions.

## What it covers

| Area | Examples |
|---|---|
| **1. Server-side checks everywhere** | One `requirePermission()` guard in every admin page, route handler and server action; 401/403; actor from the session, never from the request; no `...req.body` into users; proxy/middleware and layouts as an extra layer only |
| **2. Roles and a permission matrix** | Owner, manager, cashier, kitchen, delivery, support; role → actions in one file, shown to the owner as a table; no self role change, last owner protected, sessions end on role change |
| **3. Staff sign-in** | Separate staff login, second factor for every staff account with recovery codes and an audited 2FA reset (never "turn it off in the database"), lockout, shorter sessions, no shared accounts (shared POS tablets: a trusted device plus a personal PIN per staff member), no real emails or passwords in seeds |
| **4. Audit log** | Append-only, same transaction as the change, actor + role, action, target, before/after of changed fields, required reason for refunds, cancels, prices and stock, no personal data or secrets, DB-level protection (Postgres or MySQL), `tenant_id` first in every index for multi-tenant apps, retention per action category, viewer with filters |
| **5. Activity timeline** | Sign-ins, failed sign-ins, IPs, lockouts, orders and admin actions per user, newest first, for owner/manager/support |
| **6. Dangerous and bulk actions** | Confirm with counts and money, reasons, soft delete and cancel instead of hard delete, orders and invoices never deleted, stock restored once, preview + dry run + backup + batches, maker-checker for a payee's bank details, salaries and rate tables, platform support access to a B2B tenant only with the tenant owner's time-limited grant, no lost updates when two staff edit the same record (version check, 409), a customer's login phone or email changed only through a separate verified and audited action |
| **7. Tables and exports** | Server-side pagination, filters, sorting and search, filters in the URL, TanStack Table in manual mode, owner-only logged exports without secret fields |
| **8. Numbers, settings, privacy, phone** | KPIs from the DB in the business time zone with one revenue definition (paid date, refunds on their date, per currency, shared with analytics), settings history, noindex and no public caching, Arabic/RTL and a visible menu on phones |

## Admin levels

| Admin level | For | Includes |
|---|---|---|
| **Owner** | One or two people run everything | Staff sign-in with a second factor, one server-side guard, audit log for money/stock/price changes, server-paginated tables, today's numbers, noindex |
| **Team** | Several staff with different jobs | + permission matrix, role rules, activity timeline, reasons on dangerous actions, owner-only exports, settings history |
| **Operations** | Branches, warehouses, many staff or B2B customers | + per-branch scoping, approvals for big refunds and bulk changes, audit export and retention, logged "view as customer", alerts on unusual admin activity |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "I want an admin panel", "which staff roles do we need?" | Picks the level, proposes the first screens and a role matrix for the owner to confirm |
| **Build** | "عايز أعرف مين غيّر سعر المنتج", "add an audit log", "add staff roles", "orders table with filters", "export customers" | Builds the guard, matrix, audit log, tables or exports the request covers |
| **Review** | "Check our admin before launch", "راجع لوحة التحكم" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "الكاشير بيقدر يعمل refund", "the admin page opens for a customer", "the orders table freezes", "dashboard revenue doesn't match", "the menu doesn't show on mobile in Arabic", "after an attack I need to see what this user did" | Fixes the cause and adds the guard that would have caught it |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **Who works in the admin:** just the owner · owner + 1–3 staff · a team with different jobs · several branches
- **Who may refund or cancel:** owner only · owner + manager · manager up to an amount
- **Second factor (every staff account):** authenticator app · email code · what the login library supports
- If needed: business time zone, devices and language, who may export customers, how long to keep the change history

## Safety

- Never weakens an existing auth or permission check to make an admin screen work.
- Asks before deleting or bulk-changing real data, and never on production without a fresh backup and a dry run; orders and invoices are archived, not deleted.
- Never writes real staff emails or passwords into code or seeds, and never prints secrets or personal data.
- Pushes back politely on oversized back offices (ERP modules, report builders, workflow engines for one shop) and "delete everything old" buttons, and asks before writing files in those cases.

## The checking script

[`scripts/admin-check.mjs`](scripts/admin-check.mjs) is read-only and needs only Node (no packages). It prints file:line and short code hints, never secret or personal values.

```powershell
node "$HOME\.claude\skills\admin-dashboard\scripts\admin-check.mjs" .
```

It finds:
- admin API routes, server actions and data-loading pages with no server-side session + role check (`dashboard` and `manage` routes count as admin when the file compares a role, refunds, or writes products, prices, stock, settings or roles; otherwise they are High when there is no session check at all, and Low "customer or staff area?" when there is a session check but no role check and the project has staff roles)
- admin pages or layouts protected only by a client-side check (`"use client"` + session hook + redirect)
- role, isAdmin or user id read from request headers, body or query; request bodies passed or spread into user updates (role escalation)
- admin endpoints returning password hashes, reset tokens, OTPs or 2FA secrets (no select/omit, `select *`, export columns)
- hard deletes of orders, invoices and payments
- admin changes to orders, products, prices, stock, users or settings with no audit-log write; audit logs that can be updated or deleted; audit writes outside a transaction
- admin lists with no limit (Prisma `findMany` without `take`, Mongoose `find()` without `limit()`, Supabase `select()` without `range()`)
- admin pages without noindex, admin URLs in the sitemap
- hardcoded admin emails (except `@example.com` placeholders), weak default passwords and literal passwords hashed in seeds
- admin access decided by comparing to a hardcoded email

Who really has which role in production, whether 2FA is enforced, session lengths, DB grants on the audit table and CDN rules can't be seen from the repo, so the script reminds you to check them.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Audit log for price changes and cancelled orders (Arabic) | 7/7 | 5/7 |
| Review of an admin area before launch | 7/7 | 5/7 |
| Restaurant roles: the cashier can refund and change settings (Arabic) | 6/6 | 6/6 |
| Pushing back on "delete all old orders and customers in one click" (Arabic) | 6/6 | 4/6 |
| Pushing back on a 40-module ERP for one café | 5/5 | 3/5 |
| **Total** | **31/31** | **23/31** |

The blind grader preferred the skill's answer in 4 of 5; the roles case was a tie. Without the skill, two pushback answers built files before asking, the audit log left the cancel reason optional and hid the log from managers, and the review gave no severities and missed noindex. One problem was found with the skill and fixed: in the roles case it made a "reason" required and changed a function's return value, which would break existing admin screens, and it left a double-refund race open. The skill now keeps existing callers working and fixes or names such races; the re-run passed. In a trigger test with neutral prompts it was picked for "who cancelled this order / the cashier can refund" and "admin table freezes, I want an audit log"; a leaked key went to security-engineer.

## Files

```
admin-dashboard/
├── SKILL.md                              rules, questions, admin levels, modes, self-check
├── references/
│   ├── access-and-roles.md               where checks must live in Next.js, the guard helper, permission matrix, hidden fields per role (cost, margin) in every output, role rules, Auth.js / Supabase / Prisma / Mongoose notes, staff sign-in, safe "view as customer"
│   ├── audit-and-dangerous-actions.md    audit log table, same-transaction writes, append-only protection, viewer, activity timeline, refunds, cancels, bulk actions, settings history, read log for patient files, published grades, moderation queue
│   └── tables-exports-kpis.md            server-side tables, exports accountants can sum, Arabic file names, KPIs in the business time zone, keeping the admin private, phone and RTL, live order screens
└── scripts/
    └── admin-check.mjs                   read-only admin checker
```

## Install

Run these from the folder that *contains* the `admin-dashboard` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\admin-dashboard "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
