# Restaurant ordering and own-driver delivery: modifiers, opening hours, delivery zones, dispatch, proof of delivery, driver cash

Read this when the shop is a restaurant, café, pharmacy or grocery with its own menu options (sizes, add-ons, "choose 2 sauces"), opening hours or a "pause orders" switch, sold-out items or scheduled orders, delivery priced by area, distance or a map pin, or its own drivers who accept orders and collect cash on delivery. Couriers like Bosta are in `coupons-shipping-couriers.md`; working-hours models, holidays and Ramadan hours in `booking-engineer`; the kitchen screen in `admin-dashboard`; the driver app in `mobile-engineer`. The cashier's drawer, shift close and posting cash to the books are back-office accounting: `erp-engineer`.

All code below was tested: the JS with node (Dec 2026), the SQL on Postgres 16.

---

## 1. Menu modifiers (sizes, add-ons, required choices)

AI sends `{ itemId, extras: [{ name, price }] }` and adds the extra's price from the body, or never checks that a required choice was made or the maximum respected: a free "large", ten paid sauces for nothing, a kitchen ticket missing the choice.

- **Model:** `option_groups(id, item_id or a link table, name_ar, name_en, required, min, max, sort)` and `options(id, group_id, name_ar, name_en, price_piasters, active)`. A size that has its own stock or SKU stays a **variant**; a choice that only changes the price or the ticket is an option.
- **The client sends option ids only.** `computeTotals` loads the item's groups and options from the DB and, per line: every option id belongs to a group of **that** item, is active, appears once; each group's count is within min/max, and required groups have a choice; the line's unit price = variant price + the DB option prices.
- **Merge key:** lines are merged by `variantId` **plus the sorted option ids**, never `variantId` alone, or "burger + cheese" and "burger" collapse into one line.
- **Snapshot** the chosen option names and prices on the order line (`order_line_options` or a JSON column), for the kitchen ticket, the invoice and refunds.

```ts
// lib/store/options.ts — groups loaded from the DB for this item:
// [{ id, name, required, min, max, options: [{ id, name, pricePiasters, active }] }]
export function priceOptions(groups, optionIds: string[]) {
  if (new Set(optionIds).size !== optionIds.length) throw new Error('DUPLICATE_OPTION')
  const byOption = new Map()
  for (const g of groups) for (const o of g.options) byOption.set(o.id, { g, o })
  const chosen = new Map(groups.map((g) => [g.id, [] as any[]]))
  for (const id of optionIds) {
    const hit = byOption.get(id)
    if (!hit) throw new Error(`OPTION_NOT_FOR_ITEM ${id}`)        // another item's option, or made up
    if (!hit.o.active) throw new Error(`OPTION_UNAVAILABLE ${id}`)
    chosen.get(hit.g.id)!.push(hit.o)
  }
  let delta = 0; const snapshot = []
  for (const g of groups) {
    const picked = chosen.get(g.id)!
    const min = g.required ? Math.max(1, g.min ?? 1) : (g.min ?? 0)
    if (picked.length < min) throw new Error(`CHOICE_REQUIRED ${g.id}`)
    if (g.max != null && picked.length > g.max) throw new Error(`TOO_MANY ${g.id}`)
    for (const o of picked) { delta += o.pricePiasters; snapshot.push({ group: g.name, name: o.name, pricePiasters: o.pricePiasters }) }
  }
  return { delta, snapshot }                                     // unit price = variant price + delta
}
export const lineKey = (l: { variantId: string; optionIds: string[] }) => `${l.variantId}|${[...l.optionIds].sort().join(',')}`
```
Tested: Large + Garlic → +30.00; no size → `CHOICE_REQUIRED`; 3 sauces with max 2 → `TOO_MANY`; another item's option → `OPTION_NOT_FOR_ITEM`; inactive → `OPTION_UNAVAILABLE`; the same id twice → `DUPLICATE_OPTION`; the same burger with and without an add-on gives two lines.

## 2. Accepting orders: opening hours, pause, sold out, scheduled orders

Hiding the menu in the browser doesn't stop the API: orders arrive at 3 a.m. or while the kitchen paused for the Iftar rush.

**Order creation checks on the server, in Africa/Cairo, every time:**
1. **The branch is open now** (its weekly hours, holidays and Ramadan overrides: reuse `booking-engineer`'s hours model), **or** the scheduled time falls inside its hours, at least the lead time ahead (e.g. 45 min) and at most N days ahead.
2. **`accepting_orders` is on and `paused_until` is null or past.** The pause is an owner/manager toggle ("pause 30 min", "until I resume"); storing `paused_until timestamptz` gives auto-resume without a job. Audited (`admin-dashboard`).
3. **Every item and option is `available`** (sold out today, a staff toggle) as well as `active` (not archived). Keep the two separate: "sold out" comes back tomorrow; "archived" doesn't.
4. If any check fails, reject with a clear message ("we open at 6 pm; schedule for later?") and keep the cart.

**Overnight hours are the classic bug:** a branch open 18:00–02:00 is open at 01:30 on the next calendar day. Check yesterday's shifts that cross midnight:

```ts
// hours: { [weekday 0=Sun..6]: [{ open: '18:00', close: '02:00' }] } — close <= open means it ends the next day
function cairoParts(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]))
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), min: Number(p.hour) * 60 + Number(p.minute) }
}
const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m }
export function isOpenAt(hours, d: Date) {
  const { day, min } = cairoParts(d)
  for (const r of hours[day] ?? []) {                    // today's shifts
    const o = toMin(r.open), c = toMin(r.close)
    if (c > o ? min >= o && min < c : min >= o) return true
  }
  for (const r of hours[(day + 6) % 7] ?? []) {          // yesterday's shift running past midnight
    const o = toMin(r.open), c = toMin(r.close)
    if (c <= o && min < c) return true
  }
  return false
}
```
Tested (open daily 18:00–02:00, Friday also 13:00–16:00): 01:30 Sunday Cairo in winter → open; 02:30 → closed; 17:00 → closed; 18:00 → open; Friday 13:30 and Saturday 01:45 in summer (UTC+3) → open; Friday 16:30 → closed. Then apply holidays and overrides from the hours model on top.

**Scheduled orders** store the instant (`scheduled_for timestamptz`, UTC) and show Cairo time; the kitchen screen lists them at `scheduled_for − prep time`. Stock for a scheduled order is taken when it is placed (same as COD), unless the owner says otherwise.

## 3. Delivery fee and zone by area, distance or map pin

Restaurants price delivery by area or distance, not by governorate. AI computes the distance in the browser and sends `deliveryFee`, or trusts a pin the customer can drag into the cheap zone.

- **The fee, the minimum order and "do we deliver here" are decided on the server at order creation, from server-side zones.** The body's fee, distance and zone are ignored, like any price.
- **Default (simplest, hardest to cheat):** the customer picks an **area** from a server-side list per branch (`delivery_areas(branch_id, name_ar, name_en, fee_piasters, min_order_piasters, active)`); the area decides the fee. The pin is optional and saved only to help the driver.
- **If the shop prices by distance or drawn zones:** the pin is still client input. Compute distance or containment on the server from the branch's stored location (haversine below, or PostGIS: enable the `postgis` extension and use `ST_Contains`/`ST_DWithin`; note `ST_MakePoint(lng, lat)` takes longitude first; check current docs), refuse a pin outside every zone, and **check the pin against the area or district the customer chose**, rejecting a pin far from it. The driver can flag "wrong location" and the fee difference is settled by staff, never automatically trusted.
- **Save both the pin and the typed address on the order** (snapshot): Egyptian addresses need the landmark and floor as much as the map.

```ts
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, rad = (x: number) => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))   // straight line; roads are longer, so price bands with margin
}
// tested: two points in central Cairo about 1.1 km apart → 1110 m
```

## 4. Own drivers: dispatch, proof of delivery

Add an own-driver branch to the **same** `TRANSITIONS` map in `pricing-stock-orders.md` §5 (don't build a second state machine), e.g. `preparing → ready → assigned → out_for_delivery → delivered | delivery_failed`, each through `transition()` and its side effects.

- **Claiming an order is a conditional update:** two drivers tapping "Accept" at the same second must not both get it.
  ```sql
  update orders set driver_id = $me, status = 'assigned', assigned_at = now()
   where id = $1 and status = 'ready' and driver_id is null;      -- 0 rows → "already taken"
  ```
  `$me` comes from the driver's session. A manager assigning by hand uses the same update. Unassigning (driver can't go) is its own transition back to `ready`, audited.
- **"Delivered" only from `out_for_delivery`, by the assigned driver, with proof:**
  - **Delivery code (recommended):** the server generates a 4-digit code with `crypto.randomInt(0, 10000)` when the order goes out, shows it to the customer (order page or SMS via `notifications-engineer`), and **never includes it in anything the driver app receives**. The driver types what the customer reads out; the server compares it (store it hashed or compare in constant time) and **limits attempts** (e.g. 5, then a manager must confirm), since 4 digits is only 10,000 guesses.
  - **Photo plus GPS position** within about 200 m of the pin: useful evidence for a dispute, not proof (GPS can be faked; `mobile-engineer` for capture). Store it privately.
  - Failed delivery (no answer, refused) is its own transition with a reason; COD refusals count per customer (`pricing-stock-orders.md` §6).

## 5. Driver cash custody (العهدة)

With its own drivers, a restaurant marks a COD order delivered and nothing records the cash the driver now holds. Money goes missing daily and nobody can say which driver has it.

- **An append-only `driver_cash` ledger.** The "delivered" side effect of a COD order inserts a `collected` row for the **order's server total** (never a number the driver types), in the same transaction, unique per order so a retry can't add it twice.
- **Handover:** a cashier or manager records the amount actually received from the driver as a negative `handover` row (`recorded_by` from their session, audit row via `admin-dashboard`). A difference is its own `shortage` row with a reason; nothing is edited or deleted. **The balance is the sum.** When `erp-engineer` runs the cash boxes, the same transaction also puts the cash into the receiving cashier's box and open shift through its cash movement function (`cash_move(box, open shift, 'driver_handover', +amount, …)`), so the drawer and the driver ledger move together.
- **Limits:** a driver whose balance plus the new order's total would pass their limit, or who hasn't handed over since the previous shift, gets no new COD orders: check it inside the claim, with the driver's row locked (`select … from drivers where id = $me for update`) so two parallel claims can't both pass.
- **Screens:** each driver's open balance and the list behind it (owner/manager); the driver sees their own. A daily "cash with drivers" total for the owner.

```sql
create table driver_cash (
  id bigint generated always as identity primary key,
  driver_id int not null references drivers,
  kind text not null check (kind in ('collected', 'handover', 'shortage', 'adjustment')),
  amount_piasters bigint not null,                 -- collected +, handover / shortage −
  order_id uuid references orders,                 -- orders.id is uuid (pricing-stock-orders.md §4)
  recorded_by uuid,                                -- the cashier/manager for a handover
  reason text,
  created_at timestamptz not null default now(),
  check (kind <> 'collected' or (order_id is not null and amount_piasters > 0)),
  check (kind <> 'handover' or amount_piasters < 0),
  check (kind not in ('shortage', 'adjustment') or reason is not null)
);
create unique index driver_cash_one_collect on driver_cash (order_id) where kind = 'collected';
create index on driver_cash (driver_id, created_at);
-- + a trigger that rejects UPDATE/DELETE (append-only), as for audit_logs in admin-dashboard

-- delivered (COD): one statement, so the cash row exists only if this driver's delivery really happened
with d as (
  update orders set status = 'delivered', delivered_at = now(),
         paid_at = case when payment_method = 'cod' then coalesce(paid_at, now()) else paid_at end  -- COD: the cash came in now
   where id = $1 and driver_id = $me and status = 'out_for_delivery' /* and the code matched */
  returning id, driver_id, total_piasters, payment_method
), c as (
  insert into driver_cash (driver_id, kind, amount_piasters, order_id)
  select driver_id, 'collected', total_piasters, id from d where payment_method = 'cod'
  returning id
)
select (select count(*) from d) as delivered, (select count(*) from c) as cash_rows;
-- delivered = 0 → refused (another driver, wrong state, already delivered): nothing changed, no cash row

-- claim with the cash limit (after locking the driver row in the same transaction); 0 rows → taken or over the limit:
update orders set driver_id = $me, status = 'assigned', assigned_at = now()
 where id = $1 and status = 'ready' and driver_id is null
   and (payment_method <> 'cod'
        or (select coalesce(sum(amount_piasters), 0) from driver_cash where driver_id = $me) + total_piasters
           <= (select cod_limit_piasters from drivers where id = $me and active));
```
Tested on Postgres 16: "delivered" by another driver, from `assigned`, or a second time → 0 orders updated and no cash row; the real delivery → one `collected` row; a second driver's claim of the same order → `UPDATE 0`; the "collected" row inserted twice for one order → unique violation; a driver holding 450.00 with a 1,000.00 limit can't claim a 700.00 COD order; after a 400.00 handover and a 50.00 shortage (with reason) the balance is 0 and the claim succeeds; a shortage without a reason and any delete are refused. Re-run (2026-12) with `orders.id uuid`: the COD delivery sets `paid_at` and writes one `collected` row; a card order delivered → no cash row, `paid_at` untouched; another driver's delivery → 0 rows.

## 6. Tests to hand to qa-engineer

Option price or a made-up option id in the body → DB price used / refused · required choice missing → refused · order at 01:30 for an 18:00–02:00 branch → accepted; at 02:30 → refused · order while paused or for a sold-out item through the API → refused · fee in the body → ignored; pin outside every zone → refused · two parallel claims → one "assigned", one "already taken" · "delivered" from `assigned` or with a wrong code → refused; 6th wrong code → locked · delivered twice → one cash row · over-limit driver → no new COD orders.
