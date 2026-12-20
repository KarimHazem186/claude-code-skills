# Serialized units: chassis numbers, reservations and deposits, costs per car, release only when paid

Read this when the business sells one-of-a-kind units tracked one by one (a car by chassis/VIN, a motorcycle, a phone or a machine by serial number or IMEI): checking the chassis number, buying back a car you sold, reserving one specific car, a customer deposit (عربون), transport or repair bills shared by several cars or arriving after the car was sold, the exit permit (إذن خروج) that hands the car over, and warranty and repair tickets for a unit the customer brings back (§6). It builds on `documents-and-balances.md` (documents, `post_document`, `allocate`, the lock date) and `stock-cash-and-reports.md` (`append_only_dated`, `cash_move`, `approval_requests`). Selling at a store checkout stays with `store-engineer`, but **any path that sells a unit must use the same conditional update as `sell_unit` below**.

The SQL below was run on Postgres 16 on top of those two references, including: a car reserved by two reps at the same moment (the second update waited, then changed 0 rows), selling a car reserved for someone else (refused) and after the reservation expired (allowed), the deposit applied to the invoice, a refund and a forfeit (forfeit without an approval refused), a shared bill posted across a car in stock and a car already sold, shares that don't add up (refused), editing a posted cost document or its lines (refused), buying back a sold car with the same chassis number, a duplicate chassis number with spaces and lower case (refused), delivery with a credit note allocated instead of money (refused), a second car on the same invoice (refused), and delivery with a cheque in hand (refused), after it cleared (allowed), with an approved override (allowed) and with a self-approved override (refused). The JavaScript was run with Node 24.

---

## 1. The unit and its chassis number

**What goes wrong:** `vin String @unique` blocks a car the dealer sold two years ago from ever being bought back, so staff add a space or a dot to get past it; and without normalizing, `tst00000a…` and `TST00000A …` both get in as two cars.

**Rules**
- **Normalize on the server** before saving and before every lookup: trim, uppercase, Arabic digits to Latin, no spaces, dashes or dots. The browser can do the same for display only.
- A 17-character VIN never contains I, O or Q, which are often a misread 1 or 0. **Warn** when the length isn't 17 or one of these letters appears, but allow saving with a reason, because older or locally assembled cars can have chassis numbers printed differently.
- **Unique only among units on the lot** (a partial unique index), not forever. Buying a car back is a **new unit row** with the same chassis number, its own cost and its own history; searching by chassis number shows both ownerships.
- Warn on a duplicate engine number too. Searching by the last digits of the chassis number belongs to `search-engineer`.

```js
// lib/erp/vin.js
export function normalizeVin(raw) {
  const vin = String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))   // Arabic-Indic digits
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))   // Persian digits
    .toUpperCase()
    .replace(/[\s.\-]/g, '');
  const warnings = [];
  if (vin.length !== 17) warnings.push('length_not_17');          // allow with a reason
  else if (/[IOQ]/.test(vin)) warnings.push('has_I_O_or_Q');      // probably a misread 1 or 0
  return { vin, warnings };
}
```

Tested: `' tst00000a-12 345 678 '` → `TST00000A12345678` (no warning); `'TST00000AI2345678'` → warning `has_I_O_or_Q`; `'٤٥٦ ab'` → `456AB` with `length_not_17`.

```sql
create table units (
  id                 bigint generated always as identity primary key,
  item_id            bigint not null references items,          -- make / model / trim
  branch_id          bigint not null references branches,
  vin                text not null check (vin <> '' and vin = upper(vin) and vin !~ '[[:space:].-]'),  -- normalized by the server
  vin_note           text,                                      -- reason when the VIN warnings were overridden
  engine_no          text,
  supplier_id        bigint references parties,
  status             text not null default 'in_stock' check (status in ('in_stock','sold','delivered','returned_to_supplier')),
  reserved_for       bigint references parties,                 -- the current hold (§2); "expired" is derived, never stored
  reserved_until     date,
  cost_piasters      bigint not null default 0,                 -- cache of unit_costs before the sale (§3)
  sale_invoice_id    bigint references documents,
  sold_cost_piasters bigint,                                    -- snapshot at sale, never changed afterwards
  delivered_at       timestamptz, delivered_by uuid, release_approval_id bigint,
  check ((reserved_for is null) = (reserved_until is null))
);
-- one unit per chassis number on the lot; a car sold and delivered can be bought back as a new row
create unique index one_unit_on_lot_per_vin on units (vin) where status in ('in_stock','sold');
-- one car per invoice: the gate (§4) and the profit per car (§3) read the whole invoice as this car's sale
create unique index one_unit_per_sale_invoice on units (sale_invoice_id) where sale_invoice_id is not null;

create function guard_units() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'units are never deleted' using errcode = 'P0001'; end if;
  if old.sold_cost_piasters is not null and new.sold_cost_piasters is distinct from old.sold_cost_piasters then
    raise exception 'the cost snapshot of a sold unit never changes; post a cost adjustment' using errcode = 'P0001';
  end if;
  if old.status <> new.status and (old.status, new.status) not in (('in_stock','sold'), ('sold','delivered'), ('in_stock','returned_to_supplier')) then
    raise exception 'unit % cannot go from % to %', old.id, old.status, new.status using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger units_guard before update or delete on units for each row execute function guard_units();
```

A sale return (the car comes back) is a new unit row from a return document at the original cost, the same as a buy-back; the old row stays `delivered`.

## 2. Reserving one car, and the customer deposit (عربون)

**What goes wrong:** the deposit is a number on the reservation row and shows up in "sales today"; two reps reserve the same car, or one reserves while another sells it, because the check happens in the browser; the reservation never expires because `status = 'reserved'` is stored; and a cancelled reservation is handled by deleting the deposit receipt, so the cash box and the customer's statement stop matching.

**Rules**
- **A deposit is money owed to the customer** until the sale, not revenue. It is an ordinary posted **receipt** (cash, transfer or cheque, through the cash box or bank account), which leaves the customer's account in credit; the reservation links to it. Sales reports count invoices, never receipts, so a deposit never appears as a sale.
- **On sale** the deposit is applied to the invoice with `allocate`.
- **One car per invoice.** A fleet sale of three cars is three invoices, one per car (a unique index on `units.sale_invoice_id`), so each car's open amount, delivery gate and profit come from its own invoice.
- **On cancel** a **refund** document pays it back (cash or bank out), or, with an approval, a **`deposit_forfeit`** document keeps it (the accountant books it as other income). Part refunded and part kept = one of each. The receipt is never deleted or edited.
- **Reserving and selling are conditional updates on the unit**, so the second of two at the same moment changes 0 rows and is refused. A reservation holds the car until `reserved_until`; **expired is derived** (`reserved_until < cairo_today()`), never set by a cron, and an expired hold counts as available.
- A deposit paid by **cheque** doesn't make the reservation firm until the cheque clears, if that is the owner's policy (ask).

```sql
create table reservations (
  id                  bigint generated always as identity primary key,
  unit_id             bigint not null references units,
  customer_id         bigint not null references parties,
  reserved_until      date not null,
  status              text not null default 'active' check (status in ('active','converted','cancelled')),  -- "expired" = active and past reserved_until
  deposit_document_id bigint unique references documents,   -- the posted receipt
  closing_document_id bigint references documents,          -- refund or deposit_forfeit
  created_by          uuid not null,
  created_at          timestamptz not null default now()
);
create unique index one_active_reservation on reservations (unit_id, customer_id) where status = 'active';

-- p_deposit: an already posted receipt from the same customer (the normal receipt flow, with its cash_move)
create function reserve_unit(p_unit bigint, p_customer bigint, p_until date, p_deposit bigint, p_user uuid)
returns bigint language plpgsql as $$
declare r_id bigint; old_dep bigint;
begin
  if p_until < cairo_today() then raise exception 'reservation must end today or later' using errcode = 'P0001'; end if;
  if p_deposit is not null and not exists (select 1 from documents where id = p_deposit and doc_type = 'receipt'
                                             and status = 'posted' and party_id = p_customer) then
    raise exception 'the deposit must be a posted receipt from this customer' using errcode = 'P0001';
  end if;
  update units set reserved_for = p_customer, reserved_until = p_until
   where id = p_unit and status = 'in_stock'
     and (reserved_for is null or reserved_until < cairo_today() or reserved_for = p_customer);
  if not found then raise exception 'car % is not available (sold, or reserved for another customer)', p_unit using errcode = 'P0001'; end if;
  -- the same customer again: extend the existing reservation instead of opening a second one
  select id, deposit_document_id into r_id, old_dep from reservations where unit_id = p_unit and customer_id = p_customer and status = 'active' for update;
  if r_id is not null then
    if old_dep is not null and p_deposit is not null then raise exception 'this reservation already has a deposit' using errcode = 'P0001'; end if;
    update reservations set reserved_until = p_until, deposit_document_id = coalesce(old_dep, p_deposit) where id = r_id;
  else
    insert into reservations (unit_id, customer_id, reserved_until, deposit_document_id, created_by)
    values (p_unit, p_customer, p_until, p_deposit, p_user) returning id into r_id;
  end if;
  return r_id;
end $$;

-- the only way a unit is sold: free, expired, or reserved for this customer; snapshots the cost; applies the deposit
create function sell_unit(p_unit bigint, p_customer bigint, p_invoice bigint, p_user uuid) returns bigint language plpgsql as $$
declare cost bigint; dep bigint; dep_free bigint; inv_open bigint;
begin
  if not exists (select 1 from documents where id = p_invoice and doc_type = 'invoice' and status = 'posted' and party_id = p_customer) then
    raise exception 'needs this customer''s posted invoice' using errcode = 'P0001';
  end if;
  if exists (select 1 from units where sale_invoice_id = p_invoice) then   -- the unique index is the race guard
    raise exception 'invoice % already sold a car: one invoice per car', p_invoice using errcode = 'P0001';
  end if;
  update units set status = 'sold', sale_invoice_id = p_invoice, sold_cost_piasters = cost_piasters,
                   reserved_for = null, reserved_until = null
   where id = p_unit and status = 'in_stock'
     and (reserved_for is null or reserved_until < cairo_today() or reserved_for = p_customer)
  returning sold_cost_piasters into cost;
  if not found then raise exception 'car % cannot be sold to this customer (sold, or reserved for someone else)', p_unit using errcode = 'P0001'; end if;
  update reservations set status = 'converted'
   where unit_id = p_unit and customer_id = p_customer and status = 'active'
  returning deposit_document_id into dep;
  if dep is not null then
    dep_free := (select amount_piasters from documents where id = dep) - coalesce((select sum(amount_piasters) from allocations where receipt_id = dep), 0);
    inv_open := (select amount_piasters from documents where id = p_invoice) - coalesce((select sum(amount_piasters) from allocations where invoice_id = p_invoice), 0);
    if least(dep_free, inv_open) > 0 then perform allocate(dep, p_invoice, least(dep_free, inv_open), p_user); end if;
  end if;
  return cost;
end $$;

-- cancel: 'refund' pays the deposit back from a box or bank account; 'forfeit' keeps it and needs an approval
create function cancel_reservation(p_res bigint, p_action text, p_box bigint, p_user uuid) returns bigint language plpgsql as $$
declare r reservations; amt bigint; doc bigint; br bigint;
begin
  select * into r from reservations where id = p_res and status = 'active' for update;
  if not found then raise exception 'reservation % is not active', p_res using errcode = 'P0001'; end if;
  if r.deposit_document_id is not null then
    select amount_piasters, branch_id into amt, br from documents where id = r.deposit_document_id;
    if p_action = 'forfeit' and not exists (select 1 from approval_requests where action = 'deposit_forfeit' and target_type = 'reservation'
                                              and target_id = p_res and amount_piasters = amt and status = 'approved') then
      raise exception 'keeping a deposit needs an approval for this amount' using errcode = 'P0001';
    end if;
    if p_action not in ('refund','forfeit') then raise exception 'refund or forfeit?' using errcode = 'P0001'; end if;
    insert into documents (doc_type, branch_id, party_id, document_date, amount_piasters)
    values (case p_action when 'refund' then 'refund' else 'deposit_forfeit' end, br, r.customer_id, cairo_today(), amt)
    returning id into doc;
    perform post_document(doc, p_user);
    if p_action = 'refund' then
      perform cash_move(p_box, (select id from shifts where box_id = p_box and status = 'open'), 'refund', -amt, cairo_today(), 'document', doc, p_user);
    end if;
  end if;
  update reservations set status = 'cancelled', closing_document_id = doc where id = p_res;
  update units set reserved_for = null, reserved_until = null where id = r.unit_id and reserved_for = r.customer_id;
  return doc;
end $$;

-- expired reservations whose deposit still has to be refunded or kept (a daily list for the sales manager)
create view reservations_expired as
select * from reservations where status = 'active' and reserved_until < cairo_today();
```

Tested: rep A reserves car 1 for customer 1 inside an open transaction while rep B reserves it for customer 2 → B waits, then gets "not available"; selling car 1 to customer 2 → refused; after the hold expires → reserve or sell to customer 2 works; a 50,000.00 EGP deposit receipt leaves the customer at −50,000.00 and selling a 1,500,000.00 EGP car allocates it (open 1,450,000.00); refund → customer back to 0, the cash box down 50,000.00, the receipt still posted; forfeit without an approval → refused, with one → customer 0 and a `FRF-…` document. Add `'deposit_forfeit'` to the approval actions next to the others.

## 3. Costs per car: shared bills and costs that arrive after the sale

**What goes wrong:** one transport bill for three cars is split with `toFixed` and the parts sum to a piaster more or less than the bill; a late repair or transport invoice is added to a car that was already sold, which rewrites that car's profit in a month the accountant closed (or the lock date refuses it and the cost is silently dropped).

**Rules**
- A car's cost is an append-only list of cost rows: purchase price, transport, customs, repairs, preparation, each from a posted cost document (the supplier's side is a `supplier_invoice` on the supplier's ledger as usual; above the expense limit it needs an approval).
- **A shared bill lists its share per car**, split equally, by value or by hand, **in integer piasters with the remainder on the last car**, and the shares must add up exactly to the bill (checked when posting).
- **Car still in stock:** its share adds to the car's cost.
- **Car already sold:** its share is posted as a **cost-of-sales adjustment dated in the open period** and linked to that car. The sale's cost snapshot and the closed month stay as they are. The car's profit report = sale price − cost at sale − later adjustments, and the month's cost of sales includes adjustments dated in it.

```js
// lib/erp/split-cost.js: equal or by value, BigInt piasters, remainder on the last unit (never negative)
export function splitCost(totalPiasters, units, method /* 'equal' | 'by_value' */) {
  const total = BigInt(totalPiasters);
  if (total <= 0n || units.length === 0) throw new RangeError('nothing to split');
  const w = units.map((u) => (method === 'equal' ? 1n : BigInt(u.valuePiasters)));
  if (w.some((x) => x <= 0n)) throw new RangeError('every unit needs a positive value');
  const W = w.reduce((a, b) => a + b, 0n);
  const shares = w.map((x) => (total * x) / W);                       // BigInt division rounds down
  shares[shares.length - 1] = total - shares.slice(0, -1).reduce((a, b) => a + b, 0n);
  return units.map((u, i) => ({ unitId: u.id, amountPiasters: shares[i] }));
}
// a manual split is accepted only if it adds up exactly
export const manualSplitOk = (totalPiasters, amounts) =>
  amounts.every((a) => BigInt(a) > 0n) && amounts.reduce((s, a) => s + BigInt(a), 0n) === BigInt(totalPiasters);
```

Tested: 1,000.00 EGP equally over 3 cars → `33333, 33333, 33334`; 10,000.01 EGP by value over cars worth 300,000, 450,000 and 250,000 EGP → `300000, 450000, 250001` piasters; 1 piaster over 3 cars → `0, 0, 1` (save only the shares above 0: one line here); 1,000 random splits sum exactly with no negative share; a manual split 1 piaster short → `false`.

```sql
create table cost_documents (
  id                  bigint generated always as identity primary key,
  supplier_invoice_id bigint references documents,            -- the bill on the supplier's ledger
  kind                text not null check (kind in ('purchase','transport','customs','repair','preparation','other')),
  method              text not null check (method in ('single','equal','by_value','manual')),
  document_date       date not null,
  amount_piasters     bigint not null check (amount_piasters > 0),
  status              text not null default 'draft' check (status in ('draft','posted','cancelled')),
  created_by          uuid not null
);
create table cost_document_lines (
  cost_document_id bigint not null references cost_documents,
  unit_id          bigint not null references units,
  amount_piasters  bigint not null check (amount_piasters > 0),   -- shares from splitCost, saved with the draft; skip zero shares (filter amount > 0)
  primary key (cost_document_id, unit_id)
);
create table unit_costs (                       -- append-only, dated, lock-date guarded
  id               bigint generated always as identity primary key,
  unit_id          bigint not null references units,
  cost_document_id bigint not null references cost_documents,
  amount_piasters  bigint not null check (amount_piasters <> 0),
  entry_date       date not null,
  after_sale       boolean not null,            -- true = cost-of-sales adjustment for a unit already sold
  created_at       timestamptz not null default now()
);
create trigger cost_documents_guard before update or delete on cost_documents for each row execute function guard_doc_header();
create trigger cost_document_lines_guard before insert or update or delete on cost_document_lines
  for each row execute function guard_doc_lines('cost_documents', 'cost_document_id', '');
create trigger unit_costs_guard before insert or update or delete on unit_costs
  for each row execute function append_only_dated('entry_date');

create function post_cost_document(p_id bigint, p_user uuid) returns void language plpgsql as $$
declare d cost_documents; l record;
begin
  update cost_documents set status = 'posted' where id = p_id and status = 'draft' returning * into d;
  if not found then raise exception 'cost document % is not a draft', p_id using errcode = 'P0001'; end if;
  if (select coalesce(sum(amount_piasters), 0) from cost_document_lines where cost_document_id = p_id) <> d.amount_piasters then
    raise exception 'shares must add up exactly to the bill' using errcode = 'P0001';
  end if;
  for l in select cl.unit_id, cl.amount_piasters, u.status
             from cost_document_lines cl join units u on u.id = cl.unit_id
            where cl.cost_document_id = p_id order by cl.unit_id for update of u loop
    if l.status = 'in_stock' then
      insert into unit_costs (unit_id, cost_document_id, amount_piasters, entry_date, after_sale) values (l.unit_id, p_id, l.amount_piasters, d.document_date, false);
      update units set cost_piasters = cost_piasters + l.amount_piasters where id = l.unit_id;
    else   -- sold or delivered: the snapshot stays; the adjustment is dated in the open period (the lock date refuses older dates)
      insert into unit_costs (unit_id, cost_document_id, amount_piasters, entry_date, after_sale) values (l.unit_id, p_id, l.amount_piasters, d.document_date, true);
    end if;
  end loop;
end $$;

-- profit per car: sale price - cost at sale - later adjustments
select u.id, d.amount_piasters - u.sold_cost_piasters
         - coalesce((select sum(c.amount_piasters) from unit_costs c where c.unit_id = u.id and c.after_sale), 0) as profit_piasters
  from units u join documents d on d.id = u.sale_invoice_id
 where u.status in ('sold','delivered');
```

Here the invoice amount is the gross total; use the price before VAT from `store-engineer`'s invoice if VAT applies. Who may see cost and profit is in §5.

## 4. Releasing the car only when it is paid (exit permit)

**What goes wrong:** the car leaves while the down-payment cheque is still in the drawer or the bank hasn't paid. The exit screen checks a `paid` flag or a total computed in the browser, so calling the API skips it, and uncleared cheques count as collected.

**Rules**
- The **server** computes what is still open on the sale, counting **cash, received transfers and cleared cheques only**. A cheque in hand, deposited, bounced or endorsed doesn't count.
- Delivery (exit permit) is posted only if that is zero, **or** with an approval for exactly that open amount (approver ≠ requester, from `approval_requests`), stored on the unit and in the audit log. An override marks nothing as paid: the cheque stays under collection and an unpaid amount stays in aging until the money arrives.
- **A receipt counts only once it is allocated to the sale's invoice**: allocate automatically when a receipt is posted for a sale. Only allocations from a **receipt** count; a credit note allocated to the invoice lowers what the customer owes but brings no money in, so it never opens the gate.
- **With bank financing, the gate waits for the bank's money too.** If the financed part is moved to the bank's account (`cheques-installments-financing.md` §3), add the bank's document to the documents `unit_open_uncleared` reads, so the car stays blocked until the bank's transfer arrives; never let a credit note on the customer's invoice open the gate by itself. Whether the bank's approval letter is enough to release before the bank pays is the owner's written policy; apply it as the same override, so every early release has a name on it.

```sql
-- open amount of the sale counting only money actually received (receipts with no cheque, or a cleared one; never a credit note)
create function unit_open_uncleared(p_unit bigint) returns bigint language sql stable as $$
  select coalesce(sum(d.amount_piasters - coalesce((
           select sum(a.amount_piasters) from allocations a
             join documents r on r.id = a.receipt_id and r.doc_type = 'receipt'
            where a.invoice_id = d.id
              and not exists (select 1 from cheques c where c.receipt_id = a.receipt_id and c.status <> 'cleared')), 0)), 0)
    from units u join documents d on d.id = u.sale_invoice_id
   where u.id = p_unit
$$;

create function deliver_unit(p_unit bigint, p_user uuid) returns void language plpgsql as $$
declare u units; open_ bigint; appr bigint;
begin
  select * into u from units where id = p_unit for update;
  if not found or u.status <> 'sold' then raise exception 'car % is not sold or already delivered', p_unit using errcode = 'P0001'; end if;
  open_ := unit_open_uncleared(p_unit);
  if open_ > 0 then
    select id into appr from approval_requests
     where action = 'release_unpaid' and target_type = 'unit' and target_id = p_unit
       and amount_piasters = open_ and status = 'approved'
     order by id desc limit 1;
    if appr is null then
      raise exception 'car % is not fully collected (% piasters open): needs an approved release', p_unit, open_ using errcode = 'P0001';
    end if;
  end if;
  update units set status = 'delivered', delivered_at = now(), delivered_by = p_user, release_approval_id = appr where id = p_unit;
end $$;
```

Tested: a 1,000,000.00 EGP sale paid by a cash receipt of 400,000.00 and a cheque of 600,000.00 in hand → refused (600,000.00 open); a self-approved override → refused by the `approved_by <> requested_by` check; an override by another manager for exactly 600,000.00 → delivered, with the approval id on the unit and 600,000.00 still uncollected; a second sale paid by one cheque → refused while deposited, delivered with no approval once cleared; a credit note for the full amount allocated to the invoice → still refused; a second car sold on the same invoice → refused (one invoice per car); a delivered car can't go back to in stock. The same gate fits a distributor releasing goods on credit to a customer over their limit.

## 5. Who sees cost and profit

Purchase cost, cost of sales, margin and profit are hidden from roles that shouldn't see them (sales reps) **on the server, in every output**: API responses, search results, audit before/after values, journal views, prints and exports. Removing a column from the screen is not enough. The rule and its tests belong to `admin-dashboard`.

## 6. Warranty and repair tickets (a phone shop, a car service, appliances)

**What goes wrong:** the customer brings a phone back "under warranty" and nobody can say when it was sold or until when it is covered; the repair is a note on WhatsApp, the parts used leave stock with no record, and a paid repair is never invoiced. The same `units` row holds a phone's IMEI or an appliance's serial in its serial column.

**Rules**
- **The warranty end is fixed at the sale**, per unit: `sale date + the item's warranty months` (the clamped add-month from `cheques-installments-financing.md` §2), in an insert-only row. The terms (months, what is covered) are the owner's and the manufacturer's; never assume them.
- **A repair ticket** is linked to the unit and the customer, with the problem as received and the unit's condition and accessories (photo optional). States: `received → diagnosing → waiting_parts → ready → delivered`, or `cancelled`; each change is a conditional update with an append-only event row, and the customer can be told at each step (`notifications-engineer`).
- **"Under warranty" is decided at intake from the warranty row and the Cairo date**, never typed by staff; overriding it (physical damage, an expired warranty honoured as goodwill) needs a reason and the manager's permission.
- **Parts used leave stock** as `repair_part` movements referencing the ticket. **A paid repair is an invoice** (`store-engineer` issues it; on credit it is mirrored here) before `delivered`; a warranty repair is not invoiced to the customer, and its parts are a cost (or a claim to the supplier, its own document).
- A ticket can't be delivered while unpaid (the same idea as the release gate in §4).

```sql
alter table items add column warranty_months int check (warranty_months >= 0);   -- set by the owner per model
create table unit_warranties (
  unit_id      bigint primary key references units,
  customer_id  bigint not null references parties,
  sold_on      date not null,
  warranty_end date not null check (warranty_end >= sold_on)   -- addMonthsClamped(sold_on, months) on the server
);
create trigger unit_warranties_guard before update or delete on unit_warranties for each row execute function append_only();

create table repair_tickets (
  id              bigint generated always as identity primary key,
  unit_id         bigint not null references units,
  customer_id     bigint not null references parties,
  branch_id       bigint not null references branches,
  received_on     date not null default cairo_today(),
  problem         text not null,
  status          text not null default 'received'
                  check (status in ('received','diagnosing','waiting_parts','ready','delivered','cancelled')),
  under_warranty  boolean not null,
  warranty_override_reason text,
  invoice_id      bigint references documents       -- the paid repair's invoice (mirrored when on credit)
);
create table repair_events (
  ticket_id bigint not null references repair_tickets,
  from_status text not null, to_status text not null,
  at timestamptz not null default now(), by_user uuid not null, note text
);
create trigger repair_events_guard before update or delete on repair_events for each row execute function append_only();

create function open_repair(p_unit bigint, p_customer bigint, p_branch bigint, p_problem text) returns bigint language sql as $$
  insert into repair_tickets (unit_id, customer_id, branch_id, problem, under_warranty)
  select p_unit, p_customer, p_branch, p_problem,
         coalesce((select w.warranty_end >= cairo_today() and w.customer_id = p_customer from unit_warranties w where w.unit_id = p_unit), false)
  returning id
$$;

create function move_repair(p_ticket bigint, p_to text, p_user uuid, p_note text default null) returns void language plpgsql as $$
declare t repair_tickets;
begin
  select * into t from repair_tickets where id = p_ticket for update;
  if not found then raise exception 'ticket % not found', p_ticket using errcode = 'P0001'; end if;
  if (t.status, p_to) not in (('received','diagnosing'), ('diagnosing','waiting_parts'), ('waiting_parts','diagnosing'),
                              ('diagnosing','ready'), ('ready','delivered'), ('received','cancelled'), ('diagnosing','cancelled'),
                              ('waiting_parts','cancelled')) then
    raise exception 'ticket % cannot go from % to %', p_ticket, t.status, p_to using errcode = 'P0001';
  end if;
  if p_to = 'delivered' and not t.under_warranty and not exists (
       select 1 from documents d where d.id = t.invoice_id and d.status = 'posted') then
    raise exception 'paid repair %: invoice it before delivery', p_ticket using errcode = 'P0001';
  end if;
  update repair_tickets set status = p_to where id = p_ticket;
  insert into repair_events (ticket_id, from_status, to_status, by_user, note) values (p_ticket, t.status, p_to, p_user, p_note);
end $$;
-- parts: perform stock_out(part_item, branch, qty, 'repair_part', cairo_today(), 'repair_ticket', ticket_id, user);
```

Tested: a phone sold today with 12 months' warranty → `under_warranty` true at intake; the same phone with a warranty that ended yesterday → false; delivering a paid repair with no invoice → refused, with a posted invoice → delivered; going from `received` straight to `ready` → refused; a part used → one `repair_part` movement and stock down by 1; editing a warranty row or an event → refused.
