# Batches and expiry, units of measure, stocktaking, low stock, employee advances and custody, sales commission, offline selling

Read this when the business tracks batches with expiry dates (pharmacy, food, cosmetics), sells one item in several units (piece, strip, box, carton), counts its stock (جرد), wants a low-stock alert or a reorder list, gives employees advances or custody (سلف وعهد), pays salespeople a commission on what they collect, or asks to sell while the internet is down. It builds on `documents-and-balances.md` (documents, `post_document`, `allocate`, the lock date) and `stock-cash-and-reports.md` (`stock`, `stock_movements`, `stock_in`, `stock_out`, `cash_move`, `approval_limits`, `approval_requests`, `staff`). Selling at checkout stays with `store-engineer`, which calls the batch functions below instead of `stock_out` for batch-tracked items; an offline queue in a mobile app belongs to `mobile-engineer`; payroll itself (salaries, the pay run, payslips) belongs to `hr-payroll-engineer`.

The SQL below was run on Postgres 16 on top of those references, including: FEFO picking the earliest unexpired batch and splitting a sale across two batches, an expired batch refused (and a batch expiring today still sold), two sessions selling the last units of a batch at the same moment (the second waited, then was refused), a batch-tracked item moved without its batch (refused), the same batch number with another expiry (refused), a return going back to its own batch, a fractional base quantity (refused by the line check), a unit factor changed in place (refused), a stock count with a sale made between opening and counting, posting a count above the approval limit (refused without an approval, refused with a self-approval, posted with another manager's), editing a posted count (refused), count lines written directly to hide a loss or keep an old approval (recomputed, approval voided), an employee custody settled by a cash return and an expense and an advance repaid by a payroll deduction and cash, a settlement above the open custody (refused), a first custody above the employee's limit (refused), employee documents faked through the plain posting path (refused), two custodies given to one employee at the same moment (the second waited, then was refused), the low-stock list with an open purchase order, a commission reversed in the next period after a cheque bounced, a cheque re-deposit's receipt allocated (refused) and a counter sale's commission net of a refund. The JavaScript was run with Node 24.

---

## 1. Batches and expiry dates (FEFO)

**What goes wrong:** stock is one number per item, so nobody knows which box expires next; staff sell the newest box and the old one expires on the shelf; an expired pack is sold because the check is a red label on the screen; and a return goes back "somewhere", so the batch counts never match.

**Rules**
- An item is **batch-tracked** or not (`items.batch_tracked`). For a tracked item, stock lives per **(item, branch, batch)** in `stock_batches`, and `stock(item, branch)` stays the **total and the average cost**. A DB trigger refuses any stock movement of a tracked item without its batch, so the batches can't drift from the total.
- **Expiry is a calendar date** (`date`, no time zone). A pack printed `03/2027` expires on `2027-03-31` (the last day of the month: the usual convention; confirm with the pharmacist); the server converts it, the browser doesn't guess.
- **Receiving records the batch and expiry** on the goods receipt line. The same batch number for the same item with a different expiry is refused (a typing mistake, or a different batch that needs its own number).
- **Selling picks FEFO** (first expiry, first out) **on the server, in one transaction**: lock the item's stock row, take from the batch with the earliest expiry that is not expired, then the next. **"Expired" is `expiry_date < cairo_today()`**: a pack expiring today can still be sold today. If the pharmacist wants a margin (don't sell within 30 days of expiry), pass it as `p_min_days`. Expired stock is never offered; it is written off by an approved adjustment.
- **The sale line keeps which batches it took** (batch, qty, unit cost per pick), so a **return goes back into its own batch** at its original cost, and a recall can list who bought a batch.
- **Cost stays the moving average per item and branch** unless the owner or the accountant wants cost per batch (then keep an average on `stock_batches` and snapshot it per pick). Say which one in the `## ERP profile`.
- Turning tracking on for an item that already has stock: first post its current stock as opening batches (or count it, §3), never flip the flag on existing stock.
- Transfers and supplier returns of a tracked item move a named batch (`stock_out_batch` at the source, `stock_in_batch` at the destination; the transfer functions below). Opening stock of a tracked item is `stock_in_batch(…, 'opening', …)` per batch; the plain opening import refuses it.

```sql
alter table items add column batch_tracked boolean not null default false;

create table batches (
  id          bigint generated always as identity primary key,
  item_id     bigint not null references items,
  batch_no    text not null check (batch_no <> '' and batch_no = upper(btrim(batch_no))),
  expiry_date date not null,                      -- "03/2027" is stored as 2027-03-31
  unique (item_id, batch_no)
);
create table stock_batches (
  item_id   bigint not null,
  branch_id bigint not null,
  batch_id  bigint not null references batches,
  qty       bigint not null default 0 check (qty >= 0),
  primary key (item_id, branch_id, batch_id),
  foreign key (item_id, branch_id) references stock
);
alter table stock_movements add column batch_id bigint references batches;

-- a tracked item never moves without its batch (plain stock_in / stock_out are refused for it),
-- and an untracked item never gets a batch (its batch rows would only grow: plain stock_out doesn't touch them)
create function require_batch() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare tracked boolean := (select batch_tracked from items where id = new.item_id);
begin
  if new.batch_id is null and tracked then
    raise exception 'item % is batch-tracked: move it with its batch', new.item_id using errcode = 'P0001';
  end if;
  if new.batch_id is not null and not tracked then
    raise exception 'item % is not batch-tracked: move it without a batch', new.item_id using errcode = 'P0001';
  end if;
  if new.batch_id is not null and not exists (select 1 from batches where id = new.batch_id and item_id = new.item_id) then
    raise exception 'batch % does not belong to item %', new.batch_id, new.item_id using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger stock_movements_batch before insert on stock_movements for each row execute function require_batch();

-- receiving: find or create the batch; the same number with another expiry is refused
create function batch_for(p_item bigint, p_batch_no text, p_expiry date) returns bigint language plpgsql set search_path = public, pg_temp as $$
declare b batches;
begin
  insert into batches (item_id, batch_no, expiry_date) values (p_item, upper(btrim(p_batch_no)), p_expiry)
  on conflict (item_id, batch_no) do nothing;
  select * into b from batches where item_id = p_item and batch_no = upper(btrim(p_batch_no));
  if b.expiry_date <> p_expiry then
    raise exception 'batch % of item % already has expiry %', b.batch_no, p_item, b.expiry_date using errcode = 'P0001';
  end if;
  return b.id;
end $$;

-- every increase of a tracked item: total + average cost (stock row locked first, like stock_in), then the batch
create function stock_in_batch(p_item bigint, p_branch bigint, p_batch bigint, p_qty bigint, p_cost bigint,
                               p_kind text, p_date date, p_ref_type text, p_ref bigint, p_user uuid, p_ref_uuid uuid default null)
returns void language plpgsql set search_path = public, pg_temp as $$   -- a store return passes the order's uuid
begin
  if p_qty <= 0 then raise exception 'qty must be positive' using errcode = 'P0001'; end if;
  insert into stock as s (item_id, branch_id, qty, avg_cost_piasters) values (p_item, p_branch, p_qty, p_cost)
  on conflict (item_id, branch_id) do update
     set avg_cost_piasters = avg_cost(s.qty, s.avg_cost_piasters, excluded.qty, excluded.avg_cost_piasters),
         qty = s.qty + excluded.qty;
  insert into stock_batches as b (item_id, branch_id, batch_id, qty) values (p_item, p_branch, p_batch, p_qty)
  on conflict (item_id, branch_id, batch_id) do update set qty = b.qty + excluded.qty;
  insert into stock_movements (item_id, branch_id, kind, qty, unit_cost_piasters, movement_date, ref_type, ref_id, ref_uuid, created_by, batch_id)
  values (p_item, p_branch, p_kind, p_qty, p_cost, p_date, p_ref_type, p_ref, p_ref_uuid, p_user, p_batch);
end $$;

-- a named batch out (transfer, supplier return, write-off of an expired batch, count adjustment); returns the average cost
create function stock_out_batch(p_item bigint, p_branch bigint, p_batch bigint, p_qty bigint,
                                p_kind text, p_date date, p_ref_type text, p_ref bigint, p_user uuid)
returns bigint language plpgsql set search_path = public, pg_temp as $$
declare cost bigint;
begin
  if p_qty <= 0 then raise exception 'qty must be positive' using errcode = 'P0001'; end if;   -- a negative qty would add stock
  update stock set qty = qty - p_qty where item_id = p_item and branch_id = p_branch and qty >= p_qty
  returning avg_cost_piasters into cost;
  if not found then raise exception 'not enough stock of item % in branch %', p_item, p_branch using errcode = 'P0001'; end if;
  update stock_batches set qty = qty - p_qty where item_id = p_item and branch_id = p_branch and batch_id = p_batch and qty >= p_qty;
  if not found then raise exception 'not enough in batch %', p_batch using errcode = 'P0001'; end if;
  insert into stock_movements (item_id, branch_id, kind, qty, unit_cost_piasters, movement_date, ref_type, ref_id, created_by, batch_id)
  values (p_item, p_branch, p_kind, -p_qty, cost, p_date, p_ref_type, p_ref, p_user, p_batch);
  return cost;
end $$;

-- the sale: FEFO across unexpired batches, all or nothing. Returns the picks for the sale line.
create function stock_out_fefo(p_item bigint, p_branch bigint, p_qty bigint, p_kind text, p_date date,
                               p_ref_type text, p_ref bigint, p_user uuid, p_min_days int default 0, p_ref_uuid uuid default null)
returns table (pick_batch_id bigint, pick_qty bigint, pick_unit_cost bigint) language plpgsql set search_path = public, pg_temp as $$
declare cost bigint; left_ bigint := p_qty; b record; take bigint;
begin
  if p_qty <= 0 then raise exception 'qty must be positive' using errcode = 'P0001'; end if;
  -- two sales of this item in this branch queue here; the second sees the first one's batches after it commits
  select s.avg_cost_piasters into cost from stock s where s.item_id = p_item and s.branch_id = p_branch for update;
  if not found then raise exception 'no stock of item % in branch %', p_item, p_branch using errcode = 'P0001'; end if;
  for b in select sb.batch_id, sb.qty from stock_batches sb join batches x on x.id = sb.batch_id
            where sb.item_id = p_item and sb.branch_id = p_branch and sb.qty > 0
              and x.expiry_date >= cairo_today() + p_min_days
            order by x.expiry_date, sb.batch_id loop
    exit when left_ = 0;
    take := least(left_, b.qty);
    update stock_batches sb set qty = sb.qty - take where sb.item_id = p_item and sb.branch_id = p_branch and sb.batch_id = b.batch_id;
    insert into stock_movements (item_id, branch_id, kind, qty, unit_cost_piasters, movement_date, ref_type, ref_id, ref_uuid, created_by, batch_id)
    values (p_item, p_branch, p_kind, -take, cost, p_date, p_ref_type, p_ref, p_ref_uuid, p_user, b.batch_id);
    pick_batch_id := b.batch_id; pick_qty := take; pick_unit_cost := cost;
    return next;
    left_ := left_ - take;
  end loop;
  if left_ > 0 then
    raise exception 'only % unexpired of item % in branch % (expired batches are never sold)', p_qty - left_, p_item, p_branch using errcode = 'P0001';
  end if;
  update stock s set qty = s.qty - p_qty where s.item_id = p_item and s.branch_id = p_branch;
end $$;

-- near-expiry list (Cairo date): expired ones first (days_left < 0, to write off), then the next 90 days
create view near_expiry as
select sb.branch_id, sb.item_id, x.batch_no, x.expiry_date, x.expiry_date - cairo_today() as days_left,
       sb.qty, sb.qty * s.avg_cost_piasters as value_piasters
  from stock_batches sb join batches x on x.id = sb.batch_id join stock s on s.item_id = sb.item_id and s.branch_id = sb.branch_id
 where sb.qty > 0 and x.expiry_date <= cairo_today() + 90;

-- nightly, with stock_mismatches: batches must add up to the total, and each batch to its movements
create view batch_mismatches as
select s.item_id, s.branch_id, null::bigint as batch_id, s.qty as cached, coalesce(b.total, 0) as expected
  from stock s join items i on i.id = s.item_id and i.batch_tracked
  left join (select item_id, branch_id, sum(qty) total from stock_batches group by 1, 2) b using (item_id, branch_id)
 where s.qty <> coalesce(b.total, 0)
union all
select sb.item_id, sb.branch_id, sb.batch_id, sb.qty, coalesce(m.total, 0)
  from stock_batches sb
  left join (select item_id, branch_id, batch_id, sum(qty) total from stock_movements where batch_id is not null group by 1, 2, 3) m
    using (item_id, branch_id, batch_id)
 where sb.qty <> coalesce(m.total, 0);

-- receiving: the goods receipt line carries the batch as printed; a tracked item without it is refused at posting
alter table gr_lines add column batch_no text, add column expiry_date date,
  add constraint gr_lines_batch check ((batch_no is null) = (expiry_date is null));
-- replaces post_goods_receipt from stock-cash-and-reports.md §2: tracked items go in through their batch
create or replace function post_goods_receipt(p_gr bigint, p_user uuid) returns void language plpgsql as $$
declare g goods_receipts; l record;
begin
  update goods_receipts set status = 'posted' where id = p_gr and status = 'draft' returning * into g;
  if not found then raise exception 'goods receipt % is not a draft', p_gr using errcode = 'P0001'; end if;
  if g.receipt_date <= (select lock_date from settings) then raise exception 'period locked' using errcode = 'P0001'; end if;
  if (select status from purchase_orders where id = g.po_id) <> 'approved' then raise exception 'PO not approved' using errcode = 'P0001'; end if;
  for l in select gl.*, pl.item_id from gr_lines gl join po_lines pl on pl.id = gl.po_line_id where gl.gr_id = p_gr order by pl.item_id loop
    update po_lines set received_qty = received_qty + l.qty where id = l.po_line_id and received_qty + l.qty <= ordered_qty;
    if not found then raise exception 'receiving more than ordered on PO line %', l.po_line_id using errcode = 'P0001'; end if;
    if l.batch_no is not null then
      perform stock_in_batch(l.item_id, g.branch_id, batch_for(l.item_id, l.batch_no, l.expiry_date), l.qty, l.unit_cost_piasters,
                             'goods_receipt', g.receipt_date, 'goods_receipt', p_gr, p_user);
    else
      perform stock_in(l.item_id, g.branch_id, l.qty, l.unit_cost_piasters, 'goods_receipt', g.receipt_date, 'goods_receipt', p_gr, p_user);
    end if;
  end loop;
end $$;

-- transfers (stock-cash-and-reports.md §3): a tracked item's line names its batch
alter table transfer_lines add column batch_id bigint references batches;
create or replace function send_transfer(p_id bigint, p_date date, p_user uuid) returns void language plpgsql as $$
declare t transfers; l record; cost bigint;
begin
  update transfers set status = 'in_transit', sent_date = p_date where id = p_id and status = 'draft' returning * into t;
  if not found then raise exception 'transfer % is not a draft', p_id using errcode = 'P0001'; end if;
  for l in select * from transfer_lines where transfer_id = p_id order by item_id, batch_id loop
    if l.batch_id is null then cost := stock_out(l.item_id, t.from_branch, l.qty_sent, 'transfer_out', p_date, 'transfer', p_id, p_user);
    else cost := stock_out_batch(l.item_id, t.from_branch, l.batch_id, l.qty_sent, 'transfer_out', p_date, 'transfer', p_id, p_user);
    end if;
    update transfer_lines set unit_cost_piasters = cost where id = l.id;
  end loop;
end $$;
create or replace function receive_transfer(p_id bigint, p_received jsonb, p_reason text, p_date date, p_user uuid) returns void language plpgsql as $$
declare t transfers; l record; q bigint;
begin
  update transfers set status = 'received', received_date = p_date where id = p_id and status = 'in_transit' returning * into t;
  if not found then raise exception 'transfer % is not in transit', p_id using errcode = 'P0001'; end if;
  for l in select * from transfer_lines where transfer_id = p_id order by item_id, batch_id loop
    q := coalesce((p_received ->> l.id::text)::bigint, l.qty_sent);
    if q < l.qty_sent and coalesce(p_reason, '') = '' then raise exception 'shortage on line % needs a reason', l.id using errcode = 'P0001'; end if;
    update transfer_lines set qty_received = q, shortage_reason = case when q < l.qty_sent then p_reason end where id = l.id;
    if q > 0 and l.batch_id is null then perform stock_in(l.item_id, t.to_branch, q, l.unit_cost_piasters, 'transfer_in', p_date, 'transfer', p_id, p_user);
    elsif q > 0 then perform stock_in_batch(l.item_id, t.to_branch, l.batch_id, q, l.unit_cost_piasters, 'transfer_in', p_date, 'transfer', p_id, p_user);
    end if;
  end loop;
end $$;
```

At checkout `store-engineer`'s atomic path calls `stock_out_fefo` for a tracked item (and `stock_out` for the rest) in the order's transaction, with the order's uuid as `p_ref_uuid => order_id` and `p_ref` null, and saves each returned pick, in order, on the order line. A return calls `stock_in_batch` with the pick's batch and unit cost. A recall ("who bought batch X") is a query over those picks.

```sql
-- one row per FEFO pick of a sale line (store-engineer's order_lines); append-only like the line itself
create table order_line_batches (
  id                 bigint generated always as identity primary key,   -- pick order
  order_line_id      bigint not null references order_lines,
  batch_id           bigint not null references batches,
  qty                bigint not null check (qty > 0),
  unit_cost_piasters bigint not null
);
create index on order_line_batches (order_line_id);
create index on order_line_batches (batch_id);                          -- the recall query
```

Tested: a goods receipt of a tracked item with no batch on its line → refused at posting; with batch and expiry → the batch and its stock are created through the normal `post_goods_receipt`; a transfer of 4 from that batch to another branch arrives in the same batch there, and a transfer line of a tracked item with no batch → refused. Batches that expired yesterday (4), expire today (10) and in six months (20); selling 15 takes 10 from today's batch and 5 from the later one and leaves the expired one alone; asking for 19 when 18 unexpired are left → refused ("only 18 unexpired"); a plain `stock_out` of a tracked item → refused; receiving the same batch number with another expiry → refused; a return of 3 goes back into today's batch; `batch_mismatches` and `stock_mismatches` empty; a batch given to an untracked item → refused; `stock_out_batch` or plain `stock_out` with a negative quantity → refused. Two sessions each selling the last 5 units of a batch: the second waited about 2 seconds for the first's lock, then was refused with "only 0 unexpired"; stock ended at 0 with both mismatch views empty.

## 2. Units of measure (piece, strip, box, carton)

**What goes wrong:** stock is kept in cartons, so selling 3 pieces writes `qty = 9.875`; a float stock column drifts; a carton changes from 24 to 20 pieces and old invoices suddenly show different quantities because the line multiplies by today's factor.

**Rules**
- Every item has **one base unit** (the smallest one sold: piece, tablet, strip) and **all stock and movements are integers in that base unit**.
- `item_units(item, unit, factor_to_base)` with **`factor_to_base` an integer > 0** (carton = 24, box = 3 strips if the strip is the base). The base unit is a row with factor 1. **Sale prices are not kept here**: `store-engineer`'s price lists own them (a price per unit through their `unit` column, a carton often cheaper per piece, `min_qty` counted in base units); the cashier picks the unit, the server reads the price from the price list.
- **The quantity typed in a unit must give a whole number of base units**: 1.5 cartons of 24 = 36 pieces is fine; half a strip of 7 tablets is refused (sell tablets as the base unit if the pharmacy cuts strips). Convert on the server from the typed text with integer math, never with a float.
- **Every line snapshots the unit, the factor and the base quantity** it used, with a check that they agree. **A factor is never changed in place**: deactivate the unit and add a new one (`carton_20`), so old lines keep the carton of 24 they were sold in.
- Show conversions both ways: "50 pieces = 2 cartons + 2 pieces". A cost or price per base unit from a carton price is rounded half up to the piaster (100.00 EGP / 24 = 4.17 EGP), so a line total in pieces can differ from the carton price by a few piasters; keep the carton price on the line when sold by the carton.

```sql
alter table items add column base_unit text not null default 'piece';
create table item_units (
  item_id             bigint not null references items,
  unit                text not null,
  factor_to_base      bigint not null check (factor_to_base > 0),
  active              boolean not null default true,
  primary key (item_id, unit)
);
create function guard_item_units() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'units are deactivated, not deleted' using errcode = 'P0001'; end if;
  if new.factor_to_base <> old.factor_to_base or new.item_id <> old.item_id or new.unit <> old.unit then
    raise exception 'a unit never changes (only active does): deactivate % and add a new unit', old.unit using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger item_units_guard before update or delete on item_units for each row execute function guard_item_units();

-- any line with a quantity keeps what was typed and the conversion used (here on goods receipt lines; same on sale lines)
alter table gr_lines add column unit text, add column factor_to_base bigint check (factor_to_base > 0),
                     add column qty_in_unit numeric(14,3) check (qty_in_unit > 0),
                     add constraint gr_lines_unit_qty check ((unit is null) = (factor_to_base is null) and (unit is null) = (qty_in_unit is null)
                                                             and (unit is null or qty_in_unit * factor_to_base = qty));   -- all three or none
```

```js
// lib/erp/units.js: quantities typed in any unit become whole base units, or are refused
const toLatinDigits = (s) => String(s).trim()
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
  .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
  .replace(/٫/g, '.');                                            // Arabic decimal separator

/** "1.5" cartons x 24 -> 36n pieces. Throws if the result isn't a whole positive number of base units. */
export function toBaseQty(typed, factor) {
  const s = toLatinDigits(typed);
  if (!/^\d+(\.\d{1,3})?$/.test(s)) throw new RangeError('not a quantity');
  const f = BigInt(factor);
  if (f <= 0n) throw new RangeError('factor must be positive');
  const [int, frac = ''] = s.split('.');
  const scaled = BigInt(int + frac) * f;                           // integer math: no 0.1 * 3 surprises
  const scale = 10n ** BigInt(frac.length);
  if (scaled % scale !== 0n) throw new RangeError(`${s} x ${factor} is not a whole number of base units`);
  const base = scaled / scale;
  if (base <= 0n) throw new RangeError('quantity must be positive');
  return base;
}

/** 50n with [{unit:'carton',factor:24},{unit:'piece',factor:1}] -> [{unit:'carton',qty:2n},{unit:'piece',qty:2n}] */
export function formatInUnits(baseQty, units) {
  let left = BigInt(baseQty);
  const out = [];
  for (const u of [...units].sort((a, b) => Number(BigInt(b.factor) - BigInt(a.factor)))) {
    const q = left / BigInt(u.factor);
    if (q > 0n) { out.push({ unit: u.unit, qty: q }); left -= q * BigInt(u.factor); }
  }
  return out;                                                      // include the base unit (factor 1) so nothing is left over
}

/** price or cost of one base unit from a unit price, rounded half up: 10000 piasters / 24 -> 417n */
export const perBaseUnit = (unitPiasters, factor) => (2n * BigInt(unitPiasters) + BigInt(factor)) / (2n * BigInt(factor));
```

Tested: `toBaseQty('1.5', 24)` → `36n`, `toBaseQty('٢', 24)` → `48n`, `toBaseQty('١٫٥', 24)` → `36n`, `toBaseQty('0.1', 30)` → `3n`, `toBaseQty('0.5', 7)` and `toBaseQty('0', 24)` and `toBaseQty('1,5', 24)` throw; `formatInUnits(50n, …)` → 2 cartons + 2 pieces; `perBaseUnit(10000, 24)` → `417n`. In SQL a line of 1.5 cartons × 24 with `qty = 36` passes, 0.5 × 7 with `qty = 3` or `4` is refused by the check, and so is a line with a unit but no factor, or a factor but no unit; changing the carton factor from 24 to 20, a unit's name or its item is refused.

## 3. Stocktaking (جرد): count documents, never editing stock

**What goes wrong:** the stocktake screen writes the counted number straight into `stock.qty`, so the loss has no document, no cost and no approval; sales made while the shelves are being counted are counted twice or lost; and the count can be edited after it is "done".

**Rules**
- A count is a document: **`open → counted → posted`** (or cancelled). **Opening** snapshots the system quantity per item and branch (per batch for tracked items) into its lines. A **full count** covers the branch; a **cycle count** covers a few items (say 20 a week, the expensive ones more often). An item can be in only one open count per branch.
- **Blind counting:** the counter sees the items, not the system quantity.
- **Selling doesn't stop.** When a line's counted quantity is entered, the server stores the system quantity **at that moment** (which equals the snapshot plus every sale, receipt and transfer since the count opened). **Variance = counted − that quantity.** In plain words: "we compare what you counted with what the system says right now, so sales made during the count don't show as losses". Enter each line right after counting that shelf. **The system quantity is read by a DB trigger on the line, never taken from the app**, and every entry bumps the count's version, so writing `counted_qty` or `expected_qty` directly can't hide a loss or keep an old approval alive.
- **Sold but not yet handed over:** `store-engineer` takes stock off when the order is placed, so the goods of a paid or confirmed order that is still waiting (packed, not shipped or picked up) are on the shelf but no longer in `stock.qty`, and counting them would post a gain. **Set them aside before counting** (dispatch area, not counted). If that can't be done, fill in `count_unshipped_qty` below with this branch's unshipped order-line quantity (per batch from `order_line_batches`), so the expected quantity includes them.
- **Posting writes `adjustment` stock movements** for the variances: a gain at the current average cost (the average doesn't change), a loss through the normal decrease. **Never an edit of `stock`.** The value of the variances (|variance| × average cost) above the role's limit **needs an approval** bound to the count's version and that value (recounting a line bumps the version, voiding the approval).
- An item found on the shelf that has no stock or cost in this branch isn't adjusted by the count: receive it (goods receipt, transfer or opening) with its cost.
- A posted count is locked; a mistake is fixed by another count.

```sql
create table stock_counts (
  id         bigint generated always as identity primary key,
  branch_id  bigint not null references branches,
  scope      text not null check (scope in ('full','cycle')),
  status     text not null default 'draft' check (status in ('draft','open','counted','posted','cancelled')),
  count_date date,                                   -- Cairo business day of posting
  version    int not null default 1,                 -- bumped by every line entry (trigger below); approvals bind to it
  opened_by  uuid not null,
  posted_by  uuid,
  posted_at  timestamptz
);
create table stock_count_lines (
  id           bigint generated always as identity primary key,
  count_id     bigint not null references stock_counts,
  item_id      bigint not null references items,
  batch_id     bigint references batches,            -- tracked items: one line per batch
  snapshot_qty bigint not null,                      -- system qty when the count opened (manager's view only)
  counted_qty  bigint check (counted_qty >= 0),
  expected_qty bigint,                               -- system qty when counted_qty was entered
  unique nulls not distinct (count_id, item_id, batch_id)
);

create function guard_stock_counts() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'counts are cancelled, not deleted' using errcode = 'P0001'; end if;
    return old;
  end if;
  if old.status in ('posted','cancelled') then raise exception 'count % is %', old.id, old.status using errcode = 'P0001'; end if;
  if new.version < old.version then   -- only goes up, so an approval for an older version never matches again
    raise exception 'count % version only goes up', old.id using errcode = 'P0001';
  end if;
  if new.status <> old.status and (old.status, new.status) not in
     (('draft','open'), ('open','counted'), ('counted','open'), ('counted','posted'), ('open','cancelled'), ('counted','cancelled')) then
    raise exception 'count % cannot go from % to %', old.id, old.status, new.status using errcode = 'P0001';
  end if;
  if (to_jsonb(new) - array['status','version','count_date','posted_by','posted_at'])
     is distinct from (to_jsonb(old) - array['status','version','count_date','posted_by','posted_at']) then
    raise exception 'count % header is fixed', old.id using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger stock_counts_guard before update or delete on stock_counts for each row execute function guard_stock_counts();

-- goods of this branch sold but not yet handed over (still on the shelf, already out of stock.qty).
-- 0 when they are set aside before counting; otherwise replace the body with a sum over the store's waiting order lines
-- (per batch through order_line_batches when p_batch is not null)
create function count_unshipped_qty(p_item bigint, p_branch bigint, p_batch bigint) returns bigint language sql stable as $$
  select 0::bigint
$$;

-- every write of a line while counting: the system qty is read here (stock row locked like enter_count did), never
-- taken from the app, and the count's version moves, so a direct update can't hide a loss or keep an old approval
create function guard_stock_count_lines() returns trigger language plpgsql as $$
declare k stock_counts; sys bigint;
begin
  select * into k from stock_counts where id = coalesce(new.count_id, old.count_id) for update;
  if k.status = 'draft' then return coalesce(new, old); end if;
  if k.status <> 'open' or tg_op = 'DELETE' then raise exception 'lines of a % count are fixed', k.status using errcode = 'P0001'; end if;
  if tg_op = 'UPDATE' and (to_jsonb(new) - array['counted_qty','expected_qty']) is distinct from (to_jsonb(old) - array['counted_qty','expected_qty']) then
    raise exception 'only the counted quantity changes while counting' using errcode = 'P0001';
  end if;
  -- inserts while open: a batch found on the shelf that the system doesn't know (snapshot 0)
  if new.counted_qty is null then
    new.expected_qty := null;
  else
    if new.batch_id is null then
      select qty into sys from stock where item_id = new.item_id and branch_id = k.branch_id for share;
    else
      perform 1 from stock where item_id = new.item_id and branch_id = k.branch_id for share;
      select qty into sys from stock_batches where item_id = new.item_id and branch_id = k.branch_id and batch_id = new.batch_id;
    end if;
    new.expected_qty := coalesce(sys, 0) + count_unshipped_qty(new.item_id, k.branch_id, new.batch_id);
  end if;
  update stock_counts set version = version + 1 where id = k.id;
  return new;
end $$;
create trigger stock_count_lines_guard before insert or update or delete on stock_count_lines for each row execute function guard_stock_count_lines();

-- p_items null = full count of the branch; otherwise a cycle count of these items
create function open_stock_count(p_branch bigint, p_items bigint[], p_user uuid) returns bigint language plpgsql as $$
declare c bigint;
begin
  perform 1 from branches where id = p_branch for update;           -- two counts opening at once in a branch queue here
  if exists (select 1 from stock_counts k join stock_count_lines l on l.count_id = k.id
              where k.branch_id = p_branch and k.status in ('open','counted')
                and (p_items is null or l.item_id = any (p_items))) then
    raise exception 'some of these items are already in an open count' using errcode = 'P0001';
  end if;
  insert into stock_counts (branch_id, scope, opened_by) values (p_branch, case when p_items is null then 'full' else 'cycle' end, p_user)
  returning id into c;
  insert into stock_count_lines (count_id, item_id, batch_id, snapshot_qty)
  select c, i.id, null, coalesce(s.qty, 0)
    from items i left join stock s on s.item_id = i.id and s.branch_id = p_branch
   where not i.batch_tracked and not i.serialized
     and (case when p_items is null then s.item_id is not null else i.id = any (p_items) end)
  union all
  select c, sb.item_id, sb.batch_id, sb.qty
    from stock_batches sb join items i on i.id = sb.item_id and i.batch_tracked
   where sb.branch_id = p_branch and (p_items is null or sb.item_id = any (p_items));
  update stock_counts set status = 'open' where id = c;
  return c;
end $$;

-- the counter enters a shelf; the line trigger stores the system qty at this moment (snapshot + movements since) and bumps the version
create function enter_count(p_line bigint, p_counted bigint, p_user uuid) returns bigint language plpgsql as $$
declare l stock_count_lines;
begin
  update stock_count_lines set counted_qty = p_counted where id = p_line returning * into l;
  if not found then raise exception 'count line % not found', p_line using errcode = 'P0001'; end if;
  return l.counted_qty - l.expected_qty;                              -- the variance, for the screen
end $$;

create function finish_counting(p_count bigint) returns void language plpgsql as $$
begin
  if exists (select 1 from stock_count_lines where count_id = p_count and counted_qty is null) then
    raise exception 'some lines are not counted yet' using errcode = 'P0001';
  end if;
  update stock_counts set status = 'counted' where id = p_count and status = 'open';
  if not found then raise exception 'count % is not open', p_count using errcode = 'P0001'; end if;
end $$;

-- value of the variances at today's average cost: what the approval is for
create function stock_count_value(p_count bigint) returns bigint language sql stable as $$
  select coalesce(sum(abs(l.counted_qty - l.expected_qty) * coalesce(s.avg_cost_piasters, 0)), 0)::bigint
    from stock_count_lines l join stock_counts k on k.id = l.count_id
    left join stock s on s.item_id = l.item_id and s.branch_id = k.branch_id
   where l.count_id = p_count
$$;

create function post_stock_count(p_count bigint, p_user uuid) returns bigint language plpgsql as $$
declare k stock_counts; r text; lim bigint; val bigint; l record; v bigint; cost bigint;
begin
  select role into r from staff where user_id = p_user and active;
  if not found then raise exception 'not an active staff member' using errcode = 'P0001'; end if;
  select * into k from stock_counts where id = p_count and status = 'counted' for update;
  if not found then raise exception 'count % is not counted yet', p_count using errcode = 'P0001'; end if;
  val := stock_count_value(p_count);
  select max_piasters into lim from approval_limits where role = r and action = 'stock_count';
  if val > coalesce(lim, 0) and not exists (
       select 1 from approval_requests where action = 'stock_count' and target_type = 'stock_count' and target_id = p_count
          and target_version = k.version and amount_piasters = val and status = 'approved') then
    raise exception 'variances worth % piasters need an approval for this count and amount', val using errcode = 'P0001';
  end if;
  for l in select * from stock_count_lines where count_id = p_count and counted_qty <> expected_qty order by item_id, batch_id loop
    v := l.counted_qty - l.expected_qty;
    select avg_cost_piasters into cost from stock where item_id = l.item_id and branch_id = k.branch_id;
    if cost is null then raise exception 'item % has no cost in this branch: receive it with its cost', l.item_id using errcode = 'P0001'; end if;
    if v > 0 and l.batch_id is null then perform stock_in(l.item_id, k.branch_id, v, cost, 'adjustment', cairo_today(), 'stock_count', p_count, p_user);
    elsif v > 0 then perform stock_in_batch(l.item_id, k.branch_id, l.batch_id, v, cost, 'adjustment', cairo_today(), 'stock_count', p_count, p_user);
    elsif l.batch_id is null then perform stock_out(l.item_id, k.branch_id, -v, 'adjustment', cairo_today(), 'stock_count', p_count, p_user);
    else perform stock_out_batch(l.item_id, k.branch_id, l.batch_id, -v, 'adjustment', cairo_today(), 'stock_count', p_count, p_user);
    end if;
  end loop;
  update stock_counts set status = 'posted', count_date = cairo_today(), posted_by = p_user, posted_at = now() where id = p_count;
  return val;
end $$;
```

Add `'stock_count'` to the approval actions with a limit per role (for example a branch manager up to 2,000.00 EGP, the owner above). The variance report is the posted count's lines with `(counted − expected) × unit cost` from its adjustment movements.

Tested: a cycle count of 2 items (100 and 40 on hand); a sale of 5 between opening and counting; counted 95 → variance 0 (the sale is not a loss); the second item counted 37 → variance −3; posting worth 3 × average cost above the cashier's limit → refused, a self-approval → refused by the check, another manager's approval for that version and value → posted with one `adjustment` movement of −3; recounting after approval → the old approval no longer matches; editing a posted line or header → refused; the stock and batch mismatch views empty. A count of a tracked item (one line per batch) with one unit missing from a batch posts a −1 `adjustment` on that batch, and the batches still add up to the total. Writing the lines directly instead of through `enter_count`, after an approval for a −3 count: `expected_qty` set equal to the count → recomputed from stock (37) and the version moved; `counted_qty = 0, expected_qty = 3` (same value, other quantities) → expected stays 37; setting the version back to the approved one → refused; posting → refused without a new approval, posted after an honest recount and a fresh one. With `count_unshipped_qty` returning 2 waiting units, 97 in stock and 99 on the shelf → variance 0, not a gain.

## 4. Employee advances and custody (سلف وعهد)

**What goes wrong:** money handed to an employee is recorded as an expense, so profit drops by an advance the employee will pay back, and nobody can say who still holds cash from the drawer; custody "settled" by editing the amount; a second custody given before the first is accounted for.

**Rules**
- **The employee is a party** (`kind = 'employee'`) with the same append-only ledger and statement as a customer. Their balance is what they owe or still hold.
- **An advance (سلفة) or a custody (عهدة) given from a cash box is a document against the employee**, posted with a cash `payout` from the box's open shift. It is **not an expense**: profit doesn't change.
- **Settling a custody** is one of: **cash returned** (a `custody_return` document with a cash `receipt` into the box), **expense receipts against it** (a `custody_expense` document per receipt, each with a **category** and the receipt photo, under the **same approval limits as expenses**; this is where the expense hits the reports). A payroll deduction never settles a custody. **Repaying an advance:** cash (`advance_repayment`) or a payroll deduction. Payroll itself (salaries, the deduction schedule) belongs to `hr-payroll-engineer`: the deduction is only recorded here as a document, posted from its locked pay run.
- Each settlement points to the advance or custody it settles (`applies_to`) and **can't exceed what is still open** on it. Nothing is edited; a wrong settlement is cancelled and entered again: one server function calls `cancel_document` and, for a cash return or repayment, posts the opposite `cash_move` in the same transaction. An advance or custody with posted settlements can't be cancelled until they are.
- **Open custody never goes above the employee's limit, the first custody included:** the check runs with the employee's row locked, so two custodies given at the same moment can't both pass. Set the limit (`employee_limits`) before the first custody; with no limit, every custody is refused.
- **Employee documents only exist against employees:** a DB trigger refuses the six employee document types for anyone else (and other documents against an employee except an `opening` balance), only a settlement can point at an advance or custody (`applies_to`), and the six types are posted only by `post_employee_document` (another trigger refuses them through the plain `post_document`), so a receipt can't reduce a custody and nothing skips the limit, the approvals or the cash move.
- Reports: the employee's statement (the normal statement), **open custody** per employee with days open (Cairo date), and expenses by category including custody expenses.

```sql
alter table documents add column applies_to bigint references documents;   -- a settlement -> the advance or custody it settles
create table custody_expenses (
  document_id        bigint primary key references documents,              -- the custody_expense document
  category           text not null check (category in ('rent','utilities','transport','maintenance','supplies','other')),
  receipt_photo_path text                                                   -- private storage (security-engineer's upload rules)
);
-- the category is fixed once the custody expense is posted (guard_doc_lines from stock-cash-and-reports.md §6)
create trigger custody_expenses_guard before insert or update or delete on custody_expenses
  for each row execute function guard_doc_lines('documents', 'document_id', '');
create table employee_limits (party_id bigint primary key references parties, max_open_custody_piasters bigint not null check (max_open_custody_piasters >= 0));

-- employee document types go with employee parties only, and only settlements point at what they settle
create function guard_employee_documents() returns trigger language plpgsql as $$
declare emp_doc boolean := new.doc_type in ('employee_advance','custody_issue','custody_return','custody_expense','advance_repayment','payroll_deduction');
        emp boolean := coalesce((select kind = 'employee' from parties where id = new.party_id), false);
begin
  if emp_doc and not emp then
    raise exception '% is only for an employee (party %)', new.doc_type, new.party_id using errcode = 'P0001';
  end if;
  if emp and not emp_doc and new.doc_type <> 'opening' then
    raise exception 'party % is an employee: use the employee documents, not a %', new.party_id, new.doc_type using errcode = 'P0001';
  end if;
  if new.applies_to is not null and new.doc_type not in ('custody_return','custody_expense','advance_repayment','payroll_deduction') then
    raise exception 'only a settlement can apply to an advance or custody' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger documents_employee_guard before insert or update of doc_type, party_id, applies_to on documents
  for each row execute function guard_employee_documents();

-- employee documents are posted only by post_employee_document (limits, approvals, the cash move), never by plain post_document
create function guard_employee_posting() returns trigger language plpgsql as $$
begin
  if old.status = 'draft' and new.status = 'posted'
     and new.doc_type in ('employee_advance','custody_issue','custody_return','custody_expense','advance_repayment','payroll_deduction')
     and coalesce(current_setting('erp.employee_post', true), '') <> new.id::text then
    raise exception '% % is posted with post_employee_document', new.doc_type, new.id using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger documents_employee_posting before update of status on documents
  for each row execute function guard_employee_posting();

-- what is still open on an advance or custody (only real settlements count)
create function employee_doc_open(p_doc bigint) returns bigint language sql stable as $$
  select d.amount_piasters - coalesce((select sum(s.amount_piasters) from documents s
                                        where s.applies_to = d.id and s.status = 'posted'
                                          and s.doc_type in ('custody_return','custody_expense','advance_repayment','payroll_deduction')), 0)
    from documents d where d.id = p_doc and d.status = 'posted'
$$;

-- posts a draft employee document; p_box for anything that moves cash. p_user from the server session.
create function post_employee_document(p_doc bigint, p_box bigint, p_user uuid) returns text language plpgsql as $$
declare d documents; target documents; r text; lim bigint; open_ bigint; action_ text; num text;
begin
  select role into r from staff where user_id = p_user and active;
  if not found then raise exception 'not an active staff member' using errcode = 'P0001'; end if;
  select * into d from documents where id = p_doc and status = 'draft' for update;
  if not found or d.doc_type not in ('employee_advance','custody_issue','custody_return','custody_expense','advance_repayment','payroll_deduction') then
    raise exception 'document % is not a draft employee document', p_doc using errcode = 'P0001';
  end if;
  perform 1 from parties where id = d.party_id and kind = 'employee' and active for update;   -- serializes this employee's documents
  if not found then raise exception 'party % is not an active employee', d.party_id using errcode = 'P0001'; end if;

  -- approvals: advances, custody, custody expenses (expense limits) and payroll deductions above the role's limit
  action_ := case d.doc_type when 'custody_expense' then 'expense' when 'custody_return' then null when 'advance_repayment' then null else d.doc_type end;
  if action_ is not null then
    select max_piasters into lim from approval_limits where role = r and action = action_;
    if d.amount_piasters > coalesce(lim, 0) and not exists (
         select 1 from approval_requests where action = action_ and target_type = 'document' and target_id = d.id
            and target_version = d.version and amount_piasters = d.amount_piasters and status = 'approved') then
      raise exception '% above your limit needs an approval for this exact amount', d.doc_type using errcode = 'P0001';
    end if;
  end if;

  if d.doc_type = 'custody_issue' then
    select coalesce(sum(employee_doc_open(x.id)), 0) into open_ from documents x
     where x.party_id = d.party_id and x.doc_type = 'custody_issue' and x.status = 'posted';
    lim := (select max_open_custody_piasters from employee_limits where party_id = d.party_id);
    if open_ + d.amount_piasters > coalesce(lim, 0) then   -- the first custody too; no limit row = no custody
      raise exception 'custody limit % piasters: employee already holds %, so % more is too much (settle it first)',
        coalesce(lim, 0), open_, d.amount_piasters using errcode = 'P0001';
    end if;
  elsif d.doc_type in ('custody_return','custody_expense','advance_repayment','payroll_deduction') then
    select * into target from documents where id = d.applies_to for update;
    if target.id is null or target.status <> 'posted' or target.party_id <> d.party_id
       or target.doc_type <> (case when d.doc_type in ('custody_return','custody_expense') then 'custody_issue' else 'employee_advance' end) then
      raise exception 'settles the wrong document' using errcode = 'P0001';
    end if;
    open_ := employee_doc_open(target.id);
    if d.amount_piasters > open_ then raise exception 'only % piasters are open on %', open_, target.number using errcode = 'P0001'; end if;
    if d.doc_type = 'custody_expense' and not exists (select 1 from custody_expenses where document_id = d.id) then
      raise exception 'a custody expense needs its category' using errcode = 'P0001';
    end if;
  end if;

  perform set_config('erp.employee_post', p_doc::text, true);   -- this transaction only: lets guard_employee_posting pass this document
  num := post_document(p_doc, p_user);
  if d.doc_type in ('employee_advance','custody_issue') then
    perform cash_move(p_box, (select id from shifts where box_id = p_box and status = 'open'), 'payout', -d.amount_piasters, d.document_date, 'document', d.id, p_user);
  elsif d.doc_type in ('custody_return','advance_repayment') then
    perform cash_move(p_box, (select id from shifts where box_id = p_box and status = 'open'), 'receipt', d.amount_piasters, d.document_date, 'document', d.id, p_user);
  end if;
  return num;
end $$;

-- an advance or custody with posted settlements against it can't be cancelled (cancel the settlements first)
create function guard_settled_cancel() returns trigger language plpgsql as $$
begin
  if old.status = 'posted' and new.status = 'cancelled'
     and exists (select 1 from documents s where s.applies_to = old.id and s.status = 'posted') then
    raise exception 'document % has posted settlements: cancel them first', old.number using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger documents_settled_cancel before update on documents for each row execute function guard_settled_cancel();

create view open_custody as
select d.party_id, d.id, d.number, d.document_date, cairo_today() - d.document_date as days_open, employee_doc_open(d.id) as open_piasters
  from documents d
 where d.doc_type = 'custody_issue' and d.status = 'posted' and employee_doc_open(d.id) > 0;
```

A payroll deduction is only valid against an advance here (custody is settled by cash or receipts; deducting unreturned custody from a salary is the owner's and the accountant's decision, recorded as a cash return funded by payroll if they agree). Whether an advance or a deduction has legal limits for employees: **ask the accountant or a lawyer; don't state it**.

Tested: custody of 5,000.00 EGP from a drawer → employee +5,000.00, drawer −5,000.00, nothing in expenses; an expense receipt of 3,200.00 (transport) → open 1,800.00; a return of 2,000.00 → refused (only 1,800.00 open); a return of 1,500.00 → open 300.00, drawer +1,500.00; a second custody of 1,000.00 with a 5,000.00 limit → allowed (300 + 1,000), one of 4,800.00 → refused; an advance of 2,000.00 repaid by a payroll deduction of 500.00 and cash of 1,500.00 → balance 0 for that advance; the employee's ledger total equals their cached balance (1,300.00, the same as the open-custody report); a custody expense above the cashier's expense limit → refused without an approval, and without its category; changing its category after posting → refused; a payroll deduction against a custody → refused; cancelling a custody that has posted settlements → refused. A first custody of 1,500.00 with nothing open and a 1,000.00 limit → refused, one of 1,000.00 → allowed; any custody to an employee with no limit row → refused. An `employee_advance` against a customer, a receipt against an employee, a customer receipt pointing at a custody (`applies_to`), and moving a draft advance to a customer → refused by the trigger; with the trigger off, a posted receipt pointing at a custody leaves its open amount unchanged. Two sessions giving the same employee (limit 1,000.00, 100.00 already open) custodies of 800.00 and 500.00 at the same moment: the second waited about 2 seconds, then was refused.

## 5. Low-stock alert and reorder suggestions

**Rules**
- `min_qty` (and optionally `max_qty`) **per item and branch**, set by the owner. An item is low when its sellable quantity is **at or below** `min_qty` (for a tracked item, only unexpired batches count).
- **Reorder suggestion = max − on hand − already on order** (open approved purchase orders not yet received), never negative; none when `max_qty` isn't set.
- A **daily job** (for example 07:00 Cairo; never between 00:00 and 03:00) sends the owner or the buyer the list. **It never creates purchase orders by itself**: the owner ticks lines and that creates a **draft PO**, which follows the normal approval.

```sql
create table stock_levels (
  item_id   bigint not null references items,
  branch_id bigint not null references branches,
  min_qty   bigint not null check (min_qty >= 0),
  max_qty   bigint check (max_qty is null or max_qty >= min_qty),
  primary key (item_id, branch_id)
);
create view low_stock as
with x as (
  select l.item_id, l.branch_id, l.min_qty, l.max_qty,
         case when i.batch_tracked
              then coalesce((select sum(sb.qty) from stock_batches sb join batches b on b.id = sb.batch_id
                              where sb.item_id = l.item_id and sb.branch_id = l.branch_id and b.expiry_date >= cairo_today()), 0)
              else coalesce(s.qty, 0) end as on_hand,
         coalesce((select sum(pl.ordered_qty - pl.received_qty) from po_lines pl join purchase_orders po on po.id = pl.po_id
                    where pl.item_id = l.item_id and po.branch_id = l.branch_id and po.status = 'approved'), 0) as on_order
    from stock_levels l join items i on i.id = l.item_id
    left join stock s on s.item_id = l.item_id and s.branch_id = l.branch_id)      -- an item never received still shows
select *, case when max_qty is not null then greatest(max_qty - on_hand - on_order, 0) end as suggested_qty
  from x where on_hand <= min_qty;
```

Tested: min 10 / max 50 with 8 on hand → suggest 42; with 30 more on an approved PO → suggest 12; an item with a level but no stock row → listed with 0 on hand; a tracked item with 20 expired and 5 good units → on hand 5.

## 6. Sales commission (عمولة المبيعات)

**What goes wrong:** commission is a percentage of invoices, so reps earn on sales never collected; it is recomputed live, so un-allocating a receipt or a bounced cheque silently changes a month already paid; rates are edited in place and last year's statements change.

**Rules**
- **Commission is earned on money collected**, from two sources, for a period of Cairo dates:
  - **credit sales:** receipts allocated to the mirrored invoices (`allocations`), per salesperson of the invoice, on the receipt's date. The server copies `salesperson_id` from the store order to the mirrored invoice when it creates it;
  - **counter sales** paid through `store-engineer`'s `order_payments`: per salesperson of the order, on the payment's date, net of what was refunded. **An order that has a mirrored invoice here** (a credit sale, or any sale of a serialized unit such as a car) **earns only through its allocations**, never also through its payments, so nothing is counted twice.
  Who may set or change the salesperson on an order is `admin-dashboard`'s permission matrix.
- **Rates in a rules table** with effective dates, in **basis points** (250 = 2.5%), per salesperson or a default; never overlapping; a rule is never edited once used, it is ended and a new one added, and neither the end nor a new rule may fall inside a period already run. Commission per line is rounded half up to the piaster.
- **Each period's statement is stored** (append-only lines) when it is run, after the period ends. **The next run compares** what is collected now with what was already paid per receipt and invoice, and adds the difference: a receipt cancelled (un-allocated first), a **cheque bounced or returned**, or an allocation moved becomes a **negative line in the next period**. A closed period never changes.
- Whether a cheque counts when received or only when cleared is the owner's policy (`p_only_cleared`). With "when received", a bounce reverses it next period. A re-deposited cheque counts again through its original receipt; the extra receipt the re-deposit posts can't be allocated (`allocate` refuses it, `documents-and-balances.md` §6) and never earns commission, so the same cheque isn't paid twice.
- **The statement is a report.** Paying it is an expense document (or a line in the pay run, `hr-payroll-engineer`); the run itself moves no money.

```sql
alter table documents add column salesperson_id uuid;   -- set on the draft invoice, fixed once posted

create extension if not exists btree_gist;                 -- for the no-overlap rule below; check your host offers it
create table commission_rules (
  id             bigint generated always as identity primary key,
  salesperson_id uuid,                                     -- null = default for everyone
  rate_bp        int not null check (rate_bp between 0 and 10000),
  valid_from     date not null,
  valid_to       date,                                     -- inclusive; null = still valid
  check (valid_to is null or valid_to >= valid_from),
  exclude using gist (coalesce(salesperson_id::text, '*') with =, daterange(valid_from, valid_to, '[]') with &&)
);
create function guard_commission_rules() returns trigger language plpgsql as $$
declare last_run date := (select max(period_end) from commission_runs);
begin
  if tg_op = 'UPDATE' and ((to_jsonb(new) - 'valid_to') is distinct from (to_jsonb(old) - 'valid_to') or old.valid_to is not null)
     or tg_op = 'DELETE' then
    raise exception 'commission rules are never edited: end this one (valid_to) and add a new one' using errcode = 'P0001';
  end if;
  -- a period already run keeps its rates: no rule starts or ends inside it
  if tg_op = 'INSERT' and new.valid_from <= last_run or tg_op = 'UPDATE' and new.valid_to < last_run then
    raise exception 'commissions are run up to %: a rule can only start or end after that', last_run using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger commission_rules_guard before insert or update or delete on commission_rules for each row execute function guard_commission_rules();

create function commission_rate(p_sp uuid, p_day date) returns int language sql stable as $$
  select coalesce(
    (select rate_bp from commission_rules where salesperson_id = p_sp and p_day between valid_from and coalesce(valid_to, 'infinity')),
    (select rate_bp from commission_rules where salesperson_id is null and p_day between valid_from and coalesce(valid_to, 'infinity')),
    0)
$$;

create table commission_runs (
  id           bigint generated always as identity primary key,
  period_start date not null unique,
  period_end   date not null check (period_end >= period_start),
  created_by   uuid not null,
  created_at   timestamptz not null default now()
);
create table commission_lines (
  id                  bigint generated always as identity primary key,
  run_id              bigint not null references commission_runs,
  salesperson_id      uuid not null,
  receipt_id          bigint references documents,                -- credit sale: the receipt and the invoice it paid
  invoice_id          bigint references documents,
  order_id            uuid,                                       -- counter sale: store-engineer's orders.id (uuid)
  base_piasters       bigint not null check (base_piasters <> 0),   -- + collected, - reversed
  rate_bp             int not null,
  commission_piasters bigint not null,
  check ((order_id is null and receipt_id is not null and invoice_id is not null)
      or (order_id is not null and receipt_id is null and invoice_id is null))
);

-- counter sales collected (second source). Empty until the store's orders share this database: then replace it (below)
create view commission_counter_collected as
select null::uuid as salesperson_id, null::uuid as order_id, null::date as paid_date, null::bigint as collected_piasters
 where false;
create trigger commission_runs_append_only before update or delete on commission_runs for each row execute function append_only();
create trigger commission_lines_append_only before update or delete on commission_lines for each row execute function append_only();

create function run_commission(p_start date, p_end date, p_user uuid, p_only_cleared boolean default false) returns bigint language plpgsql as $$
declare run bigint;
begin
  lock table commission_runs in exclusive mode;                    -- one run at a time
  if p_end >= cairo_today() then raise exception 'run a period after it ends' using errcode = 'P0001'; end if;
  if exists (select 1 from commission_runs where period_end >= p_start) then
    raise exception 'periods are run once each, in order' using errcode = 'P0001';
  end if;
  insert into commission_runs (period_start, period_end, created_by) values (p_start, p_end, p_user) returning id into run;
  insert into commission_lines (run_id, salesperson_id, receipt_id, invoice_id, order_id, base_piasters, rate_bp, commission_piasters)
  select run, x.sp, x.receipt_id, x.invoice_id, x.order_id, x.delta, x.rate,
         sign(x.delta) * ((2 * abs(x.delta) * x.rate + 10000) / 20000)           -- half up, same size both ways
    from (
      select coalesce(t.sp, p.sp) as sp, coalesce(t.receipt_id, p.receipt_id) as receipt_id, coalesce(t.invoice_id, p.invoice_id) as invoice_id,
             coalesce(t.order_id, p.order_id) as order_id,
             coalesce(p.rate, t.rate) as rate, coalesce(t.collected, 0) - coalesce(p.paid, 0) as delta
        from (  -- collected now: allocations of posted receipts dated up to the period end, cheque not bounced or returned
              select i.salesperson_id as sp, a.receipt_id, a.invoice_id, null::uuid as order_id,
                     sum(a.amount_piasters)::bigint as collected,                        -- sum() is numeric: cast, or the division below rounds
                     commission_rate(i.salesperson_id, r.document_date) as rate
                from allocations a
                join documents r on r.id = a.receipt_id and r.doc_type = 'receipt' and r.status = 'posted' and r.document_date <= p_end
                join documents i on i.id = a.invoice_id and i.salesperson_id is not null
               where not exists (select 1 from cheques c where c.receipt_id = r.id
                                  and (c.status in ('bounced','returned') or (p_only_cleared and c.status <> 'cleared')))
                 -- a re-deposit's receipt can't be allocated (allocate refuses it); kept here for allocations made before that rule
                 and not exists (select 1 from cheque_events e where e.document_id = r.id and e.from_status = 'bounced' and e.to_status = 'deposited')
               group by i.salesperson_id, a.receipt_id, a.invoice_id, r.document_date
              union all  -- counter sales paid up to the period end, net of refunds
              select c.salesperson_id, null, null, c.order_id, c.collected_piasters, commission_rate(c.salesperson_id, c.paid_date)
                from commission_counter_collected c where c.paid_date <= p_end) t
        full join (  -- already in earlier runs
              select salesperson_id as sp, receipt_id, invoice_id, order_id, sum(base_piasters)::bigint as paid, max(rate_bp) as rate
                from commission_lines group by 1, 2, 3, 4) p
          on coalesce(p.receipt_id, 0) = coalesce(t.receipt_id, 0) and coalesce(p.invoice_id, 0) = coalesce(t.invoice_id, 0)
         and p.order_id is not distinct from t.order_id
    ) x
   where x.delta <> 0;
  return run;
end $$;

-- the statement for one run, per salesperson
-- select salesperson_id, sum(base_piasters) as collected, sum(commission_piasters) as commission
--   from commission_lines where run_id = $1 group by salesperson_id;
```

When `store-engineer`'s `orders`, `order_payments` and `invoices` are in the same database, the counter source reads them (adapt the column names):

```sql
alter table orders add column salesperson_id uuid;   -- set at the counter; who may set or change it: admin-dashboard's permission matrix
create or replace view commission_counter_collected as
select o.salesperson_id, o.id as order_id,
       min((p.created_at at time zone 'Africa/Cairo')::date) as paid_date,              -- the Cairo day it was paid
       sum(p.amount_piasters - p.refunded_piasters)::bigint as collected_piasters        -- a refund lowers it: negative line next run
  from orders o join order_payments p on p.order_id = o.id
 where o.salesperson_id is not null
   and p.method <> 'store_credit'                    -- store credit is money from an earlier order, not new money collected
   and not exists (select 1 from invoices iv join documents d on d.source_invoice_id = iv.id
                    where iv.order_id = o.id)        -- mirrored here (credit sale, a car): it earns through its allocations
 group by o.salesperson_id, o.id;
```

Tested: a 2.5% default rule, then 3% for one rep from November; October: a 10,000.00 EGP receipt by cheque allocated to rep A's invoice → 250.00; November: the cheque bounces and a 4,000.00 cash receipt is allocated to another of rep A's invoices → lines −10,000.00 / −250.00 and +4,000.00 / +120.00, so November's statement is −130.00 and October's stays 250.00; running November again → refused; a run for a period not yet ended → refused; an overlapping rule and editing a used rule's rate → refused; after November is run, a new rule from 15 November or ending rep A's rule on 10 November → refused, ending it on 31 December → allowed. With `p_only_cleared` the deposited October cheque earns nothing (it would count in the run after it clears). For rep B, a cheque that bounced and was re-deposited in October earns once through its original receipt (75.00 on 3,000.00); allocating the re-deposit's receipt to a second invoice → refused. A counter sale for rep A in December paid 1,000.00 cash (100.00 refunded) and 200.00 store credit → one line of 900.00 / 27.00 at 3%. Re-run (2026-12) with `order_id uuid` against `store-engineer`'s `orders` and `order_payments`: a 1,000.00 cash counter sale at 3% → one line 1,000.00 / 30.00 keyed by the order's uuid.

## 7. Selling offline (no internet)

**Risks** of letting the POS sell offline and sync later: the **same serialized unit or the last item is sold on two devices**; a sync that retries **posts the same sale twice**; **stale prices** or a cancelled discount on the offline device; a cash box that is right on the device and wrong on the server; and a lost device that takes unsynced sales with it.

**Recommendation for a small shop: don't.** A mobile data backup (a 4G router or a phone hotspot as a second line) is cheaper than the problems above. If the owner still insists, the safe minimum is:
- **Each offline sale carries a client-generated UUID as its idempotency key** (unique on the server), so a retried sync is accepted once.
- **The server re-validates every synced sale** (prices, stock, the shift) through the normal posting path. If stock isn't there, it **never goes negative**: the sale lands in a **conflict list for a manager** (find the goods, transfer them, or return the money).
- **Offline only for cash, only for non-serialized items** (no cars, phones by IMEI, batch picks of medicines that need FEFO on the server), no credit sales, no returns, no discounts above the cashier's limit.
- **A cap**: offline for at most N hours and N EGP per device; beyond that the POS stops selling.
- The device's local queue, encryption and sync retry belong to `mobile-engineer` (offline queues); the sale's server side stays with `store-engineer`.

## 8. Moving these into an existing app

Each of these changes existing data: do it only with the owner's yes, after a fresh backup, on a copy first.

- Batch tracking added to a pharmacy that already sells: count each tracked item (§3) into batches, or post its current stock as opening batches with the expiry from the shelf, then switch the flag. Old sales stay as they are.
- Units added to items that were sold in cartons with decimals: migrate quantities to base units with `round(qty * factor)` only after a read-only check lists rows where `qty * factor` isn't whole; the owner decides those.
- Employee money already recorded as expenses: don't rewrite the past. From a date agreed with the accountant, new advances and custody are documents; open ones are entered as opening balances per employee. If the `expenses` table already has rows in a category such as `salaries_advance`, the category check in `stock-cash-and-reports.md` §5 fails on them: keep them (add the old category to the check, used for old rows only) or remap them with the accountant, before adding the check.
- Employees who already exist as customers or suppliers (to post advances against them): the employee-document trigger refuses that mix, so give each one an `employee` party and an `employee_limits` row before the first custody.
