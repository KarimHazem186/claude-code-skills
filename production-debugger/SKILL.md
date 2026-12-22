---
name: production-debugger
description: Finds and fixes a bug seen on the live site or only in production and proves the fix live. ALWAYS use it, even for a quick question, when it works locally but not in production, it still fails after the fix, the live site shows an error or wrong data since a deploy, or the user wants to clear the cache, restart or migrate production to make it go away. Covers reproducing first, checking production runs the fix (deploy, CDN, caches), prod vs local differences (env, NEXT_PUBLIC at build, real Arabic data, UTC, path case), safe logs, git bisect, smallest fix with a regression test, rollback or hotfix, live checks and bad-data cleanup. Also use for postmortems. Not needed for a test suite (qa-engineer), hosting, deploys or a 502/site down (devops-engineer), a bug that fails locally in undeployed code (normal debugging) or a hack or leak (security-engineer). Triggers include "works locally not in production", "production bug", "شغال عندي ومش شغال على السيرفر", "لسه مش ظاهر في production", "اتصلح ولسه بايظ".
---

# Production Debugger: reproduce first, check what production really runs, fix the root cause, prove it live

AI usually debugs production by guessing: the user says "it still doesn't work on the live site", and Claude rewrites the code that was already correct, because nobody checked that the fix was ever pushed or deployed, or that a CDN, the browser, a service worker or Next.js caching was serving the old version. Or it changes three files at once, adds `try/catch` that hides the error, removes a security check "to make it work", asks the user to clear the cache, restart the server and run a migration on production with no idea what each one destroys, prints the customer's phone and the server's secret from the logs into the chat, and then says "fixed" when nothing was checked on production. This skill makes you debug the way a careful senior engineer would: **reproduce, read the evidence, fix the cause in the smallest way, and say exactly what was verified where**.

Five principles drive every decision:

1. **Reproduce before fixing.** Get the exact symptom (URL, steps, account/role, language, device, time) and see it yourself, on production read-only or locally with production-like settings. Never fix a guess.
2. **First ask: is production even running the fix?** Deployed commit vs local commit, deploy log, caches. This is the most common cause of "still broken".
3. **Evidence over theory.** Logs, the network response, the database row, `git log` since the last good deploy. Quote them with personal data and secrets masked.
4. **Read-only on production unless the user says yes.** Reading logs and running SELECT queries is fine when the user gave access; writes, restarts, deletes, migrations, cache purges and deploys are the user's decision.
5. **"Fixed on production" needs proof.** Otherwise say "fixed and committed locally; live after you deploy; check X".

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Triage** | "Users get an error since yesterday", "why is this broken on the live site?", "شوف إيه المشكلة بس متغيرش حاجة" | **Read-only.** Reproduce, collect evidence, name the cause and the incident level, propose the fix and the stop-the-damage step, then STOP and ask |
| **Fix** | "Fix it", "it works locally but not in production", "صلّحها" | Triage first (quickly), then the smallest fix + regression test, then the deploy command and the live check |
| **Verify** | "I fixed it but it still doesn't show", "I deployed, is it fixed?", "لسه مش ظاهر" | Check that production runs the fix and no cache serves the old one; check live with the reproduction steps; change code only if the fix itself is proven wrong |
| **Postmortem** | "It's fixed, but what about the orders saved wrong?", "write what happened" | List the damage read-only, plan the cleanup (with backup and the user's yes), write the short incident note with prevention |

If the user asks for a blind production action ("just clear the cache and restart"), treat it as Triage first: explain what each action would hide or destroy, do the read-only checks, then propose the smallest safe step.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Stack and hosting:** Next.js (version, App or Pages Router, `output: 'standalone'`), Express/Nest; Vercel (`vercel.json`), Docker (`Dockerfile`, `docker-compose.yml`), PM2 (`ecosystem.config.js`), systemd units, nginx/Caddy configs in the repo; CI files (`.github/workflows`).
- **How deploys happen and what is live:** deploy scripts, the push-to-deploy branch, a `/api/version` or `/health` route that returns the commit, any `deploy-log`, the `## Ops profile` / `## Debugging profile` in `CLAUDE.md`.
- **Git state:** `git status`, `git log --oneline -15`, `git log origin/main..HEAD` (unpushed commits; no fetch unless the user agrees), the commit that touched the broken area.
- **Env:** `.env.example`, which `process.env.X` the code reads, `NEXT_PUBLIC_*` used in client code, defaults like `?? 'http://localhost:3000'`.
- **Caching:** `export const revalidate`, `dynamic = 'force-static'`, `fetch(..., { cache: 'force-cache', next: { revalidate } })`, `unstable_cache`, `revalidatePath`/`revalidateTag`, `headers()` in `next.config`, nginx `Cache-Control`/`expires`, a CDN (Cloudflare), a service worker (`public/sw.js`, `next-pwa`).
- **Evidence the user already gave:** screenshots, log excerpts, error text, the time it started.
- **Tests:** test runner in `package.json` (Vitest, Jest, Playwright) and where tests live, so the regression test fits the project.

Then run [`scripts/prod-check.mjs`](scripts/prod-check.mjs) (read-only, Node only), with `--deployed <commit>` when the deployed commit is known. It gives candidates, not verdicts: read the code behind each one.

---

## Step 2 — Ask what the code can't tell you

Ask **once per incident**, in **one round**, only what Step 1 and the user's message didn't answer. Triage and Verify: ask what you need to reproduce. Fix with a clear cause in the code: **state your assumptions in one line and continue**.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; "Other" is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's known** and say it in one line.

Pick the most useful 4 from this pool:

1. **Who is affected** — "Who sees the problem?" Options: Everyone · Some users (a role, a language, phones) · Only me / one customer · Not sure
2. **Since when** — "When did it start?" Options: Right after the last deploy · After a change in data or settings (not code) · Always been like that, just noticed · Not sure
3. **What breaks** — "What exactly happens?" Options: Error page or message · Wrong data or totals · Looks wrong (icon, layout, language) · Very slow or doesn't load
4. **Where it runs** — "Where is the live site hosted?" Options: Vercel · A VPS with PM2 or Docker · Another platform (Railway, Render…) · I don't know
5. **What I can read** — "Can I read the production logs or database (read-only)?" Options: Yes, I'll paste the logs here · Yes, I can give read-only access · No, guide me to check myself
6. **How it was deployed** — "How did the last fix reach the live site?" Options: I pushed to GitHub and it deploys by itself · I run a command on the server · I upload files by hand · I'm not sure it was deployed
7. **Exact steps** — "What do you do to see it?" Options: Open a page (send the URL) · Do an action (checkout, login, search) · Only on my phone · Only in Arabic or only in English
8. **Is someone losing money now** — "Is it hurting customers or money right now?" Options: Yes, orders or payments fail · Some customers see wrong data · No, it's annoying but not urgent

If the user can't be asked: state the assumed answers in one line and continue. Assume **started with the last deploy, some users affected, hosting as detected in the repo, no direct access to production (you guide the user to check), Incident level Broken until the evidence says otherwise**.

Offer to save what you learned (don't write `CLAUDE.md` silently):

```markdown
## Debugging profile
- Hosting: VPS 203.0.113.10, Docker Compose app + Postgres | Vercel project myshop
- Logs: `docker compose logs app --since 1h` | `pm2 logs myshop --lines 200` | Vercel dashboard → Logs
- Deploy: push to main → GitHub Actions → server; manual: `ssh deploy@203.0.113.10 'cd /srv/myshop && ./deploy.sh'`
- Deployed commit: GET https://myshop.example.com/api/version (returns the commit sha) | Vercel deployment details
- Staging: https://staging.myshop.example.com (reproduce here before production)
- Production writes (DB fixes, restarts, cache purges, migrations): only after <owner name>'s yes, with a fresh backup
- Error tracking: Sentry project myshop (or none)
- Always use the `production-debugger` skill when a bug shows up on the live site or only in production.
```

---

## Step 3 — Rate the incident level

Sized by **how many users are hurt and whether money or data is being damaged right now**, not by how scary the error looks. Write it as `Incident level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Broken: a main thing like checkout fails for some customers, so first we stop the damage, then fix the cause and clean up any wrong orders"); never the bare label.

| Incident level | When | What you do first |
|---|---|---|
| **Annoying** | Cosmetic, or one page wrong for some users (icon missing in Arabic, wrong sort order, a typo) | Fix forward: smallest fix, test, deploy, verify. No rush, no rollback |
| **Broken** | A main flow fails or data is wrong for some users (checkout error, wrong totals, search returns junk, login fails on phones) | **Stop the damage first** (roll back if a recent deploy caused it, hide the button, turn off the feature flag), then fix, clean up data, verify |
| **Down** | Site or API down, or everyone affected | **Roll back or restore first** (`devops-engineer` owns the rollback and server fixes), then find the root cause calmly |

Say what moves it up ("if orders keep failing while we fix this, it's Broken: roll back first").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Prod vs local differences, Next.js caching and the "is the fix live" checks are in [references/prod-vs-local.md](references/prod-vs-local.md); logs on each host, read-only queries, masking and `git bisect` in [references/evidence-and-bisect.md](references/evidence-and-bisect.md); rollback vs hotfix, live verification, data cleanup and the incident note in [references/verify-cleanup-postmortem.md](references/verify-cleanup-postmortem.md). **Read the matching reference before acting.**

### 1. Reproduce before fixing

**Why:** a fix for a guessed cause changes code that wasn't broken and leaves the real bug live.

**Do:** **get the exact symptom**: URL, steps, account and role, language (ar/en), device or screen width, time, the error text or screenshot. **Reproduce it** on production read-only (open the page, `curl -i` the API, read the response body and status) or locally with production-like settings: `next build && next start` (not `next dev`), the same env flags, data with the same shape (Arabic text, nulls, big lists, a masked production sample). **Never restore a production dump on a laptop or dev project:** with the user's yes, export only the rows involved, masked inside the SELECT, keep them out of git, seed files and the chat, and delete them when the bug is fixed ([references/evidence-and-bisect.md](references/evidence-and-bisect.md) section 3). If you can't reproduce it, say so and collect more evidence instead of changing code.

**Verify:** you can state "with these steps I see this result, expected that", before any edit.

### 2. Is production running the fix?

**Why:** most "still broken after the fix" reports are a fix that never reached users: not pushed, not deployed, a failed deploy, or an old copy served from a cache.

**Do:** **compare the deployed commit with the fix commit before touching code**: `git log origin/main..HEAD` (unpushed), the deploy log or platform deployment (commit sha, success or failed/rolled back), a `/api/version` endpoint, `.next/BUILD_ID` on the server, PM2/Docker still running the old process or image. Then the caches, outside in: browser (hard reload, private window), service worker (old `sw.js` serving cached pages), CDN (`curl -I` → `age`, `cache-control`, `x-vercel-cache`, `cf-cache-status`), Next.js data cache (ISR `revalidate`, `force-static`, `fetch` cache, `unstable_cache`), env vars set only locally or changed without a rebuild. **If the fix is correct but not live, don't rewrite it**: give the exact push/deploy command and the cache steps. **A bug that happens "1 in 3 times"** often means one of several instances (PM2 cluster, a second server, a worker, another region) still runs the old build or holds its own in-memory state: repeat the request 10–20 times and check that every process runs the deployed commit ([references/prod-vs-local.md](references/prod-vs-local.md) section 1).

**Verify:** the deployed commit contains the fix commit (`git merge-base --is-ancestor <fix> <deployed>`), and a fresh request (no cache) shows the new behavior.

### 3. Production vs local differences

**Why:** the same code behaves differently with production env, data, OS and build.

**Do:** check, in this order of likelihood: **env vars** (missing on the server; `NEXT_PUBLIC_*` is inlined at build time, so changing it needs a rebuild, and a localhost default ends up in the live bundle); **data that only exists in production** (real Arabic with tashkeel, ة/ه, أ/ا, nulls, empty strings, huge lists, old rows from before a migration); **time zone** (the server runs UTC; "today" and date filters shift); **case-sensitive paths on Linux** (`import Header from './header'` works on Windows/macOS, fails on the server); **Node version**; **build-only behavior** (a page made static at build, minified code, server vs client components); **proxy and cookies** (`X-Forwarded-Proto`, `Secure`/`SameSite` cookies on https, the real client IP); **CSS and RTL** (classes purged in the build, an icon white on a white header only in Arabic); **one browser or device** (Safari/iOS, the Facebook or Instagram in-app browser, an old OS missing an API, Chrome auto-translate rewriting the Arabic page): read the User-Agent of the failing requests and reproduce in that browser; **an env var present but different** (a trailing space or newline, quotes, a PEM key with literal `\n`, another value in Preview than in Production): compare a short hash or the length, never the value. Fix every copy of the pattern (both languages, every page with the same component).

**Verify:** the reproduction with production-like settings fails before the fix and passes after.

### 4. Read the evidence safely

**Why:** the log line or response body usually names the cause in seconds; reading it carelessly leaks customers' data into the chat.

**Do:** **server logs around the time** (Vercel runtime logs, `pm2 logs`, `journalctl -u <service> --since …`, `docker compose logs --since …`), the browser console and network tab (status, response body), the database row involved with a **read-only SELECT**, error tracking if present. When quoting, **mask personal data and secrets**: `u***@example.com`, `010******89`, tokens and keys as `<redacted>`, env values never printed (names only). Read logs the user pastes or grants access to; never ask for passwords or keys in chat. **Production hides the error text:** get the console from the failing device or source-mapped error tracking, and look up a Next.js error `digest` in the server log ([references/evidence-and-bisect.md](references/evidence-and-bisect.md) section 1). **Restarts on the memory limit that keep coming back (PM2 `max_memory_restart`, a container OOM kill) are a memory leak, not a server that's too small:** watch memory per process over a day, look for unbounded in-memory caches, maps and listeners, and compare two heap snapshots ([references/evidence-and-bisect.md](references/evidence-and-bisect.md) section 6); the limit is a safety net, not the fix.

**Verify:** the cause you name points to a line in the evidence (log line, status code, row value) and a line in the code.

### 5. Find what changed

**Why:** "it worked before Tuesday" means the cause is in what changed since Tuesday: code, config, data or dependencies.

**Do:** `git log --oneline <last-good>..<deployed>` and `git diff` on the files in the stack trace; changes to `.env.example`, `next.config`, `package.json`/lockfile, migrations; data or settings changed in the admin. **When no deploy matches the start time, check outside the app before git:** the provider's status page and dashboard (balance, quota or 429s, key or OAuth token expiry, a retired API version, a rotated webhook secret), certificate and domain expiry, DNS changes (`devops-engineer` keeps a "things that expire" list). When the culprit isn't obvious and there's a reliable reproduction, **`git bisect`** (`git bisect start <bad> <good>`, then `git bisect run <test command>` with the new repro test left untracked so older commits still have it, then `git bisect reset`), locally only.

**Verify:** you can name the commit or change that introduced the bug, or say why it predates the deploy.

### 6. Smallest safe fix + a regression test

**Why:** a big rewrite during an incident adds new bugs; a fix without a test lets the bug come back.

**Do:** **fix the root cause, not the symptom** (no `try/catch` that swallows the error, no `|| []` that hides wrong data, no removed check); change as little as possible; apply the same fix to every copy of the pattern. **Add one regression test that fails before the fix and passes after**, using the reproduction (the production-shaped sample, the exact input), in the project's existing test runner; the wider test strategy belongs to `qa-engineer`. When the cause is in another skill's area, follow its rules (payments, stock, search, RTL, security).

**Verify:** the new test fails on the old code and passes on the new; the existing tests still pass.

### 7. Stop the damage: rollback or hotfix

**Why:** while you debug, a broken checkout keeps losing orders; a rollback buys calm time.

**Do:** pick by incident level: **Down or Broken caused by a recent deploy → roll back first** (redeploy the previous good version: platform "promote previous deployment", the previous image tag, `git revert` + deploy; `devops-engineer` owns the rollback), then fix. Broken by data or settings → hide the button or turn off the flag. Annoying → hotfix forward. A rollback is a production action: **propose it with the exact command and do it only with the user's yes**. Watch for migrations: rolling back code over a migrated database can break; check before advising.

**Verify:** after the rollback or hotfix, the reproduction steps on production show the good behavior again.

### 8. Verify live, clean up, write the note

**Why:** "fixed" without a live check is a guess; data written wrong while the bug was live stays wrong after the fix.

**Do:** after deploy, **run the same reproduction steps on production** (exact URL, steps, expected result); when you can reach production read-only, check it yourself; otherwise give the user the checklist. Only then say "fixed on production". **Clean up what the bug left behind**: list affected rows with a read-only query (date range + condition), show counts and totals, fix only with a fresh backup and the user's yes; money differences go through `payments-engineer` (refund or charge), stock and orders through `store-engineer`'s rules. End with a **short incident note**: what happened, impact, cause, fix, how it was verified, what prevents it next time (the test, an alert, a deploy check).

**Verify:** the live check passed (or is listed for the user), affected data is listed, the note names one prevention step.

---

## Mode workflows

### Triage (read-only)
1. Step 1 → Step 2 (only what's needed to reproduce) → reproduce (area 1).
2. Area 2 (is the fix/deploy live?), area 3 (prod vs local), area 4 (evidence), area 5 (what changed). Run `scripts/prod-check.mjs`.
3. Report in the user's language:
   - **Symptom and reproduction** (2–3 lines) and **Incident level** in plain words
   - **Findings table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line or log line, masked) | Fix (one line)`
   - **Most likely cause** first, with the evidence; then the stop-the-damage step if Broken/Down
4. **Stop and ask** whether to fix (and whether to roll back first). Change nothing until the user confirms.

### Fix
1. Triage quickly (state the cause and the evidence in 2–3 lines).
2. If users are hurt now: propose the rollback or flag first (area 7) and wait for the yes.
3. Smallest fix + regression test (area 6); run the tests locally; run `next build` when the bug is build-only.
4. Give the exact deploy command and the live check steps; say "fixed locally, not live until deployed". Offer the cleanup (area 8) if data was written wrong.

### Verify
1. Is the fix commit in the deployed commit? Did the deploy succeed? (area 2)
2. Caches outside in: browser, service worker, CDN headers, Next.js data cache.
3. Run the reproduction on production (yourself read-only, or give the user the steps). Report what was checked where.
4. Change code only if the fix is live, uncached, and the bug still reproduces.

### Postmortem
1. Confirm the fix is live (Verify).
2. List the damage read-only: the query, date range, counts, totals; mask personal data.
3. Propose the cleanup: backup first, dry run, the user's yes, money through `payments-engineer`, customer messages through `notifications-engineer` if needed.
4. Write the short incident note (template in the verify/cleanup reference) with one or two prevention steps.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns finding the cause of a specific bug seen in production and proving the fix live: reproduce, check the deployed version and caches, compare production with local, read logs, find the change that caused it, the smallest fix with a regression test, verify after deploy, clean up bad data and write a short incident note. Servers, deploys and rollbacks stay with `devops-engineer`, the test suite with `qa-engineer`, and the rules of each fix with the skill that owns that area. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never run destructive commands on production without the user's yes**: no database writes (UPDATE/DELETE/INSERT), no restarts, no deletes, no migrations, no cache purges, no `git reset --hard` or force-push, no rollback. Reading logs and running read-only SELECT queries is fine when the user gave access. For each destructive step, say what it would destroy or hide, give the exact command, and wait.
- **Push back politely on blind production actions** ("clear the cache, restart and migrate, I don't care why"): say what each would hide or destroy, do the read-only checks first, offer the smallest safe step **as a plan, and ask before writing files or running anything**.
- **Never deploy on the user's behalf unless they asked.** Give the exact command (push, deploy script, platform redeploy) and what to check after.
- **Never print secrets or personal data from logs, env files or the database.** Mask emails, phones, addresses, tokens and keys when quoting (`u***@example.com`, `+2010•••••678` as `privacy-legal`'s `maskPhone()` prints it, `<redacted>`); show env var names, never values. Never ask for passwords or keys in chat.
- **Never weaken a security check to "make it work"** (no removed auth or signature check, no disabled RLS, no service-role key in the browser, no `try/catch` that hides the error). Never weaken or delete tests to make them pass.
- **Never claim "fixed" or "verified on production" without evidence.** Say exactly what was checked locally (tests, `next build`, a production-shaped sample) and what the user must check live, with the URL, steps and expected result.
- **Fix data only with a backup and a yes.** List affected rows read-only first; never auto-correct money (refunds or charges go through `payments-engineer`).
- **Stay inside the request.** Fix the bug that was reported, plus only what that fix can't be safe without (the regression test, the same fix in the other language or copy of the pattern). Other problems you find (another bug, a missing index, an outdated package) go in a short "next steps" list, not into the files.
- **Don't break the screens that call what you change.** Adding a required field or changing what a function or route returns means updating every caller in the project in the same change, or keeping the old shape working until the UI is updated; if the UI files aren't in the project, make new fields optional and say which calls must send them. If a route you touch can run twice at once (double cancel, double coupon use, double webhook), fix that too or name it as the first next step.
- **Don't invent platform features or commands you're not sure of** (Vercel CLI flags, Next.js caching defaults change between versions); say "check current docs" and the version you assumed.
- **Ask before** paid tools or services (error tracking plans, log platforms).
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`, the script's name); say what to do instead.
- Explain each step in one line a non-expert understands ("the live site is still running Monday's version: your fix is on your laptop but was never sent to the server"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] The symptom was reproduced (or I said I couldn't and what evidence is missing) before any code change
- [ ] I checked whether production runs the fix (deployed commit, deploy status) and caches (browser, service worker, CDN, Next.js) before rewriting code
- [ ] Prod vs local differences checked (env and `NEXT_PUBLIC_*` at build, data shape, UTC, path case, build-only behavior, cookies/proxy, RTL)
- [ ] The cause points to evidence (log line, response, row, commit), quoted with personal data and secrets masked
- [ ] Smallest root-cause fix, applied to every copy of the pattern; one regression test that fails before and passes after; existing tests pass
- [ ] Incident level explained in plain words; rollback or flag proposed first when users are hurt now
- [ ] No production write, restart, purge, migration, rollback or deploy without the user's yes; exact commands given
- [ ] I said what was verified locally and what must be checked live (URL, steps, expected result); "fixed on production" only with proof
- [ ] Damage listed read-only; cleanup planned with backup and yes; money through `payments-engineer`
- [ ] Short incident note offered with one prevention step; other findings in "next steps", not in the files
