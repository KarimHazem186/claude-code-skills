# Documents, posting, lock date, numbering, balances and statements

Read this before writing or reviewing any money document (invoice in the back office, receipt, credit note, supplier invoice, supplier payment, opening balance), a customer or supplier balance, a statement (كشف حساب), allocation of a payment to invoices, aging, document numbers, or anything that edits or deletes a posted document. Cheques and installments are in `cheques-installments-financing.md`; stock, cash boxes, approvals and exports in `stock-cash-and-reports.md`. Selling-side invoices, VAT and ETA e-receipts belong to `store-engineer`; roles and the audit log to `admin-dashboard`.

All SQL below was run on Postgres 16 (a throwaway container), including the failure cases: inserts in a locked period, edits and deletes of posted rows, double posting, cancel without a reason, allocation above the open amount, and two sessions allocating against the same invoice at the same time (the second waited for the first and was refused). Prisma, supabase-js and Mongo snippets were **not** run; test them in the project.

---

## 1. The model in one picture

```
document (draft) --post--> document (posted, numbered) --cancel--> document (cancelled, keeps its number)
                     |                                        |
                     +--> ledger rows (+/-) in one tx          +--> reversal ledger rows dated today, in one tx
                     +--> cached balance += delta in same tx
balance(party, as of D) = sum(ledger rows with entry_date <= D)       -- the truth
parties.balance_piasters                                              -- a cache, checked nightly
```

- **A draft has no effect** and no number. It can be edited (bump `version`) or deleted.
- **Posting** is one database transaction: number, ledger rows, cached balance, stock or cash effects. Use a SQL function (Supabase: call it with `rpc`) or `prisma.$transaction` around raw SQL; never several calls from the browser.
- **Posted is immutable.** The only change allowed is `posted → cancelled` with a reason, in an open period, which writes reversal rows. In a locked period, issue a correcting document (credit note, debit note) dated in the open period.
- **`document_date` is the business day in Cairo**, separate from `created_at`. Default it to `cairoToday()`; typing an older date than N days (`settings.backdate_days`) needs a permission and is audited (`admin-dashboard`).

## 2. Tables

```sql
create table branches (id bigint generated always as identity primary key, code text not null unique);
create table parties (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('customer','supplier','financier')),
  name text not null,
  balance_piasters bigint not null default 0      -- cache only; the ledger is the truth
);
create table settings (
  id int primary key default 1 check (id = 1),
  lock_date date not null default date '1900-01-01',
  backdate_days int not null default 3
);
insert into settings default values;

create table documents (
  id               bigint generated always as identity primary key,
  doc_type         text not null check (doc_type in ('invoice','receipt','credit_note','supplier_invoice','supplier_payment','opening','cheque_bounce','refund')),
  branch_id        bigint not null references branches,
  party_id         bigint references parties,
  document_date    date not null,                      -- the business day (Cairo), not created_at
  number           text unique,                        -- assigned at posting (invoice/credit_note: the store's number)
  source_invoice_id bigint,                            -- store-engineer's invoices.id (add the FK when both share a DB)
  status           text not null default 'draft' check (status in ('draft','posted','cancelled')),
  amount_piasters  bigint not null check (amount_piasters > 0),   -- invoice/credit_note: gross total incl. VAT
  due_date         date,
  external_key     text unique,                        -- idempotent imports (opening balances)
  version          int not null default 1,             -- bumped on every draft edit (approvals bind to it)
  created_by       uuid,
  posted_by        uuid, posted_at timestamptz,
  cancelled_by     uuid, cancelled_at timestamptz, cancel_reason text,
  created_at       timestamptz not null default now(),
  -- sales invoices and credit notes are store-engineer's (one number series, VAT, ETA); here they only mirror it
  check ((doc_type in ('invoice','credit_note')) = (source_invoice_id is not null)),
  check (doc_type not in ('invoice','credit_note') or number is not null),
  unique (source_invoice_id)
);

-- append-only ledger of customer/supplier movements. + = the party owes us more
create table party_ledger (
  id              bigint generated always as identity primary key,
  party_id        bigint not null references parties,
  document_id     bigint not null references documents,
  entry_date      date not null,
  amount_piasters bigint not null check (amount_piasters <> 0),
  created_at      timestamptz not null default now()
);
create index on party_ledger (party_id, entry_date);

create function cairo_today() returns date language sql stable as $$ select (now() at time zone 'Africa/Cairo')::date $$;
```

Signs: for a customer, + means "owes us more" (invoice, bounced cheque, refund paid out to them) and − means "owes less" (receipt, credit note). For a supplier the same column is negative when we owe them (supplier invoice −, supplier payment +). Show it in the statement as debit/credit columns, never as a signed number the owner has to interpret.

**Sales invoices and credit notes:** `store-engineer` issues them (its one number series, VAT, ETA). When one is issued on credit, the server creates the `invoice` / `credit_note` document here with `source_invoice_id` = the store invoice's id, `number` = **its** number (not a new one) and `amount_piasters` = its gross total including VAT, then posts it. `next_doc_number` only numbers back-office types (receipts, supplier documents, opening, cheque bounces, refunds, expenses).

**On Supabase every table and function in `public` is reachable from the browser** (anon key, or any signed-in customer). Lock the back office down in the same migration:

```sql
-- RLS on with no client policies: the browser reads and writes nothing directly
alter table branches enable row level security;   alter table parties enable row level security;
alter table settings enable row level security;   alter table documents enable row level security;
alter table party_ledger enable row level security;
-- (and every other ERP table: doc_counters, allocations, cheques, stock, cash_boxes, shifts, expenses, …)
-- views run as their owner and skip RLS: revoke them too
-- revoke select on balance_mismatches, installments_late, cheques_due from anon, authenticated;

-- functions are executable by everyone by default: take that away, now and for functions created later
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
-- then grant back only what the browser must call (e.g. store-engineer's place_order to authenticated)
```

Then either **call the functions only from server code over a server-only connection** (the database URL or the service-role key, never in the browser; the server takes `p_user` from the session, never from the request body), **or** make a function callable by signed-in staff: `security definer`, `set search_path = ''`, granted to `authenticated`, taking the user from `auth.uid()` inside it and the role from a `staff` table, never from a parameter. The `alter default privileges … for role postgres` lines assume migrations run as `postgres` (Supabase's default); use the role your migrations run as.

## 3. Lock date and immutability (DB trigger, so no route can skip it)

```sql
create function guard_documents() returns trigger language plpgsql as $$
declare lock date := (select lock_date from settings where id = 1);
begin
  if tg_op = 'INSERT' then
    if new.document_date <= lock then raise exception 'period locked: % is on or before lock date %', new.document_date, lock using errcode = 'P0001'; end if;
    if new.status <> 'draft' then raise exception 'insert as draft, then post' using errcode = 'P0001'; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'posted documents are never deleted; cancel or reverse' using errcode = 'P0001'; end if;
    return old;
  end if;
  -- UPDATE
  if old.status = 'draft' then
    if new.document_date <= lock then raise exception 'period locked' using errcode = 'P0001'; end if;
    if new.status = 'cancelled' then raise exception 'drafts are deleted or posted, not cancelled' using errcode = 'P0001'; end if;
    return new;
  end if;
  if old.status = 'posted' and new.status = 'cancelled' then
    -- only the cancel fields may change, and only in an open period
    if old.document_date <= lock or cairo_today() <= lock then raise exception 'period locked: issue a correcting document in the open period' using errcode = 'P0001'; end if;
    if (to_jsonb(new) - array['status','cancelled_by','cancelled_at','cancel_reason'])
       is distinct from (to_jsonb(old) - array['status','cancelled_by','cancelled_at','cancel_reason']) then
      raise exception 'only status and cancel fields may change when cancelling' using errcode = 'P0001';
    end if;
    if coalesce(new.cancel_reason, '') = '' then raise exception 'cancel reason required' using errcode = 'P0001'; end if;
    return new;
  end if;
  raise exception 'posted/cancelled documents are immutable (status %)', old.status using errcode = 'P0001';
end $$;
create trigger documents_guard before insert or update or delete on documents for each row execute function guard_documents();

-- ledger rows: insert only, never in a locked period. Reused by every ledger table; tg_argv[0] = its date column
create function append_only_dated() returns trigger language plpgsql as $$
begin
  if tg_op <> 'INSERT' then raise exception '% is append-only', tg_table_name using errcode = 'P0001'; end if;
  if (to_jsonb(new) ->> tg_argv[0])::date <= (select lock_date from settings where id = 1) then
    raise exception 'period locked' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger party_ledger_guard before insert or update or delete on party_ledger
  for each row execute function append_only_dated('entry_date');
-- TRUNCATE skips row triggers: revoke it from the app role (revoke truncate on party_ledger from app_user;)
```

What it enforces (all tested):
- insert dated on or before `lock_date` → refused (drafts too), and inserts must be drafts;
- update or delete of a posted or cancelled document → refused; delete of a draft → allowed;
- `posted → cancelled` → allowed only when the document and today are after the lock date, only the cancel fields change, and a reason is given;
- ledger tables are insert-only and refuse rows dated in the locked period. `TRUNCATE` skips row triggers: revoke it from the app's database role.

Who may move the lock date: owner (or the accountant's role) only, checked on the server and audited (`admin-dashboard`). Moving it **back** re-opens filed months: allow only with a reason and tell the owner to inform the accountant. Set it after the accountant closes a month or files a return.

## 4. Numbering per branch, type and year (gapless, assigned at posting)

```sql
create table doc_counters (
  branch_id bigint not null references branches,
  doc_type  text not null,
  year      int not null,
  last_no   int not null,
  primary key (branch_id, doc_type, year)
);
create function next_doc_number(p_branch bigint, p_type text, p_date date) returns text language plpgsql as $$
declare n int; code text; prefix text;
begin
  if p_type in ('invoice','credit_note') then
    raise exception 'sales invoices and credit notes keep store-engineer''s number' using errcode = 'P0001';
  end if;
  insert into doc_counters as c values (p_branch, p_type, extract(year from p_date)::int, 1)
  on conflict (branch_id, doc_type, year) do update set last_no = c.last_no + 1
  returning last_no into n;
  select b.code into code from branches b where b.id = p_branch;
  prefix := case p_type when 'receipt' then 'RCV'
            when 'supplier_invoice' then 'PIN' when 'supplier_payment' then 'PAY' when 'opening' then 'OPN'
            when 'cheque_bounce' then 'CHB' else upper(left(p_type, 3)) end;
  return format('%s-%s-%s-%s', prefix, code, extract(year from p_date)::int, lpad(n::text, 6, '0'));
end $$;
```

The counter row is updated inside the posting transaction, so a failed posting rolls the number back too (no holes); a DB `sequence` is not used because it skips numbers on rollback. Drafts have no number, so deleting a draft leaves no hole. A cancelled document keeps its number and shows "cancelled". Tested: `RCV-ALX-2026-000001`, `RCV-ALX-2026-000002` and `RCV-CAI-2026-000001` from separate counters; asking it for an `invoice` number is refused. Sales invoices and credit notes are numbered once, by `store-engineer`'s series (the one the tax authority sees), and the document here reuses that number. If the accountant needs one back-office series per company instead of per branch, change the counter key; ask first.

## 5. Posting and cancelling

```sql
create function ledger_sign(p_type text) returns int language sql immutable as $$
  select case p_type when 'invoice' then 1 when 'cheque_bounce' then 1 when 'refund' then 1
                     when 'receipt' then -1 when 'credit_note' then -1
                     when 'supplier_invoice' then -1 when 'supplier_payment' then 1
                     else 0 end $$;

create function post_document(p_id bigint, p_user uuid, p_opening_sign int default 1) returns text language plpgsql as $$
declare d documents; delta bigint;
begin
  select * into d from documents where id = p_id for update;
  if not found then raise exception 'document % not found', p_id; end if;
  if d.status <> 'draft' then raise exception 'already %', d.status using errcode = 'P0001'; end if;
  delta := d.amount_piasters * case when d.doc_type = 'opening' then p_opening_sign else ledger_sign(d.doc_type) end;
  update documents set status = 'posted', posted_by = p_user, posted_at = now(),
         number = coalesce(d.number, next_doc_number(d.branch_id, d.doc_type, d.document_date))   -- invoice/credit_note: store's number
   where id = p_id;
  if d.party_id is not null and delta <> 0 then
    insert into party_ledger (party_id, document_id, entry_date, amount_piasters) values (d.party_id, d.id, d.document_date, delta);
    update parties set balance_piasters = balance_piasters + delta where id = d.party_id;   -- atomic, same transaction
  end if;
  return (select number from documents where id = p_id);
end $$;

create function cancel_document(p_id bigint, p_user uuid, p_reason text) returns void language plpgsql as $$
declare d documents; total bigint;
begin
  select * into d from documents where id = p_id for update;
  if d.status <> 'posted' then raise exception 'only posted documents can be cancelled (status %)', d.status using errcode = 'P0001'; end if;
  if exists (select 1 from allocations a where a.receipt_id = p_id or a.invoice_id = p_id) then
    raise exception 'unallocate it first (an audited action)' using errcode = 'P0001';
  end if;
  update documents set status = 'cancelled', cancelled_by = p_user, cancelled_at = now(), cancel_reason = p_reason where id = p_id;
  -- reversal rows dated today (Cairo), never back in the original date
  select coalesce(sum(amount_piasters), 0) into total from party_ledger where document_id = p_id;
  if total <> 0 then
    insert into party_ledger (party_id, document_id, entry_date, amount_piasters) values (d.party_id, p_id, cairo_today(), -total);
    update parties set balance_piasters = balance_piasters - total where id = d.party_id;
  end if;
end $$;
```

Calling it:

```ts
// Next.js server action / route handler, over a server-only connection (see the Supabase note in §2).
// The branch and the user come from the server session, never from the body: p_user is trusted as given.
const { data, error } = await supabase.rpc('post_document', { p_id: id, p_user: user.id });   // Supabase: a service-role client created in server code only
// Prisma (functions created in a raw SQL migration):
const [{ post_document: number }] = await prisma.$queryRaw<{ post_document: string }[]>`select post_document(${id}::bigint, ${userId}::uuid)`;
```

Map `P0001` errors to a 409/422 with the message in the user's language ("this month is closed; add a correction dated today"), never a 500.

**Without SQL functions (plain Prisma):** the same steps inside `prisma.$transaction(async (tx) => …)`: `updateMany({ where: { id, status: 'draft' }, data: { status: 'posted', … } })` and check `count === 1`; the counter with `upsert` + `{ increment: 1 }` (or raw `insert … on conflict … returning`); `tx.partyLedger.create(…)`; `tx.party.update({ data: { balancePiasters: { increment: delta } } })`. **Never** `findUnique` then `update({ balance: c.balance - amount })`: two receipts at the same moment both read the old balance and one is lost. The lock-date and immutability rules still belong in the DB trigger (a raw SQL migration: `prisma migrate dev --create-only`, then add the SQL).

**Mongo:** a replica-set transaction (`session.withTransaction`) that inserts the ledger entries and does `$inc` on the cached balance; immutability enforced in the one service function that writes documents (Mongo has no triggers on self-hosted; Atlas triggers are asynchronous and not a guard), plus a schema validator on `status`.

## 6. Receipts and allocation to invoices

```sql
create table allocations (
  id              bigint generated always as identity primary key,
  receipt_id      bigint not null references documents,   -- receipt or credit note
  invoice_id      bigint not null references documents,
  amount_piasters bigint not null check (amount_piasters > 0),
  created_by      uuid,
  created_at      timestamptz not null default now()
);
create index on allocations (invoice_id);
create index on allocations (receipt_id);

create function allocate(p_receipt bigint, p_invoice bigint, p_amount bigint, p_user uuid) returns void language plpgsql as $$
declare inv documents; rcp documents; inv_open bigint; rcp_free bigint;
begin
  -- lock both rows in a fixed order (lower id first) so two allocations can't deadlock or both pass
  perform 1 from documents where id in (p_receipt, p_invoice) order by id for update;
  select * into inv from documents where id = p_invoice;
  select * into rcp from documents where id = p_receipt;
  if inv.id is null or inv.doc_type <> 'invoice' or inv.status <> 'posted' then raise exception 'not a posted invoice' using errcode = 'P0001'; end if;
  if rcp.id is null or rcp.doc_type not in ('receipt','credit_note') or rcp.status <> 'posted' then raise exception 'not a posted receipt' using errcode = 'P0001'; end if;
  if inv.party_id <> rcp.party_id then raise exception 'different customers' using errcode = 'P0001'; end if;
  inv_open := inv.amount_piasters - coalesce((select sum(amount_piasters) from allocations where invoice_id = p_invoice), 0);
  rcp_free := rcp.amount_piasters - coalesce((select sum(amount_piasters) from allocations where receipt_id = p_receipt), 0);
  if p_amount > inv_open then raise exception 'allocation % exceeds open amount % of the invoice', p_amount, inv_open using errcode = 'P0001'; end if;
  if p_amount > rcp_free then raise exception 'allocation % exceeds unallocated % of the receipt', p_amount, rcp_free using errcode = 'P0001'; end if;
  insert into allocations (receipt_id, invoice_id, amount_piasters, created_by) values (p_receipt, p_invoice, p_amount, p_user);
end $$;
```

- A receipt reduces the balance when posted, whether or not it is allocated. Allocation answers "which invoices are paid", for aging and for "paid / partly paid" labels. `paid: boolean` on an invoice is never stored; it is `open_amount = 0`, derived.
- Both rows are locked in id order, then the open amounts are read, so two allocations at the same moment can't both pass (tested with two sessions).
- Auto-allocation (oldest open invoice first) is a loop over open invoices calling `allocate`; the user can re-allocate by un-allocating (an audited action) and allocating again.
- A posted receipt that is allocated can't be cancelled until it is un-allocated.

Open amount and aging (as of a Cairo date):

```sql
select d.id, d.number, d.document_date, d.due_date,
       d.amount_piasters - coalesce(sum(a.amount_piasters), 0) as open_piasters,
       case when coalesce(d.due_date, d.document_date) >= :as_of then 'not due'
            when :as_of - coalesce(d.due_date, d.document_date) <= 30 then '1-30'
            when :as_of - coalesce(d.due_date, d.document_date) <= 60 then '31-60'
            when :as_of - coalesce(d.due_date, d.document_date) <= 90 then '61-90' else '90+' end as bucket
  from documents d left join allocations a on a.invoice_id = d.id
 where d.doc_type = 'invoice' and d.status = 'posted' and d.party_id = :party and d.document_date <= :as_of
 group by d.id
having d.amount_piasters - coalesce(sum(a.amount_piasters), 0) > 0;
```

## 7. Statement (كشف حساب) and the nightly check

```sql
create view balance_mismatches as
select p.id, p.kind, p.balance_piasters as cached, coalesce(l.total, 0) as from_documents,
       p.balance_piasters - coalesce(l.total, 0) as difference
  from parties p
  left join (select party_id, sum(amount_piasters) total from party_ledger group by party_id) l on l.party_id = p.id
 where p.balance_piasters <> coalesce(l.total, 0);

-- statement (kashf hesab) with a running balance, as of a Cairo date
create function party_statement(p_party bigint, p_from date, p_to date)
returns table (entry_date date, number text, doc_type text, debit bigint, credit bigint, running bigint) language sql stable as $$
  with opening as (select coalesce(sum(amount_piasters),0) ob from party_ledger where party_id = p_party and entry_date < p_from),
  rows as (
    select l.entry_date, d.number, d.doc_type, l.amount_piasters a, l.id
      from party_ledger l join documents d on d.id = l.document_id
     where l.party_id = p_party and l.entry_date between p_from and p_to)
  select s.entry_date, s.number, s.doc_type, s.debit, s.credit, s.running from (
    select null::date as entry_date, null::text as number, 'opening balance' as doc_type,
           null::bigint as debit, null::bigint as credit, (select ob from opening) as running, null::bigint as id
    union all
    select entry_date, number, doc_type,
           case when a > 0 then a end, case when a < 0 then -a end,
           (select ob from opening) + sum(a) over (order by entry_date, id), id
      from rows) s
  order by s.entry_date nulls first, s.id
$$;
```

- The statement's last running balance **must equal** the balance shown on the customer screen for the same date. Both come from `party_ledger`, so they can't disagree.
- Run `select * from balance_mismatches` nightly (a scheduled job, not between 00:00 and 03:00 Cairo) and alert the owner on any row; never "fix" by overwriting the cache silently. Same pattern for stock and cash boxes (`stock-cash-and-reports.md`).

## 8. Moving an existing app with an editable `balance` column to documents

1. **Read-only first.** List customers whose stored balance differs from what their documents say. With an existing `receipts`/`invoices` schema, something like (adapt the names; this query was not run):
   ```sql
   select c.id, c.balance as stored,
          coalesce(i.total, 0) - coalesce(r.total, 0) as from_documents
     from customers c
     left join (select customer_id, sum(total) total from invoices where status <> 'cancelled' group by 1) i on i.customer_id = c.id
     left join (select customer_id, sum(amount) total from receipts group by 1) r on r.customer_id = c.id
    where c.balance <> coalesce(i.total, 0) - coalesce(r.total, 0);
   ```
   Show counts and the total difference (no names or phones in chat), and explain that deleted or edited receipts can't be recovered from the database alone (backups, paper, WhatsApp photos).
2. The owner decides each difference. Corrections are **documents** (an adjustment or opening document with a reason), never an edit of `balance`.
3. With the owner's yes, on a copy first, then production after a fresh backup: create the ledger, post one `opening` document per customer for the agreed balance (dated the day before the switch), switch the code to post documents and update the cache atomically, set the lock date to the day before the switch.
4. Remove the edit and delete routes for receipts; replace with cancel (reason, permission) and keep the old route answering 405 with a clear message until the screens are updated.
5. Tests: two receipts posted in parallel for the same customer both count; cancel writes a reversal; a receipt dated in the locked period is refused.
