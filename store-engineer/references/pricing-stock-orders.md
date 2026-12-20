# Money, totals, atomic stock, reservations, order states and COD

Read this before writing or reviewing checkout, cart totals, anything that changes stock, cancel/return/payment-failure paths, order status changes or the cash-on-delivery flow. Taking and confirming the payment itself belongs to `payments-engineer`; who may press which button to `admin-dashboard`. ORM APIs change between versions: check current docs (Prisma, Mongoose, Supabase, checked 2026-12).

---

## 1. Money

- **Integer piasters (or cents) everywhere**: `price_piasters int`, Prisma `Int` (or `Decimal` if the project already uses it; never `Float`), Mongoose `Number` holding integers. 199.99 EGP = `19999`; `Int` tops out at 21,474,836.47 EGP, so totals, balances and anything summed are `BigInt`/`bigint` (`erp-engineer` documents-and-balances.md §9).
- Convert only at the edges: parse input once (`Math.round(Number(x) * 100)` after cleaning Arabic digits), format for display with `Intl.NumberFormat('ar-EG', { style: 'currency', currency: 'EGP' })`.
- **One rounding rule in one function** (e.g. half up per line, then sum). Never `toFixed` in the middle of a calculation and never `parseFloat` on money from the DB.
- A currency column next to amounts if more than one currency may ever appear.

## 2. One `computeTotals` function

```ts
// lib/store/pricing.ts — the only place totals are computed (cart, checkout, invoice)
type LineInput = { variantId: string; qty: number };          // the ONLY things the client sends (+ coupon code, address)

export async function computeTotals(db, lines: LineInput[], opts: { couponCode?: string; governorate: string; customerId?: string }) {
  // merge duplicate lines for the same variant first (one line per variant, quantities added);
  // with menu options the key is variantId + sorted option ids (restaurant-and-own-delivery.md §1), never variantId alone
  lines = Object.values(lines.reduce((m, l) => { (m[l.variantId] ??= { ...l, qty: 0 }).qty += l.qty; return m; }, {} as Record<string, LineInput>));
  const ids = lines.map((l) => l.variantId);
  const variants = await db.variant.findMany({ where: { id: { in: ids }, active: true }, include: { product: true } });
  // every requested id must exist and be active; qty 1..MAX_PER_LINE
  // lineSubtotal = unitPrice * qty (integers)
  // discount: offers first, then coupon (validated, see coupons reference); never below 0 per line
  // shipping: from the zones table by governorate, free-over rule after discount
  // VAT: prices include VAT? vat = round(lineTotal * 14 / 114) per line (or per order: say which, and use it on the invoice)
  // shipping VAT: shippingLine(fee, config.shippingVatRate, pricesIncludeVat) below; its own invoice line, 0 until the accountant says it is taxable
  // total: prices include VAT → subtotal − discount + shipping.lineTotal (VAT is inside, only reported)
  //        VAT added on top   → subtotal − discount + line VAT + shipping.lineTotal (fee + its VAT)
  return { lines: [/* unitPrice, qty, discountShare, vat, lineTotal, name, sku */], subtotal, discount, shipping /* { fee, vat, lineTotal } */, vat /* lines + shipping */, total };
}
```

- **Ignore** `price`, `total`, `subtotal`, `discount`, `shipping`, `shippingFee`, `vat` in the request body. Validate the body with a zod object listing only ids, quantities, coupon code and address (zod's default strips unknown keys, so `price`/`total` are dropped); use `.strict()` only after every caller stops sending them.
- If `total` differs from the total the customer last saw (send `expectedTotal` from the client only for this comparison), return `409 { newTotal }` and show "the price changed, the new total is X, confirm?".
- The VAT-inclusive formula (`price * 14 / 114`) only applies when shown prices include VAT; when VAT is added on top it is `price * 14 / 100`. The rate comes from config, not scattered literals.
- **VAT on the delivery fee:** ask the accountant whether the fee the shop charges carries VAT. If it does, the fee is its own invoice and e-receipt line with its own VAT, in the same mode (included or added) and the same rounding as the product lines; free shipping is a 0 line with 0 VAT. Never add the shipping VAT to the total twice: in included mode it is already inside the fee.

```ts
// lib/store/pricing.ts (same file)
// Integer division rounded half up (amounts are never negative here).
const roundDiv = (n: number, d: number) => Math.floor((2 * n + d) / (2 * d));

// The delivery fee as its own invoice line. vatRate: from config, null until the accountant says it is taxable.
// pricesIncludeVat: the same mode as the product lines.
export function shippingLine(feePiasters: number, vatRate: number | null, pricesIncludeVat: boolean) {
  if (!Number.isSafeInteger(feePiasters) || feePiasters < 0) throw new Error('BAD_FEE');
  if (!vatRate || feePiasters === 0) return { fee: feePiasters, vat: 0, lineTotal: feePiasters };   // free shipping or not taxable
  const vat = pricesIncludeVat
    ? roundDiv(feePiasters * vatRate, 100 + vatRate)    // VAT is inside the fee
    : roundDiv(feePiasters * vatRate, 100);             // VAT is added on top
  return { fee: feePiasters, vat, lineTotal: pricesIncludeVat ? feePiasters : feePiasters + vat };
}
// shippingLine(5000, 14, true)  → { fee: 5000, vat: 614, lineTotal: 5000 }   (50 EGP including 6.14 VAT)
// shippingLine(5000, 14, false) → { fee: 5000, vat: 700, lineTotal: 5700 }
// shippingLine(0, 14, true) and shippingLine(5000, null, true) → vat 0
```

## 3. Atomic stock — patterns

**Prisma (Postgres/MySQL)** — conditional update and count, all in one interactive transaction:

```ts
// lock rows in a fixed order (by id) so two orders with the same variants can't deadlock;
// computeTotals merges duplicate lines for the same variant
const sorted = [...totals.lines].sort((a, b) => a.variantId.localeCompare(b.variantId));
await prisma.$transaction(async (tx) => {
  for (const l of sorted) {
    const r = await tx.variant.updateMany({
      where: { id: l.variantId, stock: { gte: l.qty } },
      data: { stock: { decrement: l.qty } },
    });
    if (r.count !== 1) throw new OutOfStockError(l.variantId);   // whole transaction rolls back
  }
  return tx.order.create({ data: { /* status, totals, lines: { create: snapshot } */ } });
});
```

`updateMany` returns `{ count }`; that count is the "rows affected" check. Never `findUnique` → `if (stock >= qty)` → `update({ data: { stock: stock - qty } })`.

**Raw SQL / Drizzle / Knex:** `UPDATE variants SET stock = stock - $2 WHERE id = $1 AND stock >= $2` and check the affected row count. When you must read first (e.g. to compute something complex), lock the row: `SELECT … FROM variants WHERE id = ANY($1) ORDER BY id FOR UPDATE` inside the transaction (lock in a fixed order, by id, to avoid deadlocks).

**Mongoose:**

```ts
const session = await mongoose.startSession();
await session.withTransaction(async () => {
  for (const l of [...lines].sort((a, b) => String(a.productId).localeCompare(String(b.productId)))) { // fixed order
    const ok = await Product.findOneAndUpdate(
      { _id: l.productId, stock: { $gte: l.qty } },
      { $inc: { stock: -l.qty } },
      { new: true, session },
    );
    if (!ok) throw new OutOfStockError(l.productId);             // no match → nothing updated
  }
  await Order.create([{ /* … */ }], { session });
});
```

Multi-document transactions need a replica set or sharded cluster (Atlas is one; a plain local `mongod` isn't). Without one, each conditional `findOneAndUpdate` is still atomic per document: on a later failure, undo the earlier lines with `$inc: +qty` and say that this is weaker. Never `product.stock -= qty; await product.save()`.

**Supabase:** the browser client can't run a multi-statement transaction; put the logic in a Postgres function and call it with `supabase.rpc('place_order', { … })` from the server (each RPC runs in one transaction):

```sql
create or replace function public.place_order(p_lines jsonb, p_governorate text, p_coupon text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_order uuid; v_customer uuid := auth.uid(); l jsonb; v_rows int;
begin
  if v_customer is null then raise exception 'not_signed_in'; end if;  -- the customer comes from the session, never a parameter
  -- recompute prices from public.products here (never trust p_lines prices)
  for l in select value from jsonb_array_elements(p_lines) order by value->>'variant_id' loop  -- fixed order: no deadlocks
    update public.variants set stock = stock - (l->>'qty')::int
     where id = (l->>'variant_id')::uuid and stock >= (l->>'qty')::int;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then raise exception 'out_of_stock:%', l->>'variant_id'; end if;
  end loop;
  insert into public.orders (customer_id, …) values (v_customer, …) returning id into v_order;
  return v_order;
end $$;
revoke execute on function public.place_order(jsonb, text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text) to authenticated;
```

Keep RLS on with **no** customer UPDATE policy on `variants` and no direct INSERT policy on `orders`: the function is the only way in. `security definer` with an empty `search_path` and schema-qualified names; call it with the user's session client so `auth.uid()` is set (more on definer functions: `security-engineer`).

Add a DB guard too: `CHECK (stock >= 0)` (SQL) — a bug then fails loudly instead of going negative.

## 4. When stock is taken, and giving it back once

| Payment | Take stock | Give back |
|---|---|---|
| COD | When the order is placed | On cancel (before shipping), on refused delivery when the parcel returns, on return after inspection |
| Online | Reserve at `awaiting_payment` with `reservedUntil` (e.g. 15–30 min) | Payment failed or expired: a job releases it; on `paid` the reservation becomes the sale |

- **Restore inside the state change, once:** `const CANCELLABLE = Object.keys(TRANSITIONS).filter((s) => TRANSITIONS[s].includes('cancelled'))`, then `updateMany({ where: { id, status: { in: CANCELLABLE } }, data: { status: 'cancelled', stockRestored: true } })`, and only if `count === 1` give the stock back, in the same transaction. A second cancel matches 0 rows and does nothing. `awaiting_payment → cancelled` releases the reservation; the other states restore the sold stock.
- The release job uses the same conditional update (`WHERE status = 'awaiting_payment' AND reserved_until < now()`), so it can't race with a late `paid` event. A payment that arrives after release goes to `payments-engineer`'s "paid after expiry" path (re-take stock if available, otherwise refund).
- **Stock movements ledger (Growing+):** `stock_movements(id, variant_id, qty_change, kind: sale|return|adjustment|reservation|release, order_id, reason, actor_id, created_at)`, written in the same transaction as the change. The stock column stays the fast number; the ledger explains it. Manual adjustments require a reason (and an audit row via `admin-dashboard`).
- **With `erp-engineer` (stock per branch, average cost):** the sale decrement goes through its stock movement function for the order's branch (`stock_out(item, branch, qty, 'sale', …)`, same transaction as the order), and the order line saves the unit cost it returns, so profit uses that snapshot. Reservations are holds on sellable stock, not stock movements: nothing is written to its movements until the reservation becomes the sale. For a batch-tracked item (`erp-engineer`), the sale calls `stock_out_fefo` and saves each pick in `order_line_batches` (erp `inventory-and-staff-extras.md` §1).

### Staff edits, stock counts, imports and sales outside the site

An admin form or import that saves `stock = 10` (an absolute number the staff typed) erases every sale that happened between opening the form and saving it, and the item oversells. So **nothing outside the order path writes an absolute stock number blindly.**

- **Received, damaged, lost, gifted → a delta**, through the same atomic update and a movement in one transaction. The form sends `{ change: +5, reason: 'received from supplier' }`, never `{ stock: 15 }`:

```sql
with u as (
  update variants set stock = stock + $2          -- $2 = +5 received, -1 damaged
   where id = $1 and stock + $2 >= 0
  returning id
)
insert into stock_movements (variant_id, qty_change, kind, reason, actor_id)
select id, $2, 'adjustment', $3, $4 from u;       -- 0 rows inserted → would go negative: refuse
```

- **A stock count (stocktake) → compare-and-set on the value the staff saw.** (With `erp-engineer`, a stock count is its count document, erp `inventory-and-staff-extras.md` §3, not a compare-and-set on stock.) The `stock` column is what can still be *sold*: it already dropped for COD orders placed and payments reserved but not shipped, while those units are still on the shelf. So the shelf count minus the units committed to unshipped orders is the new sellable stock (otherwise the count re-adds them and they sell twice). The save only succeeds if stock hasn't moved since the form opened:

```ts
// units still on the shelf but already sold or reserved (not yet shipped)
const committed = await tx.orderLine.aggregate({
  where: { variantId: id, order: { status: { in: ['awaiting_payment', 'pending', 'paid', 'confirmed', 'preparing'] } } },
  _sum: { quantity: true },
});
const newStock = countedOnShelf - (committed._sum.quantity ?? 0);
if (newStock < 0) throw new Conflict('Fewer items on the shelf than open orders need: check before saving.');
const r = await tx.variant.updateMany({
  where: { id, stock: seenStock },          // the number shown when the form opened
  data: { stock: newStock },
});
if (r.count !== 1) throw new Conflict('Stock changed while you were counting (a sale happened). Reload and check again.');
await tx.stockMovement.create({ data: { variantId: id, qtyChange: newStock - seenStock, kind: 'adjustment', reason: 'stock count', actorId } });
```

  Use the project's own status names (the open states before `shipped`; `awaiting_payment` only while its reservation is live). Count during quiet hours, or per shelf and save each line right away, so conflicts stay rare.
- **Imports:** a supplier file's stock column is either "add this many" (delta, as above) or "this is the count" (the same calculation: count minus units committed to unshipped orders, compare-and-set against the stock at the moment the preview was made; rows that changed since go to the report as "skipped, stock moved"). Confirm which with the owner before the first run.
- **Sales outside the site** (in the shop, by phone, Instagram or WhatsApp DMs, another marketplace): every one of them is recorded, or the site sells what's already gone. Give staff a quick "manual sale" screen (or a POS) that creates an order with `channel: 'shop' | 'instagram' | 'whatsapp' | 'phone'` through **the same atomic place-order path** (stock decremented with `stock >= q`, `sale` movement). Reports can then split sales by channel.
- **Other marketplaces with their own stock** (if the shop also lists there): the site's DB is the one true number; push stock to the marketplace from it and pull their orders into the same order path, through the marketplace's seller API (check its current docs) or by hand on a schedule. Until that's automatic, keep a small safety buffer (list less stock than you have) on the other channel.
- `CHECK (stock >= 0)` stays on, so a bug in any of these paths fails instead of going negative.

## 5. Order states

```ts
// lib/store/order-states.ts
export const TRANSITIONS = {
  awaiting_payment: ['paid', 'cancelled'],          // 'paid' only from payments-engineer's verified event (online); at the counter, pay_order
  paid:       ['confirmed', 'cancelled'],
  pending:    ['confirmed', 'cancelled'],           // COD
  confirmed:  ['preparing', 'cancelled'],
  preparing:  ['shipped', 'cancelled'],
  shipped:    ['delivered', 'delivery_failed'],
  delivery_failed: ['shipped', 'returned'],          // retry or back to the shop
  delivered:  ['return_requested'],
  return_requested: ['returned', 'delivered'],
  returned:   ['refunded'],
} as const;

export async function transition(tx, orderId, from, to, actor) {
  if (!TRANSITIONS[from]?.includes(to)) throw new BadTransition(from, to);
  const r = await tx.order.updateMany({ where: { id: orderId, status: from }, data: { status: to } });
  if (r.count !== 1) throw new Conflict('order changed, reload');
  await SIDE_EFFECTS[`${from}->${to}`]?.(tx, orderId, actor);   // stock, coupon, outbox message — same tx
}
```

- The route takes `to` (and a reason when cancelling) from the body, reads `from` from the DB, and calls `transition`. **Never `update({ data: { status: body.status } })`.**
- Side effects that leave the DB (SMS, courier call, refund API) go to an **outbox** row written in the same transaction and sent by a worker, so a retry never sends twice.
- Keep a `order_status_history(order_id, from, to, actor_id, reason, at)` table; staff permissions per transition come from `admin-dashboard`.

## 6. Cash on delivery

- Confirmation step for new customers, high totals or past refusals: a call or WhatsApp message (`notifications-engineer`), order stays `pending` until confirmed; auto-cancel unconfirmed orders after N hours (releases stock once).
- Count refused/failed deliveries per phone number; above a threshold, require confirmation or online payment. Phone numbers are personal data: don't print them in logs.
- COD collected by the courier is reconciled against its settlement report (see couriers reference); mark `cod_collected_at` per order from the report, not by hand guesses. COD collected by the shop's **own drivers** is a per-driver cash ledger with handovers (`restaurant-and-own-delivery.md` §5), and their states (`ready → assigned → out_for_delivery`) are added to the `TRANSITIONS` map above, not a second state machine.

## 7. Tests that prove it

- 20 parallel checkouts for stock 5 → exactly 5 orders, stock 0, 15 "out of stock" errors.
- Two parallel cancels → one success, stock restored once.
- Body with `price: 1, total: 1, shippingFee: 0` → saved order uses DB prices and the zone fee.
- Hand-written VAT example (e.g. 3 lines) matches the function to the piaster.
