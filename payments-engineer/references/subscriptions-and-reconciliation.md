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

### 2b. Plan limits and features (entitlements)

`hasAccess` says whether the customer pays; it doesn't say what their plan allows ("Free: 3 projects, 1 member, 100 invoices a month"). AI usually hides the button in the UI only, so the API happily creates a 4th project, and two requests at the same time both pass a `count < 3` check.

- **One server function** reads limits and features from a `plans` table (or config on the server), never from the client: `entitlements(org) → { plan, maxProjects, maxMembers, features: { exports: true, … } }`. It uses `hasAccess` (an ended subscription falls back to the free plan's limits). Every create endpoint and every gated API or server action calls it; the UI uses the same result only to show or hide buttons.
- **The count check and the insert can't race.** Either lock the org row in the same transaction, or keep a counter that only a conditional update can raise:

```sql
-- A: lock the org, then count and insert in one transaction
begin;
select 1 from orgs where id = $1 for update;                 -- a second request waits here
select count(*) from projects where org_id = $1;             -- app: if count >= limit → rollback, "upgrade" message
insert into projects (org_id, name) values ($1, $2);
commit;

-- B: a usage counter with a CHECK and a conditional update (one statement)
alter table orgs add column projects_used int not null default 0 check (projects_used >= 0);
update orgs o set projects_used = (select count(*) from projects p where p.org_id = o.id);  -- backfill in the same migration
with u as (
  update orgs o set projects_used = projects_used + 1
  from plans p
  where o.id = $1 and p.code = o.plan and o.projects_used < p.max_projects
  returning o.id
)
insert into projects (org_id, name) select id, $2 from u;   -- 0 rows inserted → over the limit
-- delete lowers the counter in the same statement:
with d as (delete from projects where id = $1 and org_id = $2 returning org_id)
update orgs set projects_used = projects_used - 1 where id in (select org_id from d);
```

  Tested on Postgres 16 with two parallel sessions at 2 of 3: a plain count-then-insert let both in (4 projects); A and B each stopped at 3. For monthly quotas (invoices, AI calls), keep the counter per org and period (`unique (org_id, period)`). Supabase: supabase-js has no transactions, so put A or B in a SQL function and call it with `.rpc()`. Prisma: A needs the interactive form `$transaction(async (tx) => …)` (the array form can't branch on the count) with `tx.$queryRaw` for the `for update`; B is one `$executeRaw`, check the returned row count.
- **Downgrades and trial end need a written rule.** Decide what happens to what is over the new limit and show it **before** the customer confirms a downgrade ("You have 8 members; Free allows 1. The other 7 keep read-only access until you upgrade"). The safe default: nothing is deleted, extras become read-only or locked, creating more is blocked until under the limit, and paid features turn off at period end (when the downgrade takes effect). Never delete customer data because a plan ended.
- Test: call the create API directly at the limit (it refuses), fire two creates in parallel at limit − 1 (only one succeeds), downgrade a test org (nothing is deleted, the over-limit message shows).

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

**One free trial per person, not per account.** A new account (Gmail dots, `+tag` aliases, a disposable email, a new number) must not give a new trial. Before starting a trial, look up `offer_claims` (`offer = 'trial'`, the table `store-engineer` defines) keyed by the verified phone in E.164 and the normalized email (lowercase; for Gmail remove dots and the `+tag`), plus the card fingerprint when the provider returns one (Stripe has `card.fingerprint`; ask local gateways). Any match → no trial, offer the paid plan. The normalization code and the same rule for first-order offers are `store-engineer`'s (signup offers). Asking for a card to start a trial also cuts abuse a lot (a business decision).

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
3. Report these lists and alert if any is non-empty:
   - **Provider succeeded, our order not paid** → query and fix through the normal path (usually a lost webhook).
   - **Our order paid, no provider transaction** → investigate immediately (a bug or someone marking orders paid).
   - **Amount/currency mismatch** → investigate.
   - **Refunds in the provider not recorded by us**, or the reverse.
   - **Disputes / chargebacks** in the provider's report with no `Dispute` row (section 7).
4. Optionally compare the **settlement/payout** amount to the sum of succeeded payments minus refunds and fees, to catch fee surprises.
5. Store the run (date, counts, mismatches) so the user can see it was done.

Start manual (a script the user runs on a CSV) at Simple level; make it a scheduled job at Standard.

## 6. Payouts and marketplaces

- **Don't collect money into your own account and then pay sellers manually** as the product design: it makes you the one holding other people's money, which is regulated (in Egypt, payment and e-money services fall under the Central Bank: the user should **check legal requirements with a lawyer**), and it carries chargeback and tax risk.
- Use a provider that supports **split payments / sub-merchants / payouts** with seller onboarding (KYC) done by the provider. Ask the Egyptian gateways what they offer for marketplaces.
- Keep a **ledger** of what each seller is owed: append-only entries (sale, commission, refund, payout), never an editable balance number. Balances are sums of entries.
- An in-app "wallet" where users top up and send to each other is e-money: push back for a small app and suggest alternatives (provider payouts, COD, manual transfers, or **non-withdrawable store credit** that can only be spent in the app, with clear terms). The ledger for store credit, gift cards and points is `store-engineer`'s (stored balances).

## 7. Disputes and chargebacks

A customer can tell their bank "I didn't order this" weeks after paying. The bank pulls the money back, usually plus a dispute fee, while the order still says `paid` and `fulfilled` and the revenue report still counts it. With digital goods or subscriptions the user also keeps the access.

- **How you hear about it:** Stripe sends dispute webhooks (e.g. `charge.dispute.created`, `charge.dispute.closed`); Paddle and Lemon Squeezy handle disputes as merchant of record and notify you (check their docs). Egyptian gateways may tell you by email, dashboard or the settlement report: **ask the provider how disputes are notified and whether there's an API or webhook.** Where there's none, the daily reconciliation lists them (section 5) and an admin records each one.
- **Its own record:** a `Dispute` row on the payment (`open → won | lost`, amount, reason, evidence due date; model in flows.md), created idempotently on the provider dispute id. The order status isn't overwritten; the open dispute is shown next to it in the admin.
- **While open:** stop shipping if it hasn't shipped, pause digital access or the subscription, and alert the owner with the evidence deadline (they are short; check the provider).
- **Keep evidence for every order from the start** (it can't be collected later): the 3-D Secure result from the provider, IP and time of the order, the terms/returns version accepted, delivery proof (courier tracking with signature, OTP or photo), for digital goods the access/download log, and messages with the customer. The owner submits it in the provider's dashboard (the user's step). How long it is kept follows `privacy-legal`'s retention.
- **Lost:** record it like a refund (amount + fee) so revenue and reconciliation subtract it, restock only if the goods really came back, and end the access. **Won:** close it; nothing else changes.
- **Repeat disputers:** after a lost dispute, the owner can block card payment for that customer's phone and email (COD or prepaid transfer only).
- Keep 3-D Secure on for cards; it usually shifts fraud-chargeback liability to the card issuer. Ask the provider how that applies to your account.
