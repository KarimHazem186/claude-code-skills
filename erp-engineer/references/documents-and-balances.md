# Documents, posting, lock date, numbering, balances and statements

Read this before writing or reviewing any money document (invoice in the back office, receipt, credit note, supplier invoice, supplier payment, opening balance), a customer or supplier balance, a statement (كشف حساب), allocation of a payment to invoices, aging, document numbers, anything that edits or deletes a posted document, money column types (`int` vs `bigint`, reading `bigint` in JavaScript), duplicate customers and suppliers to merge, tax withheld at source by a customer or from a supplier and small remainders (§6b), credit limits (§6c), or quotations (§11). Cheques and installments are in `cheques-installments-financing.md`; stock, cash boxes, approvals and exports in `stock-cash-and-reports.md`. Selling-side invoices, VAT and ETA e-receipts belong to `store-engineer`; roles and the audit log to `admin-dashboard`.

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
  kind text not null check (kind in ('customer','supplier','financier','employee')),   -- employee: advances and custody (inventory-and-staff-extras.md §4)
  name text not null,
  balance_piasters bigint not null default 0,     -- cache only; the ledger is the truth (why bigint: §9)
  active boolean not null default true,
  merged_into bigint references parties           -- set when merged into another account (§10)
);
create table settings (
  id int primary key default 1 check (id = 1),
  lock_date date not null default date '1900-01-01',
  backdate_days int not null default 3,
  write_off_max_piasters bigint not null default 500   -- small remainders written off with an approval (§6b); the owner sets it
);
insert into settings default values;

create table documents (
  id               bigint generated always as identity primary key,
  doc_type         text not null check (doc_type in ('invoice','receipt','credit_note','supplier_invoice','supplier_payment','opening','cheque_bounce','refund','deposit_forfeit',
                                                   'employee_advance','advance_repayment','custody_issue','custody_return','custody_expense','payroll_deduction',
                                                   'tax_withheld','tax_withheld_payable','write_off','fx_difference','opening_invoice')),   -- §6b; stock-cash-and-reports.md §2b, §8
  branch_id        bigint not null references branches,
  party_id         bigint references parties,
  document_date    date not null,                      -- the business day (Cairo), not created_at
  number           text unique,                        -- assigned at posting (invoice/credit_note: the store's number)
  source_invoice_id bigint,                            -- store-engineer's invoices.id (add the FK when both share a DB)
  status           text not null default 'draft' check (status in ('draft','posted','cancelled')),
  amount_piasters  bigint not null check (amount_piasters > 0),   -- invoice/credit_note: gross total incl. VAT
  due_date         date,
  external_key     text unique,                        -- idempotent imports (opening balances)
  certificate_no   text, certificate_date date,        -- tax_withheld: the customer's withholding certificate (§6b)
  version          int not null default 1,             -- bumped on every draft edit (approvals bind to it)
  created_by       uuid,
  posted_by        uuid, posted_at timestamptz,
  cancelled_by     uuid, cancelled_at timestamptz, cancel_reason text,
  created_at       timestamptz not null default now(),
  -- sales invoices and credit notes are store-engineer's (one number series, VAT, ETA); here they only mirror it
  check ((doc_type in ('invoice','credit_note')) = (source_invoice_id is not null)),
  check (doc_type not in ('invoice','credit_note') or number is not null),
  unique (source_invoice_id),
  check (doc_type <> 'tax_withheld' or status = 'draft' or (certificate_no is not null and certificate_date is not null))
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

Signs: for a customer, + means "owes us more" (invoice, bounced cheque, refund paid out to them, a forfeited deposit) and − means "owes less" (receipt, credit note). For a supplier the same column is negative when we owe them (supplier invoice −, supplier payment +). For an employee, + is an advance or custody they hold and − is what they settled (cash back, expense receipts, payroll deduction). Show it in the statement as debit/credit columns, never as a signed number the owner has to interpret.

**Sales invoices and credit notes:** `store-engineer` issues them (its one number series, VAT, ETA). When one is issued on credit, the server creates the `invoice` / `credit_note` document here with `source_invoice_id` = the store invoice's id, `number` = **its** number (not a new one) and `amount_piasters` = its gross total including VAT, then posts it. **Every sale of a serialized unit (a car), cash or credit, creates this mirrored invoice document before `sell_unit`** (`serialized-units.md`): the deposit, the delivery gate and the profit per car all hang on it. `next_doc_number` only numbers back-office types (receipts, supplier documents, opening, cheque bounces, refunds, expenses).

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
-- generic guard for append-only tables (also used by cheque_events, installment_payments, journal_lines)
create function append_only() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name using errcode = 'P0001'; end $$;

-- merging duplicate accounts (§10) is the one change allowed on posted rows: only one column, only a column with a
-- foreign key to parties, only from/to the accounts of a merge row written in this same transaction.
-- Defined here because the guards below call it. Only merge_parties (security definer, §10) writes it.
create table party_merges (
  id          bigint generated always as identity primary key,
  from_party  bigint not null references parties,
  into_party  bigint not null references parties,
  reason      text not null check (reason <> ''),
  merged_by   uuid not null,
  merged_at   timestamptz not null default now(),
  txid        bigint not null default txid_current(),
  check (from_party <> into_party)
);
create function is_merge_repoint(rel oid, o jsonb, n jsonb) returns boolean language sql stable as $$
  select count(*) = 1 and bool_and(
           exists (select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
                    where c.conrelid = rel and c.contype = 'f' and c.confrelid = 'parties'::regclass
                      and cardinality(c.conkey) = 1 and a.attname = k)
       and exists (select 1 from party_merges m where m.txid = txid_current()
                    and m.from_party::text = o ->> k and m.into_party::text = n ->> k))
    from jsonb_object_keys(n) k where n -> k is distinct from o -> k
$$;
-- a merge row is never edited or deleted, and at commit the merge must be complete: the duplicate inactive and
-- merged into the kept account, and no foreign key to parties still pointing at it. A merge row written only to
-- move one posted document between accounts fails here.
create trigger party_merges_append_only before update or delete on party_merges for each row execute function append_only();
create function check_merge_complete() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare fk record; left_ bigint;
begin
  if not exists (select 1 from parties where id = new.from_party and not active and merged_into = new.into_party) then
    raise exception 'merge % is incomplete: the duplicate must end inactive and merged into the kept account', new.id using errcode = 'P0001';
  end if;
  for fk in select c.conrelid::regclass as tbl, a.attname as col
              from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
             where c.contype = 'f' and c.confrelid = 'parties'::regclass and cardinality(c.conkey) = 1
               and c.conrelid not in ('parties'::regclass, 'party_merges'::regclass) loop
    execute format('select count(*) from %s where %I = $1', fk.tbl, fk.col) into left_ using new.from_party;
    if left_ > 0 then
      raise exception 'merge % is incomplete: %.% still points to party %', new.id, fk.tbl, fk.col, new.from_party using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;
create constraint trigger party_merges_complete after insert on party_merges
  deferrable initially deferred for each row execute function check_merge_complete();
-- the app's role never writes merge rows itself (TRUNCATE skips row triggers too); merge_parties does, as its owner
-- revoke insert, update, delete, truncate on party_merges from app_user;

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
  if is_merge_repoint(tg_relid, to_jsonb(old), to_jsonb(new)) then return new; end if;   -- §10, any status, any period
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
create function append_only_dated() returns trigger language plpgsql set search_path = public, pg_temp as $$   -- fired from store-engineer's search_path = '' functions too
begin
  if tg_op = 'UPDATE' and is_merge_repoint(tg_relid, to_jsonb(old), to_jsonb(new)) then return new; end if;   -- §10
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
- ledger tables are insert-only and refuse rows dated in the locked period. `TRUNCATE` skips row triggers: revoke it from the app's database role;
- the one exception is a merge (§10): only a column that references `parties` may change, only from the merged account to the kept one, in the same transaction as its `party_merges` row; an amount or date never passes, even inside a merge. Merge rows are append-only, only `merge_parties` writes them (the app's role has no insert on `party_merges`), and at commit a deferred check refuses a merge that isn't complete (duplicate still active, or any foreign key still pointing at it), so a merge row can't be used to move one posted invoice to another account.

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
            when 'cheque_bounce' then 'CHB' when 'deposit_forfeit' then 'FRF'
            when 'employee_advance' then 'ADV' when 'advance_repayment' then 'ADR' when 'custody_issue' then 'CST'
            when 'custody_return' then 'CSR' when 'custody_expense' then 'CSE' when 'payroll_deduction' then 'PRD'
            when 'tax_withheld' then 'WHT' when 'tax_withheld_payable' then 'WHP' when 'write_off' then 'WOF'
            when 'fx_difference' then 'FXD' when 'opening_invoice' then 'OIN'
            else upper(left(p_type, 3)) end;   -- a new type gets its own prefix: number is unique
  return format('%s-%s-%s-%s', prefix, code, extract(year from p_date)::int, lpad(n::text, 6, '0'));
end $$;
```

The counter row is updated inside the posting transaction, so a failed posting rolls the number back too (no holes); a DB `sequence` is not used because it skips numbers on rollback. Drafts have no number, so deleting a draft leaves no hole. A cancelled document keeps its number and shows "cancelled". Tested: `RCV-ALX-2026-000001`, `RCV-ALX-2026-000002` and `RCV-CAI-2026-000001` from separate counters; asking it for an `invoice` number is refused. Sales invoices and credit notes are numbered once, by `store-engineer`'s series (the one the tax authority sees), and the document here reuses that number. If the accountant needs one back-office series per company instead of per branch, change the counter key; ask first.

## 5. Posting and cancelling

```sql
create function ledger_sign(p_type text) returns int language sql immutable as $$
  select case p_type when 'invoice' then 1 when 'cheque_bounce' then 1 when 'refund' then 1
                     when 'deposit_forfeit' then 1 when 'employee_advance' then 1 when 'custody_issue' then 1
                     when 'advance_repayment' then -1 when 'custody_return' then -1 when 'custody_expense' then -1 when 'payroll_deduction' then -1
                     when 'receipt' then -1 when 'credit_note' then -1
                     when 'tax_withheld' then -1 when 'write_off' then -1 when 'opening_invoice' then 1
                     when 'supplier_invoice' then -1 when 'supplier_payment' then 1 when 'tax_withheld_payable' then 1
                     else 0 end $$;   -- opening and fx_difference take their sign from the caller

create function post_document(p_id bigint, p_user uuid, p_opening_sign int default 1) returns text language plpgsql as $$
declare d documents; delta bigint;
begin
  select * into d from documents where id = p_id for update;
  if not found then raise exception 'document % not found', p_id; end if;
  if d.status <> 'draft' then raise exception 'already %', d.status using errcode = 'P0001'; end if;
  if d.doc_type = 'write_off' and (d.amount_piasters > (select write_off_max_piasters from settings where id = 1)
     or not exists (select 1 from approval_requests a where a.action = 'write_off' and a.target_type = 'document' and a.target_id = d.id
                       and a.target_version = d.version and a.amount_piasters = d.amount_piasters and a.status = 'approved')) then
    raise exception 'write-off % needs an approval for this exact amount, within the small-remainder limit', p_id using errcode = 'P0001';
  end if;
  if p_opening_sign not in (1, -1) then raise exception 'sign must be 1 or -1' using errcode = 'P0001'; end if;
  if d.doc_type = 'invoice' and d.party_id is not null and to_regproc('check_credit_limit') is not null then
    perform check_credit_limit(d);                       -- credit limits (§6c), when installed
  end if;
  delta := d.amount_piasters * case when d.doc_type in ('opening','fx_difference') then p_opening_sign else ledger_sign(d.doc_type) end;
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
  if inv.id is null or inv.doc_type not in ('invoice','opening_invoice') or inv.status <> 'posted' then raise exception 'not a posted invoice' using errcode = 'P0001'; end if;
  if rcp.id is null or rcp.doc_type not in ('receipt','credit_note','tax_withheld','write_off') or rcp.status <> 'posted' then raise exception 'not a posted receipt' using errcode = 'P0001'; end if;
  if inv.party_id <> rcp.party_id then raise exception 'different customers' using errcode = 'P0001'; end if;
  -- with cheques (cheques-installments-financing.md): the extra receipt a re-deposit posts only cancels the bounce;
  -- the cheque still pays the invoices of its original receipt, so the re-deposit's receipt is never allocated (or it pays twice)
  if to_regclass('cheque_events') is not null then   -- nested IFs: without cheques the queries below are never planned
    if exists (select 1 from cheque_events e where e.document_id = p_receipt and e.from_status = 'bounced' and e.to_status = 'deposited') then
      raise exception 'receipt % is a cheque re-deposit: allocate the cheque''s original receipt instead', rcp.number using errcode = 'P0001';
    end if;
    if exists (select 1 from cheques c where c.receipt_id = p_receipt and c.status in ('bounced','returned')) then
      raise exception 'receipt %: its cheque bounced, nothing to allocate until it is re-deposited', rcp.number using errcode = 'P0001';
    end if;
  end if;
  inv_open := inv.amount_piasters - coalesce((select sum(amount_piasters) from allocations where invoice_id = p_invoice), 0);
  rcp_free := rcp.amount_piasters - coalesce((select sum(amount_piasters) from allocations where receipt_id = p_receipt), 0);
  if p_amount > inv_open then raise exception 'allocation % exceeds open amount % of the invoice', p_amount, inv_open using errcode = 'P0001'; end if;
  if p_amount > rcp_free then raise exception 'allocation % exceeds unallocated % of the receipt', p_amount, rcp_free using errcode = 'P0001'; end if;
  insert into allocations (receipt_id, invoice_id, amount_piasters, created_by) values (p_receipt, p_invoice, p_amount, p_user);
end $$;
```

- A receipt reduces the balance when posted, whether or not it is allocated. Allocation answers "which invoices are paid", for aging and for "paid / partly paid" labels. `paid: boolean` on an invoice is never stored; it is `open_amount = 0`, derived.
- Both rows are locked in id order, then the open amounts are read, so two allocations at the same moment can't both pass (tested with two sessions).
- Auto-allocation (oldest open invoice first) is a loop over open invoices calling `allocate`; the user can re-allocate by un-allocating (an audited action) and allocating again. **It skips a cheque re-deposit's receipt and a receipt whose cheque is bounced or returned** (`allocate` refuses both): the re-deposit's receipt looks unallocated, but the cheque already pays the invoices of its original receipt, and allocating it again would pay them twice and mark another invoice paid (wrong aging, commission paid twice).
- A bounced cheque's original receipt stays allocated, so its invoices still look paid in the aging below; until the cheque is re-deposited or replaced, list bounced and returned cheques (`cheques where status in ('bounced','returned')`) next to the aging, aged from the bounce date.
- A posted receipt that is allocated can't be cancelled until it is un-allocated.

Tested with the cheques reference loaded: a cheque bounced and re-deposited, its re-deposit's receipt allocated to a second invoice → refused while its original receipt still pays the first; a receipt whose cheque is bounced → refused, and allocated once the cheque is re-deposited; a normal cash receipt still allocates. Without the cheques tables the check is skipped.

Open amount and aging (as of a Cairo date):

```sql
select d.id, d.number, d.document_date, d.due_date,
       d.amount_piasters - coalesce(sum(a.amount_piasters), 0) as open_piasters,
       case when coalesce(d.due_date, d.document_date) >= :as_of then 'not due'
            when :as_of - coalesce(d.due_date, d.document_date) <= 30 then '1-30'
            when :as_of - coalesce(d.due_date, d.document_date) <= 60 then '31-60'
            when :as_of - coalesce(d.due_date, d.document_date) <= 90 then '61-90' else '90+' end as bucket
  from documents d left join allocations a on a.invoice_id = d.id
 where d.doc_type in ('invoice','opening_invoice') and d.status = 'posted' and d.party_id = :party and d.document_date <= :as_of
 group by d.id
having d.amount_piasters - coalesce(sum(a.amount_piasters), 0) > 0;
```

### 6b. Tax withheld at source and small remainders

**What goes wrong:** a company or government customer pays a 10,000.00 invoice with 9,900.00 and a withholding certificate (خصم وتحصيل تحت حساب الضريبة). With only receipts, 100.00 stays open forever: aging chases it, and the customer's statement never matches theirs. The usual "fix" is a discount or editing the invoice, which is wrong for tax.

- **When the customer withholds:** record a **`tax_withheld` document** against the customer (−, like a receipt) for the withheld amount, with the **certificate number and date** (it can't be posted without them; keep it as a draft until the certificate arrives, and list those drafts so someone chases the certificates). It is **allocated to the invoice like a receipt**, so the invoice closes. For the accountant it is a tax credit (an asset), **not a discount, a sales return or a write-off**.
- **When the shop withholds from a supplier** (if the accountant says it must): split the payment into the `supplier_payment` actually paid plus a **`tax_withheld_payable`** document for the withheld part; both lower what the shop owes the supplier, and the payable is the amount the accountant pays to the tax authority.
- **Which customers and suppliers, the rates, the certificates and the filing come from the accountant, never from code.** Keep any rate as dated, editable data the accountant fills in (`valid_from`), and never hardcode it.
- **Small remainders** (a customer pays 9,997.00 on 10,000.00): a **`write_off`** document up to `settings.write_off_max_piasters` (the owner sets it, e.g. 5.00), posted only with an approval for that exact amount (`approval_requests` from `stock-cash-and-reports.md` §5, `action = 'write_off'`, approver ≠ requester) and allocated like a receipt. Never an edit of the invoice or of `balance`.

```sql
-- shape only: invoice 10,000.00; receipt 9,900.00; certificate for 100.00 (customer 7, branch 1)
insert into documents (doc_type, branch_id, party_id, document_date, amount_piasters, certificate_no, certificate_date)
values ('tax_withheld', 1, 7, cairo_today(), 10000, 'WHT-CERT-0001', cairo_today()) returning id;   -- then post_document + allocate
```

Tested: invoice 10,000.00, receipt 9,900.00 allocated → 100.00 open; posting a `tax_withheld` of 100.00 with no certificate → refused, with one → posted (`WHT-…`), allocated → the invoice is fully paid and the customer's balance is 0; a supplier invoice of 5,000.00 settled by a payment of 4,950.00 and a `tax_withheld_payable` of 50.00 → supplier balance 0; a write-off of 3.00 with no approval → refused, one of 6.00 with an approval (limit 5.00) → refused, 3.00 with another manager's approval → posted and allocated.

### 6c. Credit limits and cheques under collection

**What goes wrong:** "credit limit" is a number on the customer screen that nothing checks, or a check that reads the balance first and then posts, so two invoices at the same moment both pass. Worse, a cheque in hand lowers the balance at once (`cheques-installments-financing.md` §1): a wholesale customer hands over post-dated cheques for everything, the balance shows 0, new credit invoices go through, and weeks later the cheques bounce with the debt far above anything the owner would have allowed.

- **Exposure = ledger balance + received cheques not cleared yet** (`in_hand` or `deposited`, which includes a re-deposit). A bounced cheque is already back in the balance through its `cheque_bounce` document.
- Checked **inside the posting transaction with the party row locked** (`for update`), against `parties.credit_limit_piasters` (null = no limit, 0 = cash only). `post_document` calls it for `invoice` documents (the line marked §6c above); the store's credit sale posts its mirrored invoice in the same transaction, so a refusal stops the sale.
- Above the limit the invoice needs an **approval for that document version and amount** (`approval_requests`, `action = 'credit_limit'`, approver ≠ requester), like the other approvals. Who may change a limit is a role in `admin-dashboard`, and the change is audited.

```sql
alter table parties add column credit_limit_piasters bigint check (credit_limit_piasters >= 0);   -- null = no limit; 0 = cash only

-- exposure = what the ledger says they owe + received cheques not cleared yet (a cheque in hand already lowered the balance)
create function check_credit_limit(p_doc documents) returns void language plpgsql set search_path = public, pg_temp as $$
declare lim bigint; bal bigint; uncleared bigint := 0;
begin
  -- the party row lock makes two invoices for one customer check one after the other
  select credit_limit_piasters, balance_piasters into lim, bal from parties where id = p_doc.party_id for update;
  if lim is null then return; end if;
  if to_regclass('cheques') is not null then    -- nested: without cheques the query is never planned
    select coalesce(sum(amount_piasters), 0) into uncleared from cheques
     where party_id = p_doc.party_id and direction = 'received' and status in ('in_hand','deposited');
  end if;
  if bal + uncleared + p_doc.amount_piasters > lim and not exists (
       select 1 from approval_requests a where a.action = 'credit_limit' and a.target_type = 'document' and a.target_id = p_doc.id
          and a.target_version = p_doc.version and a.amount_piasters = p_doc.amount_piasters and a.status = 'approved') then
    raise exception 'over the credit limit: owes % (% in uncleared cheques) + this invoice % > limit %',
      bal + uncleared, uncleared, p_doc.amount_piasters, lim using errcode = 'P0001';
  end if;
end $$;
```

Tested: limit 1,000.00; an invoice of 400.00 paid by a post-dated cheque (balance 0) → a new invoice of 700.00 refused (exposure 400.00 in uncleared cheques), posted with another manager's approval for 700.00; a customer with no limit → posted; after the cheque cleared and with 900.00 owed, two invoices of 200.00 posted from two sessions at once → the second waited for the first and was refused.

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

## 9. Money size: why `bigint` piasters, and reading them safely in JavaScript

A Postgres `integer` (Prisma `Int`, int4) holds at most 2,147,483,647 piasters = **21,474,836.47 EGP**. One expensive car, a purchase order for three cars, a bank balance, the stock value or a year's sales total passes that, and posting fails with `integer out of range` (or the cached balance can't be updated). **Every amount, total, balance and cost column here is `bigint`** (Prisma `BigInt`). `int` is fine only for small things that can never add up (a quantity of phones, a discount percentage).

Moving to `bigint` brings three JavaScript traps (the helper below was run in Node 24; the type facts were checked on Postgres 16):

- **node-pg returns `int8` and `numeric` as strings.** `SUM(bigint)` is `numeric` and `COUNT(*)` is `bigint`, so both come back as strings too. `total += row.amount_piasters` then glues text: `"150000000" + "5000"` → `"1500000005000"`. Cast sums in SQL (`sum(amount_piasters)::bigint`, `count(*)::int`) so they arrive as `int8`, and parse `int8` once at startup: `pg.types.setTypeParser(20, (v) => BigInt(v))` (20 is `int8`; don't parse `numeric`, 1700, globally if other columns hold decimals).
- **Prisma `BigInt` fields are JavaScript `bigint`.** `JSON.stringify` (and so `NextResponse.json`, `res.json`) throws `Do not know how to serialize a BigInt`, and `bigint + number` throws `Cannot mix BigInt and other types`. Check what your raw queries (`$queryRaw`) return in the project before relying on a type.
- **Convert once, at the API boundary**, with one helper. `Number` is exact up to 9,007,199,254,740,991 piasters (about 90 trillion EGP), so it is safe for any real amount; the helper refuses instead of rounding silently. Don't patch `BigInt.prototype.toJSON` globally.

```js
// lib/erp/money.js — piasters arrive as bigint (Prisma BigInt), string (node-pg int8/numeric, SUM, COUNT) or number (int4)
// Values that are ALREADY piasters. EGP typed by staff ("1,500.50") goes through parseEgpToPiasters (cheques-installments-financing.md §2).
export function toPiasters(v) {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isSafeInteger(v)) return BigInt(v);
  if (typeof v === 'string' && /^-?\d+$/.test(v)) return BigInt(v);
  throw new TypeError(`not a whole number of piasters (${typeof v})`);   // "1500.50" (EGP in a numeric column) lands here on purpose
}
const MAX = BigInt(Number.MAX_SAFE_INTEGER);
/** For JSON responses: an exact Number, or an error (send a string instead), never a rounded value. */
export function piastersToNumber(v) {
  const b = toPiasters(v);
  if (b > MAX || b < -MAX) throw new RangeError('amount too large for a JS number; send it as a string');
  return Number(b);
}
export const sumPiasters = (values) => values.reduce((s, v) => s + toPiasters(v), 0n);
/** JSON.stringify(data, jsonMoney): bigint values become exact numbers */
export const jsonMoney = (_key, v) => (typeof v === 'bigint' ? piastersToNumber(v) : v);
```

Tested: `sumPiasters(['150000000', '5000'])` → `150005000n` (raw `+` gives `'1500000005000'`); `JSON.stringify({ a: 1n })` throws and `JSON.stringify({ a: 1n }, jsonMoney)` → `{"a":1}`; `piastersToNumber(2n ** 53n)` throws, `piastersToNumber('2147483648')` → `2147483648`; `toPiasters('1500.50')` and `toPiasters(10.5)` throw. In Next.js return `new Response(JSON.stringify(data, jsonMoney), { headers: { 'content-type': 'application/json' } })`, or map amount fields with `piastersToNumber` in the response shape. Show EGP as `piasters / 100` only for display.

## 10. Duplicate customers and suppliers, and merging them

**What goes wrong:** the same customer exists as `01001234567` and `+201001234567`, or `ايمان على` and `إيمان علي`. Invoices and receipts are split across two accounts, one shows a debt and the other a credit for the same money, and aging chases someone who has paid. Asked to fix it, AI deletes the extra account (fails on foreign keys, or cascades and removes invoices) or edits posted documents one by one.

**Prevent:** store the phone in E.164 and a normalized name (`search-engineer`'s Arabic rules). On create, warn when the phone or a similar name (`pg_trgm`) already exists; a unique index on the phone only where one phone really is one account.

**Merge** is one owner-only server action in one transaction (`admin-dashboard` owns the permission and the audit row):
- **Preview first:** document counts per table and both balances (counts and totals, no names), and the owner's yes.
- A `party_merges` row is the merge document (from, into, reason, who). Every column that references the duplicate (documents, ledger rows, cheques, installment plans, purchase orders, units, reservations) is **re-pointed to the kept account**. Numbers, dates and amounts don't change, so every statement total stays the same; only the account they are listed under changes.
- The duplicate is **never deleted**: `active = false`, `merged_into` = the kept account; old links redirect to it and search hides it.
- **Both balances are recomputed from the ledger and checked**: the kept account's new balance must equal the two old balances added together, and `balance_mismatches` must be empty for both, or the whole merge rolls back (fix the mismatch first).
- Rows in closed periods are re-pointed too (their dates and amounts don't change). Tell the accountant, since a filed customer statement now shows under the kept account. There is no automatic un-merge; that is why the preview comes first.

```sql
-- security definer: the app's role can't insert merge rows (§3), so only this function merges. Not search_path = ''
-- here: the guard triggers it fires (guard_documents, is_merge_repoint, ...) use unqualified names and inherit it.
-- grant execute on function merge_parties(bigint, bigint, text, uuid) to app_user;   -- owner-only: checked on the server
create function merge_parties(p_from bigint, p_into bigint, p_reason text, p_user uuid) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare f parties; t parties; fk record; n int; moved int := 0; new_bal bigint;
begin
  perform 1 from parties where id in (p_from, p_into) order by id for update;    -- fixed order: no deadlock
  select * into f from parties where id = p_from;
  select * into t from parties where id = p_into;
  if f.id is null or t.id is null then raise exception 'party not found' using errcode = 'P0001'; end if;
  if f.kind <> t.kind then raise exception 'cannot merge a % into a %', f.kind, t.kind using errcode = 'P0001'; end if;
  if not f.active or not t.active then raise exception 'both accounts must be active' using errcode = 'P0001'; end if;
  insert into party_merges (from_party, into_party, reason, merged_by) values (p_from, p_into, p_reason, p_user);
  -- every single-column foreign key to parties, including tables added later; the guards allow this one change (§3)
  for fk in select c.conrelid::regclass as tbl, a.attname as col
              from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
             where c.contype = 'f' and c.confrelid = 'parties'::regclass and cardinality(c.conkey) = 1
               and c.conrelid not in ('parties'::regclass, 'party_merges'::regclass) loop
    execute format('update %s set %I = $1 where %I = $2', fk.tbl, fk.col, fk.col) using p_into, p_from;
    get diagnostics n = row_count;  moved := moved + n;
  end loop;
  select coalesce(sum(amount_piasters), 0) into new_bal from party_ledger where party_id = p_into;
  if new_bal <> t.balance_piasters + f.balance_piasters then
    raise exception 'balances did not add up (% vs % + %): fix the mismatch first', new_bal, t.balance_piasters, f.balance_piasters using errcode = 'P0001';
  end if;
  update parties set balance_piasters = new_bal where id = p_into;
  update parties set balance_piasters = 0, active = false, merged_into = p_into where id = p_from;
  if exists (select 1 from balance_mismatches where id in (p_from, p_into)) then raise exception 'balance check failed' using errcode = 'P0001'; end if;
  return moved;
end $$;
```

Tested: a customer with an invoice and a cheque under one account and a receipt under the duplicate, one document dated in the locked month; a direct `update documents set party_id = …` and `update party_ledger set party_id = …` are still refused, and so is changing an amount inside a merge's transaction even when the old and new amounts equal the two party ids; the merge moves every row, the kept account's balance equals the two old balances added together, the statement total is unchanged, `balance_mismatches` is empty, the duplicate is inactive with `merged_into` set; a duplicate supplier's approved purchase order and issued cheque are re-pointed too; merging a customer into a supplier and merging an already merged account are refused. A fake merge (a `party_merges` row written by hand, one posted invoice and its ledger row re-pointed, both caches adjusted) is refused at commit, and so is one that also marks the duplicate inactive but leaves a ledger row on it; deleting or editing a merge row is refused; the app's role gets `permission denied` on inserting into or truncating `party_merges`, while `merge_parties` called by that role still merges, including a receipt dated in the locked month. Columns that point to a party **without** a foreign key (another schema, a JSON field) aren't found by the loop: add the foreign key or list them in the function. A unique constraint that includes the party column (for example one open reservation per customer and car) can make the merge fail and roll back; resolve that case by hand first.

## 11. Quotations (عروض أسعار)

**What goes wrong:** a quote is saved as a draft invoice (it shows up in balances or reserves stock), or it is converted twice, or it is turned into an invoice months later at the old prices.

- A quotation is **its own numbered document** (`QUO-ALX-2026-000012`, from the same counters) with a customer, a **`valid_until` date** and lines with a **price snapshot**. It **posts nothing**: no ledger row, no stock movement, no reservation (unless the owner asks for one, then it is `store-engineer`'s reservation with an expiry).
- **Discounts on a quote follow the same approval limits** as on an invoice (`stock-cash-and-reports.md` §5): the approval is bound to the quote's version, so editing a sent quote voids it.
- **It is converted once**, by a conditional update (`status = 'sent' and valid_until >= cairo_today()`), into the order or invoice (`store-engineer` makes the invoice; a distributor's credit sale then mirrors it here). A second conversion changes 0 rows. **An expired quote is re-priced** (a new version with today's prices and a new validity), never converted at the old prices without the owner's approval.
- Statuses: `draft → sent → accepted → converted`, or `expired` (derived from the date in lists) / `rejected`. Keep the reason for a rejection: "lost to a cheaper price" is useful.

```sql
create table quotations (
  id           bigint generated always as identity primary key,
  branch_id    bigint not null references branches,
  party_id     bigint not null references parties,
  number       text unique,                             -- next_doc_number(branch, 'quotation', date) when sent
  quote_date   date not null,
  valid_until  date not null check (valid_until >= quote_date),
  status       text not null default 'draft' check (status in ('draft','sent','accepted','converted','rejected')),
  version      int not null default 1,
  converted_to bigint unique,                           -- the order or invoice id it became, once
  reject_reason text
);
create table quotation_lines (
  id                  bigint generated always as identity primary key,
  quotation_id        bigint not null references quotations,
  item_id             bigint not null,
  qty                 bigint not null check (qty > 0),
  unit_price_piasters bigint not null check (unit_price_piasters >= 0),   -- snapshot when quoted
  discount_piasters   bigint not null default 0 check (discount_piasters >= 0)
);

-- p_target = the order/invoice created by store-engineer in the same transaction
create function convert_quotation(p_id bigint, p_target bigint) returns void language plpgsql as $$
begin
  update quotations set status = 'converted', converted_to = p_target
   where id = p_id and status in ('sent','accepted') and valid_until >= cairo_today() and converted_to is null;
  if not found then
    raise exception 'quotation % is not open or has expired: re-price it as a new version', p_id using errcode = 'P0001';
  end if;
end $$;
```

Tested: a sent quote valid until tomorrow → converted; converting it again → refused; a quote whose `valid_until` was yesterday → refused; `valid_until` before `quote_date` → refused by the check; numbering a quote through `next_doc_number` → `QUO-…`.
