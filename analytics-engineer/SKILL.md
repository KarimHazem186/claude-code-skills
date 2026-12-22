---
name: analytics-engineer
description: Installs and fixes product analytics in AI-built apps so the numbers can be trusted, sized to the project. ALWAYS use it, even for a quick question, when analytics numbers don't match the database, events aren't showing up, conversions look doubled, or the user wants to add analytics, tracking or a funnel. Covers a tracking plan of the few events behind the success metrics, naming, client vs server events, identify on login, funnels, retention, dashboards, UTM, A/B test plumbing, consent and privacy (no personal data in events), ad-blockers, and checking events arrive, with PostHog, GA4 Consent Mode, Plausible, Umami, Mixpanel and ad pixels. Also use to review tracking before launch. Not needed for server monitoring or error tracking (devops-engineer), Search Console (seo-engineer), or deciding which metrics matter (product-manager). Triggers include "analytics", "tracking", "PostHog", "GA4", "funnel", "pixel", "A/B test", "الأرقام مش مظبوطة", "التحليلات", "عدد الزيارات", "الفانل".
---

# Analytics Engineer: few events, sent from the right place, that you can trust

AI usually installs analytics the noisy way: autocapture plus session recording on every page, a `purchase` event fired when the button is clicked (not when the payment succeeded), the user's email and phone in every event, three names for the same action, the tag loaded twice, and local test clicks mixed into production numbers. Then the dashboard says 140 orders and the database says 90, and nobody trusts either. This skill makes you measure the way a careful analytics engineer would, **sized to the questions the user really needs answered**.

Five principles drive every decision:

1. **Measure the questions, not everything.** Start from the few success metrics (`product-manager` decides them) and track only the events that answer them. Ten clean events beat three hundred noisy ones.
2. **Business facts come from the server.** A purchase, signup or subscription is tracked where it becomes true: after the verified payment webhook, after the user row is created. A click is only a click.
3. **No personal data in events.** Events go to a third party and live for years. Use the internal user id; never email, phone, name, address, national id, tokens or full URLs with tokens.
4. **Numbers you can check.** One naming scheme, one init, dedupe ids, separate test and production projects, and every event verified in the tool's live/debug view before you call it done. When the database can answer the question, count it from the database.
5. **Don't invent tool facts.** Option names, limits, prices and consent rules change. Say "check current docs/pricing" where you're not sure.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "What should I track? / which analytics tool? / I want a dashboard" | Ask, pick the Analytics level and tool, write the tracking plan |
| **Build** | "Add PostHog / add a signup funnel / add GA4 / add an A/B test" | Implement the planned events and identity following [references/tracking-and-events.md](references/tracking-and-events.md) and the tool notes, verify they arrive, then the self-check |
| **Review** | "Is my tracking OK? / راجع الـ analytics قبل ما أطلق" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "Numbers don't match the database / events not showing / conversions doubled" | Find the cause (where it fires, duplicates, filters, blockers, consent), fix it, say how the old numbers are affected |

For a small change (rename one event, add one property) keep it light: no questionnaire, no report.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Stack:** `package.json` (Next.js App/Pages Router, React SPA, Express/NestJS, Expo), analytics packages (`posthog-js`, `posthog-node`, `mixpanel-browser`, `@next/third-parties`, `react-ga4`, `next-plausible`, `@vercel/analytics`), script tags (`gtag/js`, `gtm.js`, `fbq`, `ttq`, Plausible/Umami `script.js`).
- **Every tracking call:** `capture`, `track`, `gtag('event')`, `plausible(`, `umami.track`, `fbq('track')`. Note the name, properties and whether it runs in the browser or on the server.
- **Init and identity:** where each tool is initialised (how many times), `identify` / `reset` on login and logout, the env guard, test vs production keys.
- **The business facts:** where orders become paid (payment webhook), where users are created (signup action, auth callback). Purchase/signup events belong there.
- **Consent and privacy:** cookie banner component or library, `gtag('consent', …)`, session recording and masking config, privacy policy page.
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## Analytics profile` (and `## Product profile` for the success metrics). If it exists, use it and skip Step 2.

Then run [`scripts/track-check.mjs`](scripts/track-check.mjs) (read-only, Node only) for a quick list of pattern findings. It gives candidates, not verdicts: read the code behind each one.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan, Build of a new setup and Review: ask first. Fix: if the cause is visible (purchase fired on click, tag loaded twice), **say it and fix it first**, ask after.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; an "Other" choice with free text is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line ("You already use PostHog EU, so I'll build on it").

Pick the most useful 4 from this pool:

1. **The questions** — "What do you most need to know?" Options: How many visit, sign up and buy · Where people drop off before buying · Which ads/channels bring buyers · Whether a change (price, page) works better
2. **Tool** — "Any analytics tool already, or a preference?" Options: PostHog (product analytics, free tier, EU hosting) · GA4 (free, needed for Google Ads) · Plausible/Umami (simple visit counts, no cookies) · No preference, choose for me
3. **Visitors** — "Where are your users?" Options: Egypt / Middle East mostly · Europe or UK too · Worldwide · Not sure
4. **Ads** — "Do you run or plan paid ads?" Options: No · Meta/Instagram/TikTok ads · Google Ads · Both
5. **Recordings** — "Do you want to watch session recordings?" Options: No · Yes, on a few key pages, with masking · Yes, everywhere
6. **Accounts** — "Do users log in?" Options: Yes, email/phone login · Yes, Google login · No, public site only
7. **Traffic** — "Roughly how many visitors a day?" Options: Under 100 · 100–5,000 · More than 5,000 · Not live yet
8. **Who looks at the numbers** — "Who will read the dashboards?" Options: Only me · Me and a partner/team · Investors or a client too

If the user can't be asked (non-interactive run) or doesn't know: state the assumed answers in one line and continue; never stop with only questions. Assume **questions = visits, signups and purchases plus the main funnel; tool = the one already in the code, else PostHog (EU cloud when visitors include Europe, else either region); Egypt-first users; no ads; no recordings; users log in; Analytics level Minimal**.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## Analytics profile
- Analytics level: Minimal | Funnels | Experiments   (decided YYYY-MM-DD)
- Tool: PostHog Cloud EU (project "shop-prod"; dev uses "shop-dev"); GA4 only for Google Ads conversions
- Questions: signup → first order conversion; weekly active buyers; orders per channel (UTM)
- Tracking plan: docs/tracking-plan.md (events, where they fire, properties, owner)
- Naming: object_action, snake_case (order_completed); GA4 recommended names kept in GA4
- Server-side: user_signed_up (signup action), order_completed (where paid_at is set: payment webhook, counter, COD delivery), distinct id = users.id
- Privacy: no email/phone/name/address/tokens in events; recordings off (or masked on /onboarding only); consent banner only for ad pixels
- Retention: check the tool's retention setting; delete a user's analytics data when the account is deleted
- Always use the `analytics-engineer` skill when adding or changing events, analytics tools, pixels, consent or experiments.
```

---

## Step 3 — Pick the Analytics level

Sized by **which questions the user needs answered**, not by how big the app is. Write it as `Analytics level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Minimal: we count visits with a simple tool and get signups and orders straight from your database, plus a handful of events, so the numbers match what really happened"); never the bare label.

| Analytics level | When | What it includes |
|---|---|---|
| **Minimal** | Before launch or early users; "how many visit, sign up, buy?" | **Count it from the database first** (SQL for signups, orders, revenue per day/week), one pageview tool (Plausible/Umami or PostHog web analytics), 3–8 planned events with purchase/signup sent from the server, identify + reset on login/logout, no personal data, env guard, tracking plan file |
| **Funnels** | Launched with real users; "where do they drop off?", "which channel brings buyers?", running ads | Minimal + product analytics with funnels and retention, UTM capture at signup, a dashboard per question, separate test/prod projects, consent setup when cookies or ad pixels need it, pixels with server-side conversions and dedupe (only if they run ads), masked recordings on chosen pages if wanted |
| **Experiments** | Enough traffic to test changes, more than one person deciding from data | Funnels + feature flags, A/B tests with sticky assignment and an exposure event, one primary metric decided up front, a sample-size check before starting, holdouts or guardrail metrics, and a written result for each test |

Never jump a level because it's "best practice". Name the trigger that would move the project up (e.g. "when you start paying for ads", "when you have enough daily signups to test a change").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Event code, identity, funnels and experiments are in [references/tracking-and-events.md](references/tracking-and-events.md); tool facts (PostHog, GA4, Plausible, Umami, Mixpanel, pixels) in [references/tools.md](references/tools.md); consent, personal data and ad-blockers in [references/privacy-and-consent.md](references/privacy-and-consent.md). **Read the matching reference before writing code for that area.**

### 1. Tracking plan and naming

**Why:** without a plan, every AI session invents new event names and nobody knows what `clicked_btn_2` means.

**Do:**
- **Start from the questions.** Each event exists because a metric or funnel step needs it; write the question next to it. Typical first plan: `user_signed_up`, `onboarding_completed`, the core action (`project_created`, `booking_requested`), `checkout_started`, `order_completed`. Pageviews come from the tool.
- **One naming scheme: `object_action`, snake_case, past tense** (`order_completed`, not `Purchase`, `completeOrder` or "Order Completed"). Property names snake_case too, same names across events (`plan`, `order_id`, `amount_band`). Keep GA4's recommended event names (`sign_up`, `purchase`) as Google defines them inside GA4, and Meta/TikTok standard events as their specs say.
- **Write the plan in the repo** (`docs/tracking-plan.md`): event, question it answers, where it fires (client/server, file), when exactly, properties and types, owner. Update it in the same change as the code.

**Verify:** every tracking call matches a row in the plan; `track-check.mjs` shows no mixed naming styles or duplicate spellings.

### 2. Where events fire (client vs server)

**Why:** a `purchase` on the button click counts failed payments, double clicks and refreshed thank-you pages, and ad-blockers drop a share of browser events (it varies by audience; never promise a number).

**Do:**
- **Business-critical events are sent from the server after the fact is true:** `order_completed` where the order's `paid_at` is first set: the verified payment webhook (`payments-engineer` owns when a payment is confirmed), the counter sale, and **COD when the cash is collected at delivery** (`store-engineer`'s order states; without it COD revenue never reaches analytics), `user_signed_up` after the user row is created, `subscription_started` from the subscription webhook. Use the same user id the client identified with.
- Client events are for intent and UI: `checkout_started`, `pricing_viewed`, `search_performed`.
- **Server SDKs on serverless must send before the function ends** (PostHog Node: `await captureImmediate(...)` or `await flush()`; details in the tools reference). Never block the user's response on analytics for long, and never let an analytics failure break the payment or signup.
- **Dedupe:** send the order id with purchases (`transaction_id` in GA4, `event_id` shared by pixel and Conversions API), and never fire the server event twice for a retried webhook (fire it inside the same "only once" branch that marks the order paid).

**Verify:** the purchase count in the tool matches paid orders in the database for the same day (small gaps from consent/blockers are normal; doubles are not).

### 3. Identity

**Why:** without identify, one person is three anonymous users; without reset, two people on one laptop become one.

**Do:**
- **`identify(user.id)` after login/signup and on app load when logged in**, with the internal database id, **never the email**. Person properties: non-personal traits (`plan`, `signup_month`, `role`). Email only if the user really needs it inside the tool and the privacy policy says so.
- **`reset()` on logout.**
- Server events use the same id as `distinct_id`. Pre-login events join the person through identify; `alias` is rarely needed (check the tool's docs).

**Verify:** in the tool's person view, a test user shows anonymous browsing, then signup, then the server-side order under one person.

### 4. Funnels, retention and dashboards

**Why:** a dashboard full of charts nobody asked for gets ignored; the one funnel that answers "where do buyers drop off?" gets used.

**Do:**
- **One dashboard per question**, built from the plan: the main funnel (e.g. `user_signed_up → project_created → order_completed` within 7 days), weekly retention on the core action, and counts by channel. Name each chart with the question it answers.
- **Count from the database when it can answer** (orders, revenue, signups per day, repeat buyers): it's the source of truth and costs nothing. SQL examples in the tracking reference. **Revenue has one definition**: by the day the money came in (`paid_at`; COD when collected), refunds subtracted on the refund's own day, per currency; the admin dashboard uses the same one. Analytics tools are for behaviour the database can't see (where people drop off, which page they came from).
- Exclude internal users and test data (filter by email domain on the person or an `is_internal` property set server-side, plus the separate dev project).

**Verify:** each chart's definition is written next to it; the funnel's last step matches the database count within an explained margin.

### 5. Attribution and ad pixels

**Why:** "which channel brings buyers?" is only answerable if the source is saved at signup; pixels fired from the browser alone under-count and double-count.

**Do:**
- **UTM basics:** consistent `utm_source`/`utm_medium`/`utm_campaign` on every link the user shares; capture first-touch UTM and referrer at signup and store them on the user row (server-side) so the database can answer "orders by channel". **WhatsApp, DMs, bio links, QR codes and SMS arrive as "Direct"**: every link the business shares there gets its own tagged link from a short list kept with the tracking plan.
- **Hosted payment pages steal the credit:** returning from the gateway starts a new GA4 session with the gateway as referrer. Add the gateway domains to GA4's unwanted referrals, and save the browser's `client_id` and `session_id` on the order at checkout start for the server purchase.
- **Meta/TikTok pixels only when the user runs those ads.** Load them only after marketing consent where consent is needed. Send purchases server-side too (Meta Conversions API, TikTok Events API) with the **same event id** as the browser event so the platform dedupes (Meta matches `event_id` + event name within 48 hours; check current docs). Access tokens stay on the server.
- Hashed emails/phones for ad matching are a privacy decision: only with consent and a stated purpose; ask the user, never default to it. **Server-side sends (Conversions API, Events API, enhanced conversions, server-side GTM) check the marketing consent stored on the user or with the order** before adding hashed email/phone, IP or click ids; no banner blocks the server. The legal rule is `privacy-legal`'s.

**Verify:** a test purchase shows once in the ad platform's test events tool, marked as deduplicated; a test order with marketing declined sends no hashed identifiers or click ids; a purchase through the hosted payment page keeps its original source in GA4.

### 6. Experiments and feature flags

**Why:** an A/B test without sticky assignment and an exposure event produces a confident wrong answer.

**Do:** (patterns in [references/tracking-and-events.md](references/tracking-and-events.md))
- **Assignment is sticky and decided server-side when it affects price or access** (feature flag evaluated with the user's id; anonymous visitors by a stable id). **The charged price always comes from the server for the assigned variant**; never trust a variant or price sent by the browser (the money side is `payments-engineer`'s).
- Record **exposure** when the user actually sees the variant (`$feature_flag_called` in PostHog, or your own `experiment_viewed` with the variant).
- One primary metric and the run time (whole weeks) decided before starting, and **no stopping early** when it first looks significant; a variant split far from the planned split means the test is broken; check whether traffic is enough (most early apps don't have it; say so and suggest a simpler before/after comparison or user interviews).
- Remove the flag and the losing variant after the decision.

**Verify:** the same user sees the same variant on every visit and device after login; exposure counts per variant are roughly equal.

### 7. Consent and privacy

**Why:** personal data in analytics is the most common privacy leak in small apps; a cookie banner nobody needs hurts conversion.

**Do:** (decision table and code in [references/privacy-and-consent.md](references/privacy-and-consent.md))
- **Never send email, phone, name, address, national id, passwords, tokens or full URLs with tokens/query strings** in event properties. Strip query strings from URLs before sending when links can carry tokens (reset password, magic links, payment returns).
- **Cookie banner only when needed:** cookieless tools (Plausible, Umami, PostHog cookieless mode) for visit counts usually avoid it; GA4 with cookies, ad pixels and recordings usually need consent for visitors in places like the EU/UK. With GA4, use Consent Mode: `gtag('consent','default', {…denied})` **before** `gtag('config')`, then update from the banner. Banner look and copy are `ux-designer`'s.
- **Session recordings:** off unless asked; when on, keep input masking (the default in PostHog), add `ph-no-capture` / text masking on pages that show personal data, and exclude payment and account pages.
- **IP and region:** choose the data region (PostHog EU/US, Mixpanel EU) at project creation (can't be moved later for some tools); turn off IP capture/geo where not needed.
- **Retention and deletion:** set the tool's data retention, and delete or anonymise a user's analytics data when they delete their account. Egypt has a Personal Data Protection Law (Law 151 of 2020): **check legal requirements** for what applies; don't give legal conclusions.

**Verify:** `track-check.mjs` shows no personal data in events, no tags before consent where a banner exists, no masking turned off; the privacy policy lists the tools used.

### 8. Data quality: blockers, duplicates, environments, verification

**Why:** most "the numbers are wrong" reports are a double init, test traffic, a filter, or blocked requests.

**Do:**
- **One init per tool**, in one provider/layout component; never gtag + `<GoogleAnalytics>` + GTM for the same property.
- **Env guard and separate projects:** no tracking in development (or a separate dev project key); production key only in production, guarded by an explicit `NEXT_PUBLIC_APP_ENV`, not `NODE_ENV`, which preview deployments on Vercel/Netlify also set to production (where production env vars live is `devops-engineer`'s). Public project keys (PostHog `phc_…`, GA4 measurement id, pixel id) are fine in the browser; **personal API keys (`phx_…`), the GA4 Measurement Protocol `api_secret` and Conversions API tokens stay server-only.**
- **SPA pageviews:** posthog-js in a Next.js/React SPA needs `capture_pageview: 'history_change'` or a recent `defaults` date, or it counts only the first page load.
- **Billing limits at setup:** set the tool's billing limit or usage alerts per product, turn off autocapture or replay where no question needs them, sample replay (check current pricing units).
- **Ad-blockers:** a reverse proxy on your own domain (PostHog documents Next.js rewrites and a managed proxy) recovers many blocked browser events; server-side events for business facts matter more. Proxy traffic counts against your hosting bandwidth.
- **Verify events actually arrive** in the tool's live/debug view (PostHog activity feed, GA4 DebugView with `debug_mode`, Plausible realtime, ad platform test events) before saying done.

**Verify:** each planned event appears once per action in the debug view, from the expected source (browser or server).

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3.
2. Turn the success metrics into the tracking plan (events, where they fire, properties) and the dashboards that answer each question; say which questions the database already answers.
3. Pick the tool with reasons ("check current pricing"), region, consent need, and what's out for now. Offer to save the profile and the plan file.

### Build
1. Step 1, and the profile (ask if missing). If there's no plan, write the short plan first and show it.
2. Read [references/tracking-and-events.md](references/tracking-and-events.md) and the tool section in [references/tools.md](references/tools.md); build in this order: one init with env guard → identify/reset → server-side business events → the few client events → dashboard/funnel definition.
3. Verify each event in the debug view, run `scripts/track-check.mjs`, then the self-check. List the checks `qa-engineer` can automate (events fire once, no personal data in payloads).
4. Tell the user what to set in the tool's dashboard (project per environment, region, retention, filters for internal users) and how to see events arrive.

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/track-check.mjs`](scripts/track-check.mjs), then read the real code behind each finding (the script can be wrong; public project keys are not leaks).
3. Report in the user's language:
   - **Profile** (2–4 lines: tools, questions, Analytics level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = privacy harm or wrong decisions × how widespread: analytics secrets in the browser and personal data in events are Critical/High; purchase/signup only on the client, masking off and tags before consent High; double init, mixed naming and full URLs Medium; no env guard Low.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
1. **Compare like with like:** same date range, timezone, and definition (paid orders vs "purchase" events; users vs sessions).
2. **Walk the chain:** where does the event fire (click vs verified server event)? → how many times (double init, retries, thank-you page refresh; React StrictMode double effects happen in development only)? → is it deduped (order id)? → does it arrive (debug view, blockers, consent denied, env guard, wrong project or region)? → is the report filtered or sampled?
3. Fix the cause in code without removing consent, masking or privacy rules to "make the numbers match".
4. Say what happens to past data (it stays wrong; annotate the date of the fix in the dashboard) and add what would have caught it (plan file, debug-view check, the database comparison query).

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns measuring what users do: the tracking plan, event names, client and server events, identify on login, funnels, dashboards, A/B test plumbing and analytics consent, with no personal data in events. What success means is `product-manager`'s call; server monitoring and error tracking belong to `devops-engineer`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never put personal data in analytics** (email, phone, name, address, national id, passwords, tokens, card data, full URLs with tokens), even "just for debugging". Never turn off recording masks or consent checks to get more data or to "make the numbers match".
- **Never fire purchase/signup only from a click** when a server event exists to fire it from; never mark anything paid or change app state from analytics code.
- **Analytics secrets stay on the server** (personal API keys, Measurement Protocol `api_secret`, Conversions API tokens). Never ask the user to paste keys or dashboard passwords in chat; they go in env files and dashboards.
- **Never invent tool facts:** option names, free-tier limits, prices, retention defaults and consent rules: quote current docs or say "check current docs/pricing". Don't give legal conclusions; say "check legal requirements" (GDPR for EU visitors, Egypt's Law 151 of 2020).
- **Ask before** signing up for a paid tool or plan, enabling session recording, adding an ad pixel, sending hashed emails/phones to ad platforms, or deleting analytics data.
- **Never weaken security or tests to make something pass:** no disabled auth on an analytics proxy route, no skipped tests, no secret moved to a public env var "for now".
- **Stay inside the request.** Build what was asked, plus only what that part can't be trusted without. A first analytics build needs: the few planned events, purchase/signup sent from the server after the fact is true, identify + reset, properties without personal data, one init with an env guard, separate test/production projects, and the tracking plan file. A reverse proxy, ad pixels and Conversions API, experiments, extra dashboards, session recordings and a retention policy are next steps unless the user asked or the project already has them. Other gaps you notice go in a short "next steps" list, not into the files.
- **Push back politely on "track everything / record every session"**: propose the few events tied to the questions, masked recordings on one or two key pages with sampling, and say why (noise, cost, privacy). Leave the decision to the user.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`); say what to do instead.
- Explain each step in one line a non-expert understands ("we send the purchase from the server after the payment is confirmed, so a click on Pay that fails isn't counted as a sale"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Every event answers a written question and is in the tracking plan file; names are `object_action` snake_case (GA4/Meta standard names kept where required)
- [ ] Purchase/signup/subscription events are sent from the server after the fact is true, once, with the same user id as the client
- [ ] `identify` with the internal user id after login, `reset` on logout; no email as the id
- [ ] No email, phone, name, address, national id, tokens or full URLs with query strings in event properties
- [ ] One init per tool, explicit app-env guard (not `NODE_ENV` alone) or dev project, production key only in production, SPA pageviews on navigation, billing limits set; secrets server-only, public project keys left alone
- [ ] Purchases carry the order id for dedupe (GA4 `transaction_id`, pixel + CAPI shared `event_id`) and GA4/ad `value` in major units with `currency` (150, not 15000)
- [ ] Consent: banner only where needed; GA4 consent default before config; pixels only after marketing consent; recordings masked or off
- [ ] Each new event seen once in the tool's live/debug view from the expected source; the purchase count compared with the database
- [ ] Tool facts marked "check current docs/pricing" where not verified; Analytics level explained in plain words; profile and plan saved or offered
