---
name: code-quality
description: Keeps an AI-built codebase easy to change months later, sized to the project. ALWAYS use it, even for a quick question, when the user says the code is messy, hard to change, "spaghetti", or every change breaks something else, asks to clean up or refactor the project, remove dead code or unused packages, set coding conventions, or asks about GitFlow, protecting main or adding SonarQube. Covers structure, duplicated logic, type safety (any, strict TypeScript), error handling, naming, dead code and dependencies, lint rules, team git workflow, quality gates and safe step-by-step refactoring. Also use to split a huge file or write conventions into CLAUDE.md. Not needed for reviewing a single diff or pull request for bugs (use /code-review) or tidying just-changed code (use /simplify). Triggers include "messy code", "branching strategy", "dead code", "unused packages", "coding conventions", "GitFlow", "SonarQube", "الكود مكركب", "نضّف الكود", "رتّب المشروع", "كل ما أغير حاجة حاجة تانية تبوظ".
---

# Code Quality: a codebase you can still change in six months

AI writes code that works today and hurts tomorrow: the same price logic in four files, `any` everywhere, empty `catch` blocks, an 800-line page that fetches, calculates and renders, a new pattern in every file, three date libraries. This skill makes you find **what will actually hurt the next change**, fix it in **small steps that keep behavior the same**, and write down a few conventions so the next AI session follows them.

Four principles drive every decision:

1. **Fix what blocks change, not what offends taste.** Duplicated business rules, lying types and swallowed errors cause bugs. Tabs vs spaces doesn't. Rank by "how likely is this to cause the next bug, and how bad".
2. **Behavior stays the same.** A refactor changes shape, not results. If behavior must change, say so and do it in a separate step.
3. **Small, reversible steps.** One concern per change, each one builds and passes checks. No big-bang rewrite of a working app.
4. **Write the rule down once.** A short "Code conventions" section in `CLAUDE.md` and a lint rule beat fixing the same mistake in every session.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Review** | "The code is messy / راجع الكود كله / what's wrong with this project's code?" (whole project or a folder) | **Read-only.** Report with evidence, then ask which fix to start with |
| **Refactor** | "Split this 600-line component / clean up `lib/orders.ts` / رتّب الصفحة دي" | Small safe steps on the named file or area, behavior unchanged, verified after each step |
| **Conventions** | "Set coding rules / make it consistent / عايز الـ AI يمشي على نظام واحد / GitFlow or not? SonarQube?" | Lint, format and `tsconfig` strictness by level, plus a `## Code conventions` section in `CLAUDE.md`; branching, `main` protection, PR and commit rules, quality gate ([team-workflow.md](references/team-workflow.md)) |
| **Cleanup** | "Remove dead code / unused packages / نضّف المشروع" | Find unused files, exports and dependencies, **prove** each is unused, list them, delete after the OK |

For a small request (one helper, one rename), keep it light: no questionnaire, no report. A single diff or PR checked for bugs is `/code-review`'s job; tidying only the code just changed is `/simplify`'s. Say so in one line if the user asks for that here.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Stack and size:** `package.json` (framework + version, scripts, dependencies), number of source files and lines, monorepo layout, Next.js app or pages router, separate backend (Express/NestJS).
- **Guard rails already there:** `tsconfig.json` (`strict`, `noUncheckedIndexedAccess`), ESLint config (`eslint.config.*`, `.eslintrc*`), Prettier/Biome, `lint`/`typecheck`/`test` scripts, CI running them, tests and how many.
- **Team workflow:** `git branch -a` (a long-lived `develop` beside `main` means GitFlow; only `main` and short task branches means GitHub flow; a `release/x.y` alone can be either), `.github/CODEOWNERS` (or root/`docs/`), `.github/pull_request_template.md`, `commitlint.config.*` or semantic-release/release-please config, `sonar-project.properties` or a Sonar step in CI, CodeQL/Semgrep workflows. Number of committers: `git shortlog -sn --since=6.months HEAD`.
- **Structure:** where data access lives (Prisma/Supabase calls inside components?), where business rules live, `lib/`/`utils/`/`helpers/` dumping grounds, `"use client"` on files that don't need it, feature folders vs type folders.
- **Patterns in use:** how data is fetched (fetch, axios, SWR, React Query, server actions), how input is validated (zod, yup, none), how errors are handled, how styles are written, default vs named exports. Note where there's more than one way.
- **Hot spots:** `git log --format= --name-only | sort | uniq -c | sort -rn | head -20` (files changed most often). A messy file nobody touches is low priority; a messy file changed every week is high.
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## Code quality profile` and `## Code conventions`. If they exist, use them and skip Step 2.
- Run [`scripts/quality-check.mjs`](scripts/quality-check.mjs) (read-only) if Node is available: it gives file:line candidates, not verdicts.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Review, Conventions and Cleanup: ask first. Refactor of one named file: only ask if the safety net (question 4) is unclear.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; an "Other" choice with free text is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line ("You already have strict TypeScript and ESLint in CI, so I'll build on that").

Pick the most useful 4 from this pool:

1. **Who works on it** — "Who changes this code?" Options: Just me, with AI · Me + 1–2 developers · A team (4+) · It will be handed to another developer/company
2. **How long it lives** — "How long will this app live?" Options: A quick MVP / experiment, may be thrown away · A real product with users, years · Long-lived with a team, many features coming
3. **What hurts most** — "What's the main pain?" Options: Every change breaks something else · I can't find where things are · Same bug fixed in many places · The project is slow to build / heavy with packages
4. **Safety net** — "If something breaks, how would you know?" Options: There are tests I trust · A few tests, not many · No tests, I click through the app · Not sure
5. **Strictness** — "How strict should the rules be?" Options: Only fix what blocks me (light) · Normal good practice (strict TypeScript, lint in CI) · Strict, enforced in CI for a team
6. **Scope** (if not named) — "Which part?" Options: The whole project · One folder or feature · One file I'll name · Only dead code and packages
7. **Big changes** — "May I move files or rename internal things?" Options: Yes, internal code only · Only inside the files I name · Ask me before each one
8. **Conventions file** — "Save the agreed rules for future AI sessions?" Options: Yes, in CLAUDE.md · Yes, in a separate CONVENTIONS.md · No

If the user doesn't know: assume **solo or small team, a real product, few or no tests, Standard maintenance level, internal moves allowed, public routes/API/DB untouched**. Say so in one line and continue. If no one can answer (non-interactive run), state the assumed answers in one line and continue.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## Code quality profile
- Maintenance level: Light | Standard | Strict   (decided YYYY-MM-DD)
- Team: solo with AI | 2–3 devs | team
- Safety net: typecheck + lint in CI; tests on lib/pricing, checkout (qa-engineer)
- Structure: feature folders under src/features/*; data access only in */server/*
- Known debt: app/dashboard/page.tsx (700 lines), 41 `any` in lib/api, moment + dayjs
- Always use the `code-quality` skill when refactoring, cleaning up, adding a dependency or changing conventions.
```

---

## Step 3 — Pick the Maintenance level

Sized by **who will change the code and for how long**, not by how big the app looks. Write it as `Maintenance level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Standard: a product with real users, so we turn on strict TypeScript and lint checks so mistakes are caught before they ship"); never the bare label.

| Maintenance level | When | What it means |
|---|---|---|
| **Light** | Solo MVP, experiment, may be rewritten after validation | Fix only what blocks the next change: duplicated business rules, swallowed errors, the one giant file you keep editing. Lint with defaults. No new tooling |
| **Standard** | A product with users, or 2+ developers | Light + `strict: true` (staged if needed), ESLint + Prettier (or Biome) with `lint`/`typecheck` in CI, zod at boundaries, no `any` in new code, files over ~400 lines need a reason, a `## Code conventions` section |
| **Strict** | Team, long-lived, handed over, regulated | Standard + boundary rules enforced by lint (no data access from UI, no cross-feature imports), dependency rules (approved list, one lib per job), ADRs for patterns (with `system-designer`), CODEOWNERS, dead-code check in CI. Handover: a README proven on a fresh clone, plus the license list |

Never jump a level because it's "best practice". Name the trigger that moves the project up (a second developer, paying users, a handover).

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Refactoring recipes are in [references/refactoring.md](references/refactoring.md), lint/tsconfig/conventions templates in [references/conventions.md](references/conventions.md), proving code unused in [references/cleanup.md](references/cleanup.md), git, reviewing a diff, upgrades, licenses and handover in [references/process.md](references/process.md), branching, protecting `main`, PRs, commit messages and SonarQube in [references/team-workflow.md](references/team-workflow.md). **Read the matching reference before changing code in that area.**

### 1. Structure and boundaries

**Why:** when a page fetches, calculates prices and renders, a change to any of the three risks the other two.

**Do:**
- **Three layers, even in a small app:** data access (Prisma/Supabase/fetch calls) → business rules (pure functions: prices, permissions, status changes) → UI. UI never talks to the database directly; business rules don't import React.
- Group by feature when the app has more than a handful of screens (`features/orders/{components,server,lib}`), not one giant `components/` and `utils/`.
- Next.js: server-only code in files marked `import 'server-only'`; `"use client"` only on the leaf components that need state or events, not whole pages.
- **Size signals, not laws:** a file over ~400 lines or a function over ~60 lines, a component with 8+ `useState`, or props drilled 3+ levels deep usually hides 2–3 jobs. Split by job, not by line count.
- **No import cycles, no barrel `index.ts` in app code** (import from the file): cycles break only in the production build, and a barrel imported by a client component can pull server code into the bundle ([references/cleanup.md](references/cleanup.md) section 5).
- Respect the architecture `system-designer` chose; this skill keeps code organized inside it.
- **Multi-tenant without RLS, at any level:** a lint rule lets only `src/platform/**` import the unscoped DB client, and a CI script fails on `$queryRawUnsafe` anywhere or raw SQL outside one reviewed folder ([references/conventions.md](references/conventions.md) section 3).

**Verify:** you can point to the one file that owns each business rule; no component imports the DB client.

### 2. Duplication and reuse

**Why:** the same rule in three places gets fixed in two. Copies drift, and then the app shows three different prices.

**Do:**
- **Business rules exist once** (price, tax, discount, permissions, status transitions, validation schemas). Duplicated rules are High severity, especially when the copies already differ: report the difference, because one of them is a live bug.
- **Rule of three for everything else:** two similar UI snippets are fine; extract on the third, and only if they change for the same reason.
- Don't build a "generic" helper with flags for every caller. A wrong abstraction is worse than a little duplication.
- Reuse what exists: search for an existing helper before writing one.

**Verify:** grep the rule's key terms (`* 0.14`, `discount`, `toFixed(2)`) and find one implementation, imported everywhere.

### 3. Types and contracts

**Why:** `any` and `as` turn TypeScript off exactly where data enters the app, so bugs reach users instead of the compiler.

**Do:**
- `strict: true` at Standard and up. On an existing project, turn it on **staged** (per folder, or fix errors in batches), never with a pile of `// @ts-ignore`.
- **Validate at the boundaries** (request bodies, form data, external APIs, `JSON.parse`, env) with zod/valibot and infer the type from the schema; inside the app, trust the types.
- No `any` in new code (`unknown` + narrowing); no `as` to silence an error; no `!` on values that can really be null. Each remaining one has a comment saying why.
- One shared type for each API contract, imported by both server and client; generated DB types (Prisma, Supabase) instead of hand-written copies, **regenerated in the same change as each migration** (`supabase gen types`, `prisma generate`); at Standard, CI regenerates them and fails on a diff, or `tsc` passes against the old columns.

**Verify:** `tsc --noEmit` passes; the count of `any`/`as any`/`@ts-ignore` went down, not up.

### 4. Error handling and logging

**Why:** an empty `catch` hides the bug until a user finds it, with no trace of what happened.

**Do:**
- **No empty `catch`, no `catch` that only `console.log`s and continues as if it worked.** Either handle it (retry, fallback, show an error state) or let it propagate to a boundary that does.
- Every promise is awaited or explicitly handled; no floating promises (`@typescript-eslint/no-floating-promises` at Standard).
- **Fetching in a React effect cancels the old request** (`AbortController` or an ignore flag), or better uses the project's data library or a Server Component; otherwise an older response overwrites the newer one. Derive values during render, not in an effect ([references/refactoring.md](references/refactoring.md) section 6).
- **Next.js `redirect()`/`notFound()` go after the try/catch**, never inside it: they work by throwing, so the catch swallows them and a saved form shows an error ([references/refactoring.md](references/refactoring.md) section 6).
- Known failures are typed (`NotFoundError`, a `{ ok: false, error }` result); unknown ones go to one logger/error tracker with context.
- Separate what's logged (details for developers) from what users see. The user-facing wording belongs to `ux-designer`; keeping secrets and personal data out of logs belongs to `security-engineer`.

**Verify:** grep for `catch {}` / `catch (e) {}` / `.catch(() => {})`: each one left has a comment explaining why ignoring is correct.

### 5. Naming and readability

**Why:** code is read far more than written; AI sessions also read it, and copy what they see.

**Do:**
- Names say what, not how: `calculateOrderTotal`, not `handleData2`. Booleans read as questions (`isPaid`, `hasAccess`).
- **Magic numbers and strings that carry meaning → named constants** in one place (`VAT_RATE`, `MAX_UPLOAD_MB`, status values as a union or enum). **Status groups too** (`OPEN_STATUSES`, `RELEASES_STOCK`): defined once and used by every filter, KPI and job, so a new status can't vanish from reports; changing the enum on live data is `devops-engineer`'s (push-to-deploy.md section 6).
- Comments explain **why**, not what. Delete commented-out code (git remembers it).
- Identifiers in one language (English), even when UI text is Arabic. Consistent casing per kind (components `PascalCase`, files per the project's rule).

**Verify:** a newcomer can guess what each file in a folder does from its name.

### 6. Dead code and dependencies

**Why:** dead code gets "fixed" and copied by the next AI session; every package is code you ship, update and trust.

**Do:** (how to prove "unused" in [references/cleanup.md](references/cleanup.md))
- Remove unused files, exports, components, routes-that-nothing-links-to (after asking) and commented-out blocks, **only with proof**: no import anywhere (including config, CSS, scripts, dynamic imports), build and typecheck pass after removal. Feature flags past their removal date are dead code too: remove the flag and the losing branch.
- **One library per job.** Two date libraries, two HTTP clients, two validators, two icon sets: pick the one used most, migrate the rest in a later step.
- No package for a one-liner the platform already does (`is-even`, `left-pad`, `uuid` → `crypto.randomUUID()`), but don't hand-roll real things (dates with time zones, validation, crypto).
- **One package manager and one lockfile**; upgrade **one major version at a time on a branch** with its official upgrade guide, then build, test and check the preview. Check the license before copying code or adding a package (GPL/AGPL in a closed app: flag it). Details in [references/process.md](references/process.md). Security advisories (`npm audit`) belong to `security-engineer`.

**Verify:** `npm ls <pkg>` shows nothing depends on a removed package; build + typecheck + tests pass.

### 7. Consistency and conventions

**Why:** AI copies the nearest example. Five patterns in the codebase means a sixth tomorrow.

**Do:** (templates in [references/conventions.md](references/conventions.md))
- **One way to do each common thing:** fetch data, validate input, handle errors, style components, export modules. Pick the one most of the code already uses unless it's harmful.
- Lint and format config committed and run in CI at Standard (`devops-engineer` owns the CI file; this skill picks the rules).
- **Write the decisions into a short `## Code conventions` section in `CLAUDE.md`** (10–20 lines, concrete: "Data access only in `src/server/`", "zod schemas in `*/schema.ts`", "no default exports except Next.js pages"). Future AI sessions read it first.
- Migrate old code to the convention when you touch it, not in one giant PR.
- **Team workflow, from the second developer on** ([references/team-workflow.md](references/team-workflow.md)): GitHub flow with short branches by default (trunk-based with flags for many deploys a day; GitFlow only for scheduled versioned releases or several supported versions); `main` protected with required CI checks, one review, no force push; small one-purpose PRs that say why and how they were tested; imperative commit subjects (Conventional Commits only when release tooling reads them). SonarQube or similar: the gate applies to new code, fails the pipeline, token is a CI secret, never suppress rules to pass; security scanners (CodeQL, Semgrep) go to `security-engineer`.

**Verify:** `npm run lint` and `tsc --noEmit` pass; the conventions section matches what the code actually does.

### 8. Safe refactoring

**Why:** a "cleanup" that changes behavior is just a new bug with a nicer diff.

**Do:** (step-by-step recipes in [references/refactoring.md](references/refactoring.md))
- **Safety net first:** typecheck, lint, existing tests. If the area has no tests and the logic matters (money, permissions), ask `qa-engineer` (or write a few characterization tests that pin today's behavior) before moving code.
- **One concern per step:** move, then rename, then simplify. Each step builds and passes checks; commit-sized.
- Keep public surfaces unchanged: exported names and props used elsewhere, routes and URLs, API shapes, DB columns, env var names. If one must change, it's a separate, announced change.
- **No big-bang rewrite.** Strangle instead: new code beside the old, move callers one by one, delete the old when nothing uses it.

**Verify:** same inputs give the same outputs (tests, or a manual check list for the screens touched); `git diff --stat` shows only the planned files.

---

## Mode workflows

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/quality-check.mjs`](scripts/quality-check.mjs), then read the real code: confirm every finding before reporting it (the script is a heuristic and can be wrong). Look at hot spots first.
3. Report in the user's language:
   - **Profile** (2–4 lines: stack, size, safety net, Maintenance level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first:** what will break on the next change and why, and the smallest fix. Severity = chance it causes a bug × damage × how often that code changes. Divergent copies of a price rule are High; inconsistent quotes are Low.
   - A suggested order: safety net, then the top 3 fixes, each a small step.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Refactor
1. Step 1 for the named area: who imports it (grep), what's public, what tests cover it. Run typecheck/lint/tests to get a baseline.
2. Write a short plan (3–7 steps, each one concern) and say what stays the same (exports, props, routes, results).
3. Do one step, run the checks, repeat. If something fails, fix or revert that step before going on.
4. Summarize: what moved where, what was checked, anything that still needs a manual click-through.

### Conventions
1. Step 1 (list the patterns in use with counts) → Step 2 → Step 3.
2. Propose one choice per topic (fetch, validation, errors, exports, styling, folders) with the reason "most of the code already does this" or why not. Ask before adding tools.
3. Write the config by level (lint, format, `tsconfig`), a staged plan if `strict` is off, and the `## Code conventions` section. If the user asked for conventions, writing this section is the deliverable: save it and show the text. Otherwise show it first and ask before saving to `CLAUDE.md`.
4. Don't rewrite the codebase to match: list the files that differ as follow-ups.

### Cleanup
1. Run the script and a dedicated tool if available (knip, depcheck; ask before installing), then **prove each candidate**: grep the name everywhere (code, config, CSS, `package.json` scripts, dynamic imports), check framework conventions (Next.js route files, `middleware.ts`, config files are used without an import).
2. **List what will be deleted**, with the proof for each, grouped: safe / probably unused / unsure. Unsure items stay.
3. After the user's OK: delete in small batches (files, then exports, then packages), run build + typecheck + tests after each.
4. Report what was removed and what was kept and why.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns how easy the code is to change: structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions. Bugs in a single diff belong to the built-in `/code-review`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never change behavior during a refactor without saying so.** If you find a bug while refactoring (e.g. two price copies disagree), report it and fix it as a separate, announced step after the user picks which behavior is right. Small side effects count too: state that now resets, markup that moved into another component, a changed default. List each one in the reply.
- **No big-bang rewrites.** Even when asked ("rewrite it all from scratch with clean architecture"), explain the risk in one line, propose an incremental plan, name what would justify a rewrite, and let the user decide.
- **Prove "unused" before deleting** (search, build, tests) and **list what will be deleted first**. Deleting files or packages waits for the user's OK.
- **Don't rename or move public surfaces as "cleanup":** routes and URLs, exported API used by other apps, API response shapes, DB tables/columns, env var names. Those are separate, planned changes.
- **Don't add an abstraction for one use**, a new library for a one-liner, or a new pattern beside an existing one.
- **Never weaken checks to make something pass:** no `@ts-ignore`, `@ts-nocheck`, `as any`, `eslint-disable`, skipped or deleted tests, removed security checks (auth, RLS, validation) or `--no-verify` to get green, and no switches in config (`ignoreBuildErrors`, `ignoreDuringBuilds`, `strict: false`, files dropped from `tsconfig`) or installs with `--legacy-peer-deps`/`--force`. Fix the cause or pin compatible versions; flag existing ones in a Review.
- **Git is the safety net.** Before a multi-file change, check `git status`: no repo or no private remote → offer one; uncommitted work → offer a checkpoint commit; risky work on a branch. **Never run `reset --hard`, `checkout -- .`, `restore .`, `clean -fd`, `stash drop`, `branch -D`, `push --force` or a history rewrite without the user's yes**: they delete work for good.
- **Before a commit or push, show `git diff --stat` and a line per file**, naming risky files (migrations, RLS, auth/middleware, env and config, `package.json`/lockfile, payments, deleted files or tests) and anything beyond the task ([references/process.md](references/process.md) section 2).
- **Ask before** adding a dependency or tool (ESLint plugins, knip, Biome), a paid service (e.g. SonarQube Cloud, Code Climate), moving many files, or turning on `strict` across the project.
- **Stay inside the request.** Change what was asked, plus only what that part can't be safe without (a check run after a refactor). Other problems you notice go in a short "next steps" list, not into the diff.
- Explain each step in one line a non-expert understands. Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Findings come from the real code (script hits confirmed), ranked by "will cause the next bug", with file:line
- [ ] Every business rule I touched exists once; divergent copies were reported, not silently merged
- [ ] Behavior unchanged: same exports, props, routes, API shapes, DB columns; any intended change announced separately
- [ ] Each step was small and passed typecheck/lint/tests (or I said exactly what couldn't be run and what to click through)
- [ ] No new `any`, `as`, `@ts-ignore`, empty `catch` or `eslint-disable`; no check weakened (in code, config or install flags)
- [ ] Checkpoint commit or branch before a big change; no destructive git command without a yes; the diff was summarized with risky files named
- [ ] Nothing deleted without proof and the user's OK; the deletion list was shown first
- [ ] Team workflow sized to the team and release style (no GitFlow for one live version); `main` protection listed for the owner to set; any quality gate is on new code, required (or informational with a date to require it), token in CI secrets
- [ ] No new dependency, tool or abstraction without a reason and the user's OK
- [ ] Conventions written down (or offered) in `CLAUDE.md` and they match the code
- [ ] Maintenance level explained in plain words; profile saved or offered; other problems in "next steps"
