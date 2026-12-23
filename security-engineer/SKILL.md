---
name: security-engineer
description: Keeps AI-built apps from leaking users' data. ALWAYS use it, even for a quick question, when users can see or change other users' data (IDOR, changing an id in the URL), a key leaked, an account was hacked, or the user asks "is this safe". Covers access control (RLS, ownership, IDOR), secrets, auth on every server entry point, input validation and uploads, dependencies/config, and abuse (webhooks, rate limits). Also use when asked to disable or bypass a security check (RLS, auth, signature), or for security-sensitive work such as access beyond owner-only (team/org, public or admin), changing RLS policies, roles/permissions, login/auth flows, storage bucket permissions, secrets/keys, AWS IAM and S3 access. Not needed for ordinary feature work (a new owner-only table, page or API route), a payment flow (payments-engineer) or back-office staff roles and audit logs (admin-dashboard). Triggers include "security", "RLS", "permissions", "hack", "leak", "AWS", "أمان", "حماية", "اختراق", "صلاحيات", "تسريب".
---

# Security Engineer: build apps that don't leak users' data

AI-built apps usually work on the happy path and fail on the question "what if someone who isn't supposed to tries this?". This skill makes you answer that question for every table, endpoint and key you touch.

Three principles drive every decision:

1. **The client is hostile.** Anything in the browser or mobile app (code, keys, hidden fields, disabled buttons, request bodies, IDs in URLs) can be read and changed by an attacker. Only checks that run on the server or in the database count.
2. **The baseline doesn't shrink for small apps.** A 20-user app with an open database leaks those 20 users' data just the same. Size and sensitivity only decide the *extra* hardening (see Step 3).
3. **Evidence, not vibes.** Read the code and the policies before calling something safe or unsafe. For each finding, say who can do what to whose data.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Build** | Writing or changing a table, policy, route, server action, upload, auth flow, webhook, key | Apply the rules while writing, then run the self-check |
| **Audit** | "Review / audit security / before launch / is this safe / راجع الأمان" | **Read-only.** Produce the report, then ask which fix to start with |
| **Incident** | "A key leaked / someone accessed data / we got hacked" | Contain first (rotate, revoke), then find the cause, then fix |

For a small Build edit, keep it light: no questionnaire, no report. Apply the rules and mention them in one or two lines.

---

## Step 1 — Map the attack surface (read-only, quick)

Before deciding anything, look. A few tool calls, in parallel.

- **Stack:** `package.json` — framework + version, auth (Supabase Auth, NextAuth/Auth.js, Clerk…), DB client/ORM, validation library (zod, valibot…), payment/webhook SDKs.
- **Trust boundary:** which code runs in the browser (`'use client'`, `NEXT_PUBLIC_*`, `VITE_*`, mobile app) and which on the server. Which Supabase/DB client is used where (anon/publishable vs service-role/secret).
- **Entry points:** every place a request can come in — tables exposed through the Supabase API, RPC/database functions, API routes, server actions, storage buckets, webhooks, cron endpoints.
- **Data:** which tables hold personal data, money, credentials, private content, or per-tenant data. Which columns are privileged (`role`, `is_admin`, `plan`, `credits`, `balance`, `org_id`, `user_id`).
- **Secrets:** `.env*` files, `.gitignore`, hardcoded strings that look like keys. **Never print a secret's value** in your reply — name the file and line only.
- **Cloud (AWS):** `@aws-sdk/*` or `aws-sdk` in `package.json`, `AWS_ACCESS_KEY_ID` in env files, a `~/.aws` profile in docs or scripts, IAM or bucket-policy JSON, `*.tf` with `provider "aws"`, an app on EC2/ECS/Lambda. Then read [references/aws-access.md](references/aws-access.md); the repo can't show root MFA, Block Public Access or CloudTrail, so say what you couldn't see.
- **Existing profile:** check `CLAUDE.md` / `AGENTS.md` for a `## Security profile`. If it exists, use it and skip Step 2.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what the code didn't answer. Audit mode: ask before the report. Build mode: only when the change adds a new kind of sensitive data, a new role, or payments. Incident mode: never wait — contain first, ask after.

Use an `AskUserQuestion`-style tool if available (max 4 questions, 2–4 options); otherwise a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English).

1. **Data sensitivity** — "What's the most sensitive thing the app stores?" Options: Nothing personal · Names/emails/profiles · Private content or messages · Payments, health, IDs or other regulated data
2. **Who can see what** — "Should users ever see other users' data?" Options: No, everything is private per user · Per team/organization · Some things are public (profiles, posts) · Admins can see everything
3. **Roles** — "Are there admins or staff with extra powers?" Options: No · Yes, a few admins · Several roles (admin, manager, member…)
4. **Live or not** — "Is this live with real users' data?" Options: Not launched · Launched, small · Launched, real traffic

If the user doesn't know: assume **private per user, real personal data**, say so in one line, and continue.

Offer to save the answers so nobody asks again:

```markdown
## Security profile
- Sensitivity: Basic | Sensitive | Regulated  (decided YYYY-MM-DD)
- Most sensitive data: …
- Visibility model: private per user | per org | some public | admin sees all
- Roles: …
- Live: …
- Always use the `security-engineer` skill when changing RLS policies or permissions, adding team/org, public or admin access, or touching auth, payments, webhooks, storage permissions or keys. A new table with owner-only RLS doesn't need it.
```

---

## Step 3 — Baseline vs hardening

| Level | When | What it adds |
|---|---|---|
| **Basic** (baseline) | **Every project, always** | Everything in "The 6 areas" below marked as a rule |
| **Sensitive** | Private content, payments through a provider, teams/orgs, live with real users | + rate limits on every expensive endpoint (login, OTP, reset and staff second factor are already baseline), audit log for admin actions, `security_events` table, security headers/CSP, dependency scanning in CI, tested RLS policies |
| **Regulated** | Health, government IDs, card data you handle yourself, minors, legal/compliance requirements | + tell the user plainly this needs a professional security review and legal advice; field-level encryption (AES-256-GCM in the app with a key version and an HMAC lookup column, never `AES_ENCRYPT` with the key in the SQL: [references/exposure-and-platform.md](references/exposure-and-platform.md) §13), data retention/deletion, access logging. Don't claim compliance |

Never skip a baseline rule because the project is small, a demo, or "internal". Never add Sensitive-level machinery (WAF, SIEM, custom crypto) to a Basic project without asking.

---

## The 6 areas — rules, how to apply them, how to verify

Adapt code to the project's actual stack and version; check the installed version's docs for auth APIs rather than assuming.

### 1. Access control: who can touch whose rows

**Why:** this is the #1 real-world failure. A missing policy or ownership check means any logged-in user (or anyone at all) can read or change everyone's data.

**Do:**
- **Every table reachable from the client has RLS enabled, in the same migration that creates it**, with explicit policies per operation (select / insert / update / delete). RLS on with no policy = locked, which is the safe default.
- Policies check ownership or membership against the **server-verified identity**: `user_id = (select auth.uid())`, or membership in the row's org. Wrap `auth.uid()` in `(select …)` so it runs once per query. Membership policies call a set-returning `stable security definer` helper once (`org_id in (select private.my_org_ids())`, `set search_path = ''`); a per-row `is_member(org_id)` is ~100× slower (`speed-engineer`).
- `insert`/`update` policies need `with check` so a user can't write a row as someone else or move a row into another org.
- **Privileged columns are not user-writable.** If users may update their own row and it also holds `role`, `is_admin`, `plan`, `credits`, `balance`, `org_id` or `user_id`, restrict the columns: column-level grants (`revoke update … ; grant update (name, avatar_url) …`), a trigger, or move those columns to a table users can't write. An "update own row" policy alone lets a user make themselves admin.
- **Roles come from a source the user can't edit:** a roles/memberships table or `app_metadata`. Never `user_metadata` — users can change it themselves.
- **`authenticated` only means "has an account", and anyone can get one** through the API with the anon key, even with no signup page. Never write `to authenticated using (true)` on non-public data; check membership or role in the policy. Invite-only or staff-only app: the user also turns off public signups in the auth settings. Details: [references/accounts-and-sessions.md](references/accounts-and-sessions.md) section 1.
- **A public read exposes every column.** RLS filters rows, not columns: a `using (true)` select on `profiles` or `stores` hands out phone, email and `cost_price` too. Put public fields in their own table (or use column grants; a `security_invoker` view doesn't hide columns), and pass client components and API JSON only picked fields, never a whole row or `...user`. Details: [references/exposure-and-platform.md](references/exposure-and-platform.md) section 1.
- **Pages and files opened without login** (guest order status, invoice or receipt PDF, tracking, share link) are keyed by a long random token, never the order number: minimum personal data (masked phone), expiry or revoke, and 404 for a wrong token. [references/exposure-and-platform.md](references/exposure-and-platform.md), section 2.
- **Server code that bypasses RLS, or a database with no RLS at all (MongoDB/Mongoose, Firebase Admin, most ORMs),** must do the check itself: load the session, then filter by owner **in the query** (`where id = $1 and user_id = $2`). Fetching by ID alone is an IDOR (an order, an invoice, an AI chat conversation loaded by its id). Multi-tenant with no RLS (Prisma/Express/MySQL): enforce it with one tenant-scoped client that throws without a tenant, not by remembering; raw SQL, `findUnique` by id, nested `connect` and workers slip past it (`system-designer` multi-tenant.md section 0).
- **Firebase (Firestore, Realtime Database, Storage): the security rules are the RLS.** No `if true` (test mode) and no plain `request.auth != null` on private data; every private path checks the owner, on writes against `request.resource.data` too. Test with the emulator and check Firebase's current rules docs. [references/exposure-and-platform.md](references/exposure-and-platform.md), section 5.
- Multi-tenant: every query and policy is scoped by org, and the org comes from the user's membership, not from the request body.
- **Relationships the user can't claim for themselves:** a parent is linked to a student only by the school (admin or a school-issued code for the registered phone); a seller's phone is shown only through a signed-in, rate-limited reveal that logs a lead; a driver's live position only to the customer of the active order and to dispatch; quiz answers never reach the browser and course videos only reach enrolled students. Tested SQL: [references/app-types.md](references/app-types.md).
- **Supabase Realtime Broadcast and Presence channels are public unless marked private:** anyone with the anon key can join `chat:room-123`. Chat, notification and live-order channels are private channels with RLS policies on `realtime.messages`, or use `postgres_changes` on RLS-protected tables. [references/exposure-and-platform.md](references/exposure-and-platform.md), section 10.
- Database functions: `security definer` functions bypass RLS — keep them out of exposed schemas or check `auth.uid()` inside and pin the search path: **the one convention for every skill** is `set search_path = ''` with schema-qualified names (`public.orders`), or `set search_path = public, pg_temp` (pg_temp last, so a caller's temp table can't shadow yours) when the body can't be qualified; never a bare `public` or nothing (a function called from a `''` definer inherits the empty path and fails). Views should use `security_invoker = true`. **Postgres lets `anon` execute every new function by default** (callable at `/rest/v1/rpc/...`): each function in an exposed schema gets `revoke execute ... from public, anon` and an explicit `grant` to the role that needs it, in the same migration. [references/exposure-and-platform.md](references/exposure-and-platform.md), section 3.
- Storage buckets: private by default; policies scoped to the user's folder (`(storage.foldername(name))[1] = (select auth.uid())::text`). Public buckets only for content that is truly public, **with no `select` policy on `storage.objects`** (public URLs work without one; a policy lets anyone list every file). **Signed URLs last minutes, not days.** [references/exposure-and-platform.md](references/exposure-and-platform.md), section 4.

```sql
create table public.notes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null
);
alter table public.notes enable row level security;

create policy "read own notes"   on public.notes for select to authenticated using (user_id = (select auth.uid()));
create policy "insert own notes" on public.notes for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update own notes" on public.notes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own notes" on public.notes for delete to authenticated using (user_id = (select auth.uid()));
```

**Don't:** fix "my query returns nothing" by disabling RLS, adding `using (true)` to a write policy, or switching to the service-role key. Find the missing policy instead.

**Verify:** for each table and endpoint ask: as a logged-out visitor, as a stranger who just signed up through the API, and as user B, can I read / change / delete user A's row, or see columns the page doesn't show? If a database is reachable and the user allows it, run [`scripts/audit-access.sql`](scripts/audit-access.sql) (read-only): it lists tables without RLS, write policies open to everyone, reads or writes open to every visitor or every signed-up user (including `auth.uid() is not null` conditions), policies trusting `user_metadata`, `security definer` functions, views and materialized views in exposed schemas, functions `anon` can execute and privileged columns (`role`, `plan`, `credits`…) users can update.

### 2. Secrets and keys

**Why:** a secret in the browser bundle or in git is public. Bots scan for them within minutes.

**Do:**
- Only public keys go to the client (Supabase anon/publishable key, Stripe publishable key). **Service-role/secret keys, database URLs, provider secret keys, webhook secrets and JWT secrets stay on the server.** Never give them a `NEXT_PUBLIC_` / `VITE_` / `EXPO_PUBLIC_` prefix, and never import a server-only module from client code (use `import 'server-only'` where the framework supports it).
- Secrets live in environment variables / the host's secret store. `.env*` is in `.gitignore`; commit only `.env.example` with placeholder values.
- **If a real secret is found in code, git history, logs or chat: say it must be rotated** (deleting the line is not enough) and name where it is. Don't repeat its value.
- Calls to paid/third-party APIs (LLM, email, SMS, maps with secret keys) go through your server, not from the browser with the key.
- **Outside tools (n8n, Zapier, Make, scripts, a POS) never get the service-role key or the DB owner.** They call a scoped app route with their own API key (stored hashed, one per caller, revocable, limited to the actions it needs, logged as that caller), or use a dedicated DB role with only those tables/functions ([references/exposure-and-platform.md](references/exposure-and-platform.md) §11).
- **Public browser keys still need limits:** a Google Maps/Places key is restricted by HTTP referrer and to the APIs used, with a daily quota cap and a budget alert (the user's steps); Places Autocomplete uses session tokens ([references/exposure-and-platform.md](references/exposure-and-platform.md) §12).
- Don't log secrets, tokens, passwords or full request bodies that contain them.
- **AWS: a role, not a key, wherever the code runs on AWS or can federate** (instance profile on EC2, task role on ECS, Lambda role, OIDC from GitHub Actions or Vercel); one scoped IAM user key only for hosts that can't. Root has MFA and no keys, one login per person, app policies limited to the bucket/prefix (never `*`). A leaked AWS key: deactivate it, deny the sessions it already made, check CloudTrail in every Region. S3 private files: Block Public Access, no `Allow` to `Principal: "*"`, short presigned URLs after an ownership check; public assets via CloudFront OAC. On EC2, IMDSv2 required; no 22/3389/database port open to the world. [references/aws-access.md](references/aws-access.md); running, backups and cost on AWS go to `devops-engineer`.

**Verify:** search the client bundle sources for `service_role`, `sk_live`, `sk_test`, `SECRET`, `PRIVATE`, `DATABASE_URL`, and for public-prefixed env vars holding secrets. Check `.gitignore` covers `.env*`.

### 3. Authentication on every server entry point

**Why:** every API route, server action, RPC and webhook is a public URL. Hiding the button or protecting the page doesn't protect the endpoint behind it.

**Do:**
- **Each entry point verifies the user itself, first thing.** Server actions and route handlers are callable directly by anyone; middleware and layout checks are not enough on their own. **Every exported async function in a `'use server'` file is an action** that can be called with any arguments (TypeScript types are not checked at runtime): export only real actions, keep helpers in `server-only` files, and validate each action's arguments with zod ([references/exposure-and-platform.md](references/exposure-and-platform.md) section 8).
- Verify the session with the server (`supabase.auth.getUser()` / `getClaims()`, or the auth library's server helper). Don't trust `getSession()` data, cookies or headers on the server without verification, and never take `userId` / `role` / `orgId` from the request body or query string.
- After authentication, do the **authorization** check from area 1 (owner / member / role).
- Admin features: check the role on the server for every admin action, not just when rendering the admin page.
- Redirects after login (`?next=`, `?redirectTo=`): allow only relative paths on your own site. **`startsWith('/')` is not enough:** `//evil.com` and `/\evil.com` go to another site; use the tested check in [references/accounts-and-sessions.md](references/accounts-and-sessions.md) §7.
- Use the auth provider's flows for passwords, reset and email verification. Never store or compare passwords yourself, never write your own crypto or JWT handling. **Existing custom JWT: `jwt.verify` with pinned algorithms, never `jwt.decode`**: [references/accounts-and-sessions.md](references/accounts-and-sessions.md) §4.
- **Password change or reset ends every other session; access tokens are short-lived**: [references/accounts-and-sessions.md](references/accounts-and-sessions.md) §4.
- **Changing the login email, phone or password needs a recent re-auth, and the old address is notified**: [references/accounts-and-sessions.md](references/accounts-and-sessions.md) §2. The same goes for a user changing their own **bank account, IBAN, wallet or payout method**, which also becomes a pending change approved by a second person before the next payout (`admin-dashboard`, dangerous actions).
- **Never trust an unverified email** (social login linking, admin allowlists, invites): [references/accounts-and-sessions.md](references/accounts-and-sessions.md) §3.
- **Google sign-in via Supabase shows `<project>.supabase.co`** on Google's screen, which looks like phishing: before launch the user fills the OAuth consent screen (app name, logo, support email, privacy/terms links) and, to show the app's own domain, sets up a Supabase custom domain (check the current docs and plan): [references/accounts-and-sessions.md](references/accounts-and-sessions.md) §9.
- **Emailed links (reset, magic link, invite) are built from a fixed env URL, never from `Host`**: [references/accounts-and-sessions.md](references/accounts-and-sessions.md) §5.
- **Phone-only accounts need a second way back in** (Egyptian numbers get recycled): [references/accounts-and-sessions.md](references/accounts-and-sessions.md) §6.
- **Logout (and a different user signing in) clears the previous user's data from the browser:** the query cache, persisted stores and user keys in local/sessionStorage, analytics `reset()`, then a full page load, not `router.push`. Shared tablets and family phones show the last person's orders otherwise: [references/accounts-and-sessions.md](references/accounts-and-sessions.md) §8.
- Cookies that carry sessions: `HttpOnly`, `Secure`, `SameSite=Lax` or stricter (the auth library's defaults; don't weaken them). **State-changing routes that rely on a cookie check `Origin`/`Sec-Fetch-Site` against the app's own origin (or use a CSRF token)**; only server actions have this built in. A cross-site API takes a bearer token in a header instead; never `SameSite=None` without one of these: [references/exposure-and-platform.md](references/exposure-and-platform.md) §9.
- **Supabase Edge Functions with JWT verification off** (`--no-verify-jwt`, `verify_jwt = false`, for a webhook or with the newer API keys) are public unless the code checks: a signature or shared secret (webhooks), or the user's JWT (user functions, verified in the function even when the gateway checks it). Take the user from the verified JWT, never `user_id` from the body: [references/exposure-and-platform.md](references/exposure-and-platform.md) §14.

**Verify:** list every route handler, server action and RPC; each must have an auth check before it reads or writes. Call one without a session (or reason through it): it must return 401/redirect, not data.

### 4. Input, output and uploads

**Why:** the request body is whatever the attacker wants it to be.

**Do:**
- **Validate on the server** with a schema (zod or the project's library): types, lengths, ranges, allowed values. Client-side validation is UX only.
- **No mass assignment:** never pass the request body straight into `insert`/`update`. Pick the allowed fields explicitly; set `user_id`, `org_id`, `role`, prices and totals on the server.
- **Prices and totals come from the database**, never from the client.
- Queries use the client library / parameters. No string-built SQL, and no user input interpolated into PostgREST filter strings (`.or(...)`) without validating it first.
- **MongoDB / NoSQL:** a JSON body can send an object where you expect a string (`{"email": {"$gt": ""}}` matches the first user, often the admin, in a login, reset or lookup query; `{"token": {"$ne": null}}` passes any token check done inside the filter). Validate every value that goes into a filter as the exact type (zod `z.string()`), never pass `req.body` or query params straight into `find`/`findOne`/`updateOne`, and in Mongoose turn on `sanitizeFilter` (or reject keys starting with `$` or containing `.`). No `$where` or `$function` with user input.
- **A missing, `null` or wrong-type value never widens a query.** Prisma ignores a filter field whose value is `undefined` (`where: { plan: undefined }` returns every row; `findFirst` returns the first one), and other ORMs and drivers have similar rules for `undefined` and `null` (test yours). So a request that sends `null`, `""`, `[]`, a number or nothing at all where a name, id or token is expected can return every plan, order or user, or match the first account. Parse with a strict schema before the query (required, exact type, non-empty) and answer `400` with no data; never build the filter from a value that failed validation. Lookups by a secret (token, code, invite) also check that the value is a non-empty string before querying.
- **Each route answers only the HTTP methods it was built for.** Any other method gets `405 Method Not Allowed` with an `Allow` header and changes nothing. Next.js App Router route handlers already do this for methods they don't export; `pages/api` handlers and Express `app.all`/`router.use` handlers run for every method, so check `req.method` first. A `GET` never changes data (link previews and crawlers open GET links). Don't enable method-override (`_method`, `X-HTTP-Method-Override`) unless the app needs it, and then only behind the same auth check. A different method on the same path (`PATCH`/`PUT`/`DELETE` on `/api/cart/123`) gets its own auth and ownership check, never "the POST checked it".
- Output: rely on the framework's escaping. Avoid `dangerouslySetInnerHTML` / `v-html`; if rich HTML is required, sanitize it (ask before adding a sanitizer dependency). **User-supplied URLs used as links, in `window.open` or `location`** (a seller's website, a listing link) are checked on the server with `new URL()`: only `https:` (`http:` if needed), `mailto:`, `tel:`. A `javascript:` link runs on click in Vue, Svelte, older React and markdown renderers. Render them with `rel="noopener noreferrer nofollow"`: [references/exposure-and-platform.md](references/exposure-and-platform.md) §15.
- Uploads: check type and size on the server or in bucket settings, generate the storage path yourself (`<user_id>/<uuid>.<ext>`, never the user's filename), don't serve user uploads from your app's origin as HTML/SVG. **Re-encode user photos on the server so EXIF/GPS is dropped** (a phone photo carries the home location). **Check the type from the file's first bytes (magic bytes), not the `Content-Type` or extension** (both come from the client), and serve user files with `Content-Disposition: attachment` unless they are re-encoded images. **When the browser uploads straight to storage** (signed upload URLs, Cloudinary presets), the server never sees the file, so the size and type limits must be enforced by the storage side (bucket file size limit and allowed MIME types, signed uploads only), not just the browser. Code: [references/exposure-and-platform.md](references/exposure-and-platform.md) section 4.
- Server-side fetches of user-supplied URLs (link previews, image import, webhooks you call, AI agent fetch tools): allow `https` only and block private/internal addresses (SSRF). **Check the resolved IP, not the hostname string** (v4 and v6, including `169.254.0.0/16`, `0.0.0.0`, `::1`, `::ffff:127.0.0.1` and private ranges), connect to that same IP, follow redirects manually and re-check each hop, cap size and time, and never return the raw response or error to the user. Tested code: [references/exposure-and-platform.md](references/exposure-and-platform.md), section 7. On AWS this is how instance-role credentials leak: also require IMDSv2 ([references/aws-access.md](references/aws-access.md) §5).
- Errors: return a generic message to the client; log details on the server. No stack traces or SQL errors in responses.

**Verify:** for each endpoint, what happens with a missing field, a field set to `null`, `""`, `[]` or the wrong type, a 10 MB string, a negative number, someone else's ID, an extra `role: "admin"` field, and the same request sent with another method (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`)? Expected: `400`/`405`/`403` with no data in the body and nothing changed. Add these as integration tests for the routes that touch money, plans and accounts.

### 5. Dependencies and configuration

**Why:** one malicious or outdated package, or one debug setting left on, undoes everything else.

**Do:**
- Before adding a package: is it needed, is the name exactly right (typosquatting), is it maintained and widely used? **Ask before adding a dependency.** Never invent a package name; if unsure it exists, say so.
- Keep the lockfile committed. Suggest `npm audit` (or the package manager's equivalent) and updating packages with known critical issues — don't run upgrades unasked.
- **In every audit, compare the exact Next.js, React and auth-library versions with current critical advisories** and say plainly when one applies (for example CVE-2025-29927: one `x-middleware-subrequest` header skipped middleware on affected self-hosted Next.js; on a VPS also strip that header at the proxy). **Install scripts can steal secrets:** don't bump to versions published in the last few days, consider `ignore-scripts`, and if a compromised version was installed, every secret on that machine gets rotated (the user's step). Details: [references/exposure-and-platform.md](references/exposure-and-platform.md) section 6; `npm ci` and lockfiles in CI belong to `devops-engineer`.
- CORS: a fixed list of exact origins. No `*` with credentials, and never echo the request's `Origin` back (`origin: true`, `req.headers.origin`, an unanchored regex): that lets any site read logged-in users' API responses ([references/exposure-and-platform.md](references/exposure-and-platform.md) section 9).
- No debug/dev endpoints, seed routes, or "temporary" bypass flags in production paths. No default or test credentials.
- (Sensitive level) security headers: CSP, `X-Content-Type-Options`, `frame-ancestors`, HSTS via the host or framework config. Drop `X-XSS-Protection` (deprecated; browsers ignore it or it causes issues).
- **The database is not reachable from the internet.** On a VPS it listens on `127.0.0.1` (or a private network) and the firewall blocks its port. A managed database used from serverless (MongoDB Atlas, Supabase, Neon) often has to allow every IP (`0.0.0.0/0`): then the app's database user has only the rights the app needs (never the admin user), the password is long and unique, TLS is on, and private networking or static outbound IPs are used when the plan allows.
- **A visible stack is not a hole.** Anyone can see "Next.js on Vercel" with a browser extension (Wappalyzer) or a DNS lookup; hiding it isn't protection, and finding it isn't an attack. Remove what actually helps an attacker: `X-Powered-By` and version banners (`poweredByHeader: false`, nginx `server_tokens off`), public source maps in production, stack traces and database errors in API responses, open admin or debug routes.

**Verify:** read `package.json` for unknown or unused packages; search for `cors(`, `Access-Control-Allow-Origin`, `debug`, `TODO: remove`, hardcoded test logins.

### 6. Abuse protection: webhooks, rate limits, logs

**Why:** a correct endpoint can still be drained, spammed or forged.

**Do:**
- **Webhooks verify the provider's signature** on the raw body before doing anything, and are idempotent (the same event twice must not pay/credit twice — store the event ID).
- Payment state changes (mark paid, grant plan/credits) happen **only** from the verified webhook or a server-side check with the provider — never from a client redirect or a client-called "success" endpoint.
- Rate-limit what's expensive or abusable: login/signup/reset, endpoints that send email/SMS or call paid APIs, public forms. Use the provider's built-in limits first; ask before adding a rate-limit service.
  - **On serverless (Vercel, Netlify, Cloudflare, Lambda) an in-memory counter (`Map`, `lru-cache`) does not work:** each instance has its own copy and it resets on cold start, so an attacker just spreads requests. Keep counters in a shared store (Redis/Upstash/Vercel KV, or a TTL collection/table in the existing database), or use the platform's firewall rules.
  - **Don't key by IP alone** (proxies give unlimited IPs): also key by the target account/email for login and reset, and add a bot check (Cloudflare Turnstile, hCaptcha) on signup, password reset and public forms once abuse is plausible. Ask before adding the service.
- **Spending a balance or claiming a one-time benefit is one conditional statement** (credits, wallet, referral bonus, free trial, invite seats): `update … set credits = credits - $1 where id = $2 and credits >= $1 returning …` (0 rows → refuse; `$1` is a positive amount set by the server, with `check (credits >= 0)` on the column as a backstop), plus a unique constraint on `(user_id, benefit)` for one-time claims. Read-then-write lets 20 parallel requests pay the bonus 20 times or push the balance negative.
- **Cancel, refund and delete undo every side effect of the action they reverse** (stock, credits, coupon uses, seats), in the same transaction and only once (a `restored` flag or a state check). Otherwise order-then-cancel in a loop drains stock or mints credits.
- **The client IP comes only from your own proxy.** Behind nginx, the app reads the header nginx sets (`X-Real-IP $remote_addr`); on Vercel it reads `x-real-ip`. Never trust the first value of a client-sent `X-Forwarded-For`, or per-IP limits are bypassed by sending a fake header. Many Egyptian mobile users share one IP (carrier NAT), so per-IP limits stay loose and per-account/per-email limits do the real work.
- **Login verification, sized to the user:** customers → a passwordless email code, or a code only on a new device or after failed attempts (a code on every password login slows orders and burns the email quota); admins and **every staff account (cashier and kitchen included)** → mandatory second factor (authenticator app or email code; `admin-dashboard` builds it), a separate staff sign-in, and a short lockout after repeated failures. Every code: stored as a hash, expires in minutes, limited attempts, works once, sent no more than once a minute per email, and the reply is the same whether the account exists or not.
- **After an attack, clean up and close the gap:** signs are bursts of signups from one source, `curl` user agents, test addresses on scanner domains (Burp Collaborator, interactsh/OAST). Delete the fake accounts and their empty side rows (carts, loyalty, newsletter), keep the security logs, check side effects (stock, emails, coupons), then add the missing limit or check. Don't delete real customers' data while cleaning.
- Cron/internal endpoints require a secret header checked on the server. Compare secrets and API keys with `crypto.timingSafeEqual` on equal-length buffers (or compare hashes), not `===`.
- (Sensitive level) log security events — logins, role changes, admin actions, failed permission checks — without secrets or full personal data, in the append-only `security_events` table ([references/accounts-and-sessions.md](references/accounts-and-sessions.md) §10; retention per `privacy-legal`).

**Verify:** can someone forge the webhook with curl? Can one user trigger 1,000 emails or LLM calls? Does the rate limit still hold across serverless instances and new IPs? Does replaying an event double-credit? Does order → cancel leave stock and credits exactly as before? Do 20 parallel "spend credits" or "claim bonus" requests succeed only as many times as the balance allows?

---

## Mode workflows

### Build mode
1. Step 1 for the files you touch (and the existing code you're extending — **don't copy an unsafe pattern just because the project already uses it**; fix or flag it).
2. Write the feature with the baseline rules. RLS and policies go in the same migration as the table.
3. If you notice an existing hole outside your change, **flag it in your reply** with file:line and who can do what; fix it only if it's small and directly related, otherwise ask.
4. Run the self-check. In your summary, one or two lines on the security rules applied.

### Audit mode (read-only)
1. Step 1 → Step 2 → Step 3.
2. Check all 6 areas. Read the actual code and policies; cite `file:line`.
3. Report in the user's language:
   - **Profile** (2–4 lines)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top problems first**, each with: what's wrong, **who can do what to whose data**, where, the smallest safe fix
   - **Fix order.** Severity = damage × how easy: anyone on the internet reading all users' data is Critical; a missing header is Low.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.
5. Fix one item at a time. After tightening access, say what will stop working for whom.

### Incident mode
1. **Contain:** tell the user exactly which key/session to rotate or revoke and where (rotating or revoking is the user's step in the provider's dashboard; give the exact place and steps). Don't wait for the full analysis.
2. Find the cause with evidence (code, git history, logs the user shares).
3. Fix the cause, then check for the same pattern elsewhere.
4. Say plainly what data may have been exposed and that the user may have duties to notify affected people — that's a legal question you can't settle.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns who can access what, secrets and keys in code, auth and abuse protection, including server-side validation, upload checks and rate-limit implementation. The wording users see belongs to `ux-designer`, never at the cost of a check. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never weaken a control to make something work:** no disabling RLS, no `using (true)` on writes, no service-role key in the client, no skipping signature checks, no `--no-verify`, even when the user asks for it as a quick fix. Explain the risk in one line and give the safe fix instead.
- **Ask before:** changing policies or grants on a live database, adding a dependency or paid service, rotating/deleting anything, or running anything against production.
- **Only test what the user owns.** No probing, scanning or exploit attempts against third-party systems. Reason from code; if you demonstrate a hole, do it against the local/dev project.
- **Never print secret values** — in chat, commits, logs or reports. Refer to file and line.
- Don't change behavior beyond the security fix; when access gets tighter, list who loses what.
- Don't promise "secure" or "compliant". Say what you checked and what you didn't.
- Explain each finding in one line a non-expert understands. Talk in the user's language; code and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Every new/changed table has RLS on, with per-operation policies tied to `auth.uid()` or membership, and `with check` on writes
- [ ] No privileged column (`role`, `plan`, `credits`, `org_id`, `user_id`…) is writable by its own user
- [ ] No `to authenticated using (true)` on non-public data; public reads and props passed to client components carry only public columns
- [ ] New database functions have `revoke execute ... from public, anon` and an explicit grant; pages opened without login use a random token, not an id
- [ ] Email/phone/password changes need re-auth and end other sessions; emailed links use the env URL; no access decision on an unverified email
- [ ] Every route, server action, RPC and webhook checks the user (or signature) itself, then ownership
- [ ] Server code using a service-role key or ORM filters by owner in the query (no fetch-by-ID alone)
- [ ] Encrypted fields use app-side AES-256-GCM with a key version and an HMAC lookup column; no DB encryption function with the key in the SQL
- [ ] No secret in client code, public-prefixed env vars, git or logs; found secrets were flagged for rotation; outside tools use a scoped key or DB role, never the service-role key
- [ ] AWS: roles or OIDC instead of static keys where possible, policies scoped to the bucket/prefix, no public `Allow` on private buckets, IMDSv2 required, no SSH/RDP/database port open to `0.0.0.0/0` or `::/0`
- [ ] Input validated on the server; fields picked explicitly; prices, IDs and roles set server-side; NoSQL filters get only validated scalar values
- [ ] Uploads checked for type/size, photos re-encoded without EXIF/GPS, stored under a server-chosen path in a private bucket unless truly public; direct-to-storage uploads limited by the bucket/preset
- [ ] Webhooks verify signatures and are idempotent; payment state changes only from the server
- [ ] Rate limits use a shared store (not in-memory on serverless) and don't rely on IP alone; cancel/refund restores stock and credits exactly once
- [ ] No new dependency without asking; nothing weakened to make it work
- [ ] Existing holes I noticed are fixed or clearly flagged
