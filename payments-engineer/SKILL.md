---
name: payments-engineer
description: Gets money flows right in AI-built apps (checkout, safe confirmation, refunds, subscriptions, payouts, reconciliation), sized to the project. ALWAYS use it, even for a quick question, when a customer paid but the order shows unpaid, someone was charged twice, a payment webhook or callback isn't arriving, a refund failed, or the user wants to add checkout or online payments. Covers picking a provider in Egypt (Paymob, Fawry, Kashier, COD, InstaPay) or abroad (Stripe, Paddle), server-side totals, webhook signature and HMAC checks, idempotency, order states, integer money, refunds, subscriptions, reconciliation, test vs live keys and card safety (PCI). Also use to review payment code before launch. Not needed for general security reviews (security-engineer), pricing or business model decisions (product-manager), or checkout UI styling (ux-designer). Triggers include "payment", "checkout", "Paymob", "Fawry", "webhook", "refund", "الدفع", "بوابة دفع", "اتخصم مرتين", "العميل دفع والأوردر unpaid", "اشتراك شهري".
---

# Payments Engineer: money that arrives once, is recorded once, and adds up

AI usually builds checkout the dangerous way: the browser sends the total, the "thank you" page marks the order paid, the webhook trusts whatever it receives, prices are `Float`, a double click charges twice, and refunds are a button anyone can press. This skill makes you build money flows the way a careful payments engineer would, **sized to how much money moves and whose money it is**.

Five principles drive every decision:

1. **The server decides the amount.** Prices, discounts, shipping and totals are computed on the server from the database. Whatever the browser sends is a wish list, not a price.
2. **Paid means the provider said so, server to server.** An order becomes paid only from a verified webhook/callback or a server-side status query, never because the customer's browser came back to a "success" URL.
3. **Every money event happens once.** Webhooks retry, users double-click, cron jobs overlap. Unique transaction ids and idempotency keys make the second attempt a no-op.
4. **Never touch card data.** The provider's hosted page or iframe takes the card. Your app never sees, logs or stores a card number or CVV.
5. **Don't invent provider facts.** Endpoints, field names, fees and which methods are available change. Say "check current docs" and keep your own code provider-agnostic where you're not sure.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "I want to take payments / which gateway in Egypt? / do I need subscriptions?" | Ask, pick the Payments level, provider and methods, write the order/payment state model and decisions down |
| **Build** | "Add Paymob checkout / add COD / add refunds / add a monthly plan" | Implement the flow following [references/flows.md](references/flows.md) and the provider notes, then the self-check |
| **Review** | "Is my payment code safe? / راجع الدفع قبل ما أطلق" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "Customer paid but order shows unpaid / charged twice / webhook not arriving / refund didn't go through" | Find the cause in the chain (provider → callback URL → signature → handler → DB), fix it, then reconcile the affected orders |

For a small change (one new payment method label, one status message) keep it light: no questionnaire, no report.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Stack:** `package.json` (Next.js App/Pages Router, Express/NestJS), ORM (`prisma/schema.prisma`, Supabase migrations, Mongoose models), payment SDKs (`stripe`, `@paddle/*`, `@lemonsqueezy/*`) or hand-written calls to `paymob`, `fawry`, `kashier` hosts.
- **The money path:** where an order is created, where the payment is started (server action, `app/api/checkout`, `pages/api/pay`), what the client sends to it (look for `total`, `amount`, `price` in the request body), the return/success page, the webhook/callback route.
- **Data model:** `Order`/`Payment`/`Subscription` tables, the status field and its values, money column types (`Int` minor units or `Decimal` = good, `Float` = bad), currency column, unique constraint on the provider transaction id, a table of raw webhook events.
- **Keys and env:** `.env.example`, `NEXT_PUBLIC_*` names, test vs live keys, where the HMAC/webhook secret is read. Never print values.
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## Payments profile` (and `## Product profile` for what's in the MVP). If it exists, use it and skip Step 2.

Then run [`scripts/pay-check.mjs`](scripts/pay-check.mjs) (read-only, Node only) for a quick list of pattern findings. It gives candidates, not verdicts: read the code behind each one.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan, Build of a new flow and Review: ask first. Fix: if the cause is visible (webhook verifies with the wrong secret, success page marks paid), **say it and fix it first**, ask after.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; an "Other" choice with free text is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line ("You already use Paymob with a callback route, so I'll build on that").

Pick the most useful 4 from this pool:

1. **Who pays and where** — "Where are your customers?" Options: Egypt only, in EGP · Egypt + Gulf/abroad · Mostly abroad (USD/EUR) · Not sure yet
2. **What you sell** — "What are customers paying for?" Options: Physical products with delivery · Services / bookings · Digital product or SaaS (monthly plan) · Money that goes to other sellers (marketplace)
3. **Methods** — "How should customers be able to pay?" Options: Cards online · Cards + mobile wallets + Fawry reference · Cash on delivery (COD) · Manual transfer (InstaPay / wallet) confirmed by me
4. **Provider account** — "Do you already have a merchant account?" Options: Yes, Paymob · Yes, another (Fawry, Kashier, Stripe via a company abroad…) · Not yet, help me choose · No company/commercial register yet
5. **One-time or recurring** — "One payment, or a subscription?" Options: One-time only · Monthly/yearly subscription · Both · Installments (valU etc.) through the provider
6. **Refunds** — "Who can refund, and how often?" Options: Rarely, I do it by hand from the dashboard · From my admin panel, full refunds · Partial refunds too (one item, shipping)
7. **Volume** — "Roughly how many paid orders per day?" Options: Under 20 · 20–500 · More than 500 · Not live yet
8. **Business registration** (only if it matters) — "Is the business registered (commercial register / tax card)?" Options: Yes · In progress · No, I'm an individual

If the user can't be asked (non-interactive run) or doesn't know: state the assumed answers in one line and continue; never stop with only questions. Assume **Egypt only, EGP, physical products or services, the provider already in the code (else "provider-agnostic, Paymob as the usual Egyptian choice"), COD as a fallback, one-time payments, full refunds by an admin, Payments level Simple**.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## Payments profile
- Payments level: Simple | Standard | Marketplace   (decided YYYY-MM-DD)
- Provider: Paymob (Unified Checkout, cards + wallets); COD; manual InstaPay confirmed by admin
- Currency: EGP, stored as integer piasters (`total_piasters` bigint; `amount_cents` only in the provider's API) next to a currency column
- Paid only by: verified callback (HMAC) or server status query; success page shows status only
- States (store-engineer's names): awaiting_payment → paid | failed | expired | cancelled; expired → paid (late verified payment); COD pending; refunds on the payment row
- Refunds: admin role only, recorded in refunds table, one per request id
- Reconciliation: daily job at 04:00 Africa/Cairo compares provider transactions vs orders; pending > 60 min queried then expired
- Keys: test keys in .env.local and preview; live keys only in production env (devops-engineer)
- Always use the `payments-engineer` skill when changing checkout, webhooks, order states, refunds, subscriptions or payouts.
```

---

## Step 3 — Pick the Payments level

Sized by **how money flows and whose money it is**, not by how big the app is. Write it as `Payments level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Simple: customers pay you once per order through one gateway's own payment page, and you refund by hand from its dashboard"); never the bare label.

| Payments level | When | What it includes |
|---|---|---|
| **Simple** | One-time payments, one provider (or COD only), you are the seller | Server-side totals, hosted checkout, verified webhook with idempotency, order state machine, stock released on failed/expired when the app reserves it, refunds by hand in the provider dashboard (recorded in the app), test/live keys separated, COD/manual transfer as first-class methods |
| **Standard** | Subscriptions or saved cards, partial refunds, several methods or providers, real daily volume | Simple + subscription states from webhooks (trial, renewal, failed payment, cancel at period end), refunds from the admin panel with roles, partial refunds, raw event log, daily reconciliation job, alerts on failed webhooks and stuck pending orders |
| **Marketplace** | Money for other people: sellers, drivers, teachers; commissions, split payments, holding money | Standard + **a provider that supports split payments/payouts** (never hold other people's money in your own account), payout ledger, seller onboarding/KYC done by the provider, disputes. **Check legal requirements first**: collecting and holding money for others is regulated (in Egypt by the Central Bank; ask a lawyer) |

Never jump a level because it's "best practice". Name the trigger that would move the project up (e.g. "when you add a monthly plan", "when you start paying sellers").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Flows and code are in [references/flows.md](references/flows.md); provider facts for Egypt and abroad in [references/providers.md](references/providers.md); subscriptions and reconciliation in [references/subscriptions-and-reconciliation.md](references/subscriptions-and-reconciliation.md). **Read the matching reference before writing code for that area.**

### 1. Choosing the provider and methods

**Why:** the wrong provider (one that can't open an account for an Egyptian business, or can't do subscriptions) means a rewrite after launch.

**Do:** (current facts and caveats in [references/providers.md](references/providers.md))
- **Egypt, EGP:** a local gateway (Paymob, Kashier, Fawry) gives cards, mobile wallets and often Fawry reference and installments through one integration. Exact methods depend on the merchant account; check with the provider.
- **Stripe doesn't onboard Egyptian businesses directly** (Egypt isn't on its supported-countries list; re-check). Using it means a company abroad, which is a legal and tax decision for the user and an accountant, not a code choice. For digital products sold abroad, a merchant of record (Paddle, Lemon Squeezy) handles tax and may pay out to Egypt: check their current seller and payout rules.
- **COD and manual transfers (InstaPay, wallet) are real methods for an Egyptian MVP**, not hacks: model them in the same state machine (`pending` for COD, `awaiting_transfer_review`), with an admin confirming and the action logged. **For a transfer the admin types the bank/InstaPay transaction reference and the amount received**; a unique constraint on (method, reference) stops one transfer confirming two orders, and an amount that doesn't equal the order total keeps it in review ([references/providers.md](references/providers.md) §6).
- Ask before signing up for anything paid; account creation, KYC and contracts are the user's steps.

**Verify:** the profile names the provider, methods, currency and why; nothing in the code depends on a provider feature you haven't confirmed in its docs.

### 2. Amounts and money math

**Why:** a browser-sent total lets anyone pay 1 EGP for a 5,000 EGP order; `Float` money turns 0.1 + 0.2 into 0.30000000000000004.

**Do:**
- **The server computes the total from the database** (product prices, quantities, coupon rules, shipping, VAT) inside the order-creation step; the client sends only ids and quantities. Store the computed line items on the order (price at time of purchase).
- **Money as integer minor units** (piasters: `*_piasters` columns like `store-engineer` and `erp-engineer`, `amount_cents` only as the provider's field; `Int`/`int4` tops out at 21,474,836.47 EGP, so `BigInt`/`bigint` for totals, balances and sums, serialization per `erp-engineer`) or `Decimal`/`numeric`, **never `Float`/`real`/`double`**. **Store the currency with every amount.** Charging in a currency other than the price list's: store the charged currency, amount and rate on the order at creation, refund in the charged currency and amount, and report in one base currency with the stored rate ([references/flows.md](references/flows.md) §3a).
- One rounding rule, in one function (e.g. round half up per line, then sum), and VAT/fees shown clearly before payment. Who pays the gateway fee is a business decision; ask. If the customer pays it, gross it up (`ceil((net + fixed) × 10000 / (10000 − pct_bp))`), not net + fee, and check the merchant terms allow it. Prisma `Decimal` is an object: math only with its methods (`.plus`, `.cmp`), never `+`, `>` or `===` (flows.md §1).
- **A server-computed total of 0** (100% coupon, credit or gift card covers all, free sample): skip the gateway and move the order to `paid` through the same transition, in the same transaction as the coupon or credit spend; never a client `isFree` flag (flows.md §3).
- Send the provider exactly the amount stored on the order, in the units it expects (Paymob uses `amount_cents`; check each provider).

**Verify:** changing the price in the browser's request body doesn't change the charged amount; no `Float` money columns; the schema has a currency next to each amount.

### 3. Checkout and confirmation

**Why:** the success redirect can be faked, closed early or never arrive; the webhook is the truth.

**Do:**
- **Create the order (status `awaiting_payment`) and the provider payment on the server**, keyed by your order id (Paymob `special_reference`/merchant order id, Stripe `client_reference_id`/metadata). Redirect to the provider's **hosted page or iframe** for the card.
- **The return/success page only shows status**: it reads the order from your DB (and may ask the provider server-side), and says "payment being confirmed" while pending. It never sets `paid`.
- **No double charge:** disable the button after the first click, and on the server reuse the existing pending payment for the same order (idempotency key = order id or a client-generated key stored with a unique constraint).
- **Stock:** reserve on `awaiting_payment` until `expires_at` (the provider's deadline), commit on `paid`, release on `failed`/`expired`/`cancelled`. Never sell the last item twice.

**Verify:** opening the success URL by hand doesn't mark anything paid; double-clicking "Pay" creates one payment; an abandoned checkout releases its stock after the expiry.

### 4. Webhooks and callbacks

**Why:** this is where "customer paid but order shows unpaid" and "anyone can mark an order paid" both come from.

**Do:** (handler skeletons in [references/flows.md](references/flows.md))
- **Verify authenticity before trusting anything.** Two kinds, follow the provider's docs exactly:
  - **Header signature over the raw body** (Stripe, Paddle, Lemon Squeezy): read the **raw body** (`await req.text()`), verify, then parse. Parsing JSON first and re-stringifying breaks the signature.
  - **Field-list signature** (Paymob; Kashier via `signatureKeys`): Paymob: concatenate the documented fields in the documented order, HMAC-SHA512 with the **HMAC secret** (not the API key), compare to the `hmac` query parameter. Kashier: build the signed string from the keys the payload lists in `signatureKeys` and compare with the `x-kashier-signature` header; take the exact string format from Kashier's current docs. Parsing the JSON first is fine here.
  - Compare with a constant-time function (check lengths first). Secrets come from env, server only.
- **Idempotent:** store the provider transaction/event id with a **unique constraint**; a repeat delivery returns 2xx and does nothing. Store every verified event with its result for debugging; for rejected deliveries log only a few fields (time, reason, provider id), not the whole payload, so junk requests can't fill the database.
- **Out of order and retries:** only move forward in the state machine (a late "pending" never overwrites "paid"); check the event's amount and currency match the order before marking paid, and that it is captured money (an authorization isn't; Stripe Checkout: `payment_status === 'paid'`, else wait for the async success event).
- **The callback URL is never redirected:** don't rely on a provider following a 3xx on a POST (Stripe doesn't; most fail the delivery). Exclude the webhook routes from the middleware/proxy matcher (next-intl `/ar` prefix, auth sending to `/login`), register the exact final URL (apex vs `www`, `https`, trailing slash), and check with `curl -i` that it reaches the handler, not a 301/307/308 ([references/flows.md](references/flows.md) §5a).
- **Return 2xx fast:** verify, store, update the order in one short transaction. On serverless, don't do slow work after responding: queue it or let a job pick it up. Emails and fulfilment happen after the state change, not inside the provider's timeout.

**Verify:** a request with a wrong HMAC/signature gets 401 and changes nothing; replaying the same valid event twice changes the order once; the raw events table shows each delivery.

### 5. Order and payment states

**Why:** a single `isPaid` boolean can't say "refunded", "partially refunded" or "expired", so support and accounting guess.

**Do:**
- **An explicit state machine, one per project:** with `store-engineer`, its transitions map is the only one (same column, same names) and this skill owns only the moves into `paid`, `failed`, `expired` and the refunds; without a store, the same names: `awaiting_payment → paid → fulfilled`, plus `failed`, `expired` (`expired → paid` for a late verified payment, else refund), `cancelled`, `refunded` (`pending` for COD, `awaiting_transfer_review`); partial refunds on the payment row. `paid_at` is set once when money comes in. Allowed transitions live in one function; everything else is rejected and logged.
- Payments are their own rows (one order can have a failed attempt then a successful one); refunds are their own rows linked to the payment.
- **Status changes are conditional updates** (`UPDATE … WHERE id = ? AND status = 'awaiting_payment'`) so two workers can't both "win".

**Verify:** grep for direct writes to the status field: all go through the transition function.

### 6. Refunds and cancellations

**Why:** a refund is money leaving; doing it twice, or letting the wrong person do it, is a direct loss.

**Do:**
- **Only an authorized role** (admin/support) can refund, checked on the server (the auth itself is `security-engineer`'s). Each refund has a reason, who did it, when, and the provider's refund id.
- **Once:** a refund request id with a unique constraint; the order's refundable remainder is checked inside a transaction; partial refunds never exceed what was paid.
- Call the provider's refund API (or record a manual dashboard refund), then set the state from the provider's confirmation (webhook or response), and restock if it applies.
- Cancelling an unpaid order just expires it; cancelling a paid one is a refund.

**Verify:** a non-admin gets 403; two clicks on "Refund" produce one refund; the order shows `refunded`/`partially_refunded` with the amount.

### 7. Subscriptions, reconciliation and payouts

**Why:** access granted on a success redirect never gets revoked when the card fails next month; pending orders without a webhook stay stuck forever.

**Do:** (details in [references/subscriptions-and-reconciliation.md](references/subscriptions-and-reconciliation.md))
- **Access follows subscription state from webhooks** (`trialing`, `active`, `past_due`, `canceled`, `ended`), stored with `current_period_end`. Handle trial end, renewal, failed payment (grace period + emails = dunning), cancel at period end, and plan changes (proration per provider rules; a schedule you run yourself: period ends by clamped add-month from the anchor, never from the payment date, subscriptions-and-reconciliation.md §1b).
- **Plan limits on the server:** one `entitlements(org)` function reads limits and features from a plans table; every create and gated API calls it; the count and the insert can't race (lock the org row, or a counter raised only by `update … where used < limit`); a downgrade or trial end makes extras read-only, never deletes, and says so before the customer confirms (subscriptions-and-reconciliation.md §2b).
- Check the provider really supports recurring charges for your account and methods before promising monthly billing (wallets and Fawry references usually aren't recurring). **A renewal you charge yourself (saved-card token) happens once per period:** claim a `subscription_charges` row unique on (subscription, period end) before calling the provider, send its id as the reference, query by that reference after a timeout instead of charging again, and move the period only on success (subscriptions-and-reconciliation.md §1b).
- **Reconciliation job (Standard and up):** daily, compare the provider's transactions/payouts with your orders; list mismatches. **Unpaid orders past their `expires_at` are queried server-side, then marked paid, failed or expired**, never left waiting.
- Payouts to other people only at Marketplace level, through the provider's split/payout product.
- **Chargebacks and disputes** (any card or wallet payment): a `Dispute` row `open → won | lost` from the provider's dispute webhook or the reconciliation report; freeze shipping or access while open; keep evidence per order from day one (3-D Secure result, IP, accepted terms, delivery proof); a lost dispute counts as a refund plus fee in revenue. **One free trial per person** (verified phone, normalized email, card fingerprint), not per account.

**Verify:** a failed renewal webhook removes access after the grace period; the job finds a deliberately "lost" webhook and fixes the order.

### 8. Keys, environments and card data (PCI)

**Why:** a live secret key in the browser bundle lets anyone refund or charge on your account; a logged card number is a breach.

**Do:**
- **Test keys and sandbox in development and previews, live keys only in production.** Public/publishable keys may be in the client; secret keys, HMAC and webhook secrets never (`NEXT_PUBLIC_` exposes them). Where production secrets live is `devops-engineer`'s; leaked keys are `security-engineer`'s.
- **Never log, store or send card numbers or CVV**; don't build your own card form posting to your server. Hosted page/iframe keeps you in the smallest PCI scope (in plain words: the card never touches your servers, so the heavy card-security rules mostly apply to the provider). Masked PAN and brand from the provider are fine to store.
- **Prefer a full redirect to the hosted page.** With an embedded iframe, the page around it matters too: a hijacked script there can draw a fake card form over it. Keep third-party scripts (chat widgets, ad pixels, A/B tools) off the payment page and set a Content-Security-Policy that limits `script-src` and `frame-src` to your origin and the gateway's. Tell the user the acquiring bank may ask for a yearly PCI self-assessment (usually SAQ A for a redirect or iframe; its eligibility rules about scripts on the payment page changed with PCI DSS v4: check the current SAQ A).
- Use the provider's published test cards and test wallets; never test with real cards on live keys "just once".
- Alerts that matter (`devops-engineer` wires them): webhook failures or 401s, orders pending too long, refund API errors, reconciliation mismatches.

**Verify:** `pay-check.mjs` shows no live secrets in client code or `NEXT_PUBLIC_*`, no card fields in logs or schema; the test checklist in [references/flows.md](references/flows.md) passes in sandbox.

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3.
2. Write the decision: provider + methods (with "check current docs/fees"), currency and money type, state machine, confirmation path (which webhook/status query), refunds policy, what's manual for now.
3. List the user's own steps (merchant account, KYC, enabling methods, setting callback URLs in the dashboard). Offer to save the profile.

### Build
1. Step 1, and the profile (ask if missing).
2. Read [references/flows.md](references/flows.md) (and the provider section in [references/providers.md](references/providers.md)); build in this order: data model (money type, currency, states, unique ids) → server-side order + payment creation → webhook with verification and idempotency → status page → refunds/expiry.
3. Run `scripts/pay-check.mjs` again, then the self-check. Give the money cases `qa-engineer` must test (list in flows.md).
4. Tell the user exactly what to set in the provider dashboard (callback URL, test mode) and how to test with test cards.

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/pay-check.mjs`](scripts/pay-check.mjs), then read the real code behind each finding (the script can be wrong).
3. Report in the user's language:
   - **Profile** (2–4 lines: provider, methods, Payments level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = money lost or wrongly marked × how easy to trigger: client-set totals, unverified webhooks, success page marking paid and live secrets in the client are Critical; float money and missing idempotency High; a missing currency column Medium.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
1. **Walk the chain:** did the provider charge (dashboard)? → did it call the callback (dashboard callback logs, your raw events table, server logs)? → is the URL right and reachable (production URL, not localhost; no auth or locale middleware or redirect on it: `curl -i`, §5a of flows.md)? → does verification pass (right secret, right fields, raw body)? → does the handler find the order (reference id) and is the transition allowed? → did the update commit?
2. Fix the cause in code, without weakening verification to "make it work".
3. **Repair the affected orders** by querying the provider server-side for each (or the reconciliation job), not by flipping them to paid by hand; refund real duplicates through the provider.
4. Add what would have caught it: raw event log, alert on webhook 4xx/5xx, the pending-order job, a test from `qa-engineer`.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns the money flow: provider and payment methods, server-side amounts, confirming payment only from a verified server-side event, webhooks, payment states and the order's move to paid (the order state map belongs to `store-engineer` when installed), refunds, subscriptions, payouts and reconciliation. Broader security review stays with `security-engineer`, and the checkout screens with `ux-designer`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never mark an order paid without a verified server-side confirmation**, even "temporarily" or "until the webhook works". Never weaken or skip signature/HMAC verification to make a webhook pass; fix the secret, the fields or the raw body.
- **Never handle card data** (no custom card form to your server, no PAN/CVV in logs, DB or analytics), and never ask the user for their live keys or dashboard passwords in chat. The user puts keys in env files and the provider dashboard.
- **Never invent provider facts.** Endpoint paths, field lists, fees, limits and method availability: quote the provider's current docs or say "check current docs"; keep unsure parts behind your own small interface.
- **Don't hold other people's money.** Wallets, peer-to-peer transfers, escrow and seller payouts go through a provider that supports them, after the user checks legal requirements (in Egypt, payment and e-money services are regulated by the Central Bank). Push back politely on building it yourself, and offer simpler paths.
- **Ask before** signing up for a provider, enabling paid features, issuing a real refund, or running anything against live keys. Test mode first.
- **Never weaken security or tests to make something pass:** no disabled auth on admin refund routes, no skipped money tests, no lowered verification.
- **Stay inside the request.** Build what was asked, plus only what that part can't be safe without (a new checkout needs server-side totals, the hosted payment page, a verified idempotent webhook and a status page that only reads; a refund button needs the role check and the once-only guard). In a store, totals, coupons, shipping and stock follow `store-engineer`'s rules and this skill charges and confirms that total. Stock reservation, an expiry job, admin pages and alerts are next steps unless the user asked or the project already has them. Other gaps you notice (subscriptions, reconciliation, a second provider) go in a short "next steps" list, not into the files.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`); say what to do instead.
- Explain each step in one line a non-expert understands ("the webhook is the gateway calling our server directly to say 'this payment succeeded'"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] The charged amount is computed on the server from the database; the client sends only ids and quantities
- [ ] Orders become paid only from a verified webhook/callback or a server-side status query; the success page only displays status
- [ ] Webhook verification matches the provider's method (raw-body signature or field-list HMAC) with the right secret and a constant-time compare
- [ ] Idempotency: unique provider transaction/event id, idempotency key on payment creation, conditional status updates; raw events stored
- [ ] Explicit state machine with refunds and expiry; if stock is reserved, failed/expired/cancelled releases it once
- [ ] Money stored as integer minor units or Decimal with a currency; no `Float`; Decimal only through its methods; a 0 total is paid without the gateway; a fee passed on is grossed up
- [ ] Refunds: authorized role only, once, recorded, never more than paid
- [ ] Subscriptions (if any): access follows webhook state, failed renewal and cancel at period end handled; a self-run renewal charge is claimed once per period before the provider call
- [ ] Unpaid orders without a webhook are queried then expired; state names are the store's when it exists (no second state machine); reconciliation planned for Standard and up
- [ ] No secret/live keys in client code or `NEXT_PUBLIC_*`; no card numbers/CVV anywhere; test vs live separated; no third-party scripts on a page that embeds the payment iframe
- [ ] Provider facts marked "check current docs" where not verified; money test cases handed to `qa-engineer`; Payments level explained in plain words; profile saved or offered
