---
name: notifications-engineer
description: Gets the email, SMS, WhatsApp and web push messages an AI-built app sends delivered, safe and cheap. ALWAYS use it, even for a quick question, when emails go to spam, OTP SMS don't arrive, the SMS bill exploded, users got the same email several times, a WhatsApp template was rejected, a password reset link doesn't work, or the user wants to send OTP codes, order confirmations, reminders or newsletters. Covers providers (Resend, SES, Twilio, WhatsApp Cloud API), SPF, DKIM and DMARC, queues with retries and idempotency, OTP limits and SMS pumping, bounces and suppression, consent and one-click unsubscribe, Arabic RTL email, test vs live sending and cost. Also for messaging reviews. Not needed for push to a native mobile app (mobile-engineer), login and auth design (security-engineer), or copywriting and marketing strategy (copy skills). Triggers include "n8n", "email", "SMS", "OTP", "WhatsApp", "spam", "newsletter", "Resend", "الإيميلات بتروح spam", "الكود مش بيوصل", "فاتورة الـ SMS", "رسايل واتساب".
---

# Notifications Engineer: messages that arrive, once, to people who want them, at a sane cost

AI usually wires messaging the fragile way: the provider key has a `NEXT_PUBLIC_` prefix, mail goes out "from" a Gmail address with no SPF/DKIM/DMARC, the order request waits for the email provider and fails when it's slow, a retry sends the receipt twice, the OTP route sends SMS to any number in the world with no limit, the code is printed in the logs, bounces are ignored, and the newsletter has no unsubscribe. This skill makes you build messaging the way a careful engineer would, **sized to what the app sends and how much**. It covers email, SMS, WhatsApp **and web push in the browser** (VAPID keys, subscriptions, permission timing); push to a native Expo/React Native app is `mobile-engineer`'s.

Five principles drive every decision:

1. **Send from the server, after the fact, through a job.** The main action (order, signup) commits first; the message goes out from a background job with retries and an idempotency key, so a slow provider never breaks the request and a retry never sends twice.
2. **Prove who you are.** Mail leaves from your own (sub)domain with SPF, DKIM and DMARC; never from a free mailbox. Transactional and marketing mail travel in separate streams.
3. **Every message that costs money has a limit.** OTP and SMS routes have per-number, per-IP and global caps, a cooldown and a country allow-list, because SMS pumping bills you per message.
4. **Listen to the receiver.** Bounces and complaints come back through signed webhooks and stop future sends; marketing needs consent and one-click unsubscribe.
5. **Never invent rules or prices.** Provider limits, WhatsApp pricing, Egyptian sender-ID rules and mailbox-provider requirements change: quote the formula and say "check current docs/pricing".

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "Which email provider? / SMS or WhatsApp for OTP? / how much will messages cost?" | Ask, pick the messaging level, the providers, the domain setup and the cost estimate, write the decisions down |
| **Build** | "Send an order confirmation / add OTP login / password reset email / reminders / a newsletter" | Implement following the matching reference, then the self-check |
| **Review** | "Check our emails before launch / راجع الإشعارات" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "Emails go to spam / OTP SMS not arriving / SMS bill exploded / users got the same email 5 times / WhatsApp template rejected / reset link doesn't work" | Find the cause, contain the damage (stop the bleeding, rotate keys), fix it, add the guard that would have caught it |

For a small change (new line in a template, one more event that sends an existing email) keep it light: no questionnaire, no report, but keep escaping, the text part and the job path.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Providers:** `package.json` for `resend`, `postmark`, `@sendgrid/mail`, `@aws-sdk/client-ses(v2)`, `mailgun.js`, `@getbrevo/brevo`, `nodemailer`, `twilio`, `@vonage/server-sdk`, `@infobip-api/sdk`, `web-push`, `@react-email/components`, `mjml`; calls to `graph.facebook.com` (WhatsApp Cloud API); Supabase Auth email/SMS settings in `supabase/config.toml`.
- **Where sends happen:** route handlers, server actions, webhooks, jobs (`inngest`, `trigger.dev`, `bullmq`, `pg-boss`, QStash, Supabase queues/cron). Is the send inside the request or in a job? Any idempotency key or dedupe table?
- **Keys and senders:** `.env.example` names (never print values), public prefixes on provider keys, `from` addresses and `EMAIL_FROM`.
- **OTP / reset:** how codes and tokens are generated, stored (hashed?), expired, limited and logged; which countries numbers can be.
- **Webhooks:** bounce/complaint/delivery routes and whether they verify signatures; a suppression list.
- **Templates:** HTML strings vs React Email/MJML, a text part, `dir="rtl"`/`lang="ar"`, escaping of names and messages, which domain links point to.
- **Environments:** sandbox/test keys, a dev catch-all inbox (Mailpit, Mailtrap-like), anything that could email real users from staging.
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## Messaging profile` (and `## Security profile`, `## Payments profile`). If it exists, use it and skip Step 2.

Then run [`scripts/notify-check.mjs`](scripts/notify-check.mjs) (read-only, Node only). It gives candidates, not verdicts: read the code behind each one. DNS records can't be seen from the repo.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan, Build of a new flow and Review: ask first. Fix: if the cause is visible (Gmail sender, no rate limit, send inside the request), **say it and fix it first**, ask after.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; "Other" is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line.

Pick the most useful 4 from this pool:

1. **What you send** — "Which messages does the app send?" Options: Only codes and password reset · Plus order/booking confirmations and updates · Plus reminders and digests · Plus marketing offers and newsletters
2. **Channels** — "How should messages reach people?" Options: Email only · Email + SMS · Email + WhatsApp · Web push in the browser too
3. **Volume** — "Roughly how many messages per day at launch?" Options: Under 100 · 100–5,000 · More than 5,000 · Not sure
4. **Who receives** — "Where are your users?" Options: Egypt only · Egypt and the Gulf · Worldwide
5. **Domain** — "Do you own the website's domain and can you edit its DNS?" Options: Yes, I can edit DNS · Yes, but someone else manages it · No domain yet
6. **Consent** — "How did you get the phone numbers/emails you want to message?" Options: Users signed up and agreed to messages · They're customers but never agreed to marketing · Bought or collected from elsewhere
7. **Budget** — "What monthly messaging spend is OK?" Options: Free tiers only · Under $20 · $20–100 · Estimate it for me
8. **Provider** — "Do you already have an account?" Options: Resend / Postmark / SendGrid · Amazon SES · Twilio / Infobip / a local SMS company · None yet, help me choose

If the user can't be asked or doesn't know: state the assumed answers in one line and continue. Assume **users in Egypt, email first (codes, reset, order emails), under 1,000 messages/day, the user owns the domain, consent only for transactional messages, the provider already in the code (else one email provider behind one module), Messaging level Transactional**.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## Messaging profile
- Messaging level: Transactional | Lifecycle | Bulk   (decided YYYY-MM-DD)
- Messages: OTP (email, SMS fallback), password reset, order confirmation, shipping update
- Email: <provider>, from orders@mail.<domain> (transactional); marketing later from news.<domain>
- Domain auth: SPF + DKIM verified in provider dashboard; DMARC p=none with reports (tighten after 2–4 weeks clean)
- Sending: jobs via <queue>, 5 retries with backoff, idempotency key = <message type>/<entity id>
- OTP: 6 digits, hashed, 5 min expiry, 5 attempts, 60s resend cooldown, 3/number/hour, loose per-IP cap (30–50/hour, carrier NAT) + alert, global daily cap, Egypt numbers only
- Bounces/complaints/STOP replies: signed webhooks → suppressions (per channel); never send to suppressed addresses
- Templates: React Email, ar (RTL) + en, text part, names escaped, links to https://<domain>
- Environments: dev → Mailpit catch-all; staging → provider sandbox/allow-list; live keys only in production
- Always use the `notifications-engineer` skill when adding or changing messages, providers, OTP or templates.
```

---

## Step 3 — Pick the messaging level

Sized by **what kinds of messages go out and how many**, not by how big the app is. Write it as `Messaging level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Transactional: the app only sends messages a user triggers, like a login code or an order receipt, from one provider"); never the bare label.

| Messaging level | When | What it includes |
|---|---|---|
| **Transactional** | Codes, password reset, receipts, order/booking updates | One provider, authenticated sending subdomain (SPF, DKIM, DMARC p=none), server-only keys, sends from a job with retries and idempotency, OTP limits and expiry, text part, escaped templates, bounce suppression via signed webhook, sandbox/catch-all outside production, cost estimate |
| **Lifecycle** | + reminders, digests, onboarding sequences, several channels | Transactional + scheduling, per-category preferences and unsubscribe, channel fallback (e.g. WhatsApp or email when SMS fails), quiet hours, dedupe across channels, delivery stats per message type |
| **Bulk** | + marketing broadcasts, newsletters, segments | Lifecycle + recorded consent, a separate marketing stream/subdomain (and IP if the provider offers it), one-click unsubscribe headers, list hygiene, warm-up, spam-rate monitoring (Google Postmaster Tools), legal check for marketing consent |

Never jump a level because it's "the future". Name the trigger that would move the project up (e.g. "when you start sending offers to all customers, it becomes Bulk and needs consent and one-click unsubscribe first").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Pipeline, providers, test vs live and cost in [references/sending-pipeline.md](references/sending-pipeline.md); DNS, bounces, unsubscribe and templates in [references/deliverability-and-templates.md](references/deliverability-and-templates.md); OTP, SMS, WhatsApp and web push in [references/otp-sms-whatsapp.md](references/otp-sms-whatsapp.md). **Read the matching reference before writing code for that area.**

### 1. Keys and providers

**Why:** a provider key in the browser lets anyone send mail or SMS as you, on your bill and your domain's reputation.

**Do:**
- **Provider keys are server-only:** no `NEXT_PUBLIC_`/`VITE_`/`EXPO_PUBLIC_` prefix, never hardcoded. A leaked key is rotated in the provider dashboard first (user's step), then removed from code (`security-engineer` for git history, `devops-engineer` for production env).
- **One messaging module** (`lib/messaging/…`) owns the provider clients, the from addresses and the send functions, so switching provider or adding a channel is one file.
- **Pick a provider for the job:** a transactional email provider (Resend, Postmark, SendGrid, SES, Mailgun, Brevo) rather than SMTP of a personal mailbox; for SMS, a provider with Egypt coverage and fraud controls (check current coverage and pricing).

**Verify:** `notify-check.mjs` shows no provider keys with public prefixes or in code; only server files import provider SDKs.

### 2. Sending pipeline: queue, retries, idempotency

**Why:** sending inside the request means a slow provider fails the order, and the client's retry sends the receipt again.

**Do:** (patterns in [references/sending-pipeline.md](references/sending-pipeline.md))
- **Commit the main action first, then enqueue the message** (Inngest, Trigger.dev, BullMQ, pg-boss, QStash, Supabase queues or a simple outbox table + cron). The job retries with backoff.
- **Idempotency key per message** (`order-confirmation/<orderId>`): pass it to the provider when supported and keep a `messages_sent` row with a unique (type, entity id) so a retried job, a double-clicked button or a re-delivered webhook never sends twice.
- **Outbox pattern** when the message must go out exactly when a DB change commits: insert the outbox row in the same transaction, a worker sends it and sets `sent_at`. One `outbox` shape for every skill (`kind`, `payload`, `attempts`, `sent_at`; [references/sending-pipeline.md](references/sending-pipeline.md) §2).
- **Receipts come from the verified payment event** (`payments-engineer` decides when a payment is confirmed), not from the success-page redirect.
- OTP codes are the exception: the user waits for them, so send them in the request, but with a try/catch, a timeout and a clear error.

**Verify:** no send call in a request handler without a queue or error handling; a repeated job run sends one message (test it).

### 3. Domain authentication and deliverability

**Why:** since 2024 Gmail and Yahoo reject or spam-folder mail that isn't authenticated; a Gmail "from" address can't be authenticated by your app at all.

**Do:** (records and checks in [references/deliverability-and-templates.md](references/deliverability-and-templates.md))
- **Send from a subdomain you own** (`mail.example.com` for transactional, `news.example.com` for marketing), **never from gmail/yahoo/hotmail/outlook addresses**.
- **SPF and DKIM** records as the provider shows them, **DMARC starting at `p=none` with reports**, tightened to `quarantine`/`reject` once reports are clean. From domain aligned with the DKIM domain.
- **You can't check DNS from the code.** Say which records to add and where; the user (or `devops-engineer`, who owns where DNS is hosted) adds them, and the provider dashboard confirms "verified".
- Keep user-reported spam well under Gmail's thresholds (aim under 0.1%, never 0.3%); warm up new domains/IPs with real, wanted mail before volume.

**Verify:** the provider shows the domain verified; a test message to Gmail shows SPF, DKIM and DMARC = PASS in "Show original".

### 4. OTP and verification codes

**Why:** an open "send code" endpoint is a money machine for fraudsters (SMS pumping / toll fraud) and a takeover risk if codes are weak or logged.

**Do:** (full design in [references/otp-sms-whatsapp.md](references/otp-sms-whatsapp.md))
- **`crypto.randomInt` codes, stored hashed, short expiry (5–10 min), limited attempts (≈5), resend cooldown (≈60 s).**
- **Caps per number (strict), per IP (loose: carrier NAT puts many customers behind one IP, `security-engineer`) and a global daily cap** before calling the provider; **allow only countries you serve** and enable the provider's geo permissions / fraud protection (user's step in the dashboard).
- **End OTP SMS with the autofill line** `@example.com #482913` (exact host, last line, one space) so Android Chrome (WebOTP) can fill the code; the app's SMS User Consent API works with the same SMS (it doesn't need the line); with Supabase Auth add it to its SMS template ([references/otp-sms-whatsapp.md](references/otp-sms-whatsapp.md) §1).
- **Never log the code or put it in analytics;** log `otp_sent` with the user id or a masked number.
- **Prefer cheaper channels** when SMS is expensive: email codes, WhatsApp authentication templates or a provider verification API; CAPTCHA only when abuse shows up.
- Login/auth logic belongs to `security-engineer`; this skill owns delivery and throttling. Using Supabase Auth phone/email OTP: configure its SMS provider, custom SMTP and rate limits instead of rebuilding them.

**Verify:** the 4th code request for a number in an hour gets 429; a non-allowed country is refused; logs contain no codes.

### 5. Bounces, complaints and suppression

**Why:** sending again and again to addresses that bounced or marked you as spam is how a domain's reputation dies.

**Do:**
- **Provider webhooks for bounce and complaint events, verified by signature** (Resend/Svix headers, SendGrid signed events, Postmark/SES per their docs), write to a `suppressions` table.
- **Check suppression before every send;** hard bounces and complaints are never mailed again (transactional ones may need a "fix your email" prompt in the app).
- **SMS and WhatsApp too:** the inbound webhook (WhatsApp: verify-token check plus `X-Hub-Signature-256` over the raw body) reads replies, and STOP/إلغاء suppresses marketing to that number at once. A 200 from the send API only means "accepted": record delivery from the signed status webhook and fall back to another channel for transactional messages that fail ([references/otp-sms-whatsapp.md](references/otp-sms-whatsapp.md) §4).
- Track delivery stats per message type in the provider's dashboard; opens and clicks stay there, not in product analytics with personal data (`analytics-engineer`).

**Verify:** the webhook rejects an unsigned request; a suppressed address is skipped with a log line.

### 6. Consent, preferences and unsubscribe

**Why:** marketing without consent gets reported as spam (hurting receipts too), and Gmail/Yahoo require one-click unsubscribe for bulk marketing.

**Do:**
- **Transactional messages carry no marketing.** Receipts don't get an "offers" block; offers go in the marketing stream.
- **Marketing needs recorded consent** (who, when, how) and **one-click unsubscribe:** `List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers and a visible link, honoured quickly (Google says within 2 days).
- **Preferences per category** (orders, reminders, offers) at Lifecycle level and up; SMS/WhatsApp marketing needs its own opt-in.
- **Double opt-in on public signup forms:** a newsletter address joins the list only after clicking a confirmation email (that click is the consent record), and every public form that triggers email has per-IP/per-address limits, so bots can't sign up thousands of strangers who then report you as spam.
- Egypt has a Personal Data Protection Law (Law 151 of 2020); for marketing consent and messaging lists, **check legal requirements**; don't promise compliance.

**Verify:** every marketing send has both headers and a link; unsubscribing stops the next send; receipts contain no offers.

### 7. Templates and Arabic email

**Why:** HTML-only mail, broken RTL and unescaped names look like phishing, to people and to filters.

**Do:** (template skeleton in [references/deliverability-and-templates.md](references/deliverability-and-templates.md))
- **Always a plain-text part** with the HTML (React Email can render both).
- **Arabic:** `<html dir="rtl" lang="ar">`, table layout with inline CSS, a font stack that has Arabic, numbers and order IDs wrapped so they don't flip; test in Gmail (web + app) and Outlook.
- **Escape every user field** (names, addresses, messages) or use React Email/JSX, which escapes by default. Never inject user-supplied HTML.
- **Links go to your production domain** (from env, not localhost); reset and magic-link tokens are single-use, short-lived and stored hashed (shared rule with `security-engineer`). **Click and open tracking off** for OTP, reset, magic-link and receipt mail, so tokens don't pass through the provider's tracking domain.
- **Salaries, payslips, national IDs and bank details stay out of message bodies** (email and WhatsApp get forwarded and synced to shared phones): send "your March payslip is ready" with a link that needs login. If the employer insists on emailed payslips, a password-protected PDF to the employee's own verified email only, never WhatsApp or SMS (payroll rules: `hr-payroll-engineer`).
- Wording and look are `ux-designer`'s; this skill owns rendering and email-client compatibility.

**Verify:** a user named `<b>x</b>` shows as text; the text part exists; an Arabic test email renders right-to-left in Gmail and Outlook.

### 8. Test vs live, and cost

**Why:** one staging script that emails all real customers, or an SMS loop in dev, is a launch-day disaster.

**Do:**
- **Dev uses a catch-all inbox** (Mailpit locally, or a provider sandbox/test mode); **staging never sends to real users** (allow-list of team addresses, or sandbox keys). Live keys only in production env. Decide "live" from the platform's production signal (e.g. `VERCEL_ENV === 'production'`), not a hand-set flag that defaults to off, so a missed env var can't silently stop real receipts and codes.
- **Cost estimate in plain numbers:** messages/day × price per message × 30, per channel and country. SMS to Egypt and WhatsApp are priced per message: give the formula with the user's numbers and **"check current pricing"**; never quote a price from memory.
- Set a spend/usage alert in each provider dashboard (user's step).

**Verify:** `.env.example` separates test/live; a dev run sends nothing to the internet; the user has a monthly estimate with the formula.

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3. If unclear which messages are needed at all, that's `product-manager`'s call.
2. Write the decision: messages and channels, providers (check current docs/pricing), sending subdomains and DNS records, queue and idempotency, OTP limits, suppression, consent, environments, cost formula.
3. List the user's own steps (accounts, DNS records, sender ID registration, fraud settings, spend alerts). Offer to save the profile.

### Build
1. Step 1, and the profile (ask if missing).
2. Read the matching reference; build in this order: messaging module with server-only keys → template with text part and escaping → job/outbox with retries and idempotency → trigger from the committed event → limits (OTP) → bounce webhook with signature + suppression → dev catch-all.
3. Run `scripts/notify-check.mjs` again, then the self-check. Give `qa-engineer` the cases to test (duplicate send, rate limits, expired token, suppressed address).
4. Tell the user what to set outside the code (DNS records, provider dashboard settings, keys in env, sender ID registration).

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/notify-check.mjs`](scripts/notify-check.mjs), then read the real code behind each finding (the script can be wrong). Don't report what is already done right.
3. Report in the user's language:
   - **Profile** (2–4 lines: messages, channels, providers, messaging level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = harm × how easy to trigger: provider keys in the browser and OTP routes with no limits are Critical; reusable or non-expiring reset tokens, unescaped user fields in HTML, unsigned bounce webhooks, marketing without unsubscribe and Gmail senders High; inline sends, missing text part and missing country checks Medium.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
- **Emails go to spam:** sender domain (free mailbox? → own subdomain) → SPF/DKIM/DMARC (user checks the provider dashboard and "Show original") → marketing mixed into transactional → HTML-only, link domains, spammy wording → complaint rate and list quality.
- **OTP SMS not arriving:** provider logs for the message status → sender ID registered for Egypt and the operator (check with the provider) → number format (E.164, `+20…`) → geo permissions → offer email or WhatsApp fallback.
- **SMS bill exploded:** stop the bleeding first (propose disabling the route or a low global cap and do it once the user says yes, since it can block all logins; turn on the provider's fraud protection and geo permissions; rotate the key if exposed) → add per-number/IP/global caps, cooldown, country allow-list → hash codes and stop logging them → check the provider's usage by country.
- **Same email 5 times:** where retries come from (job retries, webhook re-delivery, double submit) → idempotency key + unique `messages_sent` row in your own DB, not only the provider's.
- **WhatsApp template rejected:** category matches the content (utility vs marketing), variables have sample values, no misleading content; read the rejection reason in WhatsApp Manager and check Meta's current template guidelines.
- **Reset link doesn't work:** the site URL / redirect URL points at localhost or staging; the token expired or was already used; mail scanners prefetching the GET link used it up → land on a page with a "Set new password" button that does the POST.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns messages the app sends by email, SMS, WhatsApp and web push: choosing providers, domain authentication and deliverability, OTP delivery with per-number and per-IP limits, templates (including Arabic/RTL email), sending through a queue with retries, bounces and complaints, preferences and unsubscribe. The login/OTP logic itself stays with `security-engineer`, DNS hosting with `devops-engineer`, push to the mobile app with `mobile-engineer`, and the wording with `ux-designer`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Sent from n8n, Make or Zapier instead of app code?** The same rules apply inside the workflow (provider keys in credentials, per-number and per-day caps, a duplicate guard on every send, consent and opt-out, official WhatsApp Cloud API rather than unofficial WhatsApp Web tools, phone numbers in +20 format). Also run `devops-engineer`'s workflow review (its references/n8n-workflows.md): open webhooks, data sent to the template author, hard-coded keys and author IDs. Note that one Telegram bot or one Meta app number delivers to only one trigger workflow.
- **Never put a messaging provider key in client code or a public env var**, and never ask the user to paste a key in chat; they put it in env files and the provider dashboard.
- **Never message people who didn't agree to it.** Push back politely on blasting bought, scraped or "collected" lists (email, SMS or WhatsApp): it gets the domain or WhatsApp number blocked and may break the law (check legal requirements). Offer opt-in first, transactional messages first.
- **Never send to real users from dev or staging,** and never run a bulk send, a backfill or a test loop against live keys without asking first.
- **Never invent provider limits, prices, Egyptian sender-ID rules or WhatsApp pricing;** give the formula and say "check current docs/pricing" or "check with the provider".
- **Ask before** signing up for a provider, buying a number or sender ID, enabling paid features, or sending to a real list.
- **Never weaken security or tests to make something pass:** no disabled webhook signature check, no removed OTP limits "for testing", no skipped escaping because the template looked wrong.
- **Stay inside the request.** Build what was asked, plus only what that part can't be safe without: a first transactional email needs a server-only key, an authenticated sending (sub)domain (records listed for the user), a send from a job or with error handling plus an idempotency key, a text part, escaped user fields and suppression of hard bounces; a first OTP flow also needs hashed codes, expiry, attempt limits, a cooldown, per-number/IP/global caps and a country allow-list; a first marketing send also needs consent and one-click unsubscribe. A preferences center, multi-channel fallback, digests, scheduling, delivery dashboards, a dedicated IP and a warm-up plan are next steps unless the user asked or the project already has them. Other gaps go in a short "next steps" list, not into the files.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`); say what to do instead.
- Explain each step in one line a non-expert understands ("DKIM is a signature that proves the email really came from your domain"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Provider keys are server-only; none in client code, `NEXT_PUBLIC_`/`VITE_`/`EXPO_PUBLIC_` vars or the repo
- [ ] Mail is sent from the user's own (sub)domain; SPF, DKIM and DMARC records listed for the user, with "you add these; the dashboard must say verified"
- [ ] Messages go out from a job (or with error handling) after the main action commits; retries can't send twice (idempotency key + unique row)
- [ ] Receipts are triggered by the verified payment/order event, not the browser
- [ ] OTP: crypto random, hashed, expiry, attempt limit, cooldown, per-number/IP/global caps, country allow-list; codes never logged
- [ ] Reset/magic-link tokens are single-use, short-lived, hashed, and links point to the production domain from env
- [ ] Every HTML email has a text part; user fields are escaped; Arabic emails use `dir="rtl"` `lang="ar"`
- [ ] Bounce/complaint webhooks (and SMS/WhatsApp inbound and status webhooks) verify signatures and feed a suppression list checked before sending
- [ ] Marketing has consent, a separate stream, `List-Unsubscribe` + `List-Unsubscribe-Post` and a visible link; receipts carry no marketing
- [ ] Dev/staging can't reach real users; cost given as a formula with "check current pricing"; spend alerts suggested
- [ ] Messaging level explained in plain words; profile saved or offered; user's own steps (DNS, dashboards, sender ID) listed
