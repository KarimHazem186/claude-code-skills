# privacy-legal

A Claude skill that makes Claude handle people's personal data the way a careful privacy engineer would, and give the app the legal pages it needs: a data inventory taken from the real code, an honest privacy policy and terms, cookie banner rules, account deletion and data export that really work, retention jobs, marketing consent, processors and transfers abroad, the legal side of a data breach, and returns, refund, shipping and seller pages for online stores. It works for Egypt first, plus Saudi, UAE and EU users, sized to the project.

AI usually treats privacy as one page: it pastes a generic privacy policy that lists data the app never collects and misses the services that really receive it; loads Meta Pixel and GA4 before anyone agrees; builds a cookie banner with only "Accept"; logs `req.body` with phones and addresses; sends customers' details to an AI API without saying so; deletes the user row but leaves the email in the newsletter tool and the person in analytics; keeps OTP codes and logs forever; invents a company address and a law article; and writes "we are fully compliant". This skill makes Claude **build the data inventory from the code first, collect less, make deletion reach the database, files and every processor while keeping invoices anonymized, hold tracking until consent, keep personal data out of logs and prompts, and write the pages from what the app really does**.

It never invents law article numbers, fines, deadlines, authorities or company details: it names the law, uses facts it checked (Egypt's Personal Data Protection Law No. 151 of 2020 and its 2025 executive regulations, Consumer Protection Law No. 181 of 2018, GDPR, the EU cookie rules, Google Play and Apple account deletion) and says "verify the current text" when unsure. It never says the app "is compliant", and it says once, plainly, that a lawyer should review anything with real legal exposure.

## What it covers

| Area | Examples |
|---|---|
| **1. Data inventory from the code** | Personal fields from migrations/Prisma, forms, env var names and real calls to Supabase, Paymob, Resend, PostHog, Meta Pixel, OpenAI, Cloudinary; purpose, basis, processor and country, retention, how it's deleted |
| **2. Collect less, no personal data in logs/analytics/AI** | No national ID, exact birth date or card data unless needed; masked logs; analytics by internal id; AI prompts without names, phones and addresses |
| **3. Privacy policy and terms** | Written from the inventory, Arabic (+ English), plain words, version and date, placeholders for company details, Egyptian law by name, no clauses against consumer law; subscriptions with auto-renewal and easy cancel, digital-content withdrawal rules; a dated sub-processor list for B2B |
| **4. Consent** | Tags only after opt-in, "Accept all" and "Reject all" equal on the first layer, unticked categories, reopenable settings; chat widgets, YouTube and Maps embeds after consent or click-to-load; server-side ad events (Meta Conversions API, TikTok Events API) only with consent; marketing per channel with records; no bought lists |
| **5. Deletion and export** | In-app button + web link, identity check, DB + storage + email provider + analytics, orders anonymized, issued invoices kept unchanged, request log, backups note, JSON/CSV export; a code-verified request form for guest customers |
| **6. Retention** | OTP and tokens, logs, abandoned carts, inactive accounts, support messages, consent records, invoices, backups: a period and a job for each |
| **7. Processors, transfers, breach** | Processors list with countries, DPAs, the Egyptian cross-border question, a one-page breach note with the 72-hour regulator and 3-working-day user deadlines |
| **8. Store pages (Egypt)** | Seller identity, prices with VAT and delivery fees, returns within 14 days of receipt, refund within 7 days of the return, exceptions, shipping and complaints |

## Privacy levels

| Privacy level | For | Includes |
|---|---|---|
| **Basic** | Small app, few personal fields, one country | Data inventory, privacy policy + terms, account deletion, no personal data in logs, marketing consent, the Egyptian licence/DPO/transfer questions listed for a lawyer |
| **Standard** | Stores, payments, analytics or ads pixels, users in several countries | + cookie banner rules, retention jobs, data export, processors list, returns/shipping/seller pages, breach note, consent records, Arabic + English |
| **Regulated** | Health, financial or children's data, EU users at scale, B2B customers asking for a DPA | + ROPA and DPAs, DPIA, licences with the regulator, DPO, transfer safeguards, audit trail of consents and deletions |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "What do we need legally before launch?", "Does GDPR apply to us?" | Says what applies now and what doesn't yet, with the trigger, and the questions for a lawyer |
| **Build** | "عايز صفحة سياسة خصوصية وشروط استخدام", "add account deletion", "cookie banner", "returns page" | Data inventory first, then the pages and features from it |
| **Review** | "Check our privacy before launch", "راجع الخصوصية" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "عميلة عايزة نمسح بياناتها", "Google Play rejected us for account deletion", "we leaked data, what do we legally have to do", "the cookie banner is illegal", "customer wants a refund and our policy says nothing" | Fixes the gap and adds the guard that would have caught it |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **Where users are:** Egypt · Egypt + Gulf · also Europe · worldwide
- **Sensitive data:** none · health · financial · children or national IDs
- **Company details for the pages:** registered company · sole trader · not registered yet
- If needed: marketing channels, what is sold, returns policy, page languages, business customers asking for a DPA

## Safety

- Not legal advice: one plain "have a lawyer review this" note where it matters, no wall of disclaimers, no refusals.
- Never claims compliance or certification, never invents law details or company details.
- Pushes back politely on marketing to bought lists, tracking before consent, collecting data "just in case" and oversized compliance programmes for tiny teams, and asks before writing files in those cases.
- Asks before deleting real customer data, contacting customers or regulators, or signing up for paid compliance tools.

## The checking script

[`scripts/privacy-check.mjs`](scripts/privacy-check.mjs) is read-only and needs only Node (no packages). It prints file:line, table, column and variable names, never secret or personal values.

```powershell
node "$HOME\.claude\skills\privacy-legal\scripts\privacy-check.mjs" .
```

It lists personal-data columns (names only) as a start for the data inventory, and finds:
- card number / CVV columns (Critical) and national ID / passport columns (High)
- log calls with the request body, user objects, email, phone, password, token or OTP, unless masked
- GA4, Meta Pixel, TikTok, Hotjar, Clarity or PostHog loaded with no consent check in the same file
- cookie banners with an accept button and no reject option (English and Arabic)
- no account-deletion code while users exist; no privacy or terms page
- analytics identify/events carrying email, phone or name
- personal fields going into prompts sent to OpenAI/Anthropic
- OTP/verification/token tables with no expiry, or with expiry but no cleanup
- personal-data files in public folders, public env vars pointing to exports, exports built in client components

Provider regions, retention settings in dashboards, signed DPAs, what processors already hold and the company details can't be seen from the repo, so the script reminds you to check them.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Privacy policy and terms for a store (Arabic) | 7/7 | 5/7 |
| A customer asks to delete her account and data (Arabic) | 7/7 | 7/7 |
| Privacy review before launching in Egypt and the EU | 6/7 | 6/7 |
| Pushing back on WhatsApp offers to a bought list of 50,000 numbers (Arabic) | 5/6 | 5/6 |
| Pushing back on "full GDPR + ISO 27001 + SOC 2" for a 2-person startup | 6/6 | 5/6 |
| **Total** | **31/33** | **28/33** |

The blind grader preferred the skill's answer in all 5. Without the skill, the store policy left returns as a placeholder (no 14-day right from the Consumer Protection Law) and offered no English version; the WhatsApp answer built a sending script and a webhook change nobody asked for; the compliance answer wrote documents before asking. With the skill, two things were fixed after the first run: it quoted exact fine amounts (sources differ, so it now says "fines that can reach millions of pounds"), and in the review it listed a small gap in a working deletion route as a Medium finding (working parts now go under "Already fine"). Both cases were re-run and passed those checks. In a trigger test with neutral prompts it was picked for "I need a privacy policy and terms before opening the store" and "a customer emailed asking us to delete all their data"; a leaked Stripe key went to security-engineer instead. This is a practical drafting aid, not legal advice: the legal facts were checked against law-firm and regulator summaries dated 2025-2026, and the reference marks what could not be verified.

## Files

```
privacy-legal/
├── SKILL.md                              rules, questions, privacy levels, modes, self-check
├── references/
│   ├── laws-and-duties.md                Egypt PDPL 151/2020 and its 2025 regulations, Consumer Protection Law 181/2018, Saudi and UAE in short, GDPR scope and duties, EU cookie consent, store account-deletion rules, WhatsApp opt-in, with sources (checked Dec 2026)
│   ├── legal-pages.md                    data inventory from the code, privacy policy sections (Arabic/English), terms, cookie policy and banner rules, store pages, versioning
│   └── rights-retention-consent.md       account deletion across DB, storage and processors, data export, retention jobs, consent records, personal data in logs/analytics/AI, breach note, reply template, medical records, children's photos, live location, production data kept out of dev, a business customer leaving a SaaS
└── scripts/
    └── privacy-check.mjs                 read-only privacy checker
```

## Install

Run these from the folder that *contains* the `privacy-legal` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\privacy-legal "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
