# Cheques, installment schedules and bank financing

Read this before writing or reviewing anything about cheques (شيكات, post-dated cheques received from customers or given to suppliers), installment plans the business runs itself (تقسيط), down payments, rescheduling, early payoff, late installments, or a sale financed by a bank (تمويل بنكي). It builds on `documents-and-balances.md` (documents, `post_document`, the ledger, the lock date). Installments through a payment provider (valU and similar) belong to `payments-engineer`. Bank rules (clearing times, what a bounce costs, what the law says about a bounced cheque) and how the accountant books financing commissions are **not** decided here: say "ask your accountant / your bank, and check current rules".

The SQL below was run on Postgres 16, including: the same cheque entered twice (refused), the full cycle in hand → deposited → bounced → re-deposited → cleared with the customer's balance checked at each step, an illegal transition, deleting history (refused), endorsing to a supplier, installment payments applied oldest-first, the same receipt applied twice (refused), editing a fixed installment (refused), overpaying (refused), rescheduling with a wrong total (refused) a correct reschedule that leaves paid rows untouched, and a plan with its cash price (120,000.00 invoiced, 100,000.00 cash → 20,000.00 markup). The JavaScript was run with Node 24 (`node:assert`).

---

## 1. Cheques: a lifecycle, not a "paid" flag

**What goes wrong:** the sale is marked paid when the cheque is typed in; when it bounces, staff delete the receipt or edit the balance, so the history is gone and the debt is often never reopened; the same cheque is typed twice.

**Rules**
- A cheque is recorded **with the receipt** (method `cheque`). The receipt lowers the customer's balance at once (the debt is "under collection"); the cheque counts as **cash in the bank only when cleared**. Reports show "cheques in hand / under collection" separately from cash and bank.
- `unique (direction, bank_name, drawer_account, cheque_no)`: the same cheque can't be entered twice.
- Status changes go through **one function with a conditional update** and an append-only `cheque_events` row: `in_hand → deposited → cleared`, `deposited → bounced`, `bounced → deposited` (re-deposit), `bounced → returned` (handed back), `in_hand → endorsed` (given to a supplier), `in_hand → returned`.
- **A bounce never deletes or edits the receipt.** It posts a `cheque_bounce` document (+ to the customer), so the statement shows: receipt, then "cheque 000123 bounced". A bank fee is a separate document, charged to the customer only if the agreement says so.
- **A replacement cheque is a new cheque** (`replaces_id` → the bounced one) with its own receipt.
- **Endorsing** a customer's cheque to a supplier moves the cheque, not cash: it posts a supplier payment and marks the cheque `endorsed`.
- Daily due list by the **Cairo date** (cheques to deposit in the next N days); issued cheques (to suppliers) have their own list by due date so the bank account has the money.

```sql
-- needs documents-and-balances.md §2–5 (documents, party_ledger, post_document, settings, cairo_today, append_only)

create table cheques (
  id               bigint generated always as identity primary key,
  direction        text not null check (direction in ('received','issued')),
  party_id         bigint not null references parties,
  bank_name        text not null,
  cheque_no        text not null,
  drawer_account   text not null,                    -- the account it is drawn on, as printed
  amount_piasters  bigint not null check (amount_piasters > 0),
  due_date         date not null,                    -- the date written on the cheque
  status           text not null default 'in_hand'
                   check (status in ('in_hand','deposited','cleared','bounced','returned','endorsed')),
  receipt_id       bigint references documents,      -- the receipt that recorded it
  replaces_id      bigint references cheques,        -- new cheque given for a bounced one
  endorsed_to      bigint references parties,
  unique (direction, bank_name, drawer_account, cheque_no)   -- the same cheque can't be entered twice
);
create index on cheques (status, due_date);

create table cheque_events (
  id          bigint generated always as identity primary key,
  cheque_id   bigint not null references cheques,
  from_status text not null,
  to_status   text not null,
  event_date  date not null,
  document_id bigint references documents,
  note        text,
  by_user     uuid,
  created_at  timestamptz not null default now()
);
create trigger cheque_events_append_only before update or delete on cheque_events for each row execute function append_only();

-- one function for every status change: conditional on the current status, effects once
create function cheque_move(p_id bigint, p_to text, p_date date, p_user uuid, p_note text default null, p_endorse_to bigint default null)
returns void language plpgsql as $$
declare c cheques; doc bigint; ok boolean;
begin
  select * into c from cheques where id = p_id for update;
  if not found then raise exception 'cheque % not found', p_id; end if;
  ok := (c.status, p_to) in (('in_hand','deposited'), ('in_hand','endorsed'), ('in_hand','returned'),
                             ('deposited','cleared'), ('deposited','bounced'),
                             ('bounced','deposited'), ('bounced','returned'));
  if not ok then raise exception 'cheque % cannot go from % to %', p_id, c.status, p_to using errcode = 'P0001'; end if;
  if c.direction <> 'received' then raise exception 'issued cheques use their own flow' using errcode = 'P0001'; end if;

  -- money effects as posted documents (never by editing or deleting the receipt)
  if p_to = 'bounced' or (c.status = 'in_hand' and p_to = 'returned') then
    -- the customer owes it again
    insert into documents (doc_type, branch_id, party_id, document_date, amount_piasters)
    select 'cheque_bounce', d.branch_id, c.party_id, p_date, c.amount_piasters from documents d where d.id = c.receipt_id
    returning id into doc;
    perform post_document(doc, p_user);
  elsif c.status = 'bounced' and p_to = 'deposited' then
    -- re-deposit: the cheque counts against the debt again while under collection
    insert into documents (doc_type, branch_id, party_id, document_date, amount_piasters)
    select 'receipt', d.branch_id, c.party_id, p_date, c.amount_piasters from documents d where d.id = c.receipt_id
    returning id into doc;
    perform post_document(doc, p_user);
  elsif p_to = 'endorsed' then
    if p_endorse_to is null then raise exception 'endorse to which supplier?' using errcode = 'P0001'; end if;
    insert into documents (doc_type, branch_id, party_id, document_date, amount_piasters)
    select 'supplier_payment', d.branch_id, p_endorse_to, p_date, c.amount_piasters from documents d where d.id = c.receipt_id
    returning id into doc;
    perform post_document(doc, p_user);
  end if;
  -- 'cleared': no customer effect; if the business tracks the deposit account (ask), add a 'cheque_cleared' cash_move into it (banks-and-general-ledger.md §1)

  update cheques set status = p_to, endorsed_to = coalesce(p_endorse_to, endorsed_to) where id = p_id and status = c.status;
  insert into cheque_events (cheque_id, from_status, to_status, event_date, document_id, note, by_user)
  values (p_id, c.status, p_to, p_date, doc, p_note, p_user);
end $$;

-- daily due list (Cairo date): cheques to deposit in the next 3 days
create view cheques_due as
select id, party_id, bank_name, cheque_no, amount_piasters, due_date
  from cheques where direction = 'received' and status = 'in_hand' and due_date <= cairo_today() + 3;
```

Tested sequence for a 5,000.00 EGP cheque: receipt → balance 0; deposited → 0; bounced → 5,000.00 owed again (statement shows the bounce); bounced again → refused; re-deposited → 0; cleared → 0, and the original receipt is still there, posted, with its number.

What the business may also need (ask, don't build by default): the bank account each cheque was deposited into and a movement into it when cleared (bank accounts in `banks-and-general-ledger.md`); cheques **issued** to suppliers with their own lifecycle (issued → presented → cleared / bounced).

## 2. Installment schedules (تقسيط) the business runs itself

**What goes wrong:** 100,000 split into 3 with `toFixed(2)` (the parts don't add up), `date.setMonth(m + 1)` (Jan 31 becomes Mar 3), floats in the schedule table, a "late" flag set by a cron, and a reschedule that edits paid rows.

**Rules**
- Generate the schedule **on the server, in integer piasters, with the remainder on the last installment**: the parts always sum to the total.
- Due dates are `date` values (no time, no zone), computed as **start + i months with the day clamped to the month's last day, always from the start date, never chained** (chaining turns Jan 31 → Feb 28 → Mar 28).
- "Today" is the **Cairo date**; "late" = `due_date < cairo_today()` and not fully paid, **derived in a view**, never a stored flag.
- Payments are receipts (documents); applying a payment fills the **oldest unpaid installment first**, and each receipt is applied once (`installment_payments`, unique per receipt).
- **Reschedule or early payoff closes the old plan version and creates a new one** for the unpaid amount. Paid rows are never edited; the trigger refuses changes to amount, due date or sequence. One active plan per sale (partial unique index).
- A discount for early payoff is a credit note (a document), not an edit of the installments.
- The down payment is a normal receipt on the sale; the plan covers the rest.
- **Installment price vs cash price** (100,000 cash or 120,000 over 12 months): store the **cash price on the plan** next to the installment price, so the 20,000 difference is visible. Booking all 120,000 as sales on day one overstates the month's revenue (and the VAT base); whether the difference is booked at the sale or spread over the plan is **the accountant's decision**, recorded in the `## ERP profile` (`markup_booking`).
- **A late fee is its own approved document** (a debit to the customer: a `late_fee` type with sign +1 in `documents.doc_type` and `ledger_sign`, approval bound to the amount), charged only under a rule written in the customer's agreement, **never an edit of an installment row** (the trigger refuses a paid row, and an unpaid row that silently grows breaks the schedule's total). Ask your accountant and check the current rules on charging for late payment.

### The JavaScript (lib/erp/money-dates.js; add types for .ts)

```js
/** Split an integer amount of piasters into n parts; the remainder goes on the last part. */
export function splitPiasters(total, n) {
  if (!Number.isSafeInteger(total) || total <= 0) throw new Error('total must be a positive integer of piasters');
  if (!Number.isInteger(n) || n < 1) throw new Error('n must be >= 1');
  const base = Math.floor(total / n);
  const parts = Array(n).fill(base);
  parts[n - 1] = total - base * (n - 1);
  return parts;
}

/** 'YYYY-MM-DD' + k months, day clamped to the month's last day. Always from the START date, never chained.
 *  If the project has ux-designer's shared lib/dates.ts, keep this one there under the same name (its first-of-month helper is a
 *  different thing: a due date built with it lands on the 1st). Same for cairoToday: reuse todayInTz() if it exists. */
export function addMonthsClamped(startYmd, k) {
  const [y, m, d] = startYmd.split('-').map(Number);
  const idx = y * 12 + (m - 1) + k;
  const ty = Math.floor(idx / 12), tm = idx % 12;                  // tm 0..11
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();     // pure date math in UTC, no server zone
  return `${String(ty).padStart(4, '0')}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** Today's business date in Cairo as 'YYYY-MM-DD' (en-CA formats as ISO). */
export function cairoToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Schedule: down payment excluded; first due date = start + 1 month unless firstOffset says otherwise. */
export function buildSchedule(totalPiasters, count, startYmd, firstOffset = 1) {
  return splitPiasters(totalPiasters, count).map((amount, i) => ({
    seq: i + 1, due_date: addMonthsClamped(startYmd, firstOffset + i), amount_piasters: amount,
  }));
}

/** Moving average cost in integer piasters, round half up. Nothing on hand -> the receipt's cost. */
export function movingAverage(oldQty, oldAvg, inQty, inCost) {
  if (oldQty <= 0) return inCost;
  const num = BigInt(oldQty) * BigInt(oldAvg) + BigInt(inQty) * BigInt(inCost);
  const den = BigInt(oldQty + inQty);
  return Number((2n * num + den) / (2n * den));
}

/** Parse "1,234.50" / "١٢٣٤٫٥" EGP typed by staff into piasters (a number); null if not a clean amount.
 *  Not documents-and-balances.md §9's toPiasters, which only normalizes values that are ALREADY piasters ("1500" → 1500n). */
export function parseEgpToPiasters(input) {
  const s = String(input).trim()
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06F0))
    .replace(/\u066B/g, '.').replace(/[,\u066C\s]/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const [i, f = ''] = s.replace('-', '').split('.');
  const v = Number(i) * 100 + Number((f + '00').slice(0, 2));
  return s.startsWith('-') ? -v : v;
}
```

Tested: 100,000.00 EGP in 3 → `3333333, 3333333, 3333334` piasters; in 7 → six × `1428571` and `1428574`, sums exact; every n from 1 to 60 sums exactly; `2027-01-31` + 1, 2, 3 months → `2027-02-28`, `2027-03-31`, `2027-04-30`; from `2028-01-31` → `2028-02-29`, `2028-03-31`; `setUTCMonth(+1)` on Jan 31 gives `2027-03-03` (the bug). `cairoToday` at 23:30 UTC on Dec 19 → `2026-12-20` (UTC+2), and at 21:30 UTC on Jul 1 → `2026-07-02` (summer time, UTC+3). If the project already has date-fns, `addMonths` clamps the same way, but apply it to the start date each time and format as a date string in Cairo; don't mix it with `new Date()` local-time math on the server.

### The tables and functions

```sql
create table installment_plans (
  id                     bigint generated always as identity primary key,
  party_id               bigint not null references parties,
  sale_document_id       bigint not null references documents,
  version                int not null default 1,
  status                 text not null default 'active' check (status in ('active','closed','completed')),
  replaces_id            bigint references installment_plans,
  total_piasters         bigint not null check (total_piasters > 0),   -- amount scheduled by this version
  cash_price_piasters    bigint check (cash_price_piasters > 0),       -- the same sale paid in cash today (the difference is the markup)
  markup_booking         text check (markup_booking in ('at_sale','over_plan')),   -- the accountant decides
  close_reason           text,
  created_by             uuid,
  created_at             timestamptz not null default now()
);
create unique index one_active_plan_per_sale on installment_plans (sale_document_id) where status = 'active';

create table installments (
  id              bigint generated always as identity primary key,
  plan_id         bigint not null references installment_plans,
  seq             int not null,
  due_date        date not null,
  amount_piasters bigint not null check (amount_piasters > 0),
  paid_piasters   bigint not null default 0 check (paid_piasters between 0 and amount_piasters),
  unique (plan_id, seq)
);

create function guard_installments() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'installments are never deleted' using errcode = 'P0001'; end if;
  if (new.plan_id, new.seq, new.due_date, new.amount_piasters) is distinct from (old.plan_id, old.seq, old.due_date, old.amount_piasters)
    then raise exception 'installment terms are fixed; reschedule creates a new plan version' using errcode = 'P0001'; end if;
  if new.paid_piasters < old.paid_piasters then raise exception 'paid amount only grows (a refund is its own document)' using errcode = 'P0001'; end if;
  if (select status from installment_plans where id = new.plan_id) <> 'active' then raise exception 'plan is not active' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger installments_guard before update or delete on installments for each row execute function guard_installments();

-- "late" is derived from the Cairo date, never a flag set by a cron
create view installments_late as
select i.*, p.party_id, cairo_today() - i.due_date as days_late
  from installments i join installment_plans p on p.id = i.plan_id
 where p.status = 'active' and i.paid_piasters < i.amount_piasters and i.due_date < cairo_today();

-- one row per receipt applied to a plan: a retry or a double click can't apply the same receipt twice
create table installment_payments (
  receipt_id      bigint not null unique references documents,
  plan_id         bigint not null references installment_plans,
  amount_piasters bigint not null check (amount_piasters > 0),
  created_at      timestamptz not null default now()
);
create trigger installment_payments_append_only before update or delete on installment_payments for each row execute function append_only();

-- a payment (already posted as a receipt) is applied to the oldest unpaid installments first
create function apply_installment_payment(p_plan bigint, p_amount bigint, p_receipt bigint) returns void language plpgsql as $$
declare r record; left_ bigint := p_amount; take bigint;
begin
  perform 1 from installment_plans where id = p_plan and status = 'active' for update;
  if not found then raise exception 'no active plan %', p_plan using errcode = 'P0001'; end if;
  if not exists (select 1 from documents d join installment_plans p on p.id = p_plan
                  where d.id = p_receipt and d.doc_type = 'receipt' and d.status = 'posted'
                    and d.party_id = p.party_id and d.amount_piasters >= p_amount) then
    raise exception 'receipt % is not a posted receipt of this customer covering %', p_receipt, p_amount using errcode = 'P0001';
  end if;
  insert into installment_payments (receipt_id, plan_id, amount_piasters) values (p_receipt, p_plan, p_amount)
  on conflict (receipt_id) do nothing;
  if not found then raise exception 'receipt % is already applied', p_receipt using errcode = 'P0001'; end if;
  for r in select id, amount_piasters - paid_piasters as open from installments
            where plan_id = p_plan and paid_piasters < amount_piasters order by seq for update loop
    exit when left_ = 0;
    take := least(left_, r.open);
    update installments set paid_piasters = paid_piasters + take where id = r.id;
    left_ := left_ - take;
  end loop;
  if left_ > 0 then raise exception 'payment exceeds the plan by % piasters', left_ using errcode = 'P0001'; end if;
  if not exists (select 1 from installments where plan_id = p_plan and paid_piasters < amount_piasters) then
    update installment_plans set status = 'completed' where id = p_plan;
  end if;
end $$;

-- reschedule / early payoff: close the old version, open a new one for what is unpaid. Paid rows untouched.
-- p_rows = [{"seq":1,"due_date":"2027-02-28","amount_piasters":123}, ...] built on the server (splitPiasters + addMonthsClamped)
create function reschedule_plan(p_plan bigint, p_rows jsonb, p_reason text, p_user uuid) returns bigint language plpgsql as $$
declare old installment_plans; remaining bigint; new_id bigint;
begin
  select * into old from installment_plans where id = p_plan and status = 'active' for update;
  if not found then raise exception 'no active plan %', p_plan using errcode = 'P0001'; end if;
  select coalesce(sum(amount_piasters - paid_piasters), 0) into remaining from installments where plan_id = p_plan;
  if (select coalesce(sum((x->>'amount_piasters')::bigint), 0) from jsonb_array_elements(p_rows) x) <> remaining then
    raise exception 'new schedule must total the unpaid % piasters', remaining using errcode = 'P0001';
  end if;
  update installment_plans set status = 'closed', close_reason = p_reason where id = p_plan;
  insert into installment_plans (party_id, sale_document_id, version, replaces_id, total_piasters, created_by)
  values (old.party_id, old.sale_document_id, old.version + 1, old.id, remaining, p_user) returning id into new_id;
  insert into installments (plan_id, seq, due_date, amount_piasters)
  select new_id, (x->>'seq')::int, (x->>'due_date')::date, (x->>'amount_piasters')::bigint from jsonb_array_elements(p_rows) x;
  return new_id;
end $$;
```

Prisma: model the amounts as `BigInt` (piasters; `Int` tops out at 21,474,836.47 EGP and plan totals for cars pass it; see `documents-and-balances.md` §9) and `due_date` as `DateTime @db.Date`; read and write due dates as `'YYYY-MM-DD'` strings at the edges. Never `Float` or `Decimal` converted with `Number()` and `toFixed`.

### Fixing existing schedules (read-only first)

```sql
-- plans whose rows don't add up to the plan total (float rounding)
select p.id, p.total_piasters, sum(i.amount_piasters) as rows_total
  from installment_plans p join installments i on i.plan_id = p.id
 group by p.id having sum(i.amount_piasters) <> p.total_piasters;
-- due dates that drifted (a 31st that became the 1st-3rd of the next month)
select plan_id, seq, due_date from installments where extract(day from due_date) between 1 and 3 order by plan_id, seq;
```

Adapt the names to the project's tables (these two queries are shapes, not run against an old schema). Float columns need a migration to integer piasters (`round(amount * 100)::bigint`) **after** a backup, on a copy first; show the owner how many plans differ and by how much, and get a yes before touching production. Paid rows keep their amounts; only unpaid rows of affected plans are regenerated, as a new plan version.

## 3. Bank financing (a car or device financed by a bank)

**What goes wrong:** the financed car is booked as customer installments, so the dealer chases a customer who owes the bank, not the dealer, and the money the bank owes the dealer is nowhere.

**Rules (confirm the exact booking with the accountant)**
- The customer owes the dealer the **down payment** (and any fees the dealer collects). The **bank** is a party (`kind = 'financier'`) that owes the dealer the financed amount, minus any commission or subsidy the agreement says the dealer pays.
- Record the bank's side **when the bank approves** (an invoice-like document to the financier or a transfer of that part of the customer's invoice to the financier), and the receipt when the bank pays. The bank's receivable shows in aging like any other party.
- The commission is its own document (an expense or a credit note to the financier), never netted silently inside the price.
- The customer's monthly installments to the bank are **not** the dealer's schedule; don't generate them. If the dealer wants to track them as information, keep them in a separate, read-only table that never touches balances.
- Keep the financing reference number, the bank, the approval date and the status (applied → approved → paid / rejected) on the sale; a rejected application leaves the customer owing the full price until another payment method is agreed.
