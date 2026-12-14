# Subscriptions, reconciliation and payouts

Read this when adding a recurring plan, saved cards, a reconciliation or expiry job, or anything that pays money out to other people. Provider names for events and fields differ: **map these concepts to the provider's current docs**, don't copy event names from here.

---

## 1. Can the provider actually do it?

Before promising "monthly billing", confirm with the provider (and the user's merchant account) that it supports **recurring charges or saved-card tokens** for the methods you plan to offer. Cards usually can; mobile wallets, Fawry references and manual transfers usually can't charge automatically. If recurring isn't available, the honest fallback is **renewal by invoice**: before the period ends, send a payment link; access ends if it isn't paid by the grace date.

Merchants of record (Paddle, Lemon Squeezy) and Stripe Billing run the schedule, retries and emails for you; with a local gateway you may have to run the schedule yourself with saved-card tokens (ask the provider what they handle).

## 2. Subscription state

```prisma
model Subscription {
  id                   String   @id @default(cuid())
  userId               String
  provider             String
  providerSubId        String?  @unique
  plan                 String
  status               String   // trialing | active | past_due | canceled | ended
  currentPeriodEnd     DateTime
  cancelAtPeriodEnd    Boolean  @default(false)
  trialEndsAt          DateTime?
  graceUntil           DateTime?
  updatedAt            DateTime @updatedAt
}
```

**Access rule (one function, used everywhere):**

```ts
export function hasAccess(s: Subscription | null, now = new Date()) {
  if (!s) return false;
  if (s.status === 'trialing' || s.status === 'active') return true;          // webhooks move it to past_due/ended
  if (s.status === 'past_due') return !!s.graceUntil && s.graceUntil > now;   // grace period during dunning
  if (s.status === 'canceled') return s.currentPeriodEnd > now;               // cancel at period end: keep until the end
  return false;
}
```

**Never grant access from the success redirect.** The redirect page shows "activating…"; the subscription row is created/updated only from verified webhooks (or a server-side fetch of the subscription).

## 3. Events to handle (concepts)

| Concept | What you do |
|---|---|
| Subscription created / trial started | Create the row (`trialing` or `active`), set `currentPeriodEnd`/`trialEndsAt` from the provider |
| Payment succeeded (first or renewal) | `active`, move `currentPeriodEnd` forward, clear `graceUntil`, store the invoice/transaction id (unique) |
| Payment failed | `past_due`, set `graceUntil` (e.g. 3–7 days, a business decision), email the user with a link to update the card. The provider may retry (dunning); you don't double-retry |
| Retries exhausted / unpaid | `ended`, access off, keep the data |
| Cancel requested | `cancelAtPeriodEnd = true` (status stays active until the period ends) unless the user asked for immediate cancel + refund |
| Period ended after cancel | `ended` |
| Plan change | Upgrade now with proration, downgrade at period end: follow the provider's proration rules and show the amount before confirming |
| Trial ending soon | Remind the user before the first charge (also required by many card rules and app stores) |

Every event goes through the same pipeline as order webhooks: verify, store raw, dedupe on event id, move state forward only (a late "payment failed" must not undo a newer "payment succeeded": compare the event's period/timestamps).

## 4. Pending-order expiry job

```
every 10 minutes:
  for order in orders where status = 'pending' and expiresAt < now:   // expiresAt >= the provider's payment-session lifetime (Paymob: about an hour, check docs); Fawry reference: its expiry
    tx = provider.findTransactionByReference(order.id)      // server-to-server status query; check docs
    if tx succeeded and amount/currency match → same "mark paid" path as the webhook
    elif tx failed or none → transition(pending → expired), release stock
    log the outcome
```

Make the job safe to run twice at the same time (conditional updates, or a lock row). This is what fixes "customer paid but webhook never arrived" automatically.

## 5. Daily reconciliation (Standard and up)

1. Pull yesterday's transactions (and refunds) from the provider: API export, dashboard CSV, or settlement report.
2. Match each to a `Payment` by provider transaction id (fallback: your reference).
3. Report four lists and alert if any is non-empty:
   - **Provider succeeded, our order not paid** → query and fix through the normal path (usually a lost webhook).
   - **Our order paid, no provider transaction** → investigate immediately (a bug or someone marking orders paid).
   - **Amount/currency mismatch** → investigate.
   - **Refunds in the provider not recorded by us**, or the reverse.
4. Optionally compare the **settlement/payout** amount to the sum of succeeded payments minus refunds and fees, to catch fee surprises.
5. Store the run (date, counts, mismatches) so the user can see it was done.

Start manual (a script the user runs on a CSV) at Simple level; make it a scheduled job at Standard.

## 6. Payouts and marketplaces

- **Don't collect money into your own account and then pay sellers manually** as the product design: it makes you the one holding other people's money, which is regulated (in Egypt, payment and e-money services fall under the Central Bank: the user should **check legal requirements with a lawyer**), and it carries chargeback and tax risk.
- Use a provider that supports **split payments / sub-merchants / payouts** with seller onboarding (KYC) done by the provider. Ask the Egyptian gateways what they offer for marketplaces.
- Keep a **ledger** of what each seller is owed: append-only entries (sale, commission, refund, payout), never an editable balance number. Balances are sums of entries.
- An in-app "wallet" where users top up and send to each other is e-money: push back for a small app and suggest alternatives (provider payouts, COD, manual transfers, or **non-withdrawable store credit** that can only be spent in the app, with clear terms).
