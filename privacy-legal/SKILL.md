---
name: privacy-legal
description: Makes an AI-built app handle personal data lawfully, with the legal pages it needs, sized to the project, for Egypt, Gulf and EU users. ALWAYS use it, even for a quick question, when a customer asks to delete their data, the user needs a privacy policy, terms, cookie banner or returns page, Google Play rejected the app over account deletion, data leaked and the user asks what the law requires, or they want to message a bought list. Covers a data inventory from code, Egypt PDPL 151/2020, Consumer Protection Law 181/2018, GDPR, cookie consent, retention, deletion and export, marketing consent, transfers abroad and breach duties. Also use for privacy reviews before launch. Not needed for leaked keys (security-engineer), wiring analytics (analytics-engineer), store forms (mobile-engineer) or contracts and disputes (a lawyer). Triggers include "privacy policy", "terms", "GDPR", "cookie banner", "delete my data", "سياسة الخصوصية", "شروط الاستخدام", "امسحوا بياناتي", "قانون حماية البيانات", "سياسة الاسترجاع".
---

# Privacy & Legal: handle people's data lawfully, say honestly what you do, and give the app the pages it needs

AI usually treats privacy as one page: it pastes a generic privacy policy that lists data the app never collects and forgets the five services that really receive it; puts Meta Pixel and GA4 in the layout so they track before anyone agrees; builds a cookie banner with only "Accept"; logs `req.body` with phones and addresses; sends customers' names and addresses to an AI API without saying so; has no way to delete an account, or deletes the user row and leaves the email in Resend and the person in PostHog; keeps OTP codes and logs forever; invents a company address and an article number; and writes "we are fully compliant". This skill makes you handle personal data the way a careful privacy engineer would, **sized to what data the app really holds and where its users are**.

Five principles drive every decision:

1. **Facts from the code, then words.** Build the data inventory from schema, forms, env var names and third-party calls first; every page and answer is written from it. A template that doesn't match the code is wrong, however professional it sounds.
2. **Collect less, keep less.** Data you never stored can't leak, be requested or need a licence. Every field needs a feature that uses it today and a retention period with a job behind it.
3. **Rights that actually work.** Deletion and export reach the database, the files and every processor; what must be kept (invoices) is de-linked and the reason is stated.
4. **Honest and checkable.** Say what was done and what is left; never claim the app "is compliant"; never invent a law article, fine, deadline, authority or company detail. Name the law, cite what was verified, and say "verify the current text" when unsure.
5. **Practical draft, not legal advice.** Say once, plainly, that a lawyer should review it before relying on it when there is real legal exposure; don't bury every answer in disclaimers and don't refuse.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "What do we need legally before launch? / Does GDPR apply to us? / Do we need a DPO?" | Ask, pick the privacy level, list what applies now and what doesn't, write the decisions down |
| **Build** | "Write our privacy policy and terms / add account deletion / data export / a cookie banner / returns page / marketing consent" | Data inventory first, then build following the matching reference, then the self-check |
| **Review** | "Check our privacy before launch / راجع الخصوصية" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "A customer asked to delete her data / Google Play rejected us for account deletion or Data safety / we leaked data, what do we legally have to do / the cookie banner is illegal or annoying / customer wants a refund and our policy says nothing" | Find what's missing, fix it, add the guard (job, check, page) that would have caught it |

For a small change (one more field in the policy, a new processor) keep it light: update the inventory line, the policy section, the version and date.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Personal data:** migrations, `prisma/schema.prisma`, Drizzle/Mongoose models for email, phone, name, address, birth date, gender, national ID, IP, location, avatar, notes; which fields are optional and which feature uses them.
- **Forms:** signup, checkout, profile, contact, newsletter (what's asked, any pre-ticked checkbox).
- **Third parties:** `package.json` and `.env.example` variable **names** (never values): Supabase, Vercel, Resend, Twilio, WhatsApp, Paymob, Fawry, Stripe, PostHog, GA4, Meta Pixel, TikTok, Hotjar, Clarity, Sentry, OpenAI/Anthropic, Cloudinary, Algolia, Google Drive/S3 backups.
- **Scripts in the layout:** `app/layout.tsx`, `pages/_app.tsx`, `_document.tsx`: tags loaded before or without consent; the cookie banner component and its buttons. **Widgets and embeds too:** live-chat widgets (including the Facebook chat plugin), YouTube and Google Maps iframes, Google Fonts loaded from Google's servers.
- **Server-side ad events:** Meta Conversions API, TikTok Events API, Google enhanced conversions, server-side GTM calls in order webhooks or jobs (what identifiers they send, and whether consent is checked).
- **What each processor receives:** `identify(...)` properties, contacts created in the email provider, AI prompts, error-tracking context.
- **Rights:** a delete-account route/action, export route, `deletion_requests` log; cascades from users to orders.
- **Retention:** `expires_at` on OTP/tokens, cleanup jobs (`pg_cron`, Vercel Cron), log retention settings, backup rotation.
- **Logs:** `console.log`/logger calls with `req.body`, user objects, email, phone, token.
- **Legal pages:** `/privacy`, `/terms`, `/cookies`, returns, shipping, seller info routes; language, version and date.
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## Privacy profile` (and `## Security profile`, `## Analytics profile`, `## Messaging profile`). If it exists, use it and skip Step 2.

Then run [`scripts/privacy-check.mjs`](scripts/privacy-check.mjs) (read-only, Node only). It gives candidates, not verdicts: read the code behind each one. What the live dashboards hold (regions, retention settings, DPAs signed) can't be seen from the repo.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan, Build of legal pages and Review: ask first. Fix: if the cause is visible (no delete route, tags before consent), **say it and fix it first**, ask after.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; "Other" is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line.

Pick the most useful 4 from this pool:

1. **Where users are** — "Where are your users?" Options: Egypt only · Egypt + Gulf (Saudi/UAE) · Also Europe (we sell or market there) · Worldwide
2. **Sensitive data** — "Does the app store any of these?" Options: None of these · Health or medical · Financial (bank details, salaries, credit) · Children under 15 or national IDs
3. **Company details for the pages** — "Who appears as the owner on the legal pages?" Options: A registered company (I'll send name, address, commercial register and tax numbers) · A sole trader with a commercial register · Not registered yet · Not sure
4. **Marketing** — "Do you send offers or promotions?" Options: No, only order/account messages · Email newsletter · WhatsApp or SMS offers · Ads with Meta/TikTok pixels
5. **What you sell** — "Do customers pay for physical products delivered to them?" Options: Yes, an online store · Services or bookings · Digital products or subscriptions · Nothing is sold
6. **Returns** — "What returns policy do you want (the law sets a minimum)?" Options: The legal minimum · More generous (free returns, longer period) · Exchange only for some items · Help me decide
7. **Languages** — "Which languages should the legal pages be in?" Options: Arabic only · Arabic + English · English only
8. **Business customers** — "Do companies buy from you and ask for privacy documents?" Options: No · Yes, they ask for a DPA or security questionnaire · Not yet, maybe soon

If the user can't be asked or doesn't know: state the assumed answers in one line and continue. Assume **users in Egypt only, no sensitive data, company details unknown (placeholders), order/account messages only, Arabic pages (English too if the app UI has English), legal-minimum returns for stores, no B2B customers, Privacy level Basic (Standard if it's a store, takes payments or uses analytics/ads pixels)**.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## Privacy profile
- Privacy level: Basic | Standard | Regulated   (decided YYYY-MM-DD)
- Users: Egypt (+ KSA shipping planned); EU: not targeted
- Personal data: name, phone, email, address; no national ID, no birth date (removed)
- Processors: Supabase (region …), Vercel, Resend, Paymob, PostHog (EU cloud), Cloudinary; list in docs/privacy/data-inventory.md
- Pages: /privacy, /terms, /cookies, /returns, /shipping, /seller (Arabic + English), version 1.0, updated YYYY-MM-DD
- Consent: banner opt-in for analytics/ads; marketing checkbox per channel; consents table
- Rights: in-app delete + export (JSON), deletion_requests log, processors cleaned
- Retention: OTP 10 min, logs 30 d, carts 60 d, backups 30 d, invoices per accountant
- Open legal questions for a lawyer: PDPC licence and DPO, transfers abroad
- Always use the `privacy-legal` skill when adding personal data, a processor, tracking, marketing or a legal page.
```

---

## Step 3 — Pick the privacy level

Sized by **what personal data the app holds, who its users are and where**, not by how "serious" the company wants to look. Write it as `Privacy level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Basic: we list exactly what data the app keeps and who gets it, write an honest privacy policy and terms from that list, add a working 'delete my account' button and keep phone numbers out of the logs"); never the bare label.

| Privacy level | When | What it includes |
|---|---|---|
| **Basic** | Small app, few personal fields, one country, no tracking pixels | Data inventory, privacy policy + terms, account deletion (DB + files + processors), no PII in logs, marketing only with consent, OTP/token expiry, the Egyptian licence/DPO/transfer questions listed for a lawyer |
| **Standard** | A store, payments, analytics or ads pixels, or users in several countries | Basic + cookie banner rules (opt-in, reject as easy as accept), retention table with jobs, data export, processors list with countries, returns/shipping/seller pages, breach note, consent records, Arabic + English pages |
| **Regulated** | Health, financial or children's data, EU users at scale, or business customers asking for a DPA | Standard + ROPA and DPAs, DPIA for risky processing, licences/registration with the regulator handled with a lawyer, DPO appointed, transfer safeguards, audit trail of consents and deletions |

The Egyptian PDPL's licence, DPO and cross-border duties are written for every controller, not only big ones: at every level, **name them and hand them to a lawyer**; don't promise the user they don't apply. Name the trigger that moves the level up (e.g. "when you start shipping to Saudi Arabia or adding a health questionnaire, it becomes Regulated").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Laws, deadlines, regulators and sources in [references/laws-and-duties.md](references/laws-and-duties.md); the data inventory, privacy policy, terms, cookie banner and store pages in [references/legal-pages.md](references/legal-pages.md); deletion, export, retention, consent records, PII in logs/AI and the breach note in [references/rights-retention-consent.md](references/rights-retention-consent.md). **Read the matching reference before writing, and the laws reference before naming any law, deadline or duty.**

### 1. Data inventory from the code

**Why:** a policy that doesn't match the code is false, and missing processors are what regulators and app stores catch.

**Do:** one table: data · where stored · purpose · basis · who receives it (processor + country) · how long · deleted how. Built from schema, forms, env var names and the actual calls. Mark what you couldn't see (shipping company, manual exports) and ask. Flag fields with no feature behind them.

**Verify:** every processor in `package.json`/env names appears in the inventory and the policy; nothing in the policy is missing from the code.

### 2. Collect less, and keep personal data out of logs, analytics and AI prompts

**Why:** most privacy harm comes from data nobody needed: a national ID "just in case", phones in logs, emails as analytics properties.

**Do:** **no national ID, exact birth date, precise location or full card number unless a feature needs it** (card data never touches the app: `payments-engineer`); masked email/phone in logs, never `req.body`, tokens or passwords; analytics identified by internal id only; AI prompts stripped of names/phones/addresses and the provider named in the policy (`ai-features-engineer` builds the feature). **Dev, staging and the AI's context run on seed data, never a production copy by default**; a bug that needs real rows gets only those rows, anonymized, kept out of git and deleted after. **Children's photos and names** stay private to the school's guardians unless a guardian gave separate consent. Details: [references/rights-retention-consent.md](references/rights-retention-consent.md) §8–9.

**Verify:** grep of logs and analytics calls shows no raw email/phone/body; unused fields removed or justified.

### 3. Privacy policy and terms

**Why:** the pages are the promise; a wrong promise is worse than a short true one.

**Do:** written from the inventory, in the users' language(s) (Arabic for Egypt, English if used), plain words, **version and "last updated" date**, Egyptian PDPL named (no article numbers), GDPR only when in scope. **Company name, address, commercial register, tax number and contact email are placeholders (`[اسم الشركة]`) plus a question**, never invented. Terms never contradict consumer law (no "no refunds"). Material changes are announced.

**Verify:** every processor and data type in the policy matches the inventory; placeholders listed for the user; pages linked from footer, signup and checkout.

### 4. Consent: cookies, pixels and marketing

**Why:** pixels that fire before consent and bulk messages without opt-in are the most visible violations.

**Do:** **nothing non-essential (GA4, Meta/TikTok pixels, Hotjar, Clarity, PostHog with identifiers) runs before opt-in**; banner with **Accept all / Reject all equal on the first layer**, categories unticked, reopenable from the footer; the same opt-in for Egyptian users (verify the current text). Marketing: separate unticked checkbox per channel, sender identified, opt-out in every message, consent records kept. **Bought or scraped lists: no.** **Server-side ad events** (Meta CAPI, TikTok Events API) send identifiers only with the customer's stored consent; **widgets and embeds** load after consent or click-to-load; fonts self-hosted ([references/rights-retention-consent.md](references/rights-retention-consent.md) §4). `analytics-engineer` wires consent into the tools and `notifications-engineer` the unsubscribe; this skill sets the rules and writes the text.

**Verify:** a fresh visit with "Reject all" loads no tracking, widget or embed requests (Network tab); an order placed after "Reject all" sends no identifiers to an ad platform from the server; consents table has purpose, version and date.

### 5. Deletion and export that really work

**Why:** "delete my account" that leaves the email in the newsletter tool and the photo in storage is still a broken promise, and app stores reject apps without it.

**Do:** in-app button + web link; **identity check**; delete profile, addresses, files and the auth user; **anonymize and de-link orders; keep issued invoices and posted documents unchanged** (never disable their triggers) for the period set by law/your accountant; a customer who still owes money keeps a party record until settled (lawyer decides); remove the person from email provider, analytics, CRM, search index; retried steps and a `deletion_requests` log; backups expire on their schedule (say so). Export as JSON (+ CSV for orders) via the app or a short-lived link. **Guest customers (no account)** get a public request form that sends a one-time code to the phone or email on their orders and acts only on orders with that contact ([references/rights-retention-consent.md](references/rights-retention-consent.md) section 1).

**SaaS for businesses:** when a business customer leaves, you are its processor: the terms state the export (formats), the grace period and the deletion after it; the platform keeps only its own records about that customer (subscription invoices, contract, deletion log) ([references/rights-retention-consent.md](references/rights-retention-consent.md) section 10).

**Verify:** after deleting a test user, no row, file or processor record holds their email/phone except issued invoices kept as issued (and an open debt); export file contains their data and nobody else's.

### 6. Retention

**Why:** data kept forever is data that leaks forever.

**Do:** each data type has a period and a job: OTP codes and reset tokens (minutes, then deleted), audit logs (keep the user's ID, not their email or phone, so a deleted account leaves them anonymous; IPs in them follow the log period, removed without editing the audit row: `admin-dashboard` §3), logs (14–30 days, the same as `devops-engineer`), abandoned carts, inactive accounts, support messages, marketing consent records (3 years from the last message, Egypt), invoices (per accountant), medical records (kept after account deletion for the period the current medical rules require: ask a lawyer, never invent the years), driver location trails (short), backups (per `devops-engineer`'s rotation). The policy states the same periods.

**Verify:** each table with personal or secret data has an `expires_at`/cleanup job; the periods in the policy equal the configured ones.

### 7. Processors, transfers and the breach note

**Why:** most Egyptian apps store data outside Egypt (Supabase, Vercel, Resend, PostHog), which the PDPL treats as a cross-border transfer needing a licence; and after a leak, the clock is 72 hours.

**Do:** processors list with what each receives and its **country/region**; DPAs where available (most providers publish one); transfer question flagged plainly for a lawyer without alarm and without moving hosting on your own. A one-page breach note: who decides, how to assess, **notify the Personal Data Protection Center within 72 hours and affected people within 3 working days after** (Egypt; EU and Saudi deadlines in the reference), what to tell users, what to log. The technical leak response belongs to `security-engineer`.

**Verify:** every processor has a country; the breach note names a person and the deadlines with "verify the current text".

### 8. Store pages (Egypt e-commerce)

**Why:** Consumer Protection Law 181/2018 requires online sellers to show who they are and the full price before the order, and gives a return right AI stores usually ignore.

**Do:** seller page (name, address, phone, email, commercial register and tax card numbers: placeholders until given); prices including VAT and delivery fees before payment; returns page (return within **14 days of receipt** without a reason, **refund within 7 days** of the return, the exceptions that apply, who pays return shipping); shipping page (areas, times, fees, late delivery); complaints contact; Arabic first. Store policy may be more generous, never less. Refund flow is `payments-engineer`'s; this is the text.

**Verify:** each number on the returns page matches the reference (and is marked "verify the current text" in your reply); the seller page has no invented details.

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3.
2. Write what applies **now** (laws by name, at this level), what doesn't yet and the trigger that would make it apply; the open questions for a lawyer (PDPC licence, DPO, transfers).
3. List the user's own steps (company details, accountant's retention period, signing DPAs in dashboards, choosing a lawyer). Offer to save the profile.

### Build
1. Step 1, the data inventory, and the profile (ask if missing).
2. Read the matching reference; build **only the parts the request covers**, in this order: inventory → stop collecting unneeded fields (ask first) → PII out of logs → consent rules → deletion/export → retention jobs → pages from the inventory (Arabic first) → links in footer/signup/checkout. Gaps outside the request go in "next steps".
3. Run `scripts/privacy-check.mjs` again, then the self-check. Give `qa-engineer` the cases (delete a test user and search for their email everywhere; reject cookies and check the Network tab).
4. Tell the user what's left outside the code: fill placeholders, confirm retention periods with the accountant, have a lawyer review the pages and the PDPC licence/DPO/transfer questions.

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/privacy-check.mjs`](scripts/privacy-check.mjs), then read the real code behind each finding (the script can be wrong). Don't report what is already done right. A part that works (e.g. a deletion route that verifies the user, anonymizes orders, keeps issued invoices and removes the email contact) goes under **Already fine**; small hardening on it (a retry, a log) is one Low line there, not a Medium row in the table.
3. Report in the user's language:
   - **Profile** (2–4 lines: users and countries, personal data held, processors, privacy level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = harm × likelihood: card numbers/CVV stored or a public export of personal data are Critical; national ID stored plain or logged, tracking pixels before consent for EU users, personal data in logs, undisclosed personal data sent to AI providers, no way to delete an account are High; banner without reject, missing retention for OTP/logs, processors missing from the policy, no breach note are Medium; missing version/date, wording, translation are Low.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
- **A customer asked to delete her data:** verify identity → delete/anonymize per the deletion table (DB, storage, email provider, analytics) → keep issued invoices unchanged with the reason (an open balance or cheques: ask the lawyer what stays) → log the request → draft the reply in the customer's language → if no delete route exists, build it so the next request is one click. Answer fast; the exact Egyptian response deadline isn't confirmed, say so.
- **An employee asks an HR/payroll SaaS to delete or export their data:** the employer is the controller; remove the login from that tenant, forward the request about employee records to the tenant admin and log it; payroll and attendance records stay under the employer's retention (lawyer/accountant). **The police, prosecution, a court or the tax authority asks for data:** written official request, lawyer first, only what is named, exported with the audit trail, disclosure logged, related records preserved. Both: [references/rights-retention-consent.md](references/rights-retention-consent.md) §10-11.
- **Google Play rejected for account deletion / Data safety:** the data side here (in-app deletion, a web deletion page, the true list of collected and shared data); the form itself to `mobile-engineer`.
- **We leaked data, what do we legally have to do:** technical containment to `security-engineer` now; here: assess what data and whose, the 72-hour regulator notice and 3-working-day user notice (Egypt), EU/Saudi if relevant, a draft user message, the incident log, and **a lawyer today**.
- **The cookie banner is illegal / annoying:** tags behind consent, Accept/Reject equal, categories unticked, a smaller bar instead of a wall (`ux-designer` for looks).
- **Customer wants a refund and our policy says nothing:** apply the legal minimum to this customer now (return within 14 days of receipt, refund within 7 days of the return, unless an exception applies), then write the returns page; the refund flow to `payments-engineer`.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns how the app treats personal data and the legal pages it shows: the data inventory, privacy policy, terms, cookie and consent rules, store pages (returns, shipping, seller details), retention, account deletion and data export, processors and transfers, and the legal duties after a breach. Wiring consent into tracking stays with `analytics-engineer`, unsubscribe mechanics with `notifications-engineer`, the technical leak response with `security-engineer` and store forms with `mobile-engineer`. It drafts; a lawyer reviews anything with real legal exposure. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Not legal advice.** Say once, plainly, that this is a practical draft and a lawyer should review it before relying on it, for anything with real legal exposure (published legal pages, a breach, a regulator letter, a licence application, a B2B contract). Don't repeat it in every paragraph, and don't refuse to help.
- **Never claim the app "is compliant"** (with the PDPL, GDPR, ISO 27001, SOC 2 or anything else), and never write such a claim into a page. Say what was done and what is left.
- **Never invent law details:** no made-up article numbers, fines, deadlines or authority names, and no exact fine amounts in replies even from the reference (say "fines that can reach millions of pounds"). Use the facts in the laws reference or verify them with a web search; cite the law by name; say "verify the current text" when unsure.
- **Never write fake company details** into legal pages: name, address, commercial register, tax number, contact email and DPO stay as placeholders, and you ask for them.
- **Push back politely** on marketing to bought, rented or scraped contact lists, tracking before consent, collecting data "just in case", and oversized compliance programmes for a tiny team (full ROPA/DPIA for everything, ISO 27001/SOC 2 before any customer asks). Explain what applies now and the trigger for the rest, offer the right-sized version **as a plan, and ask before writing files**.
- **Never weaken security or tests to make something pass:** no deleting audit logs to "delete everything", no disabled RLS for an export script, no removed test because the deletion job changed counts.
- **Ask before** deleting real customer data in production, sending anything to customers or regulators, signing up for paid consent or compliance tools, or changing hosting regions. Never ask for passwords or keys in chat.
- **Stay inside the request.** Build what was asked, plus only what that part can't be safe without: a privacy policy needs the data inventory and placeholders for company details; a store's policy pages need the returns text; account deletion needs the identity check, anonymized orders and processor cleanup; a cookie banner needs scripts held back until consent. Data export, retention jobs, consent tables, a breach note, DPAs, ROPA/DPIA and an English version are next steps unless the user asked, the level needs them for that part, or the project already has them. Other gaps go in a short "next steps" list, not into the files.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`); say what to do instead.
- Explain each step in one line a non-expert understands ("a processor is any company that receives your customers' data to do a job for you, like Resend sending your emails"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] A data inventory exists from the code; the policy lists exactly its data types and processors (with countries), nothing invented, nothing missing
- [ ] Company details are placeholders with questions; no invented addresses, numbers or contacts
- [ ] Laws named correctly (Egyptian PDPL No. 151 of 2020, Consumer Protection Law No. 181 of 2018; GDPR only if in scope), no invented article numbers, fines or deadlines; "verify the current text" where unsure
- [ ] One plain "have a lawyer review this" note; no claim that the app is compliant
- [ ] No personal data in logs, analytics properties or AI prompts beyond what's needed and disclosed; no unneeded sensitive fields
- [ ] Tracking scripts, widgets and embeds only after opt-in, and server-side ad events only with stored consent; banner with equal Accept/Reject, unticked categories, reopenable (when the app has non-essential cookies)
- [ ] Account deletion reaches DB, files and processors; orders anonymized, issued invoices unchanged; identity check; backups note (when deletion was in scope)
- [ ] Retention periods match real jobs and the policy (when in scope)
- [ ] Store pages: seller identity, full prices with fees, returns per the consumer law (when it's a store)
- [ ] Pages in the users' language(s), with version and "last updated" date; privacy level explained in plain words; profile offered; lawyer questions and next steps listed, not built
