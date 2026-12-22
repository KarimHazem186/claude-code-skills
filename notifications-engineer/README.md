# notifications-engineer

A Claude skill that makes Claude build the messages an app sends (email, SMS, WhatsApp and web push) the way a careful engineer would: OTP and verification codes, password reset, order confirmations and receipts, reminders, digests and newsletters, delivered, sent once, safe and cheap, sized to what the app sends and how much.

AI usually wires messaging the fragile way: the provider key has a `NEXT_PUBLIC_` prefix, mail goes out "from" a Gmail address with no SPF/DKIM/DMARC, the order request waits for the email provider and fails when it's slow, a retry sends the receipt twice, the OTP route sends SMS to any number in the world with no limit, the code is printed in the logs, bounces are ignored, and the newsletter has no unsubscribe. This skill makes Claude **send from the server through a job with retries and an idempotency key, authenticate a sending subdomain, limit every message that costs money, suppress bounces and complaints, and send marketing only with consent and one-click unsubscribe**, with Arabic RTL email templates that render right in Gmail and Outlook.

It never invents provider limits, SMS or WhatsApp prices, or Egyptian sender-ID rules: cost is given as a formula with "check current pricing", and regulatory steps as "check with the provider".

## What it covers

| Area | Examples |
|---|---|
| **1. Keys and providers** | Server-only provider keys, one messaging module, picking Resend / Postmark / SES / SendGrid / Brevo for email and Twilio / Infobip / a local aggregator for SMS |
| **2. Sending pipeline** | Commit first, then send from a job (Inngest, Trigger.dev, BullMQ, pg-boss, QStash, outbox + cron), retries with backoff, idempotency key + a unique `messages_sent` row, receipts from the verified payment event |
| **3. Deliverability** | Sending subdomains, SPF, DKIM, DMARC from `p=none` to `reject`, no free-mailbox senders, Gmail/Yahoo bulk-sender rules, spam-rate thresholds, warm-up |
| **4. OTP** | `crypto.randomInt`, hashed codes, expiry, attempt limits, cooldown, per-number/IP/global caps, country allow-list, no codes in logs, SMS pumping playbook |
| **5. Bounces and complaints** | Signed provider webhooks, a per-channel suppression table checked before every send, STOP/إلغاء replies on SMS and WhatsApp, WhatsApp delivery status and fallback when a message fails after a 200 |
| **6. Consent and unsubscribe** | Transactional vs marketing streams, recorded consent, `List-Unsubscribe` + `List-Unsubscribe-Post`, preferences per category, double opt-in on public signup forms, a note on Egypt's data protection law |
| **7. Templates** | Plain-text part, escaped user fields, React Email / MJML, Arabic RTL email (`dir="rtl"`, tables, inline CSS, LTR numbers), production links, single-use reset tokens, no click tracking on auth and receipt mail |
| **8. Test vs live, cost** | Mailpit / sandbox in dev, allow-list in staging, live keys only in production, per-message cost formulas for SMS and WhatsApp, spend alerts |

## Messaging levels

| Messaging level | For | Includes |
|---|---|---|
| **Transactional** | Codes, reset, receipts, order updates | One provider, authenticated subdomain, job + retries + idempotency, OTP limits, text part, escaping, bounce suppression, sandbox outside production |
| **Lifecycle** | + reminders, digests, onboarding, several channels | + scheduling, preferences, channel fallback, quiet hours, dedupe across channels |
| **Bulk** | + newsletters and marketing broadcasts | + consent records, a separate marketing stream, one-click unsubscribe, list hygiene, warm-up, spam-rate monitoring |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "Which email provider?", "SMS or WhatsApp for OTP?", "how much will messages cost?" | Picks the level, providers and domain setup, gives a cost formula, writes the decisions down |
| **Build** | "Send an order confirmation", "add OTP login", "password reset email", "a newsletter" | Builds the module, template, job, limits and webhooks safely |
| **Review** | "Check our emails before launch", "راجع الإشعارات" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "الإيميلات بتروح الـ spam", "فاتورة الـ SMS وصلت 900 دولار", "users got the same email 5 times", "WhatsApp template rejected", "reset link doesn't work" | Finds the cause, stops the damage, fixes it and adds the guard that would have caught it |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **What the app sends:** codes and reset · plus order updates · plus reminders and digests · plus marketing
- **Channels:** email · email + SMS · email + WhatsApp · web push too
- **Volume and where users are:** under 100 / 100–5,000 / more per day; Egypt · Egypt and the Gulf · worldwide
- If needed: DNS access, how contacts were collected (consent), budget, existing provider

## Safety

- Provider keys never go into client code or public env vars, and it never asks for keys in chat.
- It pushes back politely on messaging bought or collected lists, and on daily WhatsApp/SMS blasts without opt-in, and offers opt-in and transactional messages first.
- Dev and staging never reach real users; bulk sends and backfills against live keys need the user's go-ahead.
- DNS records, provider dashboards, sender ID registration and fraud settings are listed as the user's own steps, since they can't be checked from the code.

## The checking script

[`scripts/notify-check.mjs`](scripts/notify-check.mjs) is read-only and needs only Node (no packages). It prints file:line and variable names, never secret values.

```powershell
node "$HOME\.claude\skills\notifications-engineer\scripts\notify-check.mjs" .
```

It finds:
- email/SMS/WhatsApp provider keys with a public prefix (in code or `.env*`) or hardcoded (Resend, SendGrid, Mailgun, Brevo, AWS, Twilio shapes)
- mail sent from a free mailbox (gmail, yahoo, hotmail, outlook…) or through personal-mailbox SMTP
- sends called inside request handlers (directly or through a local helper) with no queue and no try/catch
- codes or tokens made with `Math.random`; codes, reset tokens or reset links written to logs
- code/SMS routes with no rate limit, SMS sent with no country check
- reset tokens with no expiry, reset tokens never marked used, reset tokens stored unhashed
- user fields interpolated into HTML templates without escaping (React Email/JSX is escaped by default and not flagged)
- marketing/newsletter sends without unsubscribe, HTML email without a text part
- bounce/complaint/status webhooks without a signature check

SPF/DKIM/DMARC records, provider dashboards (fraud protection, geo permissions, suppression lists, spend alerts) and production env values can't be seen from the repo, so the script reminds you to check them.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Customer emails go to spam (Arabic) | 6/6 | 6/6 |
| OTP SMS bill exploded (Arabic) | 7/7 | 7/7 |
| Order confirmation email: sent before payment and duplicated | 7/7 | 7/7 |
| Reviewing a notifications module before launch | 7/7 | 6/7 |
| Pushing back on a daily WhatsApp blast to 20k collected numbers (Arabic) | 6/6 | 6/6 |
| **Total** | **33/33** | **32/33** |

The model already knows most of this, so the score gap is small. The blind grader still preferred the skill's answer in 4 cases and called the fifth a tie. Without the skill, the WhatsApp run built a daily send script and database changes before asking; with it, the answer explained the ban risk, gave a cost formula and asked first. The skill's review gave file:line evidence for every finding and caught that one bot could use up the global OTP cap and lock everyone out. In a trigger test with neutral prompts it was picked for "emails go to spam", "Twilio OTP bill went to $900", "WhatsApp message when the order ships" and "customers got the confirmation 3 times". After adding the n8n rule it was also picked for "have n8n send customers a WhatsApp reminder the day before their booking", and the answer used the official WhatsApp Cloud API with an approved template, a duplicate guard, +20 numbers and a daily cap. It was not picked for "Expo push doesn't arrive on iOS" (mobile-engineer), "should admins have 2FA" (security-engineer), "connect my Namecheap domain to Vercel" (devops-engineer) or "write a Black Friday email" (copywriting).

## Files

```
notifications-engineer/
├── SKILL.md                                 rules, questions, messaging levels, modes, self-check
├── references/
│   ├── sending-pipeline.md                  messaging module, outbox and queues, idempotency, delivery status, providers, dev/staging/live, cost formulas
│   ├── deliverability-and-templates.md      sending subdomains, SPF/DKIM/DMARC, Gmail/Yahoo bulk rules, one-click unsubscribe, double opt-in, suppression, Arabic RTL template, web push (checked Dec 2026)
│   └── otp-sms-whatsapp.md                  OTP design, SMS autofill line (WebOTP), SMS pumping playbook, SMS in Egypt, WhatsApp templates/window/pricing model, signed inbound and status webhook, choosing the OTP channel (checked Dec 2026)
└── scripts/
    └── notify-check.mjs                     read-only messaging checker
```

## Install

Run these from the folder that *contains* the `notifications-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\notifications-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
