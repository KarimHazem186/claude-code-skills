# Coupons and offers, shipping fees, Egyptian addresses, couriers and COD settlement

Read this before building or reviewing coupons, offers or free shipping, a shipping fee calculation, the checkout address form, a courier integration (Bosta, Aramex, others) or courier webhooks. Rate limiting mechanics belong to `security-engineer`, message sending to `notifications-engineer`, form looks to `ux-designer`. Courier APIs change: the facts below were checked on 2026-12-13 from the couriers' own docs; check current docs before coding, and never invent endpoints or field names.

---

## 1. Coupons

```sql
create table coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                 -- store upper-case; random when it carries value (e.g. 8+ chars)
  kind text not null check (kind in ('percent','fixed','free_shipping')),
  value int not null check (value >= 0),     -- percent 1..100, or piasters
  max_discount int,                          -- cap for percent coupons, piasters
  min_order int not null default 0,          -- piasters, measured on the subtotal after offers
  starts_at timestamptz, ends_at timestamptz,
  max_uses int, used int not null default 0 check (max_uses is null or used <= max_uses),
  per_customer int default 1,
  scope_product_ids uuid[], scope_category_ids uuid[],   -- null = whole store
  stackable boolean not null default false,
  active boolean not null default true
);
create table coupon_redemptions (
  coupon_id uuid references coupons, order_id uuid references orders unique,
  customer_key text not null,                -- customer id, or normalized phone for guests
  created_at timestamptz default now()
);
```

**Validation (server, inside `computeTotals`)**: active, `now()` between dates (dates entered in the business time zone, e.g. Africa/Cairo, stored in UTC), subtotal of in-scope lines ≥ `min_order`, per-customer count < `per_customer`, total uses < `max_uses`, not combined with another coupon unless `stackable`. Return a clear reason the UI can show ("the coupon starts on…", "minimum order is…").

**Counting (in the order transaction)**:

```sql
update coupons set used = used + 1
 where id = $1 and active and (max_uses is null or used < max_uses);   -- 0 rows → limit reached, roll back
insert into coupon_redemptions (coupon_id, order_id, customer_key) values (…);
```

Per-customer limit: count redemptions for that `customer_key` inside the same transaction with a lock, or a unique index `(coupon_id, customer_key)` when the limit is 1. Prisma: `updateMany({ where: { id, used: { lt: max } }, data: { used: { increment: 1 } } })` and check `count`. Mongoose: `findOneAndUpdate({ _id, $expr: { $lt: ['$used', '$maxUses'] } }, { $inc: { used: 1 } }, { session })`.

**Give back on cancel**: inside the cancel transition (which already runs once): `used = used - 1` and delete the redemption (or, if you mark it with `cancelled_at`, make the unique index partial: `create unique index … on coupon_redemptions (coupon_id, customer_key) where cancelled_at is null`, or the customer can never use it again).

**Discount math**: percent on in-scope lines, capped by `max_discount`; fixed spread across in-scope lines in proportion to their totals (store each line's `discountShare` so refunds are exact); never below zero per line; free shipping sets shipping to 0 as its own rule (not a fixed discount equal to the fee). Offers (automatic, e.g. "2nd item 50%") apply before coupons unless the owner says otherwise.

**Shares add up exactly.** Rounding each line's share on its own loses piasters (100.00 over three 50.00 lines → 33.33 × 3 = 99.99). Round down, then hand the leftover piasters one each to the lines with the largest remainders (ties: the first line), so the shares sum to the discount and no share exceeds its line. Use the same helper for a percent coupon capped by `max_discount`, a cart-level offer, or a store-credit amount spread over lines:

```ts
// lib/store/split.ts. total and weights in integer piasters; BigInt so total × weight can't lose precision.
export function splitProportional(total: number, weights: number[]): number[] {
  if (!Number.isSafeInteger(total) || total < 0) throw new Error('BAD_TOTAL');
  if (weights.some((w) => !Number.isSafeInteger(w) || w < 0)) throw new Error('BAD_WEIGHT');
  const W = weights.reduce((s, w) => s + BigInt(w), 0n);
  if (W === 0n) throw new Error('NO_WEIGHT');
  if (BigInt(total) > W) throw new Error('MORE_THAN_LINES');          // a discount never makes the lines negative
  const parts = weights.map((w, i) => ({ i, q: (BigInt(total) * BigInt(w)) / W, r: (BigInt(total) * BigInt(w)) % W }));
  let left = BigInt(total) - parts.reduce((s, p) => s + p.q, 0n);      // fewer than weights.length piasters
  for (const p of [...parts].sort((a, b) => (b.r > a.r ? 1 : b.r < a.r ? -1 : a.i - b.i))) {
    if (left === 0n) break;
    p.q += 1n; left -= 1n;
  }
  return parts.map((p) => Number(p.q));
}
// splitProportional(10000, [5000, 5000, 5000]) → [3334, 3333, 3333]; (1000, [100, 200, 700]) → [100, 200, 700]
```

Tested with node (2026-12): the two examples above; 14,999 over three 5,000 lines → 5,000 + 5,000 + 4,999; 2,000 random cases always sum to the discount with every share between 0 and its line; zero weights or a discount above the lines' total → error.

**Automatic offers and bundles.** An offer is a DB row, never code: `offers(id, kind 'buy_x_get_y', buy_qty, get_qty, percent_off, scope_product_ids, scope_category_ids, starts_at, ends_at, active)`. `computeTotals` applies offers before the coupon; **the cheapest qualifying units get the discount** (not the most expensive; this is the owner's rule, so confirm it: some shops pair each free unit with its own group, the free one no dearer than the ones paid for with it), and the discount is stored as those lines' `discountShare`, so a return refunds exactly what the line paid (a free unit is a line that paid 0, not a missing line):

```ts
// Buy `buy` get `get` at pctOff% off, over the in-scope lines. lines: [{ id, unitPrice, qty }] in piasters.
export function buyXGetY(lines, buy, get, pctOff) {
  const units = lines.flatMap((l) => Array.from({ length: l.qty }, () => l)).sort((a, b) => a.unitPrice - b.unitPrice);
  const free = Math.floor(units.length / (buy + get)) * get;
  const share = {};
  for (const u of units.slice(0, free)) share[u.id] = (share[u.id] ?? 0) + u.unitPrice;
  for (const id in share) share[id] = Math.floor((2 * share[id] * pctOff + 100) / 200);   // half up, once per line
  return share;                                                                          // discount per line id
}
// 2 × 300.00 + 1 × 100.00, buy 2 get 1 free → { b: 10000 }; 1 × 9.99 + 1 × 9.99, buy 1 get 1 at 50% → { a: 500 }
```

Tested with node (2026-12): the two examples above; 3 × 300 + 3 × 100 with buy 2 get 1 → the two 100s free; 2 units with buy 2 get 1 → no discount. A bundle (kit) is a variant with `bundle_items` and no stock of its own; its stock comes from its parts (pricing-stock-orders.md §3).

**Abuse**: rate-limit the apply endpoint per IP and per customer (e.g. 10/min); don't say whether a code "exists but expired" vs "doesn't exist" for value-carrying codes if guessing is a concern; generate codes with `crypto.randomBytes`, not sequential.

## 2. Shipping fees

```sql
create table shipping_zones (id text primary key, name_ar text, name_en text, fee int not null, extra_per_kg int default 0, eta_days text);
create table governorates (code text primary key, name_ar text not null, name_en text not null, zone_id text references shipping_zones);
-- settings: free_shipping_over int (piasters), base_weight_grams int
```

- Typical zones (the owner fills the numbers; don't invent fees): Cairo/Giza · Alexandria/Delta/Canal · Upper Egypt · remote (Red Sea, Sinai, New Valley, Matrouh). Use Egypt's 27 governorates as a fixed list in the DB (the owner confirms the zone for each).
- `fee = zone.fee + max(0, ceil((weight - base) / 1000)) * extra_per_kg`, then free if the subtotal after discount ≥ `free_shipping_over`. Computed on the server, stored on the order.
- Pickup from the shop is a delivery method with fee 0, not a fake governorate.

## 3. Egyptian address fields

`governorate` (select from the table), `city_area` (text or a list per governorate), `street`, `building`, `floor`, `apartment`, `landmark` (very useful to drivers), `phone` (Egyptian mobile: `01[0125]` + 8 digits after removing spaces, `+20`, Arabic digits), optional second phone, `notes`. Required: governorate, area, street, building, phone. Store the address on the order as a snapshot (the customer may edit their saved address later). Labels and RTL are `ux-designer`'s.

## 4. Couriers — when and how

**When:** start with the staff typing the tracking number and the courier name on the order (status changes by hand). Connect a courier's API when typing becomes the bottleneck (as a rough trigger, dozens of shipments a day with one courier) or when COD reconciliation by hand starts going wrong. One courier first; a second only when coverage or price needs it.

**Pattern for any courier:**
1. `shipments(order_id unique, courier, courier_ref, tracking_number, status, cod_amount, label_url, created_at)`.
2. "Create shipment" runs on the server from the order (address snapshot, COD amount = order total for COD, your order id as the reference), from a job with retries, idempotent by order id (don't create two shipments on a retry).
3. Status updates from the courier's webhook (or polling if there are no webhooks) → map courier states to your order transitions (`shipped`, `delivered`, `delivery_failed`, `returned`) using the conditional transition.
4. **Webhook safety:** check the shared secret/header you configured (constant-time compare), reject otherwise; make it idempotent (store courier event id or `(tracking_number, state, timestamp)` unique); always answer quickly and process in a job.
5. Keys in env vars (`BOSTA_API_KEY`, `ARAMEX_USERNAME`, …), separate test/production values; never in code or the repo.

**Bosta** (docs.bosta.co, checked 2026-12-13):
- API key sent in the `Authorization` header; keys can be full-access or restricted. REST, base `https://app.bosta.co/api/v2/`.
- Create a delivery: `POST /api/v2/deliveries?apiVersion=1` (a bulk variant exists). Delivery types include Deliver, Cash Collection, Exchange and Customer Return Pickup; `cod` is the amount to collect (the docs state a maximum per delivery: check it).
- Webhooks: set a URL in the dashboard (Settings → API Integration) or per delivery (`webhookUrl`); sent on state changes; payload includes `trackingNumber`, `state`, `cod`, `businessReference`, `exceptionReason`, `numberOfAttempts`. **No signature is documented**; you can add custom headers (`webhookCustomHeaders`), so set a long random secret header and check it. Retries are not documented: also poll or reconcile for missed updates.
- Bosta's official Node SDK lists a staging host separate from production; use staging keys for tests.

**Aramex** (ws.aramex.net WSDLs, checked 2026-12-13):
- SOAP services: Shipping (`CreateShipments`, `PrintLabel`, `CreatePickup`, …) and Tracking (`TrackShipments`, …).
- Every call carries `ClientInfo` (UserName, Password, Version, AccountNumber, AccountPin, AccountEntity, AccountCountryCode, Source): all secrets/config, all from env vars.
- A JSON/REST version and push webhooks could not be confirmed: assume polling `TrackShipments` on a schedule unless the account manager confirms webhooks. Test credentials come from Aramex: check current docs.

Other couriers (J&T, Mylerz, R2S…): only what their current docs say.

## 5. COD settlement

- The courier pays out collected COD minus its fees on a schedule with a report. Import the report (CSV/API), match by tracking number/your reference, mark `cod_collected_at` and the fee per order, and list mismatches (delivered but not settled, amount differs, settled but order not delivered) for the owner.
- With `erp-engineer`: each delivered COD order is already a `sale` of its gross amount into that courier's clearing account (`paid_at` was set at delivery, `pricing-stock-orders.md` §5); the imported report is posted once with erp's `post_clearing_settlement` (the matched movements, the courier's fee, the net transferred to the bank), so the fee is booked and the bank line matches (erp `banks-and-general-ledger.md` §3b).
- Never set an order "paid" from a guess; for online payments the money side is `payments-engineer`'s reconciliation.
