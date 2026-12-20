# Price lists (retail, wholesale, quantity breaks) and one invoice paid by several methods

Read this when a shop sells the same item at different prices to different customers (قطاعي / جملة, a VIP or a trader list), wants quantity breaks ("110 EGP from 6 pieces") or scheduled price changes, or when a counter / POS sale is paid partly in cash and partly by card, wallet, gift card or store credit, or sells by barcode scanner, scale labels and an 80 mm receipt printer. It extends `computeTotals` and the atomic order path in [pricing-stock-orders.md](pricing-stock-orders.md); the cash drawer, shifts and Z report are `erp-engineer`'s (`cash_move`); gateway payments and their webhooks are `payments-engineer`'s; who may do what is `admin-dashboard`'s permission matrix. Tested on Postgres 16 and Node (2026-12).

---

## 1. Price lists

**Rules**
- **The server picks the price from the customer's list, never from the request.** The body still carries only ids and quantities; a `price`, `unitPrice` or `priceListId` in it is dropped like any other price field. The list comes from the customer record (online: the signed-in customer; at the counter: the customer the cashier selected, loaded by id on the server).
- **Customer's list first, then the default list.** Inside a list, the biggest quantity break the line's quantity reaches. If the customer's list has no row for this item (or the quantity is below its smallest break), the default list's price applies. No row anywhere → the item can't be sold (an error, never price 0).
- **Dates are Cairo calendar dates, both ends included**, compared with today in `Africa/Cairo` (not the server's UTC date, which is still yesterday until 02:00/03:00 Cairo time). A row whose `valid_to` has passed is ignored.
- **Price changes are scheduled, not overwritten:** end the old row (`valid_to = 2026-12-31`) and add the new one (`valid_from = 2027-01-01`). The DB refuses two rows of the same list, item and break that both apply on one day. Temporary sales (Ramadan, Black Friday) are offers or coupons in `computeTotals`, not edits to the list.
- **The order line snapshots which list, row and price were used** (`price_list_id`, `price_list_item_id`, `unit_price_piasters`), so changing the list later never changes old orders or invoices.
- **Prices in a list follow the shop's VAT mode** (included or added on top), the same as every other price; the VAT and rounding in `computeTotals` don't change.
- **Moving a customer to another list is a permission** (e.g. `customers.set_price_list`, owner or manager), checked on the server and written to the audit log (`admin-dashboard`). A cashier can choose a customer but can't change that customer's list, and there is no "wholesale" switch on the POS screen. A wholesale sale at the counter needs a named wholesale customer on the order (not "walk-in"), printed on the receipt, so the owner can review wholesale sales per cashier.
- **Adding price lists to a shop that already has `variants.price`:** with the owner's yes, after a fresh backup, on a copy first: in the same migration, copy those prices into the default list and make `computeTotals` read only from the lists (one place for a price, not two).

Ids are `uuid` like the store's `place_order` and coupons; use your project's id type.

```sql
create extension if not exists btree_gist;   -- for the overlap rule below (available on Supabase)

create table price_lists (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                 -- 'retail', 'wholesale', 'vip'
  name text not null,                        -- shown to staff: قطاعي، جملة
  is_default boolean not null default false
);
create unique index one_default_price_list on price_lists (is_default) where is_default;

create table price_list_items (
  id uuid primary key default gen_random_uuid(),
  price_list_id uuid not null references price_lists,
  variant_id uuid not null references variants,
  unit text,                                                       -- null = the base unit; with erp units: the selling unit (carton)
  min_qty int not null default 1 check (min_qty >= 1),            -- quantity break, in base units: this price from min_qty pieces up
  price_piasters bigint not null check (price_piasters > 0),      -- price of one `unit`
  valid_from date,                                                 -- Cairo calendar dates, both inclusive; null = open
  valid_to date,
  check (valid_to is null or valid_from is null or valid_to >= valid_from),
  -- one price per list + variant + unit + break on any given day (no two rows that both apply)
  exclude using gist (price_list_id with =, variant_id with =, coalesce(unit, '') with =, min_qty with =,
                      daterange(valid_from, valid_to, '[]') with &&)
);

alter table customers add column price_list_id uuid references price_lists;   -- null = the default list

-- The one place a unit price comes from. Customer's list first, then the default list;
-- inside a list the biggest break that the quantity (in base units) reaches; only rows valid on p_day.
-- search_path is set so it also works when called from place_order (security definer, search_path = '').
create function pick_price(p_customer uuid, p_variant uuid, p_qty int,
                           p_day date default (now() at time zone 'Africa/Cairo')::date, p_unit text default null)
returns table (price_list_id uuid, price_list_item_id uuid, price_piasters bigint)
language sql stable set search_path = public, pg_temp as $$
  with lists as (
    select c.price_list_id as id, 1 as pref from customers c where c.id = p_customer and c.price_list_id is not null
    union all
    select id, 2 from price_lists where is_default
  )
  select i.price_list_id, i.id, i.price_piasters
    from lists l join price_list_items i on i.price_list_id = l.id
   where i.variant_id = p_variant and i.unit is not distinct from p_unit and i.min_qty <= p_qty
     and (i.valid_from is null or i.valid_from <= p_day)
     and (i.valid_to   is null or i.valid_to   >= p_day)
   order by l.pref, i.min_qty desc
   limit 1
$$;

-- the order line keeps which list, row and price were used
alter table order_lines
  add column price_list_id uuid references price_lists,
  add column price_list_item_id uuid references price_list_items,
  -- with erp-engineer's units (item_units): the unit sold and its factor, snapshotted
  add column unit text, add column factor_to_base bigint check (factor_to_base > 0), add column base_qty bigint,
  add constraint order_lines_unit_qty check (unit is null or base_qty = qty * factor_to_base);
-- (unit_price_piasters already exists: it is the snapshot of price_piasters, per `unit`)
```

In `computeTotals`, the unit price of each (merged) line comes from `pick_price(customer, variant, qty)` (or the JS version below, same rule) instead of `variant.price` (with erp units: `qty` in base units plus the unit, and the line saves `unit`, `factor_to_base`, `base_qty`); everything after it (offers, coupon, shipping, VAT, rounding) is unchanged. The customer comes from the session or the order's customer row, never from the body. With Supabase, call `public.pick_price` inside `place_order` (it already runs in one transaction) and keep RLS so customers can read their own list's prices at most, never write them.

The same rule in TypeScript, for a Prisma project without the SQL function (load the candidate rows of both lists for the cart's variants in one query):

```ts
// lib/store/price-lists.ts
// "Today" in Cairo as YYYY-MM-DD: ux-designer's shared helper (in SQL, erp-engineer's cairo_today() when erp is installed)
import { todayInTz } from '@/lib/dates';

type Row = { id: string; priceListId: string; minQty: number; pricePiasters: number; validFrom: string | null; validTo: string | null };

export function pickPrice(rows: Row[], o: { customerListId: string | null; defaultListId: string; qty: number; day: string }) {
  const valid = (r: Row) => r.minQty <= o.qty && (!r.validFrom || r.validFrom <= o.day) && (!r.validTo || r.validTo >= o.day);
  for (const listId of [o.customerListId, o.defaultListId]) {
    if (listId == null) continue;
    const best = rows.filter((r) => r.priceListId === listId && valid(r)).sort((a, b) => b.minQty - a.minQty)[0];
    if (best) return { priceListId: best.priceListId, priceListItemId: best.id, unitPrice: best.pricePiasters };
  }
  return null;   // not sellable: refuse the line
}
```

Dates from Prisma `@db.Date` arrive as `Date` objects at UTC midnight: compare them as `toISOString().slice(0, 10)` strings, as above. Only for `@db.Date` columns, never for a date picker's `Date` or a timestamp (that gives the UTC day, not Cairo's). The `day` passed to `pickPrice` is `todayInTz()` (`ux-designer`'s `lib/dates`), never a local copy of the Cairo-date code.

**Tested:** retail customer, 1 piece → 120.00 from the retail list; 6 pieces → the 110.00 break; an old 100.00 row that ended 2026-06-30 applied on that day and is ignored after it; the 130.00 row starts on 2027-01-01; a wholesale customer buying 12 → 95.00 from the wholesale list, buying 3 (below its break) → 120.00 from retail; an item missing from the wholesale list → the retail price; an unknown item → no price; `price: 1` and `priceListId` in the body change nothing; an overlapping row and a second default list are refused; a carton row (`unit`, `min_qty` 24 base units) applies from 24 pieces; `pick_price` returns the wholesale price when called from a `place_order`-style `security definer` function with `search_path = ''` (without its own `set search_path` that call fails).

## 2. One invoice, several payment methods (split tender at the counter)

**Rules**
- **One `order_payments` row per method** (`cash`, `card`, `wallet`, `gift_card`, `store_credit`), amount in piasters, with its reference. The order becomes `paid` only when **the rows add up exactly to the order total**, all in one transaction (`pay_order` below). Less or more is refused; the cashier fixes the split.
- At the counter, `pay_order` is the payment event: cash is in the drawer and the card approval number is typed from the terminal. Online orders still become `paid` only from `payments-engineer`'s verified webhook, so `pay_order` only accepts orders of the counter channel (`channel = 'shop'`; use your orders' name for it).
- **The order keeps its salesperson** (`orders.salesperson_id`), copied to `erp-engineer`'s mirrored document for commission; who may set it is `admin-dashboard`'s permission matrix.
- **Only the cash part enters the cashier's drawer**, as one `sale` movement through `erp-engineer`'s `cash_move` into the open shift (net: what was handed over minus the change), referenced to the cash `order_payments` row (one cash line per sale). Card, wallet, gift card and store credit never touch the drawer; the Z report lists them separately.
- **Change is given only from the cash part:** the customer hands over 500 for a 350 cash part → 150 change. A card or wallet line can't carry a "tendered" amount or change, and can't be larger than needed (the total would not match).
- **A card payment on the bank's terminal is entered with its approval (authorization) number**, and a wallet / InstaPay payment with its transaction id. No number, no row. Approval codes can repeat across terminals and days, so don't make them unique. Card-terminal and wallet/InstaPay money arrives in the bank later, net of fees: with `erp-engineer`, each such line is a sale into that provider's clearing account and the bank's settlement posts the fee and the net there (erp `banks-and-general-ledger.md` §3b); only gateway (Paymob/Kashier) payouts are `payments-engineer`'s reconciliation.
- **Gift card and store credit lines spend that balance in the same transaction**, with the atomic conditional spend in [balances-and-signup-offers.md](balances-and-signup-offers.md) §1 and §3. Until that code is written, `pay_order` and `refund_payment` refuse them ("not implemented"), never mark paid without spending. Their refund passes the `return_id`, or two partial refunds on one order hit `balance_once_per_order`.
- **Refunds go back to the original methods, in a fixed order: card, then wallet, then gift card, then store credit, then cash last**, each capped at what that line paid minus what was already refunded on it. So a card payment is never turned into cash at the counter. A card refund is done on the bank terminal (or the gateway through `payments-engineer`) and recorded with its reference; a cash refund comes out of the drawer of the shift open **now**. Exceptions (the customer wants cash for a card payment, the card is closed, a gift card has expired): **ask the owner**, and record who approved it.

```sql
alter table orders add column salesperson_id uuid;   -- copied to erp-engineer's mirror document; who may set it: admin-dashboard

create table order_payments (                 -- append-only, except refunded_piasters (moved only by refund_payment; trigger below)
  id bigint generated always as identity primary key,               -- bigint: erp-engineer's cash_movements.ref_id points here
  order_id uuid not null references orders,
  method text not null check (method in ('cash', 'card', 'wallet', 'gift_card', 'store_credit')),
  amount_piasters bigint not null check (amount_piasters > 0),      -- what this method paid toward the total
  tendered_piasters bigint,                                         -- cash only: what the customer handed over
  change_piasters bigint,                                           -- cash only: tendered - amount
  reference text,                                                   -- card: approval code from the bank terminal; wallet: transaction id; gift card: card id
  refunded_piasters bigint not null default 0,
  created_by uuid, created_at timestamptz not null default now(),
  check (refunded_piasters between 0 and amount_piasters),
  check (method = 'cash' or (tendered_piasters is null and change_piasters is null)),            -- change only from cash
  check (method <> 'cash' or (tendered_piasters >= amount_piasters and change_piasters = tendered_piasters - amount_piasters)),
  check (method not in ('card', 'wallet') or coalesce(reference, '') ~ '^[A-Za-z0-9-]{4,40}$')  -- no card or wallet line without its number (a null would pass a plain ~)
);
create index on order_payments (order_id);
create unique index one_cash_line_per_order on order_payments (order_id) where method = 'cash';

create function order_payments_guard() returns trigger language plpgsql as $$
declare x order_payments;
begin
  if tg_op = 'DELETE' then raise exception 'order_payments are append-only' using errcode = 'P0001'; end if;
  x := new; x.refunded_piasters := old.refunded_piasters;
  if x is distinct from old or new.refunded_piasters < old.refunded_piasters then
    raise exception 'only refunded_piasters may change, and only up' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger order_payments_guard before update or delete on order_payments
  for each row execute function order_payments_guard();

create table order_payment_refunds (          -- append-only: one row per refund, with its reference, who and when
  id bigint generated always as identity primary key,
  payment_id bigint not null references order_payments,
  amount_piasters bigint not null check (amount_piasters > 0),
  reference text,                                                   -- card: terminal refund reference; wallet: transaction id
  return_id uuid,                                                   -- the return it belongs to (returns-tax-import.md §1)
  created_by uuid, created_at timestamptz not null default now()
);

-- p_payments: [{"method":"cash","amount":35000,"tendered":50000},{"method":"card","amount":65000,"reference":"483920"}]
-- amounts are what each method pays toward the total; the server computes the change.
create function pay_order(p_order uuid, p_payments jsonb, p_box bigint, p_shift bigint, p_user uuid)
returns bigint                                -- the change to hand back, in piasters
language plpgsql as $$
declare o orders; p jsonb; v_sum bigint := 0; v_cash bigint := 0; v_change bigint := 0; v_row bigint; v_cash_row bigint;
begin
  select * into o from orders where id = p_order and status = 'awaiting_payment'
     and channel = 'shop' for update;        -- the counter channel; online orders are paid only by the verified webhook
  if not found then raise exception 'order % is not a counter order awaiting payment', p_order using errcode = 'P0001'; end if;

  select coalesce(sum((x->>'amount')::bigint), 0) into v_sum from jsonb_array_elements(p_payments) x;
  if v_sum <> o.total_piasters then
    raise exception 'payments % do not equal the order total %', v_sum, o.total_piasters using errcode = 'P0001';
  end if;

  for p in select value from jsonb_array_elements(p_payments) loop
    if p->>'method' in ('gift_card', 'store_credit') then
      -- when written: the atomic conditional spend of that balance here (balances-and-signup-offers.md §1, §3)
      raise exception '% payment is not implemented', p->>'method' using errcode = 'P0001';
    end if;
    insert into order_payments (order_id, method, amount_piasters, tendered_piasters, change_piasters, reference, created_by)
    values (p_order, p->>'method', (p->>'amount')::bigint,
            case when p->>'method' = 'cash' then coalesce((p->>'tendered')::bigint, (p->>'amount')::bigint)
                 else (p->>'tendered')::bigint end,                       -- "tendered" on a card line → refused by the check
            case when p->>'method' = 'cash' then coalesce((p->>'tendered')::bigint, (p->>'amount')::bigint) - (p->>'amount')::bigint end,
            nullif(trim(p->>'reference'), ''), p_user)                    -- the checks above refuse a bad row
    returning id into v_row;
    if p->>'method' = 'cash' then
      v_cash := (p->>'amount')::bigint; v_cash_row := v_row;
      v_change := coalesce((p->>'tendered')::bigint, v_cash) - v_cash;
    end if;
  end loop;

  -- only the cash part enters the drawer, as one net sale movement (tendered minus change)
  if v_cash > 0 then
    perform cash_move(p_box, p_shift, 'sale', v_cash, cairo_today(), 'order_payment', v_cash_row, p_user);   -- erp's Cairo date
  end if;

  update orders set status = 'paid', paid_at = now() where id = p_order and status = 'awaiting_payment';   -- paid_at: pricing-stock-orders.md §5
  return v_change;
end $$;

-- one refund against one original payment line; planRefund (JS below) decides the lines and amounts
create function refund_payment(p_payment bigint, p_amount bigint, p_reference text, p_box bigint, p_shift bigint, p_user uuid,
                               p_return uuid default null)
returns bigint language plpgsql as $$       -- the refunds row
declare m text; v_id bigint;
begin
  update order_payments set refunded_piasters = refunded_piasters + p_amount
   where id = p_payment and p_amount > 0 and refunded_piasters + p_amount <= amount_piasters
  returning method into m;
  if not found then raise exception 'refund % is more than what is left on payment %', p_amount, p_payment using errcode = 'P0001'; end if;
  if m in ('card', 'wallet') and coalesce(p_reference, '') !~ '^[A-Za-z0-9-]{4,40}$' then
    raise exception 'a % refund needs the terminal or wallet reference', m using errcode = 'P0001';
  end if;
  if m in ('gift_card', 'store_credit') then
    -- when written: a spend_return entry with return_id = p_return on that balance, same transaction
    raise exception '% refund is not implemented', m using errcode = 'P0001';
  end if;
  insert into order_payment_refunds (payment_id, amount_piasters, reference, return_id, created_by)
  values (p_payment, p_amount, nullif(trim(p_reference), ''), p_return, p_user) returning id into v_id;
  if m = 'cash' then   -- out of the drawer of the shift that is open now, not the original one
    perform cash_move(p_box, p_shift, 'refund', -p_amount, cairo_today(), 'order_payment_refund', v_id, p_user);
  end if;
  return v_id;
end $$;
```

The POS route validates the split before calling `pay_order` (so the cashier sees a clear message; the DB checks again), and plans refunds with the fixed order:

```ts
// lib/store/split-tender.ts
type Tender = { method: 'cash' | 'card' | 'wallet' | 'gift_card' | 'store_credit'; amount: number; tendered?: number; reference?: string };

export function checkTender(total: number, payments: Tender[]) {
  const errors: string[] = [];
  let sum = 0, change = 0;
  for (const p of payments) {
    if (!Number.isSafeInteger(p.amount) || p.amount <= 0) errors.push('bad amount');
    if ((p.method === 'card' || p.method === 'wallet') && !/^[A-Za-z0-9-]{4,40}$/.test(p.reference ?? '')) errors.push(`${p.method} needs its approval/reference number`);
    if (p.method !== 'cash' && p.tendered != null) errors.push('change is given only from cash');
    if (p.method === 'cash') {
      const t = p.tendered ?? p.amount;
      if (t < p.amount) errors.push('cash handed over is less than the cash part');
      change += t - p.amount;
    }
    sum += p.amount;
  }
  if (sum !== total) errors.push(`payments ${sum} ≠ total ${total}`);
  if (payments.filter((p) => p.method === 'cash').length > 1) errors.push('one cash line per sale');
  if (payments.some((p) => p.method === 'gift_card' || p.method === 'store_credit')) errors.push('gift card / store credit not implemented yet');
  const drawer = payments.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amount, 0);
  return { ok: errors.length === 0, errors, change, drawer };
}

const REFUND_ORDER = ['card', 'wallet', 'gift_card', 'store_credit', 'cash'];
type Paid = { id: number; method: Tender['method']; amount: number; refunded: number };

// which payment lines a refund goes back to; each line then goes through refund_payment
export function planRefund(payments: Paid[], amount: number) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('BAD_AMOUNT');
  const plan: { paymentId: number; method: string; amount: number }[] = [];
  let left = amount;
  const sorted = [...payments].sort((a, b) => REFUND_ORDER.indexOf(a.method) - REFUND_ORDER.indexOf(b.method) || a.id - b.id);
  for (const p of sorted) {
    const room = p.amount - p.refunded;
    if (room <= 0 || left === 0) continue;
    const take = Math.min(room, left);
    plan.push({ paymentId: p.id, method: p.method, amount: take });
    left -= take;
  }
  if (left > 0) throw new Error('REFUND_MORE_THAN_PAID');
  return plan;
}
```

The refund **amount** itself still comes from the return flow on the server (line snapshot and coupon share, [returns-tax-import.md](returns-tax-import.md) §1); `planRefund` only decides where it goes. node-pg returns `bigint` columns as strings: convert with `Number()` (safe below 90 trillion EGP) or `BigInt()` before adding.

**Tested:** a 1,000.00 order paid 350 cash (500 handed over) + 650 card → change 150.00, drawer +350.00, order `paid`; 900 or 1,100 in total → refused, nothing written; a card line without its approval number, a card line with "tendered", or cash handed over below the cash part → refused; card + wallet only → drawer unchanged; paying the same order twice → refused; refunding 200 then 200 more of a 350 cash line → the second is refused; a card refund without a reference → refused; an online order, a gift card or a store credit line → refused by `pay_order`, nothing written; two cash lines → refused; a card refund's reference and return id are saved in `order_payment_refunds`; editing an amount, lowering `refunded_piasters` or deleting a payment row → refused by the trigger; `planRefund` sends 200 to the card first, 800 to card 650 + cash 150, and refuses more than was paid.

**Zero total** (a 100% coupon, a free sample, store credit covering everything once written): the server-computed total is 0, so `pay_order(order, '[]', …)` with no payment rows moves it to `paid` with no drawer movement; never add a 0-amount row (the `> 0` check refuses it) and never take a "free" flag from the screen. Tested on Postgres 16: a 0-total counter order paid with `[]` → `paid`, 0 payment rows, no `cash_move`; a 0-amount card row → refused. Online 0-total orders skip the gateway: `payments-engineer` flows.md §3.

## 3. POS at the counter: barcodes, scales, receipt printer

- **A USB or Bluetooth scanner types like a keyboard and ends with Enter.** Keep the scan box focused after every action, look up on Enter (not on each keystroke, no debounce search), and beep or flash on "not found" without clearing the cart. A camera scanner on a phone is the same lookup.
- **Barcodes are their own table**, because an item can have several (the maker's EAN, the shop's own label, the carton code that sells 24 pieces at once): `barcodes(code text primary key, variant_id references variants, units_per_scan int not null default 1 check (units_per_scan > 0))`. The carton scan adds 24 base units, so the carton price-list row (`unit`, `min_qty` 24, §1) applies. Validate the EAN-13/UPC check digit on input (helper below); a code that is already used → refused (primary key), never silently moved to another item.
- **Weighed items (scale labels):** the shop's scale prints an EAN-13 starting with an in-store prefix (GS1 keeps prefixes 20-29 for this) with the item code and the weight or the price inside. **Which digits mean what is set in the scale**: read its settings or manual and put the layout in config; don't assume. The price for a weight label = the per-kg price from `computeTotals` × grams, rounded once; a price-embedded label is checked against the server price, never trusted alone.
- **Shelf and item labels** print from the same `barcodes` table (code + name + current price from the price list), never typed by hand.
- **80 mm receipts in Arabic:** printers' raw ESC/POS text mode usually has no Arabic shaping (letters come out separate and left-to-right). Print the receipt as HTML through the browser's print (paper width 80 mm, printable about 72 mm, `@page { size: 80mm auto; margin: 0 }`, `dir="rtl"`) or render it to an image and send it as a raster through a local print agent. The receipt comes from the same invoice snapshot as the A4 invoice (`ux-designer` owns its layout and bilingual numbers).
- **The cash drawer** is usually opened by the receipt printer (a kick pulse on the printer's drawer port), only by the sale or a logged "no sale" open with a reason; drawer opens without a sale go on the owner's report (`erp-engineer`).

```ts
// lib/store/barcode.ts
export function ean13Ok(code: string) {
  if (!/^\d{13}$/.test(code)) return false;
  const d = [...code].map(Number);
  const sum = d.slice(0, 12).reduce((s, x, i) => s + x * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === d[12];
}
// layout from the scale's settings, e.g. { prefixes: ['21'], item: [2, 7], value: [7, 12], valueKind: 'grams' }
export function parseScaleBarcode(code: string, layout: { prefixes: string[]; item: [number, number]; value: [number, number]; valueKind: 'grams' | 'pricePiasters' }) {
  if (!ean13Ok(code) || !layout.prefixes.includes(code.slice(0, 2))) return null;   // not a scale label: normal lookup
  return { itemCode: code.slice(...layout.item), [layout.valueKind]: Number(code.slice(...layout.value)) };
}
```

Tested with node (2026-12): `4006381333931` and `5901234123457` valid, the last digit changed → invalid; `2112345012506` with the example layout → item `12345`, 1,250 g; a normal EAN → `null`. On Postgres 16: the same code inserted twice → refused; a carton code with `units_per_scan` 24 is stored next to the piece code.

## 4. Tests to hand to qa-engineer

- Same item, same day: walk-in → retail price; wholesale customer under its break → retail; at its break → wholesale. Body with `price`, `unitPrice`, `priceListId` → ignored.
- A row with `valid_to` yesterday (Cairo) is ignored today; at 00:30 Cairo time the new day's rows already apply.
- A cashier calling the "change price list" endpoint → 403 and nothing changes; the owner → changed and audit-logged.
- Split payment that is 1 piaster short → refused; exact → `paid`; the shift's expected cash rises only by the cash parts.
- A refund of a card + cash sale goes to the card first; refunding more than was paid is refused.
- A 0-total counter order → `paid` with no payment row and no drawer movement; a scanned carton code adds 24 pieces at the carton price; an unknown or bad-check-digit code → "not found", cart unchanged.
