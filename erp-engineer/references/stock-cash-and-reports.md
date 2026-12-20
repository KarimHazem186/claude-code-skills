# Purchases, stock per branch, cost and profit, cash boxes and shifts, expenses, approvals, opening balances, reports and exports

Read this before writing or reviewing purchase orders, goods receipts, supplier invoices, stock per branch, transfers, average cost, profit reports, a cash box (الخزنة), shift closing (تقفيل الوردية), expenses (مصروفات), approvals for discounts, price overrides, refunds or write-offs, opening balances when moving from Excel or paper, or a report or export the accountant will use. It builds on `documents-and-balances.md`. Selling stock at checkout (the atomic decrement, reservations, coupons, invoices, VAT, ETA e-receipts) belongs to `store-engineer`; roles, the audit log and export safety to `admin-dashboard`; slow reports and indexes to `speed-engineer`.

All SQL below was run on Postgres 16, including: average cost with an exact .5 (rounded up), a PO creating no stock, partial receipts and receiving more than ordered (refused), a sale snapshotting the average cost, overselling (refused), a transfer of 10 with 9 received (shortage without a reason refused), one open shift per box, an expense above the cashier's limit (refused), self-approval (refused), an approval voided by an edit, edits and deletes of posted purchase, transfer and expense documents (refused), a box going negative (refused), closing with a variance without a reason (refused), editing a closed shift (refused), and opening balances imported twice (second run skipped). Prisma and Mongo notes were **not** run.

---

## 1. Stock per branch, movements and moving average cost

**Rules**
- Stock lives in `stock(item_id, branch_id)` with `qty >= 0`, and every change has a row in an append-only `stock_movements` (kind, qty ±, unit cost, date, reference, user). `stock.qty` is a cache: the nightly check compares it to `sum(movements)`.
- **Increases** (goods receipt, transfer in, sale return, opening) go through one function that updates qty and **moving average cost** in the same statement. **Decreases** go through a conditional update (`qty >= q`) that returns the average cost so the caller **snapshots `unit_cost` on the sale line**.
- Moving average in integer piasters, **round half up**: `avg = (2·(q·avg + rq·rc) + (q + rq)) div (2·(q + rq))`; when nothing is on hand (`q <= 0`), the new average is the receipt's cost. Tested: 1 @ 1.00 + 1 @ 1.01 → 1.01 (100.5 piasters rounds up); 80 @ 10,000 + 20 @ 11,000 → 10,200.
- **The branch comes from the staff member's server-side session**, never from the request body. A cashier in Alexandria can't sell Cairo's stock.
- Selling at checkout uses `store-engineer`'s atomic path, which calls `stock_out(item, branch, qty, 'sale', …)` below for the order's branch in the order's transaction and saves the returned cost on its order line; for a batch-tracked item, `stock_out_fefo` instead (save each pick in `order_line_batches`), and a return goes through `stock_in_batch` with the pick's batch and cost (`inventory-and-staff-extras.md` §1). Its reservations are holds, not movements; only the sale (and a return, through `stock_in`) writes `stock_movements`.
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
  kind               text not null check (kind in ('opening','goods_receipt','sale','sale_return','transfer_out','transfer_in','supplier_return','adjustment')),
  qty                bigint not null check (qty <> 0),          -- + in, - out
  unit_cost_piasters bigint not null,
  movement_date      date not null,
  ref_type           text not null,
  ref_id             bigint not null,
  created_by         uuid,
  created_at         timestamptz not null default now()
);
create index on stock_movements (item_id, branch_id, movement_date);
create trigger stock_movements_guard before insert or update or delete on stock_movements
  for each row execute function append_only_dated('movement_date');

-- every stock increase goes through here: qty and average cost in one statement (row locked by ON CONFLICT)
create function stock_in(p_item bigint, p_branch bigint, p_qty bigint, p_cost bigint, p_kind text, p_date date, p_ref_type text, p_ref bigint, p_user uuid)
returns void language plpgsql as $$
begin
  if p_qty <= 0 then raise exception 'qty must be positive' using errcode = 'P0001'; end if;
  insert into stock as s (item_id, branch_id, qty, avg_cost_piasters) values (p_item, p_branch, p_qty, p_cost)
  on conflict (item_id, branch_id) do update
     set avg_cost_piasters = avg_cost(s.qty, s.avg_cost_piasters, excluded.qty, excluded.avg_cost_piasters),
         qty = s.qty + excluded.qty;
  insert into stock_movements (item_id, branch_id, kind, qty, unit_cost_piasters, movement_date, ref_type, ref_id, created_by)
  values (p_item, p_branch, p_kind, p_qty, p_cost, p_date, p_ref_type, p_ref, p_user);
end $$;

-- every stock decrease: conditional, returns the average cost to snapshot on the line
create function stock_out(p_item bigint, p_branch bigint, p_qty bigint, p_kind text, p_date date, p_ref_type text, p_ref bigint, p_user uuid)
returns bigint language plpgsql as $$
declare cost bigint;
begin
  if p_qty <= 0 then raise exception 'qty must be positive' using errcode = 'P0001'; end if;   -- a negative qty would add stock at no cost
  update stock set qty = qty - p_qty where item_id = p_item and branch_id = p_branch and qty >= p_qty
  returning avg_cost_piasters into cost;
  if not found then raise exception 'not enough stock of item % in branch %', p_item, p_branch using errcode = 'P0001'; end if;
  insert into stock_movements (item_id, branch_id, kind, qty, unit_cost_piasters, movement_date, ref_type, ref_id, created_by)
  values (p_item, p_branch, p_kind, -p_qty, cost, p_date, p_ref_type, p_ref, p_user);
  return cost;
end $$;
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
- The **supplier invoice** is a document on the supplier's ledger (`documents-and-balances.md`). Before posting it, compare each line with what was **received** and the **PO price**; differences (invoiced more than received, price above the PO) go to an approval, not silently into the balance. Example check: `select * from po_lines where invoiced_qty > received_qty`.
- Landed costs (transport, customs) are added to the receipt's unit cost when known at receipt, or posted later as a cost adjustment that updates the average for the units still on hand (explain the choice to the accountant). For serialized units, and a bill shared across several cars or arriving after one was sold, see `serialized-units.md` §3.
- Supplier returns are their own document: a stock decrease at the current average and a debit to the supplier.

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
- Card, wallet and InstaPay payments are **not** cash: they never enter the box; the Z report shows them separately.
- **Close:** the cashier types the counted cash; the system computes **expected = opening float + movements of the shift**, stores expected, counted and the **variance with a reason**, posts the over/short movement, and **locks the shift**. No edits after close; corrections go in the next shift (with a manager's approval if large).
- One open shift per box (partial unique index). The Z report is a query over the shift's movements, so it can be reproduced any time.
- Card/wallet settlements are reconciled against the provider by `payments-engineer`.

```sql
create table cash_boxes (
  id bigint generated always as identity primary key,
  branch_id bigint not null references branches,
  name text not null,
  kind text not null default 'cash' check (kind in ('cash','bank')),          -- bank accounts are money accounts too (banks-and-general-ledger.md)
  balance_piasters bigint not null default 0 check (balance_piasters >= 0)   -- cache of cash_movements; can't go negative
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
                                     'transfer_out','transfer_in','cheque_cleared','bank_fee','bank_interest')),
  amount_piasters bigint not null check (amount_piasters <> 0),   -- + in, - out
  movement_date date not null,
  ref_type text, ref_id bigint,
  created_by uuid,
  created_at timestamptz not null default now()
);
create trigger cash_movements_guard before insert or update or delete on cash_movements
  for each row execute function append_only_dated('movement_date');

-- the only way money enters or leaves a box: atomic, never below zero, never into a closed shift,
-- and while the box has an open shift, always into that shift
create function cash_move(p_box bigint, p_shift bigint, p_kind text, p_amount bigint, p_date date, p_ref_type text, p_ref bigint, p_user uuid)
returns void language plpgsql as $$
declare open_ bigint;
begin
  select id into open_ from shifts where box_id = p_box and status = 'open' for share;   -- a close waits for us
  if p_shift is distinct from open_ then
    raise exception 'box % has open shift %, got %', p_box, coalesce(open_::text, 'none'), coalesce(p_shift::text, 'none') using errcode = 'P0001';
  end if;
  update cash_boxes set balance_piasters = balance_piasters + p_amount where id = p_box and balance_piasters + p_amount >= 0;
  if not found then raise exception 'not enough cash in the box' using errcode = 'P0001'; end if;
  insert into cash_movements (box_id, shift_id, kind, amount_piasters, movement_date, ref_type, ref_id, created_by)
  values (p_box, p_shift, p_kind, p_amount, p_date, p_ref_type, p_ref, p_user);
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
  action text not null,                          -- 'expense', 'discount', 'price_override', 'refund', 'write_off', 'cheque_cancel'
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

## 9. Reports that match the documents

- Every number on a report or dashboard is a query over posted documents and ledgers, **as of a Cairo date** (`entry_date <= :as_of`), and must equal a **hand-written SQL sum** for the same day (`admin-dashboard` owns the dashboard rule; this skill owns which documents count).
- Cancelled documents are excluded **because their reversal rows cancel them**, not by a `where status <> 'cancelled'` that forgets the reversal date.
- Standard set by level. **Single shop:** customer and supplier balances and statements, aging, cash box movements, expenses by category, stock value by item (qty × average cost), gross profit from snapshots. **Branches:** the same per branch, transfers in transit, cheques due, installments due and late, purchases vs receipts.
- Slow reports (many rows, many branches): `speed-engineer` (indexes on `(party_id, entry_date)`, `(item_id, branch_id, movement_date)`, summary tables refreshed nightly).

## 10. Exports for the accountant

- The accountant usually wants clean documents, not a general ledger: one sheet per month with sales invoices, credit notes, receipts, supplier invoices, supplier payments, expenses and cheques, each with date (`YYYY-MM-DD`, Cairo), number, branch, party, amount, method, status.
- **Number cells must stay numbers** (credit notes and debit balances are negative and must still sum; no Arabic-Indic digits, thousands separators or currency text inside amount cells). That rule, the formula-injection prefix and who may export are owned by `admin-dashboard` (its exports section): follow it, don't restate it differently.
- Amounts: piasters ÷ 100 once, a dot as the decimal separator, the currency in the column header. A totals row that equals the report total.
- If the accountant uses specific software, ask for its import template and map to it; don't guess its format.

## 11. Prisma and Mongo notes

- **Prisma:** amounts are `BigInt` (Postgres `bigint`), not `Int`, and converted once at the API boundary (`documents-and-balances.md` §9). Put tables, triggers and functions in a raw SQL migration (`prisma migrate dev --create-only`, then add the SQL), call functions with `$queryRaw` or `$executeRaw`, catch `P0001` messages into 409/422. Plain-Prisma equivalents: `updateMany({ where: { itemId, branchId, qty: { gte: q } }, data: { qty: { decrement: q } } })` and check `count`; never `findUnique` then `update({ qty: s.qty - q })`. Average cost needs the old qty and avg under a row lock: `SELECT … FOR UPDATE` in `$transaction` with raw SQL, or the SQL function.
- **Mongo:** transactions on a replica set; stock and cash as documents updated with a conditional `findOneAndUpdate({ qty: { $gte: q } }, { $inc: { qty: -q } })`; movements as an insert-only collection; average cost with an update pipeline (`[{ $set: { avg: … } }]`) in the same transaction; the nightly check as an aggregation comparing caches to sums.
