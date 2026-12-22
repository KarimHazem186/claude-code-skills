# Subscriptions, reconciliation and payouts

Read this when adding a recurring plan, saved cards, a reconciliation or expiry job, or anything that pays money out to other people. Provider names for events and fields differ: **map these concepts to the provider's current docs**, don't copy event names from here.

---

## 1. Can the provider actually do it?

Before promising "monthly billing", confirm with the provider (and the user's merchant account) that it supports **recurring charges or saved-card tokens** for the methods you plan to offer. Cards usually can; mobile wallets, Fawry references and manual transfers usually can't charge automatically. If recurring isn't available, the honest fallback is **renewal by invoice**: before the period ends, send a payment link; access ends if it isn't paid by the grace date.

Merchants of record (Paddle, Lemon Squeezy) and Stripe Billing run the schedule, retries and emails for you; with a local gateway you may have to run the schedule yourself with saved-card tokens (ask the provider what they handle).

### 1b. Periods and proration when you run the schedule yourself

Renewal by invoice or saved-card charges you schedule yourself have no provider proration rules, so write them down:
- **Period ends are Cairo calendar dates** (`date` columns, or the Cairo date of the instant), counted from the subscription's **anchor date**: period *n* ends at `addMonthsClamped(anchor, n)`, **computed from the anchor every time, never chained** (Jan 31 → Feb 28 → Mar 31; chaining gives Mar 28, and `+ 30 days` drifts). The same clamped add-month as `erp-engineer`'s installment due dates.
- **Stored as an instant:** `currentPeriodEnd` (a `DateTime`, compared with `now` in `hasAccess`) = 00:00 Cairo of the end date, built with the tz library as in `booking-engineer` (`Temporal.PlainDate.from(end).toZonedDateTime('Africa/Cairo')`), never `new Date('2026-03-31')`, which is UTC midnight, 2-3 hours late.
- **The next period starts at the old period end, not the payment date.** A late payment during grace doesn't push the period forward (and doesn't give free days); a payment after the subscription ended starts a new anchor, a business choice to state.
- **Upgrade mid-period:** charge `(newPrice − oldPrice) × remainingDays / periodDays`, rounded half up, days counted between Cairo dates (today until the period end, so the last day counts as 1 and the end date itself as 0), never below 0. **Downgrade at period end** with no refund unless the owner decides otherwise. Show the amount and ask before charging.

```ts
// lib/billing/periods.ts. Dates are 'YYYY-MM-DD' strings in Cairo; Date.UTC differences are DST-safe.
const parts = (s: string) => s.split('-').map(Number) as [number, number, number];
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export function addMonthsClamped(anchor: string, n: number) {
  const [y, m, d] = parts(anchor);
  const t = m - 1 + n, Y = y + Math.floor(t / 12), M = ((t % 12) + 12) % 12 + 1;
  return iso(Y, M, Math.min(d, new Date(Date.UTC(Y, M, 0)).getUTCDate()));   // day 0 of the next month = last day of M
}
export const daysBetween = (a: string, b: string) => {
  const [y1, m1, d1] = parts(a), [y2, m2, d2] = parts(b);
  return (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000;
};
export function upgradeCharge(oldPrice: number, newPrice: number, periodStart: string, periodEnd: string, today: string) {
  const periodDays = daysBetween(periodStart, periodEnd), remaining = Math.max(0, daysBetween(today, periodEnd));
  const diff = newPrice - oldPrice;
  return diff <= 0 ? 0 : Math.floor((2 * diff * remaining + periodDays) / (2 * periodDays));   // half up, integers
}
```

Tested with node (2026-12): anchor 2026-01-31 → 2026-02-28, then 2026-03-31; anchor 2028-01-31 → 2028-02-29 (leap year); 2028-02-29 + 12 months → 2029-02-28; an upgrade 300.00 → 500.00 on 2026-04-16 of a 2026-04-01..05-01 period → 100.00; on the last day (04-30) → 6.67; on the end date → 0; a downgrade → 0.

**Renewal charge job (saved-card tokens): once per period.** The cron overlaps a slow run, or the provider call times out and the job retries, and the card is charged twice for one month (then a dispute and its fee). So the period is claimed in the database before the provider is called:

```sql
create table subscription_charges (
  id uuid primary key default gen_random_uuid(),   -- sent to the provider as the merchant reference / idempotency key
  subscription_id text not null references subscriptions (id),   -- table and column names as mapped (Prisma: "Subscription")
  period_end date not null,                         -- the period this charge pays for
  amount_piasters bigint not null,
  attempt int not null default 1,                   -- dunning retries after a definite failure
  status text not null default 'pending' check (status in ('pending','succeeded','failed','unknown')),
  provider_tx_id text unique,
  created_at timestamptz not null default now(),
  unique (subscription_id, period_end)              -- one charge per period, whatever the cron does
);
-- 1. claim the period and COMMIT before calling the provider; no row back = already claimed: don't charge
insert into subscription_charges (subscription_id, period_end, amount_piasters)
values ($1, $2, $3) on conflict (subscription_id, period_end) do nothing returning id;
-- 2. charge the saved token with reference = id (and `${id}:${attempt}` on a dunning retry)
-- 3. only a succeeded charge moves the period, once
with c as (update subscription_charges set status = 'succeeded', provider_tx_id = $4
            where id = $1 and status in ('pending', 'unknown') returning subscription_id, period_end)
update subscriptions s set current_period_end = c.period_end::timestamp at time zone 'Africa/Cairo'   -- 00:00 Cairo, the instant
  from c where s.id = c.subscription_id and s.current_period_end < c.period_end::timestamp at time zone 'Africa/Cairo';
```

- A timeout or an unclear answer sets `unknown`; the next run **queries the provider by that reference** and never charges a `pending`/`unknown` row again. A row stuck in `pending` (the job died mid-call) is treated the same way. When the query finds no transaction for that reference and the row is older than the provider's payment timeout (check its docs), mark it `failed` and let dunning take it (a dunning retry charges with a new reference); never charge it again directly. Alert on any row still `pending`/`unknown` after 1 hour, so a period is never left unbilled with nobody told.
- A definite decline sets `failed` (the subscription goes `past_due`, §3); a dunning retry reopens the same row (`set attempt = attempt + 1, status = 'pending' … where status = 'failed'`, check the row count) and charges with the new reference.
- In Prisma this is `subscriptionCharge.create` in its own short transaction (a `P2002` = already claimed), then the provider call, then the conditional `updateMany` + period update in a second transaction. The `Subscription.currentPeriodEnd` instant is 00:00 Cairo of the date, as in the first bullet.

Tested on Postgres 16 (2026-12), with a text-id `subscriptions` table: the claim twice → one row, the second returns nothing; the success step twice → the period moves once (00:00 Cairo of 2026-03-31 → of 2026-04-30, i.e. 2026-04-29 21:00 UTC in summer time), the second updates 0 rows.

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
| Plan change | Upgrade now with proration, downgrade at period end: follow the provider's proration rules (your own schedule: §1b) and show the amount before confirming |
| Trial ending soon | Remind the user before the first charge (also required by many card rules and app stores) |

**One free trial per person, not per account.** A new account (Gmail dots, `+tag` aliases, a disposable email, a new number) must not give a new trial. Before starting a trial, look up `offer_claims` (`offer = 'trial'`, the table `store-engineer` defines) keyed by the verified phone in E.164 and the normalized email (lowercase; for Gmail remove dots and the `+tag`), plus the card fingerprint when the provider returns one (Stripe has `card.fingerprint`; ask local gateways). Any match → no trial, offer the paid plan. The normalization code and the same rule for first-order offers are `store-engineer`'s (signup offers). Asking for a card to start a trial also cuts abuse a lot (a business decision).

Every event goes through the same pipeline as order webhooks: verify, store raw, dedupe on event id, move state forward only (a late "payment failed" must not undo a newer "payment succeeded": compare the event's period/timestamps).

## 4. Unpaid-order expiry job

```
every 10 minutes:
  for order in orders where status = 'awaiting_payment' and expiresAt < now and no 'authorized' payment:   // expiresAt >= the provider's payment-session lifetime (Paymob: about an hour, check docs); Fawry reference: its expiry
    tx = provider.findTransactionByReference(order.id)      // server-to-server status query; check docs
    if tx succeeded and amount/currency match → same "mark paid" path as the webhook
    elif tx failed or none → transition(awaiting_payment → expired), release stock   // a provider 'failed' → failed
    log the outcome
  for order in orders where status = 'awaiting_transfer_review' and expiresAt < now:   // manual transfer: expiresAt = the owner's N hours
    transition(awaiting_transfer_review → expired), release stock        // no provider to ask; a later transfer: expired → paid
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

**What this section doesn't cover:** a bank's card terminal (POS) at the counter, an InstaPay or wallet merchant account, and a courier's COD. Their money also arrives in the bank later and net of fees, but there is no gateway API to match: with `erp-engineer`, each such sale goes into that provider's clearing account and the settlement report posts the fee and the net to the bank (`erp-engineer` banks-and-general-ledger.md §3b, then its bank reconciliation). A gateway payout (Paymob, Kashier) that lands in the bank is the same last step: after this matching, post it there too, so the fee is booked once.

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
