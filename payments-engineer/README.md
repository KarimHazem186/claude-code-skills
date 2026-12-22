# payments-engineer

A Claude skill that makes Claude build and review money flows the way a careful payments engineer would: taking payments, confirming them safely, refunds, subscriptions, payouts and reconciliation, sized to how much money moves and whose money it is.

AI usually builds checkout the dangerous way: the browser sends the total, the "thank you" page marks the order paid, the webhook trusts whatever it receives, prices are `Float`, a double click charges twice, and anyone can press "Refund". This skill makes Claude **compute the amount on the server, mark orders paid only from a verified server-side confirmation, and make every money event happen exactly once**, with the providers an Egyptian app really meets (Paymob, Kashier, Fawry, cash on delivery, InstaPay) and the international ones (Stripe, Paddle, Lemon Squeezy).

## What it covers

| Area | Examples |
|---|---|
| **1. Provider and methods** | Paymob / Kashier / Fawry for EGP, cards + mobile wallets + Fawry reference + installments, Stripe only for a company abroad, Paddle / Lemon Squeezy as merchant of record, COD and manual InstaPay/wallet transfers as real methods |
| **2. Amounts and money math** | Total computed on the server from the database, integer piasters/cents or Decimal, currency stored with every amount, one rounding rule, VAT and fees shown clearly |
| **3. Checkout and confirmation** | Order created `awaiting_payment` on the server, hosted page or iframe for the card, success page shows status only, no double charge on double click, stock reserved and released |
| **4. Webhooks and callbacks** | Raw-body signature (Stripe, Paddle, Lemon Squeezy) or field-list signature (Paymob; Kashier via `signatureKeys`), constant-time compare, idempotency on the provider transaction id, retries and out-of-order events, raw event log, 2xx fast |
| **5. Order and payment states** | An explicit state machine (pending, paid, fulfilled, failed, expired, cancelled, refunded, partially refunded, awaiting COD / transfer review), conditional updates |
| **6. Refunds and cancellations** | Authorized role only, once per request, never more than paid, recorded with who and why |
| **7. Subscriptions, reconciliation, payouts** | Access from webhook state, trials, failed renewals and dunning, cancel at period end, plan changes; self-run renewal charges claimed once per period; pending orders and unconfirmed transfers queried or expired; daily reconciliation; payouts only through a provider |
| **8. Keys and card data** | Test vs live keys, no secrets in `NEXT_PUBLIC_*`, never logging or storing card numbers or CVV, PCI scope in plain words (redirect preferred, no third-party scripts around an embedded iframe, the yearly self-assessment), alerts that matter |

## Payments levels

| Payments level | For | Includes |
|---|---|---|
| **Simple** | One-time payments, one provider or COD, you are the seller | Server-side totals, hosted checkout, verified idempotent webhook, state machine, refunds by hand |
| **Standard** | Subscriptions or saved cards, partial refunds, several methods or providers | + subscription states, admin refunds with roles, raw event log, daily reconciliation, alerts |
| **Marketplace** | Money for other people (sellers, teachers, drivers) | + a provider with split payments/payouts, a ledger, provider-run KYC, and a legal check first |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "Which payment gateway in Egypt?", "do I need subscriptions?" | Picks the level, provider and methods, writes the order/payment states and decisions down |
| **Build** | "Add Paymob checkout", "add cash on delivery", "add refunds", "add a monthly plan" | Builds the flow and tells you what to set in the provider dashboard and how to test |
| **Review** | "Is my payment code safe?", "راجع الدفع قبل ما أطلق" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "العميل دفع والأوردر unpaid", "charged twice", "webhook not arriving", "refund didn't go through" | Walks the chain from the provider to your database, fixes the cause and repairs the affected orders |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **Where customers are:** Egypt in EGP · Egypt + Gulf · mostly abroad
- **What they pay for:** products · services/bookings · SaaS plan · money for other sellers
- **Methods:** cards · cards + wallets + Fawry · cash on delivery · manual InstaPay/wallet transfer
- If needed: merchant account status, one-time vs subscription, who can refund, daily volume, business registration

## Safety

- An order is never marked paid without a verified server-side confirmation, and signature/HMAC checks are never weakened to "make it work".
- Card data never touches the app: no custom card forms, no card numbers or CVV in logs or the database.
- Provider facts (endpoints, fields, fees, availability) are never invented: it says "check current docs" and keeps unsure parts behind a small module.
- It pushes back on holding other people's money (in-app wallets, peer-to-peer transfers, manual seller payouts) and suggests simpler, legal paths.
- It asks before signing up for a provider, issuing a real refund or running anything against live keys.

## The checking script

[`scripts/pay-check.mjs`](scripts/pay-check.mjs) is read-only and needs only Node (no packages). It prints file:line and variable names, never secret values.

```powershell
node "$HOME\.claude\skills\payments-engineer\scripts\pay-check.mjs" .
```

It finds:
- payment or order amounts taken from the browser request, client code calling the provider directly
- orders marked paid (or a plan upgraded) on a success/return page, in client code, or in a GET redirect handler
- webhook/callback routes (Next.js, Express, Pages Router, Supabase Edge Functions) without signature or HMAC verification (a `jwt.verify` or `verifyOrder` doesn't count), HMAC keyed with an API key instead of the webhook/HMAC secret, `===` signature compares
- webhooks without idempotency: no unique constraint, upsert or lookup on the provider transaction/event id (holding the id in a variable isn't enough)
- JSON parsed before a raw-body signature check (Stripe, Paddle, Lemon Squeezy), Pages Router webhooks without `bodyParser: false`
- `Float` / `double precision` / `real` money columns, order/payment tables without a currency
- secret-looking payment variables with a `NEXT_PUBLIC_` prefix or read in client code, hardcoded live secret keys
- card numbers/CVV in logs, in your own forms or in the database schema

The provider dashboard (callback URL, delivery logs, enabled methods, test vs live keys) can't be seen from the repo, so the script reminds you to check it.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Customer paid but order shows unpaid (Arabic) | 7/7 | 5/7 |
| Adding Paymob checkout where the browser sent the total | 7/7 | 6/7 |
| Reviewing payment code before launch | 7/7 | 5/7 |
| Subscription access granted on the success link | 7/7 | 7/7 |
| Pushing back on an in-app wallet (Arabic) | 5/5 | 4/5 |
| **Total** | **33/33** | **27/33** |

Without the skill, the review didn't check the callback amount against the order, the stuck orders got no repair plan, and the wallet request got code changes before the user chose a path. In a trigger test with neutral prompts it was picked for payment requests ("add Paymob", "charged twice", Stripe subscriptions) and not for near-misses: seeing other users' orders went to `security-engineer`, SaaS pricing to `product-manager`, and a messy checkout page on mobile to `ux-designer`.

## Files

```
payments-engineer/
├── SKILL.md                                   rules, questions, Payments levels, modes, self-check
├── references/
│   ├── providers.md                           Paymob, Kashier, Fawry, Stripe, Paddle, Lemon Squeezy, COD and manual transfers, Stripe async payments, PCI self-assessment questions (checked Dec 2026)
│   ├── flows.md                               data model, Decimal pitfalls, state machine, checkout, zero totals, fee gross-up, charging in another currency, both webhook kinds, authorize vs capture, refund and void callbacks, expiry per payment method, callback URLs that must not redirect, status page, refunds, money test cases
│   └── subscriptions-and-reconciliation.md    subscription states and events, periods and proration on your own schedule, renewal charges once per period, plan limits and downgrades (entitlements), trial reuse, expiry job, daily reconciliation, payouts and marketplaces, disputes and chargebacks
└── scripts/
    └── pay-check.mjs                          read-only payments checker
```

## Install

Run these from the folder that *contains* the `payments-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\payments-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
