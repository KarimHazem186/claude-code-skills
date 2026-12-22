# Tracking plan, server events, identity, funnels and experiments

Read this in Plan mode when writing the tracking plan, and in Build/Fix mode before adding events, identity, funnels, database queries or an A/B test. Tool-specific option names are in `tools.md`; check current docs before relying on them.

---

## 1. Tracking plan file

Keep it in the repo (`docs/tracking-plan.md`) and update it in the same change as the code.

```markdown
# Tracking plan
Questions (from the Product profile):
1. What share of signups place a first order within 7 days?
2. Which channel brings buyers?

| Event | Answers | Fires where | Exactly when | Properties |
|---|---|---|---|---|
| user_signed_up | Q1, Q2 | server: app/(auth)/actions.ts | after the users row is created | method (email/google), utm_source, utm_campaign |
| onboarding_completed | Q1 | client: app/onboarding/page.tsx | last step saved (server action returned ok) | steps_skipped |
| checkout_started | Q1 | client: components/CheckoutButton.tsx | Pay clicked | item_count, cart_value_band |
| order_completed | Q1, Q2 | server: where `paid_at` is first set: the payment webhook, the counter's pay_order route, the COD delivery | money came in (verified, once); COD when the cash is collected | order_id, amount_piasters, currency, payment_method, item_count, is_first_order |

Identity: identify(users.id) after login/signup and on load; reset() on logout. Server distinct id = users.id.
Never in properties: email, phone, name, address, national id, tokens, full URLs with query strings.
Environments: dev → project "app-dev" (or no tracking); production → "app-prod".
```

**Naming:** `object_action`, snake_case, past tense (`project_created`, `invite_sent`). Properties snake_case, same name and type everywhere (`plan` is always the plan code string). Amounts as integer minor units plus currency, or a band (`0-500`, `500-2000`) when exact values aren't needed. **Exception: GA4 `purchase` and Meta/TikTok `Purchase` take `value` in major units** (150.00, not 15000) with `currency`: `value: amountMinor / 10 ** MINOR_DIGITS[currency]` (the same digits table as `payments-engineer` flows.md §3a: EGP 2, KWD/BHD/OMR 3), from the order total after discounts. Sending `amount_piasters` (minor units) as `value` makes ROAS and value-based bidding 100× wrong. Don't encode values in names (`clicked_pro_plan` → `plan_selected { plan: 'pro' }`).

**How many events:** Minimal level usually 3–8. If a proposed event doesn't answer a written question, leave it out.

---

## 2. Business events from the server

Fire the event in the code path where the fact becomes true, **inside the branch that runs once**:

```ts
// app/api/webhooks/paymob/route.ts (sketch; verification and idempotency are payments-engineer's)
const updated = await db.order.updateMany({
  where: { id: orderId, status: 'awaiting_payment' }, // only the first verified delivery wins (store-engineer's state names)
  data: { status: 'paid', paidAt: new Date() },
})
if (updated.count === 1) {
  try {
    await posthogServer.captureImmediate({
      distinctId: order.userId,
      event: 'order_completed',
      properties: { order_id: order.id, amount_piasters: Number(order.totalPiasters), currency: order.currency, payment_method: order.method, is_first_order }, // Number(): a bigint breaks JSON
    })
  } catch (e) {
    console.error('analytics failed', { orderId: order.id })   // never fail the webhook because of analytics
  }
}
```

- **The same event in the other places money comes in**, each inside its own once-only branch: the counter's `pay_order` (`store-engineer`), and **COD when the cash is collected** (the delivered transition sets `paid_at` where `paid_at is null`; fire when that update changed 1 row). Without the COD path, most Egyptian revenue never reaches the tool. `order_placed` (COD chosen) can be its own event, but it is not revenue: refused deliveries never pay.
- **Signup:** after the user row is created (server action, auth callback, or a database trigger/webhook for Supabase Auth), not on the form submit.
- **The client event that stays:** the intent (`checkout_started`, `signup_form_submitted` if the form's drop-off matters).
- **Guest checkout:** pass the anonymous id from the browser (PostHog `posthog.get_distinct_id()`, GA4 `client_id` from `_ga`) with the checkout request, store it on the order, and use it as the server event's id so the funnel joins.
- **Refunds:** an `order_refunded` server event (or count refunds from the database) so revenue charts can net them out.

---

## 3. Identity

```tsx
'use client'
import posthog from 'posthog-js'
import { useEffect, useRef } from 'react'

export function IdentifyUser({ user }: { user: { id: string; plan: string } | null }) {
  const prev = useRef<string | null>(null)
  useEffect(() => {
    if (user) posthog.identify(user.id, { plan: user.plan })   // internal id, non-personal traits
    else if (prev.current) posthog.reset()                     // was logged in, now logged out (never for anonymous visitors:
                                                               // that would cut their pre-signup events from the funnel)
    prev.current = user?.id ?? null
  }, [user?.id])
  return null
}
```

Call `reset()` explicitly in the logout handler too. Use the same `users.id` as the server's distinct id. Mixpanel and GA4 (`user_id`) follow the same idea: internal id, never email.

---

## 4. Count it from the database

For Minimal level, and to check any analytics number. Postgres / Supabase (adjust table names; use the business's timezone):

```sql
-- signups and paid orders per day (Cairo time)
select date_trunc('day', created_at at time zone 'Africa/Cairo') as day, count(*) as signups
from users group by 1 order by 1 desc limit 30;

-- revenue per Cairo day and currency: counted when the money came in (paid_at: online on paid, the counter's
-- pay_order, COD when the cash was collected at delivery; store-engineer sets it once), refunds subtracted on the
-- refund's own day (a closed day never changes). Not a status list: a status list like ('paid','fulfilled')
-- silently drops partially refunded and delivered COD orders.
with money as (
  select paid_at as at, currency, total_piasters as amount
    from orders where paid_at is not null
  union all
  select r.created_at, o.currency, -r.amount_piasters       -- the refund's day (its provider-confirmed date if you store one)
    from refunds r join payments p on p.id = r.payment_id join orders o on o.id = p.order_id   -- refunds hang off the payment
   where r.status = 'succeeded'
)
select (at at time zone 'Africa/Cairo')::date as day, currency, round(sum(amount) / 100.0, 2) as net_revenue
from money group by 1, 2 order by 1 desc, 2 limit 60;
-- one total across currencies only with the rate stored on each order (payments-engineer flows.md §3a), never today's rate.
-- Tested on Postgres 16 (2026-12): a card order at 23:30 Cairo on Dec 1 → Dec 1; one at 00:30 Cairo → Dec 2;
-- a delivered COD order (paid_at set at delivery) → its delivery day; a COD order shipped but not yet delivered,
-- a refused one and a cancelled one → not counted; a 50.00 refund on Dec 3 → -50.00 on Dec 3 (Dec 2 unchanged);
-- a requested (unconfirmed) refund → not subtracted; USD on its own row.
-- Count orders the same way: count(*) from orders where paid_at is not null.

-- share of signups with a first paid order within 7 days, by signup week
select date_trunc('week', u.created_at at time zone 'Africa/Cairo') as week, count(*) as signups,
       count(*) filter (where exists (
         select 1 from orders o where o.user_id = u.id and o.paid_at is not null
           and o.paid_at < u.created_at + interval '7 days')) as ordered_within_7d
from users u group by 1 order by 1 desc limit 12;

-- orders by first-touch channel (utm saved on the user at signup)
select coalesce(u.utm_source, 'direct/unknown') as source, count(o.id) as orders
from orders o join users u on u.id = o.user_id
where o.paid_at > now() - interval '30 days'
group by 1 order by 2 desc;
```

Run these read-only (Supabase SQL editor or a read-only role); exclude test/internal accounts (`where not u.is_internal`). For large tables, query speed and indexes are `speed-engineer`'s.

---

## 5. Funnels, retention, dashboards

- **Main funnel:** steps from the plan in order, with a conversion window (e.g. 7 days), broken down by `utm_source` or `plan`. Use the server event for the last step.
- **Retention:** "did the core action again" (e.g. `order_completed` or `project_created`) per weekly cohort, not "visited again".
- **Dashboard per question**, each chart titled with its question, with a note on the definition (date range, timezone, filters). Filter out internal users (person property set server-side, e.g. `is_internal` for your team's accounts) and use a separate dev project.
- **When numbers differ from the database:** consent-denied visitors, ad-blockers (client events), timezone, definition (attempted vs paid), and identity merges explain small gaps. Doubles mean double init, client + server both sending without dedupe, or retries.

---

## 6. UTM capture

- Read `utm_source`, `utm_medium`, `utm_campaign` (and `document.referrer`) on the first page view, keep them in first-party storage (cookie/localStorage, subject to consent where needed), and send them with the signup request; **save them on the user row on the server** (first touch). Analytics tools also record them as event properties automatically on page views.
- Use one lowercase convention for UTM values (`instagram`, not `Instagram`/`IG`) and write it in the plan.
- **Tag the links you share yourself.** WhatsApp messages and groups, Instagram/Facebook DMs, an Instagram bio link, QR codes and SMS arrive with no referrer and show up as "Direct", so the owner thinks Direct is the best channel and stops posting in groups. Keep a small link list with the tracking plan, one tagged link per place (`?utm_source=whatsapp&utm_medium=social&utm_campaign=eid_offer`, `utm_source=qr&utm_medium=offline`), and use only those.

---

## 7. A/B tests and feature flags

```ts
// server component / route: decide the variant on the server with the user's id
import { posthogServer } from '@/lib/posthog-server'
// Recent posthog-node versions evaluate flags with evaluateFlags() and read them with flags.getFlag(key)
// (which also records $feature_flag_called); getFeatureFlag(key, distinctId) is deprecated. Check current docs for the exact signature.
const variant = await getVariant('pricing-test', user.id)   // your small wrapper around the SDK call; e.g. 'control' | 'annual-first'
// charge from the server's price table for that variant; never from a price the browser sends
const price = PRICES[variant === 'annual-first' ? 'annual_first' : 'control']
```

- **Sticky:** flags evaluated with the same distinct id give the same variant; for anonymous visitors use the stable anonymous id and identify after signup so the variant carries over (check how the tool handles flag consistency across identify).
- **Exposure:** PostHog records `$feature_flag_called` when a flag value is read through its SDK (per its docs: `flags.getFlag()`/`isEnabled()` in Node, the React hooks, `getFeatureFlag` on mobile; reading all flags at once doesn't count); if you decide variants yourself, send `experiment_viewed { experiment, variant }` when the variant is actually shown, not when the page loads in the background.
- **Don't peek and stop.** Decide the run time up front in whole weeks (weekday and weekend behaviour differ) and don't stop early because the result first looks significant: early "95%" results often reverse. If the split between variants differs noticeably from the planned split (e.g. 50/50 planned, 58/42 seen), assignment or exposure is broken: treat the test as invalid and fix it before reading results.
- **Before starting:** one primary metric (e.g. `order_completed` per visitor in the test), guardrails (refunds, support tickets), run time, and whether traffic is enough. Most early apps can't detect small differences; say so plainly and suggest a bigger change, a before/after comparison, or talking to users.
- **Pricing tests:** the price shown and the price charged must come from the same server-side variant; the payment amount itself is `payments-engineer`'s. Check legal/consumer rules for showing different prices to different people.
- **After deciding:** remove the flag and the losing code path; write the result in the plan file.

---

## 8. Verifying events arrive

1. Open the tool's live view (PostHog activity, GA4 DebugView with `debug_mode`, Plausible realtime, Meta/TikTok Test Events).
2. Do the action once as a test user in the right environment (dev project, or production with an internal account).
3. Check: the event appears **once**, with the expected name, properties (no personal data), person/id, and source (browser vs server: PostHog shows `$lib` as `web` vs `posthog-node`).
4. For server events, also check the server logs for analytics errors and that serverless handlers flush before returning.
5. Compare the day's purchase count with the database query above.

Automatable checks for `qa-engineer`: a test that mocks the analytics client and asserts `order_completed` is sent once per paid order and its properties contain no email/phone keys.
