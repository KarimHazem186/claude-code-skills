# Purchases, stock per branch, cost and profit, cash boxes and shifts, expenses, approvals, opening balances, reports and exports

Read this before writing or reviewing purchase orders, goods receipts, supplier invoices, stock per branch, transfers, average cost, profit reports, a cash box (الخزنة), shift closing (تقفيل الوردية), expenses (مصروفات), approvals for discounts, price overrides, refunds or write-offs, opening balances when moving from Excel or paper, or a report or export the accountant will use. It builds on `documents-and-balances.md`. Selling stock at checkout (the atomic decrement, reservations, coupons, invoices, VAT, ETA e-receipts) belongs to `store-engineer`; roles, the audit log and export safety to `admin-dashboard`; slow reports and indexes to `speed-engineer`.

All SQL below was run on Postgres 16, including: average cost with an exact .5 (rounded up), a PO creating no stock, partial receipts and receiving more than ordered (refused), a sale snapshotting the average cost, overselling (refused), a transfer of 10 with 9 received (shortage without a reason refused), one open shift per box, an expense above the cashier's limit (refused), self-approval (refused), an approval voided by an edit, edits and deletes of posted purchase, transfer and expense documents (refused), a box going negative (refused), closing with a variance without a reason (refused), editing a closed shift (refused), and opening balances imported twice (second run skipped); input VAT, price variances and supplier returns are tested in §2. Re-run (2026-12) with `store-engineer`'s `order_payments`/`pay_order` in the same database: `stock_out`, `stock_out_fefo` and `cash_move` called from a `security definer` function with `search_path = ''` work and store the order's uuid in `ref_uuid`; the existing positional callers still resolve; a movement with both `ref_id` and `ref_uuid`, or a stock movement with neither → refused; a copy of `stock_out` without `set search_path` → "relation stock does not exist"; an install made from the previous version upgraded by only creating the new functions → "stock_out(...) is not unique", upgraded with the migration in §1 → the old positional calls and the new named call both work. Prisma and Mongo notes were **not** run.

---

## 1. Stock per branch, movements and moving average cost

**Rules**
- Stock lives in `stock(item_id, branch_id)` with `qty >= 0`, and every change has a row in an append-only `stock_movements` (kind, qty ±, unit cost, date, reference, user). `stock.qty` is a cache: the nightly check compares it to `sum(movements)`.
- **Increases** (goods receipt, transfer in, sale return, opening) go through one function that updates qty and **moving average cost** in the same statement. **Decreases** go through a conditional update (`qty >= q`) that returns the average cost so the caller **snapshots `unit_cost` on the sale line**.
- Moving average in integer piasters, **round half up**: `avg = (2·(q·avg + rq·rc) + (q + rq)) div (2·(q + rq))`; when nothing is on hand (`q <= 0`), the new average is the receipt's cost. Tested: 1 @ 1.00 + 1 @ 1.01 → 1.01 (100.5 piasters rounds up); 80 @ 10,000 + 20 @ 11,000 → 10,200.
- **The branch comes from the staff member's server-side session**, never from the request body. A cashier in Alexandria can't sell Cairo's stock.
- Selling at checkout uses `store-engineer`'s atomic path, which calls `stock_out(item, branch, qty, 'sale', …)` below for the order's branch in the order's transaction and saves the returned cost on its order line; for a batch-tracked item, `stock_out_fefo` instead (save each pick in `order_line_batches`), and a return goes through `stock_in_batch` with the pick's batch and cost (`inventory-and-staff-extras.md` §1). Its reservations are holds, not movements; only the sale (and a return, through `stock_in`) writes `stock_movements`. Store's ids: `orders.id` is a `uuid`, so it passes `p_ref => null, p_ref_uuid => order_id` (named); `order_lines.id` is `bigint`; a variant maps to an item through `variants.item_id bigint references items`.
- **Every function another skill calls sets its own `search_path = public, pg_temp`** (`stock_in`, `stock_out`, `stock_out_fefo`, `stock_in_batch`, `cash_move` and the triggers they fire). Store's `place_order` is `security definer` with `search_path = ''`; a function without its own inherits that and fails with "relation stock does not exist".
- **Serialized items** (a car by chassis/VIN, a phone by IMEI when tracked one by one): each unit is its own row with its own cost = purchase price + landed costs (customs, transport, repairs) added later as cost documents; profit for that unit = its sale price − its own cost. The average does not apply. The chassis number, reserving one car, deposits, costs that arrive after the sale and releasing a car only when paid are in `serialized-units.md`.
- **FIFO or another method** only if the accountant asks; moving average is the default and is stated in the `## ERP profile`.

```sql
create function avg_cost(old_qty bigint, old_avg bigint, in_qty bigint, in_cost bigint) returns bigint language sql immutable as $$
  select case when old_qty <= 0 then in_cost      -- nothing on hand: the new cost is the receipt's cost
              else (2 * (old_qty * old_avg + in_qty * in_cost) + (old_qty + in_qty)) / (2 * (old_qty + in_qty)) end
$$;

create table items (id bigint generated always as identity primary key, name text not null, serialized boolean not null default false);
create table stock (
  item_id           bigint not null references items,
  branch_id         bigint not null references branches,
  qty               bigint not null default 0 check (qty >= 0),
  avg_cost_piasters bigint not null default 0 check (avg_cost_piasters >= 0),
  primary key (item_id, branch_id)
);
create table stock_movements (
  id                 bigint generated always as identity primary key,
  item_id            bigint not null references items,
  branch_id          bigint not null references branches,
  kind               text not null check (kind in ('opening','goods_receipt','sale','sale_return','transfer_out','transfer_in','supplier_return','adjustment','repair_part')),
  qty                bigint not null check (qty <> 0),          -- + in, - out
  unit_cost_piasters bigint not null,
  movement_date      date not null,
  ref_type           text not null,
  ref_id             bigint,                                    -- a bigint document (goods receipt, transfer, count…)
  ref_uuid           uuid,                                      -- or a uuid one: store-engineer's orders.id
  created_by         uuid,
  created_at         timestamptz not null default now(),
  check (num_nonnulls(ref_id, ref_uuid) = 1)
);
create index on stock_movements (item_id, branch_id, movement_date);
create trigger stock_movements_guard before insert or update or delete on stock_movements
  for each row execute function append_only_dated('movement_date');

-- every stock increase goes through here: qty and average cost in one statement (row locked by ON CONFLICT)
-- set search_path: store-engineer calls these from place_order (security definer, search_path = ''); without their own
-- search_path they inherit the empty one and fail with "relation stock does not exist". pg_temp last: no temp-table shadowing.
create function stock_in(p_item bigint, p_branch bigint, p_qty bigint, p_cost bigint, p_kind text, p_date date, p_ref_type text, p_ref bigint, p_user uuid,
                         p_ref_uuid uuid default null)
returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if p_qty <= 0 then raise exception 'qty must be positive' using errcode = 'P0001'; end if;
  insert into stock as s (item_id, branch_id, qty, avg_cost_piasters) values (p_item, p_branch, p_qty, p_cost)
  on conflict (item_id, branch_id) do update
     set avg_cost_piasters = avg_cost(s.qty, s.avg_cost_piasters, excluded.qty, excluded.avg_cost_piasters),
         qty = s.qty + excluded.qty;
  insert into stock_movements (item_id, branch_id, kind, qty, unit_cost_piasters, movement_date, ref_type, ref_id, ref_uuid, created_by)
  values (p_item, p_branch, p_kind, p_qty, p_cost, p_date, p_ref_type, p_ref, p_ref_uuid, p_user);
end $$;

-- every stock decrease: conditional, returns the average cost to snapshot on the line
create function stock_out(p_item bigint, p_branch bigint, p_qty bigint, p_kind text, p_date date, p_ref_type text, p_ref bigint, p_user uuid,
                          p_ref_uuid uuid default null)
returns bigint language plpgsql set search_path = public, pg_temp as $$
declare cost bigint;
begin
  if p_qty <= 0 then raise exception 'qty must be positive' using errcode = 'P0001'; end if;   -- a negative qty would add stock at no cost
  update stock set qty = qty - p_qty where item_id = p_item and branch_id = p_branch and qty >= p_qty
  returning avg_cost_piasters into cost;
  if not found then raise exception 'not enough stock of item % in branch %', p_item, p_branch using errcode = 'P0001'; end if;
  insert into stock_movements (item_id, branch_id, kind, qty, unit_cost_piasters, movement_date, ref_type, ref_id, ref_uuid, created_by)
  values (p_item, p_branch, p_kind, -p_qty, cost, p_date, p_ref_type, p_ref, p_ref_uuid, p_user);
  return cost;
end $$;
```

**A database that already has these functions** (created before `ref_uuid`): `create function` with the extra parameter adds a second version next to the old one, and every existing positional call then fails with "function stock_out(...) is not unique". Change it in one migration, old signatures dropped first:

```sql
begin;
alter table stock_movements add column ref_uuid uuid, alter column ref_id drop not null,
  add constraint stock_movements_one_ref check (num_nonnulls(ref_id, ref_uuid) = 1);
alter table cash_movements add column ref_uuid uuid,
  add constraint cash_movements_one_ref check (num_nonnulls(ref_id, ref_uuid) <= 1);
drop function stock_in(bigint, bigint, bigint, bigint, text, date, text, bigint, uuid);
drop function stock_out(bigint, bigint, bigint, text, date, text, bigint, uuid);
drop function cash_move(bigint, bigint, text, bigint, date, text, bigint, uuid);
-- with batches (inventory-and-staff-extras.md §1) also:
-- drop function stock_in_batch(bigint, bigint, bigint, bigint, bigint, text, date, text, bigint, uuid);
-- drop function stock_out_fefo(bigint, bigint, bigint, text, date, text, bigint, uuid, int);
-- then the create function statements above (and the batch ones), plus set search_path on the others:
alter function append_only_dated() set search_path = public, pg_temp;
commit;
```

**Profit** comes from the snapshots, never from today's cost:

```sql
-- store-engineer's order lines (price and cost snapshots), reached through its invoice and the document here
select sum(l.qty * (l.unit_price_piasters - l.unit_cost_piasters)) as gross_profit_piasters
  from order_lines l
  join invoices i  on i.order_id = l.order_id and i.kind = 'invoice'          -- store-engineer's invoice
  join documents d on d.source_invoice_id = i.id and d.doc_type = 'invoice'
 where d.status = 'posted' and d.document_date between :from and :to;      -- Cairo dates
```

(Adapt `order_lines`, `invoices` and their column names to the store's tables; returned lines come off the same way through the credit note. This query and the aging query were run on the test database.) A report that does `price − products.cost_price` rewrites last year's profit every time a purchase changes the cost. A return goes back into stock at **its original line cost** (`stock_in` with the sale line's `unit_cost`); for a batch-tracked item, `stock_out_fefo` at the sale (save each pick in `order_line_batches`), and a return goes through `stock_in_batch` with the pick's batch and cost (`inventory-and-staff-extras.md` §1).

## 2. Purchases: PO → goods receipt → supplier invoice → payment

**Rules**
- **A purchase order has no stock or balance effect.** It is a promise.
- Stock and average cost change **only when a goods receipt is posted**; partial receipts are normal; `received_qty <= ordered_qty` is enforced in the same update.
- The **supplier invoice** is a document on the supplier's ledger (`documents-and-balances.md`). Before posting it, compare each line with what was **received** and the **PO price**; differences (invoiced more than received, price above the PO) go to an approval, not silently into the balance; an approved price difference is posted with `post_price_variance` below. Example check: `select * from po_lines where invoiced_qty > received_qty`.
- Landed costs (transport, customs) are added to the receipt's unit cost when known at receipt, or posted later as a cost adjustment split like `post_price_variance` below: the units still on hand move the average, the units already sold go to cost of sales (explain the choice to the accountant). For serialized units, and a bill shared across several cars or arriving after one was sold, see `serialized-units.md` §3.
- Supplier returns are their own document: a stock decrease at the current average and a debit to the supplier for what they credit; the gap between the two is a variance line (`post_supplier_return` below), never left out.
- **Input VAT:** supplier invoices store net, VAT and gross apart (below); stock cost is net or gross as the accountant decides.

```sql
create table purchase_orders (
  id bigint generated always as identity primary key,
  supplier_id bigint not null references parties,
  branch_id bigint not null references branches,
  status text not null default 'draft' check (status in ('draft','approved','closed','cancelled')),
  order_date date not null
);
create table po_lines (
  id bigint generated always as identity primary key,
  po_id bigint not null references purchase_orders,
  item_id bigint not null references items,
  ordered_qty bigint not null check (ordered_qty > 0),
  unit_price_piasters bigint not null check (unit_price_piasters >= 0),
  received_qty bigint not null default 0 check (received_qty between 0 and ordered_qty),
  invoiced_qty bigint not null default 0 check (invoiced_qty >= 0)
);
create table goods_receipts (
  id bigint generated always as identity primary key,
  po_id bigint not null references purchase_orders,
  branch_id bigint not null references branches,
  receipt_date date not null,
  status text not null default 'draft' check (status in ('draft','posted','cancelled'))
);
create table gr_lines (
  id bigint generated always as identity primary key,
  gr_id bigint not null references goods_receipts,
  po_line_id bigint not null references po_lines,
  qty bigint not null check (qty > 0),
  unit_cost_piasters bigint not null check (unit_cost_piasters >= 0)   -- PO price + landed costs share
);

create function post_goods_receipt(p_gr bigint, p_user uuid) returns void language plpgsql as $$
declare g goods_receipts; l record;
begin
  update goods_receipts set status = 'posted' where id = p_gr and status = 'draft' returning * into g;
  if not found then raise exception 'goods receipt % is not a draft', p_gr using errcode = 'P0001'; end if;
  if g.receipt_date <= (select lock_date from settings) then raise exception 'period locked' using errcode = 'P0001'; end if;
  if (select status from purchase_orders where id = g.po_id) <> 'approved' then raise exception 'PO not approved' using errcode = 'P0001'; end if;
  for l in select gl.*, pl.item_id from gr_lines gl join po_lines pl on pl.id = gl.po_line_id where gl.gr_id = p_gr order by pl.item_id loop
    update po_lines set received_qty = received_qty + l.qty where id = l.po_line_id and received_qty + l.qty <= ordered_qty;
    if not found then raise exception 'receiving more than ordered on PO line %', l.po_line_id using errcode = 'P0001'; end if;
    perform stock_in(l.item_id, g.branch_id, l.qty, l.unit_cost_piasters, 'goods_receipt', g.receipt_date, 'goods_receipt', p_gr, p_user);
  end loop;
end $$;
```

**Input VAT on purchases.** A VAT-registered business reclaims the VAT on its purchases, so it is not part of the goods' cost. Folding it into the receipt cost makes every unit's cost too high (and profit too low), and leaves the accountant no list to claim from. Store net, VAT and gross apart on the supplier invoice, with the supplier's tax number and their invoice or e-invoice reference; use the VAT on the supplier's invoice, never a rate typed into code. Whether stock cost is net or gross is **the accountant's decision** (`settings.purchase_vat_reclaimable`, also written in the `## ERP profile`): net when registered and the VAT can be reclaimed, gross otherwise. PO prices and `gr_lines.unit_cost_piasters` follow the same choice. An invoice with several VAT rates keeps the split per line (lines summing to the header).

```sql
-- supplier invoices: net, VAT and gross kept apart, with the supplier's tax number and their invoice / e-invoice reference
alter table documents
  add column net_piasters bigint check (net_piasters >= 0),
  add column vat_piasters bigint check (vat_piasters >= 0),
  add column supplier_tax_no text,
  add column supplier_invoice_ref text;                      -- their invoice number or e-invoice id
alter table documents add constraint documents_input_vat check (
  doc_type <> 'supplier_invoice' or status = 'draft'
  or (net_piasters is null and vat_piasters is null)                -- no VAT recorded: the gross is the cost
  or (net_piasters is not null and vat_piasters is not null and net_piasters + vat_piasters = amount_piasters
      and (vat_piasters = 0 or (supplier_tax_no is not null and supplier_invoice_ref is not null))));
-- the accountant decides; recorded in the ERP profile too
alter table settings add column purchase_vat_reclaimable boolean not null default false;

-- monthly input-VAT list for the accountant (posted supplier invoices with VAT)
create view input_vat_list as
select date_trunc('month', d.document_date)::date as month, d.document_date, d.number, d.supplier_invoice_ref,
       d.supplier_tax_no, p.name as supplier, d.net_piasters, d.vat_piasters, d.amount_piasters as gross_piasters
  from documents d join parties p on p.id = d.party_id
 where d.doc_type = 'supplier_invoice' and d.status = 'posted' and d.vat_piasters > 0;
```

**Price differences and supplier returns.** Goods received at the PO price of 10.00, then invoiced at 10.50 with 60 of the 100 already sold: the supplier's balance says 1,050.00 while stock and cost of sales were built from 1,000.00, and the 50.00 sits nowhere. A supplier return at an average of 9.80 credited at 10.50 leaves a 70.00 gap. After the difference is approved (`approval_requests`, `action = 'price_variance'`, §5), post it like a late landed cost: the share for units still on hand moves the average, the share for units already sold is cost of sales dated in the open period, and the sale snapshots stay as they are. A return goes out at the current average through `stock_out`; the supplier credits what they charged, and the gap is its own variance line. The supplier side is a debit note on the supplier's ledger for the returned credit (+ on the supplier, like `supplier_payment`; add the type to `documents.doc_type` and `ledger_sign`).

```sql
-- sign-safe integer division, half away from zero (the same rule as roundDivHalfUp in §2b)
create function div_half_up(n bigint, d bigint) returns bigint language sql immutable as $$
  select case when n < 0 then -((2 * (-n) + d) / (2 * d)) else (2 * n + d) / (2 * d) end   -- bigint only (sign() would go through float)
$$;

-- a cost change after the goods came in: the part for units still on hand moves the average, the part for units
-- already sold is cost of sales dated in the open period (the sale snapshots stay as they are)
create table cost_adjustments (
  id                     bigint generated always as identity primary key,
  kind                   text not null check (kind in ('purchase_price_variance','supplier_return_variance')),
  gr_line_id             bigint not null references gr_lines,
  item_id                bigint not null references items,
  branch_id              bigint not null references branches,
  qty                    bigint,                         -- supplier returns: units sent back
  total_piasters         bigint not null,                -- + = cost went up
  on_hand_piasters       bigint not null,                -- absorbed into the average
  cost_of_sales_piasters bigint not null,                -- + = more cost of sales, - = less
  adjustment_date        date not null,
  approval_id            bigint unique references approval_requests,   -- one approval, one posting
  created_by             uuid,
  created_at             timestamptz not null default now(),
  check (on_hand_piasters + cost_of_sales_piasters = total_piasters)
);
create trigger cost_adjustments_guard before insert or update or delete on cost_adjustments
  for each row execute function append_only_dated('adjustment_date');

-- the supplier invoice is 10.50 a unit, the goods were received at 10.00: after the approval, p_total = 100 × 0.50
create function post_price_variance(p_gr_line bigint, p_total bigint, p_approval bigint, p_date date, p_user uuid)
returns bigint language plpgsql set search_path = public, pg_temp as $$
declare l record; q bigint; a bigint; new_avg bigint; target bigint; absorbed bigint := 0; id_ bigint;
begin
  select gl.qty, pl.item_id, g.branch_id into l
    from gr_lines gl join po_lines pl on pl.id = gl.po_line_id join goods_receipts g on g.id = gl.gr_id
   where gl.id = p_gr_line and g.status = 'posted';
  if not found then raise exception 'not a line of a posted goods receipt' using errcode = 'P0001'; end if;
  if not exists (select 1 from approval_requests where id = p_approval and action = 'price_variance' and target_type = 'gr_line'
                    and target_id = p_gr_line and amount_piasters = p_total and status = 'approved') then
    raise exception 'needs an approval for this exact difference' using errcode = 'P0001';
  end if;
  select qty, avg_cost_piasters into q, a from stock where item_id = l.item_id and branch_id = l.branch_id for update;
  target := div_half_up(p_total * least(greatest(coalesce(q, 0), 0), l.qty), l.qty);   -- share of the units that can still be on hand
  if q > 0 and target <> 0 then
    new_avg := div_half_up(q * a + target, q);
    if new_avg < 0 then raise exception 'the average would go below zero' using errcode = 'P0001'; end if;
    absorbed := q * (new_avg - a);                       -- what the average really took after rounding; the rest goes to cost of sales
    update stock set avg_cost_piasters = new_avg where item_id = l.item_id and branch_id = l.branch_id;
  end if;
  insert into cost_adjustments (kind, gr_line_id, item_id, branch_id, total_piasters, on_hand_piasters, cost_of_sales_piasters,
                                adjustment_date, approval_id, created_by)
  values ('purchase_price_variance', p_gr_line, l.item_id, l.branch_id, p_total, absorbed, p_total - absorbed, p_date, p_approval, p_user)
  returning id into id_;
  return id_;
end $$;

-- a supplier return: stock goes out at the current average (stock_out), the supplier credits the price they charged;
-- the gap is its own variance line. Returns the amount of the supplier's credit, for the debit-note document.
create function post_supplier_return(p_gr_line bigint, p_qty bigint, p_unit_credit bigint, p_date date, p_user uuid)
returns bigint language plpgsql set search_path = public, pg_temp as $$
declare l record; out_cost bigint; credit bigint; gap bigint;
begin
  select gl.qty, gl.unit_cost_piasters, pl.item_id, g.branch_id into l
    from gr_lines gl join po_lines pl on pl.id = gl.po_line_id join goods_receipts g on g.id = gl.gr_id
   where gl.id = p_gr_line and g.status = 'posted' for update of gl;   -- two returns of one line wait here
  if not found then raise exception 'not a line of a posted goods receipt' using errcode = 'P0001'; end if;
  if p_qty <= 0 or p_qty + coalesce((select sum(qty) from cost_adjustments where gr_line_id = p_gr_line
                                       and kind = 'supplier_return_variance'), 0) > l.qty then
    raise exception 'returning more than this receipt line brought in' using errcode = 'P0001';
  end if;
  out_cost := stock_out(l.item_id, l.branch_id, p_qty, 'supplier_return', p_date, 'supplier_return', p_gr_line, p_user);
  credit := p_qty * coalesce(p_unit_credit, l.unit_cost_piasters);   -- default: the receipt-line cost
  gap := p_qty * out_cost - credit;                                  -- - = the supplier credits more than the stock was worth
  insert into cost_adjustments (kind, gr_line_id, item_id, branch_id, qty, total_piasters, on_hand_piasters, cost_of_sales_piasters,
                                adjustment_date, created_by)
  values ('supplier_return_variance', p_gr_line, l.item_id, l.branch_id, p_qty, gap, 0, gap, p_date, p_user);
  return credit;
end $$;
```

Tested: a supplier invoice of 1,140.00 (1,000.00 net + 140.00 VAT) without the supplier's tax number → refused, with it → posted and listed in `input_vat_list`; net + VAT ≠ gross → refused; a gross-only invoice (no VAT recorded) → posted. 100 received at 10.00, 60 sold, an approved difference of 50.00 → 20.00 into the average (40 left at 10.50) and 30.00 to cost of sales; the same approval posted twice → refused; no approval → refused; 7 received, 4 sold, +1.00 → 0.42 absorbed (average 10.14) and 0.58 to cost of sales; −3.50 → −1.50 and −2.00 (average 9.64); 100 returned at an average of 9.80 credited at 10.50 → credit 10,500.00 and a −70.00 variance line; returning one more than the line brought in → refused; a return in a locked period → refused.

## 2b. Supplier invoices in a foreign currency (USD, EUR)

**What goes wrong:** an importer or car dealer is invoiced in USD. The AI stores the USD amount in the EGP `amount_piasters` column, or converts with today's rate every time the statement opens, so the supplier's balance and the average cost change every day, and the payment months later at another rate leaves a balance nobody can explain.

**Rules**
- A foreign-currency supplier document stores **`currency`, `fx_amount_minor`** (in that currency's minor units, e.g. cents) **and `fx_rate`** (EGP per 1 unit, a decimal string kept to 6 places) and posts **in EGP**: `amount_piasters` = the amount converted **once**, on the server, half up. A DB check refuses an EGP amount that doesn't match the rate.
- **The accountant decides the rate source and date** (usually the invoice date or the customs release date, from the bank or the Central Bank's published rate); the app never picks "today's rate" by itself, and never re-converts a posted document.
- **The supplier's balance is kept in both:** the currency balance (what you owe in USD) and the EGP balance (what the books say). Both come from the same ledger rows.
- **Paying at another rate posts an `fx_difference` document** for the difference on the part it settles (oldest invoice first): more EGP paid than booked is a loss, less is a gain. When the USD balance reaches 0, the EGP balance is 0 too. Nothing is revalued by editing; a month-end revaluation of open balances, if the accountant wants it, is also its own document (and reversed the next day).
- **Landed cost and average cost use the posted EGP amount only** (the goods receipt's unit cost = the line converted at the invoice's rate, plus customs and transport in EGP). A later FX difference doesn't change the cost of goods already sold.
- Sales in foreign currency (a gateway charging USD) belong to `payments-engineer` (charged currency, amount and rate stored).

```sql
alter table documents
  add column currency text not null default 'EGP' check (currency ~ '^[A-Z]{3}$'),
  add column fx_amount_minor bigint,
  add column fx_rate numeric(18,6),
  add column fx_minor_digits smallint;
alter table documents add constraint documents_fx check (
  (currency = 'EGP' and fx_amount_minor is null and fx_rate is null and fx_minor_digits is null)
  or (currency <> 'EGP' and doc_type in ('supplier_invoice','supplier_payment','tax_withheld_payable','opening')
      and fx_amount_minor > 0 and fx_rate > 0 and fx_minor_digits between 0 and 3
      and amount_piasters = round(fx_amount_minor * fx_rate * 100 / power(10::numeric, fx_minor_digits)))
  or (currency <> 'EGP' and doc_type = 'fx_difference' and fx_amount_minor = 0 and fx_rate is null and fx_minor_digits is null)
);

-- what we owe each supplier per currency: in that currency and in EGP (- = we owe them)
create view supplier_fx_balances as
select l.party_id, d.currency,
       sum(sign(l.amount_piasters) * coalesce(d.fx_amount_minor, 0))::bigint as balance_minor,
       sum(l.amount_piasters)::bigint                                         as balance_piasters
  from party_ledger l join documents d on d.id = l.document_id
 group by l.party_id, d.currency;
```

The conversion and the FX difference in JavaScript (`lib/erp/fx.js`), with a rounding helper that is correct for negative amounts too:

```js
/** Integer division rounded half away from zero, for both signs (BigInt). Never Math.round on negatives:
 *  Math.round(-2.5) is -2, so a credit note or an FX loss would round differently from the invoice. */
export function roundDivHalfUp(n, d) {
  n = BigInt(n); d = BigInt(d);
  if (d <= 0n) throw new Error('divisor must be positive');
  const neg = n < 0n, a = neg ? -n : n;
  const q = (2n * a + d) / (2n * d);
  return neg ? -q : q;
}

const RATE_SCALE = 1_000_000n;   // rates kept to 6 decimals, as a string from the accountant ('50.123456')
export function parseRate(rate) {
  const s = String(rate).trim();
  if (!/^\d+(\.\d{1,6})?$/.test(s) || /^0+(\.0+)?$/.test(s)) throw new Error('rate must be a positive decimal string, up to 6 decimals');
  const [i, f = ''] = s.split('.');
  return BigInt(i) * RATE_SCALE + BigInt((f + '000000').slice(0, 6));
}

/** amount in the foreign currency's minor units (USD cents) × rate (EGP per 1 unit) → EGP piasters, half up. */
export function convertMinor(amountMinor, rate, minorDigits = 2) {
  const num = BigInt(amountMinor) * parseRate(rate) * 100n;
  return roundDivHalfUp(num, RATE_SCALE * 10n ** BigInt(minorDigits));
}

/** FX difference of one payment against the open invoices it settles, oldest first.
 *  invoices: [{ id, openMinor, rate }] in the same currency. Returns { lines, totalPiasters }:
 *  + = loss (more EGP paid than booked), - = gain. Each line converts the settled part at both rates. */
export function fxDifference(paymentMinor, paymentRate, invoices, minorDigits = 2) {
  let left = BigInt(paymentMinor);
  const lines = [];
  for (const inv of invoices) {
    if (left === 0n) break;
    const take = left < BigInt(inv.openMinor) ? left : BigInt(inv.openMinor);
    const diff = convertMinor(take, paymentRate, minorDigits) - convertMinor(take, inv.rate, minorDigits);
    lines.push({ invoiceId: inv.id, settledMinor: take, diffPiasters: diff });
    left -= take;
  }
  if (left > 0n) throw new Error('payment is larger than the open invoices: record the rest as an advance to the supplier');
  return { lines, totalPiasters: lines.reduce((s, l) => s + l.diffPiasters, 0n) };
}
```

Post the FX difference as one `fx_difference` document in the same currency (`fx_amount_minor = 0`) with `post_document(id, user, sign)`: a loss is `-1` on the supplier (it brings the EGP balance back down to what the currency balance says), a gain `+1`. The same `roundDivHalfUp` is the rule for any negative amount (credit notes, reversals): round the absolute value half up, then put the sign back.

Tested (Node 24 and Postgres 16): `roundDivHalfUp(5, 2)` → 3 and `(-5, 2)` → −3 (`Math.round(-2.5)` gives −2), symmetric for every n in −1000..1000; USD 1,000.00 at `50.00` → 50,000.00 EGP; USD 1,234.56 at `48.7531` → 60,188.63; KWD 1.000 at `160.5` (3 digits) → 160.50; a rate of `0`, `-1`, `50,5` or 7 decimals → throws. A USD 1,500.00 payment at 51.00 against invoices of USD 1,000.00 at 50.00 and USD 1,000.00 at 52.00 → +1,000.00 on the first, −500.00 on the second, total +500.00 (loss). In SQL: a USD 1,000.00 supplier invoice at 50.00 posted as 50,000.00 EGP; one with an EGP amount that doesn't match its rate → refused; paid USD 1,000.00 at 51.00 → `supplier_fx_balances` USD 0.00 and EGP +1,000.00, then an `fx_difference` of 1,000.00 with sign −1 → USD 0.00 and EGP 0.00.

## 3. Transfers between branches

**Rules**
- A transfer is **one document** in two steps. **Send:** a conditional decrement at the source for every line plus the transfer marked `in_transit`, in one transaction; the line stores the source's average cost. **Receive:** increase at the destination for the quantity **actually received**, at the transferred cost; any shortage is recorded with a reason on the line (and costed as `shortage × unit cost` for the loss report).
- Never two separate updates from the browser: a failure between them loses or duplicates stock.
- While in transit the goods belong to neither branch; a report "in transit" lists them.

```sql
create table transfers (
  id bigint generated always as identity primary key,
  from_branch bigint not null references branches,
  to_branch bigint not null references branches check (to_branch <> from_branch),
  status text not null default 'draft' check (status in ('draft','in_transit','received')),
  sent_date date, received_date date
);
create table transfer_lines (
  id bigint generated always as identity primary key,
  transfer_id bigint not null references transfers,
  item_id bigint not null references items,
  qty_sent bigint not null check (qty_sent > 0),
  unit_cost_piasters bigint,                  -- source average cost, set on send
  qty_received bigint check (qty_received between 0 and qty_sent),
  shortage_reason text
);

create function send_transfer(p_id bigint, p_date date, p_user uuid) returns void language plpgsql as $$
declare t transfers; l record; cost bigint;
begin
  update transfers set status = 'in_transit', sent_date = p_date where id = p_id and status = 'draft' returning * into t;
  if not found then raise exception 'transfer % is not a draft', p_id using errcode = 'P0001'; end if;
  for l in select * from transfer_lines where transfer_id = p_id order by item_id loop
    cost := stock_out(l.item_id, t.from_branch, l.qty_sent, 'transfer_out', p_date, 'transfer', p_id, p_user);
    update transfer_lines set unit_cost_piasters = cost where id = l.id;
  end loop;
end $$;

-- p_received = {"<line id>": qty, ...}; a missing line means fully received
create function receive_transfer(p_id bigint, p_received jsonb, p_reason text, p_date date, p_user uuid) returns void language plpgsql as $$
declare t transfers; l record; q bigint;
begin
  update transfers set status = 'received', received_date = p_date where id = p_id and status = 'in_transit' returning * into t;
  if not found then raise exception 'transfer % is not in transit', p_id using errcode = 'P0001'; end if;
  for l in select * from transfer_lines where transfer_id = p_id order by item_id loop
    q := coalesce((p_received ->> l.id::text)::bigint, l.qty_sent);
    if q < l.qty_sent and coalesce(p_reason, '') = '' then raise exception 'shortage on line % needs a reason', l.id using errcode = 'P0001'; end if;
    update transfer_lines set qty_received = q, shortage_reason = case when q < l.qty_sent then p_reason end where id = l.id;
    if q > 0 then perform stock_in(l.item_id, t.to_branch, q, l.unit_cost_piasters, 'transfer_in', p_date, 'transfer', p_id, p_user); end if;
  end loop;
end $$;
```

Tested: branch ALX 95 → sends 10 → 85; branch CAI receives 9 at 10,200 → 9; line shows sent 10, received 9, reason; `stock_mismatches` empty.

## 4. Cash boxes, shifts and shift closing

**Rules**
- Each cash box (الخزنة / درج الكاشير) has a cached balance that **can't go negative** and an append-only `cash_movements` ledger. **Every** cash event goes through one function: cash sale, cash refund, receipt from a customer in cash, expense, payout to a supplier, over/short at close. Taking cash to the bank is a transfer document from the box to the bank account (`banks-and-general-ledger.md` §2), not a one-sided movement.
- **Open a shift with a counted float.** If the count differs from the box's balance, a reason is required and the difference is recorded.
- Card, wallet and InstaPay payments are **not** cash: they never enter the box; the Z report shows them separately. A card terminal, a gateway, a wallet merchant account or a courier's COD goes into **that provider's clearing account at the gross amount**, and its settlement moves the net to the bank and books the fee (`banks-and-general-ledger.md` §3b); an InstaPay or bank transfer goes straight to the bank account when the bank shows it.
- **Close:** the cashier types the counted cash; the system computes **expected = opening float + movements of the shift**, stores expected, counted and the **variance with a reason**, posts the over/short movement, and **locks the shift**. No edits after close; corrections go in the next shift (with a manager's approval if large).
- One open shift per box (partial unique index). The Z report is a query over the shift's movements, so it can be reproduced any time.
- Card-terminal, wallet and InstaPay-merchant settlements are matched here, in the clearing account (`banks-and-general-ledger.md` §3b) and then the bank reconciliation (§3 there); only gateway (Paymob/Kashier) payouts and disputes are reconciled against the provider's API by `payments-engineer`.

```sql
create table cash_boxes (
  id bigint generated always as identity primary key,
  branch_id bigint not null references branches,
  name text not null,
  kind text not null default 'cash' check (kind in ('cash','bank','clearing')),   -- bank and clearing accounts: banks-and-general-ledger.md
  balance_piasters bigint not null default 0,                                    -- cache of cash_movements
  check (balance_piasters >= 0 or kind = 'clearing')   -- a drawer or bank can't go negative; a provider can net a refund from the next payout
);
create table shifts (
  id bigint generated always as identity primary key,
  box_id bigint not null references cash_boxes,
  cashier_id uuid not null,
  business_date date not null,
  opened_at timestamptz not null default now(),
  opening_float_piasters bigint not null check (opening_float_piasters >= 0),   -- counted at open
  status text not null default 'open' check (status in ('open','closed')),
  expected_piasters bigint, counted_piasters bigint, variance_piasters bigint, variance_reason text,
  closed_at timestamptz, closed_by uuid
);
create unique index one_open_shift_per_box on shifts (box_id) where status = 'open';

create table cash_movements (
  id bigint generated always as identity primary key,
  box_id bigint not null references cash_boxes,
  shift_id bigint references shifts,
  kind text not null check (kind in ('opening_count','sale','refund','receipt','expense','payout','deposit_to_bank','over_short','driver_handover',
                                     'transfer_out','transfer_in','cheque_cleared','bank_fee','bank_interest','provider_fee')),
  amount_piasters bigint not null check (amount_piasters <> 0),   -- + in, - out
  movement_date date not null,
  ref_type text, ref_id bigint,
  ref_uuid uuid,                                                  -- a uuid reference (store-engineer's orders.id), instead of ref_id
  created_by uuid,
  created_at timestamptz not null default now(),
  check (num_nonnulls(ref_id, ref_uuid) <= 1)
);
create trigger cash_movements_guard before insert or update or delete on cash_movements
  for each row execute function append_only_dated('movement_date');

-- the only way money enters or leaves a box: atomic, never below zero, never into a closed shift,
-- and while the box has an open shift, always into that shift
create function cash_move(p_box bigint, p_shift bigint, p_kind text, p_amount bigint, p_date date, p_ref_type text, p_ref bigint, p_user uuid,
                          p_ref_uuid uuid default null)
returns void language plpgsql set search_path = public, pg_temp as $$          -- called from store-engineer's functions too
declare open_ bigint;
begin
  select id into open_ from shifts where box_id = p_box and status = 'open' for share;   -- a close waits for us
  if p_shift is distinct from open_ then
    raise exception 'box % has open shift %, got %', p_box, coalesce(open_::text, 'none'), coalesce(p_shift::text, 'none') using errcode = 'P0001';
  end if;
  update cash_boxes set balance_piasters = balance_piasters + p_amount where id = p_box and (balance_piasters + p_amount >= 0 or kind = 'clearing');
  if not found then raise exception 'not enough cash in the box' using errcode = 'P0001'; end if;
  insert into cash_movements (box_id, shift_id, kind, amount_piasters, movement_date, ref_type, ref_id, ref_uuid, created_by)
  values (p_box, p_shift, p_kind, p_amount, p_date, p_ref_type, p_ref, p_ref_uuid, p_user);
end $$;

create function open_shift(p_box bigint, p_cashier uuid, p_counted bigint, p_reason text default null) returns bigint language plpgsql as $$
declare id_ bigint; sys bigint;
begin
  select balance_piasters into sys from cash_boxes where id = p_box for update;
  insert into shifts (box_id, cashier_id, business_date, opening_float_piasters) values (p_box, p_cashier, cairo_today(), p_counted) returning id into id_;
  if p_counted <> sys then
    if coalesce(p_reason, '') = '' then raise exception 'counted float % differs from the box %: reason required', p_counted, sys using errcode = 'P0001'; end if;
    perform cash_move(p_box, id_, 'opening_count', p_counted - sys, cairo_today(), 'shift', id_, p_cashier);
  end if;
  return id_;
end $$;

create function close_shift(p_shift bigint, p_counted bigint, p_reason text, p_user uuid) returns bigint language plpgsql as $$
declare s shifts; expected bigint; variance bigint;
begin
  select * into s from shifts where id = p_shift and status = 'open' for update;
  if not found then raise exception 'shift % is not open', p_shift using errcode = 'P0001'; end if;
  expected := s.opening_float_piasters + coalesce((select sum(amount_piasters) from cash_movements where shift_id = p_shift and kind <> 'opening_count'), 0);
  variance := p_counted - expected;
  if variance <> 0 and coalesce(p_reason, '') = '' then raise exception 'variance % needs a reason', variance using errcode = 'P0001'; end if;
  if variance <> 0 then perform cash_move(s.box_id, p_shift, 'over_short', variance, s.business_date, 'shift', p_shift, p_user); end if;
  update shifts set status = 'closed', expected_piasters = expected, counted_piasters = p_counted, variance_piasters = variance,
         variance_reason = p_reason, closed_at = now(), closed_by = p_user
   where id = p_shift and status = 'open';
  return variance;
end $$;

create function guard_shifts() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'shifts are never deleted' using errcode = 'P0001'; end if;
  if old.status = 'closed' then raise exception 'closed shifts are locked; correct in the next shift' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger shifts_guard before update or delete on shifts for each row execute function guard_shifts();
```

Tested: float 0, cash sale 1,500, cash refund −200, expense −300, approved expense −800 → expected 200.00; counted 190.00 without a reason → refused; with a reason → variance −10.00, shift closed, box 190.00; editing the closed shift or adding a sale to it → refused; a movement with no shift or another shift while the box has an open one → refused.

A driver's cash handover (`store-engineer`'s own-delivery flow) is a `driver_handover` movement into the receiving cashier's open shift, in the same transaction as the driver's ledger row.

## 5. Expenses and approvals (maker-checker)

**Rules for expenses**
- An expense is a document: **category** from a fixed list (rent, transport, maintenance, supplies…), **which box (or bank account) it came from**, the shift if from a drawer, the date, an optional receipt photo (stored privately; upload rules from `security-engineer`), the user.
- Above a per-role limit it needs an **approval**; the box can't go negative.

**Rules for approvals** (discounts, price overrides, refunds, write-offs, expenses, cheque cancellations, credit limits)
- Above the role's limit the action creates an **approval request**; nothing moves (stock, balance, cash) while it is pending.
- **The approver can't be the requester**, enforced on the server and in the DB (`check (approved_by <> requested_by)`).
- **The approval is bound to the exact amount and the document version**: editing the draft after approval bumps `version` and the old approval no longer matches.
- A "manager PIN" at the POS is recorded as an approval **by that manager's user id**, not as the cashier. Rate-limit PIN tries (`security-engineer`).
- Both ids, the amount and the decision time are audited (`admin-dashboard` owns the audit log and the roles; this skill decides which actions need approval and the limits).

```sql
create table approval_limits (role text not null, action text not null, max_piasters bigint not null, primary key (role, action));
create table approval_requests (
  id bigint generated always as identity primary key,
  action text not null,                          -- 'expense', 'discount', 'price_override', 'refund', 'write_off', 'cheque_cancel', 'credit_limit', 'price_variance'
  target_type text not null, target_id bigint not null, target_version int not null,
  amount_piasters bigint not null,
  requested_by uuid not null,
  approved_by uuid,
  status text not null default 'pending' check (status in ('pending','approved','rejected','void')),
  decided_at timestamptz,
  check (approved_by is null or approved_by <> requested_by)          -- nobody approves their own request
);

create table expenses (
  id bigint generated always as identity primary key,
  box_id bigint not null references cash_boxes,
  shift_id bigint references shifts,
  category text not null check (category in ('rent','utilities','transport','maintenance','supplies','other')),   -- an advance to an employee is not an expense (inventory-and-staff-extras.md §4)
  amount_piasters bigint not null check (amount_piasters > 0),
  expense_date date not null,
  note text, receipt_photo_path text,
  version int not null default 1,
  status text not null default 'draft' check (status in ('draft','posted','cancelled')),
  created_by uuid not null
);

-- staff roles live in the DB (admin-dashboard owns the matrix); functions read the role here, never from a parameter
create table staff (user_id uuid primary key, role text not null, branch_id bigint references branches, active boolean not null default true);

-- p_user is passed only by trusted server code from the session (Supabase note in documents-and-balances.md §2)
create function post_expense(p_id bigint, p_user uuid) returns void language plpgsql as $$
declare e expenses; lim bigint; r text;
begin
  select role into r from staff where user_id = p_user and active;
  if not found then raise exception 'not an active staff member' using errcode = 'P0001'; end if;
  update expenses set status = 'posted' where id = p_id and status = 'draft' returning * into e;
  if not found then raise exception 'expense % is not a draft', p_id using errcode = 'P0001'; end if;
  select max_piasters into lim from approval_limits where role = r and action = 'expense';
  if e.amount_piasters > coalesce(lim, 0) and not exists (
       select 1 from approval_requests where action = 'expense' and target_type = 'expense' and target_id = e.id
          and target_version = e.version and amount_piasters = e.amount_piasters and status = 'approved') then
    raise exception 'expense above your limit needs an approval for this exact amount' using errcode = 'P0001';
  end if;
  perform cash_move(e.box_id, e.shift_id, 'expense', -e.amount_piasters, e.expense_date, 'expense', e.id, p_user);
end $$;
```

## 6. Posted purchases, transfers and expenses are immutable too

The same rule as for money documents (`documents-and-balances.md` §3): once a purchase order is approved, or a goods receipt, transfer or expense is posted, its header and lines can't be edited or deleted; only the status moves forward, and the posting functions may fill in the columns they own (received and invoiced quantities on PO lines, cost and received quantity on transfer lines). Corrections are new documents (a supplier return, a reverse transfer, a cancelling expense).

```sql
-- headers: once out of draft, only status (and its date columns) may change, never back to draft; only drafts are deleted
create function guard_doc_header() returns trigger language plpgsql as $$
declare skip text[] := array['status','sent_date','received_date'];
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception '% %: only drafts can be deleted', tg_table_name, old.id using errcode = 'P0001'; end if;
    return old;
  end if;
  if old.status = 'draft' then return new; end if;
  if is_merge_repoint(tg_relid, to_jsonb(old), to_jsonb(new)) then return new; end if;   -- merging suppliers (documents-and-balances.md §10)
  if new.status = 'draft' then raise exception '% %: cannot go back to draft', tg_table_name, old.id using errcode = 'P0001'; end if;
  if (to_jsonb(new) - skip) is distinct from (to_jsonb(old) - skip) then
    raise exception '% % is %: create a correcting document instead', tg_table_name, old.id, old.status using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger purchase_orders_guard before update or delete on purchase_orders for each row execute function guard_doc_header();
create trigger goods_receipts_guard  before update or delete on goods_receipts  for each row execute function guard_doc_header();
create trigger transfers_guard       before update or delete on transfers       for each row execute function guard_doc_header();
create trigger expenses_guard        before update or delete on expenses        for each row execute function guard_doc_header();

-- lines: when the parent is out of draft, no insert or delete, and only the listed columns may change
-- tg_argv: parent table, foreign key column, columns the posting functions fill in later (comma list, may be '')
create function guard_doc_lines() returns trigger language plpgsql as $$
declare st text; parent_id bigint; allowed text[] := string_to_array(nullif(tg_argv[2], ''), ',');
begin
  parent_id := (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end ->> tg_argv[1])::bigint;
  execute format('select status from %I where id = $1', tg_argv[0]) into st using parent_id;
  if st = 'draft' then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op <> 'UPDATE' then raise exception '% of % % is %', tg_table_name, tg_argv[0], parent_id, st using errcode = 'P0001'; end if;
  if (to_jsonb(new) - coalesce(allowed, '{}')) is distinct from (to_jsonb(old) - coalesce(allowed, '{}')) then
    raise exception '% of % % is %: lines are fixed', tg_table_name, tg_argv[0], parent_id, st using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger po_lines_guard       before insert or update or delete on po_lines       for each row execute function guard_doc_lines('purchase_orders', 'po_id', 'received_qty,invoiced_qty');
create trigger gr_lines_guard       before insert or update or delete on gr_lines       for each row execute function guard_doc_lines('goods_receipts', 'gr_id', '');
create trigger transfer_lines_guard before insert or update or delete on transfer_lines for each row execute function guard_doc_lines('transfers', 'transfer_id', 'unit_cost_piasters,qty_received,shortage_reason');
```

Tested: changing an approved PO line, adding a line to it, editing or deleting a posted goods receipt or its lines, moving it back to draft, editing a received transfer line, and editing or deleting a posted expense are all refused, while posting, sending and receiving still work.

## 7. The nightly checks

```sql
create view stock_mismatches as
select s.item_id, s.branch_id, s.qty, coalesce(m.total, 0) as from_movements
  from stock s left join (select item_id, branch_id, sum(qty) total from stock_movements group by 1, 2) m using (item_id, branch_id)
 where s.qty <> coalesce(m.total, 0);
create view cash_box_mismatches as
select b.id, b.balance_piasters, coalesce(m.total, 0) as from_movements
  from cash_boxes b left join (select box_id, sum(amount_piasters) total from cash_movements group by 1) m on m.box_id = b.id
 where b.balance_piasters <> coalesce(m.total, 0);
```

Plus `balance_mismatches` from `documents-and-balances.md`. Run them in one scheduled job (outside 00:00–03:00 Cairo), send the owner a short message when any returns rows, and never overwrite a cache to "make it match": find the missing or extra document.

## 8. Opening balances when moving from Excel or paper

**Rules**
- On go-live nothing is typed straight into `stock` or `balance`. Opening stock (quantity and **unit cost per branch**), customer balances, supplier balances and cheques in hand are imported as **posted `opening` documents dated the day before go-live**.
- Use `store-engineer`'s import pattern: preview → validate → **dry run** (counts and totals) → apply in batches → report; **idempotent by an external key** (the sheet's row id or code), so a second run changes nothing.
- Validate: Arabic digits (`٠-٩`) and separators converted, no negative stock, amounts in piasters, every customer matched once (phone in E.164).
- **Check totals with the owner** against the old sheet (total receivables, total payables, stock value by branch) before setting the **lock date to the day before go-live**.
- Cheques in hand are imported as cheques with status `in_hand` linked to an opening receipt.

```sql
create function import_opening_balance(p_key text, p_party bigint, p_branch bigint, p_amount bigint, p_date date, p_user uuid)
returns text language plpgsql as $$
declare id_ bigint;
begin
  insert into documents (doc_type, branch_id, party_id, document_date, amount_piasters, external_key)
  values ('opening', p_branch, p_party, p_date, abs(p_amount), p_key)
  on conflict (external_key) do nothing returning id into id_;
  if id_ is null then return 'skipped (already imported)'; end if;
  perform post_document(id_, p_user, sign(p_amount)::int);
  return 'imported';
end $$;
create table opening_stock_imports (external_key text primary key, item_id bigint, branch_id bigint, qty bigint, unit_cost_piasters bigint);
create function import_opening_stock(p_key text, p_item bigint, p_branch bigint, p_qty bigint, p_cost bigint, p_date date, p_user uuid)
returns text language plpgsql as $$
begin
  insert into opening_stock_imports values (p_key, p_item, p_branch, p_qty, p_cost) on conflict do nothing;
  if not found then return 'skipped (already imported)'; end if;
  perform stock_in(p_item, p_branch, p_qty, p_cost, 'opening', p_date, 'opening_stock', 0, p_user);
  return 'imported';
end $$;
```

## 8b. Moving from Excel in the middle of the year

A lump opening balance per customer is enough only when nobody ages debts, allocates receipts to invoices or runs installment plans. Otherwise import more than the lump, still as posted documents dated the day before go-live, idempotent by the sheet's key, with totals checked by the owner:

- **Open invoices one by one** (`opening_invoice`: number from the old sheet in `external_key`, original date in the note, **due date**, open amount only), so aging, allocation and statements work from day one. Their sum per customer replaces that customer's lump opening balance (never both).
- **Running installment plans with the remaining schedule:** a plan on the customer's `opening_invoice` for the unpaid total, with only the unpaid installments (a half-paid installment comes in as its open part, same due date). Paid installments stay in the old sheet; keep it archived.
- **Cheques in hand** as cheques `in_hand` linked to an opening receipt (above); **supplier open invoices** the same way as customers' when you pay them invoice by invoice.
- **At Group level, the opening trial balance** from the accountant as one balanced opening journal entry (the deferred check in `banks-and-general-ledger.md` §4 refuses it if it doesn't balance), dated the day before go-live.
- **Year-to-date totals** the old system already counted (sales and VAT so far this year, commission bases, supplier purchases) go in a read-only `ytd_carried` table by month and metric, shown next to the new numbers in annual reports. **Never as fake invoices**, which would double VAT and profit.
- **Freeze window:** count stock and print the sheets after closing on the last day, with no sales until the import is posted (or list the sales made in between and enter them as normal documents after go-live). **Parallel run** for 1–2 weeks: keep the old sheet too, and compare daily sales, cash and the top customers' balances; differences are found and fixed as documents before the old sheet is dropped.

```sql
create function import_open_invoice(p_key text, p_party bigint, p_branch bigint, p_amount bigint, p_due date, p_date date, p_user uuid)
returns text language plpgsql as $$
declare id_ bigint;
begin
  insert into documents (doc_type, branch_id, party_id, document_date, due_date, amount_piasters, external_key)
  values ('opening_invoice', p_branch, p_party, p_date, p_due, p_amount, p_key)
  on conflict (external_key) do nothing returning id into id_;
  if id_ is null then return 'skipped (already imported)'; end if;
  perform post_document(id_, p_user);
  return 'imported';
end $$;

-- a running plan: p_rows = only the unpaid installments [{"seq":4,"due_date":"2027-02-28","amount_piasters":250000}, ...]
create function import_running_plan(p_invoice bigint, p_rows jsonb, p_user uuid) returns bigint language plpgsql as $$
declare inv documents; total bigint; id_ bigint;
begin
  select * into inv from documents where id = p_invoice and doc_type = 'opening_invoice' and status = 'posted';
  if not found then raise exception 'not a posted opening invoice' using errcode = 'P0001'; end if;
  select sum((x->>'amount_piasters')::bigint) into total from jsonb_array_elements(p_rows) x;
  if total is distinct from inv.amount_piasters then
    raise exception 'unpaid installments % must equal the open invoice %', total, inv.amount_piasters using errcode = 'P0001';
  end if;
  insert into installment_plans (party_id, sale_document_id, total_piasters, created_by)
  values (inv.party_id, inv.id, total, p_user) returning id into id_;   -- one active plan per invoice: a re-run is refused
  insert into installments (plan_id, seq, due_date, amount_piasters)
  select id_, (x->>'seq')::int, (x->>'due_date')::date, (x->>'amount_piasters')::bigint from jsonb_array_elements(p_rows) x;
  return id_;
end $$;

create table ytd_carried (
  company_or_branch text not null, month date not null check (extract(day from month) = 1),
  metric text not null,                       -- 'sales_net', 'vat_out', 'purchases', 'commission_base:<rep>'
  amount_piasters bigint not null,
  source text not null,                       -- which old sheet or program
  primary key (company_or_branch, month, metric)
);
```

Tested: an open invoice imported twice → the second run skipped; its customer's balance equals the invoice; a running plan of 3 unpaid installments (one half-paid, entered as its open part) totalling the invoice → created, and a receipt applied to it pays the oldest first; a plan whose rows don't add up to the invoice → refused; importing the same plan again → refused by the one-active-plan index.

## 9. Reports that match the documents

- Every number on a report or dashboard is a query over posted documents and ledgers, **as of a Cairo date** (`entry_date <= :as_of`), and must equal a **hand-written SQL sum** for the same day (`admin-dashboard` owns the dashboard rule; this skill owns which documents count).
- Cancelled documents are excluded **because their reversal rows cancel them**, not by a `where status <> 'cancelled'` that forgets the reversal date.
- Standard set by level. **Single shop:** customer and supplier balances and statements, aging, cash box movements, expenses by category, stock value by item (qty × average cost), gross profit from snapshots. **Branches:** the same per branch, transfers in transit, cheques due, installments due and late, purchases vs receipts.
- Slow reports (many rows, many branches): `speed-engineer` (indexes on `(party_id, entry_date)`, `(item_id, branch_id, movement_date)`, summary tables refreshed nightly).

## 9b. Exception report per cashier or rep (when the owner suspects theft)

The controls above (shifts, approvals, the audit log) stop most theft; this report **finds patterns**. Weekly, owner only, per cashier or rep, compared with the others in the same branch. It shows facts, not accusations: a high number is a question to ask, and the person is never named in a group message.

- Shift variances over time (a steady small shortage matters more than one big one); cash refunds (count and value), refunds without the original invoice; discounts and price overrides they asked for (count and value); stock adjustments they entered, by reason.
- From the audit log (`admin-dashboard`; the POS must write these actions): lines deleted or voided before payment (`pos.line_void`), receipts cancelled after printing (`invoice.cancel_after_print`), drawer opened with no sale (`pos.drawer_open_no_sale`), edits outside their working hours.
- **The person who counts the drawer or the stock is never the person who sold in that shift**, and counts are sometimes unannounced.

```sql
-- per cashier, one Cairo date range: shifts, cash refunds, approvals asked for, stock adjustments
with s as (
  select cashier_id as who, count(*) as shifts, sum(variance_piasters) as variance_total,
         count(*) filter (where variance_piasters < 0) as short_shifts
    from shifts where status = 'closed' and business_date between $1 and $2 group by 1),
r as (
  select created_by as who, count(*) as cash_refunds, -sum(amount_piasters) as cash_refunded
    from cash_movements where kind = 'refund' and movement_date between $1 and $2 group by 1),
a as (
  select requested_by as who, count(*) filter (where action in ('discount','price_override')) as discounts_asked,
         sum(amount_piasters) filter (where action in ('discount','price_override')) as discounts_value
    from approval_requests where (decided_at at time zone 'Africa/Cairo')::date between $1 and $2 group by 1),
j as (
  select created_by as who, count(*) as adjustments, sum(qty * unit_cost_piasters) as adjustments_value
    from stock_movements where kind = 'adjustment' and movement_date between $1 and $2 group by 1)
select coalesce(s.who, r.who, a.who, j.who) as staff_id, s.shifts, s.short_shifts, s.variance_total,
       r.cash_refunds, r.cash_refunded, a.discounts_asked, a.discounts_value, j.adjustments, j.adjustments_value
  from s full join r on r.who = s.who full join a on a.who = coalesce(s.who, r.who)
         full join j on j.who = coalesce(s.who, r.who, a.who)
 order by s.short_shifts desc nulls last;
```

Tested with two cashiers over a week: cashier A with 5 closed shifts, 4 short by 20.00–50.00, 3 cash refunds of 600.00 in total, 2 discounts asked; cashier B with 5 shifts, none short → A's row first with `short_shifts` 4 and `variance_total` −140.00. Show names from the staff table on screen only, never in exports sent outside the owner.

## 10. Exports for the accountant

- The accountant usually wants clean documents, not a general ledger: one sheet per month with sales invoices, credit notes, receipts, supplier invoices, supplier payments, expenses and cheques, each with date (`YYYY-MM-DD`, Cairo), number, branch, party, amount, method, status. **Plus the input-VAT list** (`input_vat_list`, §2: supplier, tax number, their invoice reference, net, VAT, gross) when the business is VAT-registered.
- **Number cells must stay numbers** (credit notes and debit balances are negative and must still sum; no Arabic-Indic digits, thousands separators or currency text inside amount cells). That rule, the formula-injection prefix and who may export are owned by `admin-dashboard` (its exports section): follow it, don't restate it differently.
- Amounts: piasters ÷ 100 once, a dot as the decimal separator, the currency in the column header. A totals row that equals the report total.
- If the accountant uses specific software, ask for its import template and map to it; don't guess its format.

## 11. Prisma and Mongo notes

- **Prisma:** amounts are `BigInt` (Postgres `bigint`), not `Int`, and converted once at the API boundary (`documents-and-balances.md` §9). Put tables, triggers and functions in a raw SQL migration (`prisma migrate dev --create-only`, then add the SQL), call functions with `$queryRaw` or `$executeRaw`, catch `P0001` messages into 409/422. Plain-Prisma equivalents: `updateMany({ where: { itemId, branchId, qty: { gte: q } }, data: { qty: { decrement: q } } })` and check `count`; never `findUnique` then `update({ qty: s.qty - q })`. Average cost needs the old qty and avg under a row lock: `SELECT … FOR UPDATE` in `$transaction` with raw SQL, or the SQL function.
- **Mongo:** transactions on a replica set; stock and cash as documents updated with a conditional `findOneAndUpdate({ qty: { $gte: q } }, { $inc: { qty: -q } })`; movements as an insert-only collection; average cost with an update pipeline (`[{ $set: { avg: … } }]`) in the same transaction; the nightly check as an aggregation comparing caches to sums.
