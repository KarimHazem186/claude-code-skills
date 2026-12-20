# Bank accounts, transfers between accounts, bank reconciliation, and a general ledger (Group level)

Read this when the business keeps money in bank accounts (transfers from customers or a financing bank, cleared cheques, supplier payments by transfer), moves money between cash boxes and bank accounts or between branches, wants to match the bank statement against the system (تسوية بنكية), or, at Group level only, wants journal entries, a trial balance and a balance sheet inside the system, fixed assets and depreciation, cost centers or a cash flow statement. It builds on `stock-cash-and-reports.md` §4 (`cash_boxes`, `cash_movements`, `cash_move`, shifts) and `documents-and-balances.md`.

The SQL below was run on Postgres 16 on top of those references, including: a transfer from a drawer to a bank account with money in transit, a bank-to-bank transfer at once, a transfer larger than the box (refused), a statement imported twice (second import skipped), matching one statement line to two movements, matching more than the line or the movement (refused), matching across accounts or signs (refused), a bank fee found only on the statement, the reconciliation adding up, a journal entry that doesn't balance and an entry with no lines (both refused at commit) next to one that does.

---

## 1. Bank accounts are money accounts with a ledger

**What goes wrong:** "deposit to bank" leaves the drawer and goes nowhere; transfers from customers and the financing bank, cleared cheques and supplier transfers have no account to land in, so "bank balance" on the dashboard is a guess.

**Rules**
- Cash boxes and bank accounts are both **money accounts**: rows in `cash_boxes` with `kind = 'cash'` or `'bank'`, each with the same append-only `cash_movements` ledger, a cached balance and the nightly `cash_box_mismatches` check. Bank accounts have no shifts, so their movements pass `p_shift = null` to `cash_move`.
- **Everything that moves bank money goes through `cash_move`** on that account: a customer's or the financing bank's transfer (`receipt`), a cheque when it clears (`cheque_cleared`), a supplier payment (`payout`), a fee or interest seen on the statement (`bank_fee`, `bank_interest`, each with its own document).
- A transfer arrives in the bank account only when the bank shows it, never when the customer says "I sent it".
- The balance can't go negative (the existing check). An overdraft facility is the owner's decision; ask before relaxing it for one account.
- Store the bank name and the last 4 digits of the account number for display; never the full account number in logs or chat.

## 2. Transfers between accounts: one document, two sides

**What goes wrong:** a transfer from the drawer to the bank is recorded as an expense plus an income, which inflates both; or as two separate updates, so a failure between them loses the money.

**Rules**
- A transfer is **one document** with two sides (out of one account, into the other) and **no income or expense**.
- Cash carried to the bank, or between branches, is **in transit** between the two steps: send = out of the source; receive = into the destination. A transfer between two bank accounts does both steps in one transaction.
- "Money in transit" is a report like stock in transit; a transfer stuck there for days is a question for the owner.

```sql
create table money_transfers (
  id              bigint generated always as identity primary key,
  from_box        bigint not null references cash_boxes,
  to_box          bigint not null references cash_boxes check (to_box <> from_box),
  amount_piasters bigint not null check (amount_piasters > 0),
  status          text not null default 'draft' check (status in ('draft','in_transit','received')),
  sent_date       date, received_date date,
  note            text,
  created_by      uuid not null
);
create trigger money_transfers_guard before update or delete on money_transfers for each row execute function guard_doc_header();

create function send_money_transfer(p_id bigint, p_date date, p_user uuid) returns void language plpgsql as $$
declare t money_transfers;
begin
  update money_transfers set status = 'in_transit', sent_date = p_date where id = p_id and status = 'draft' returning * into t;
  if not found then raise exception 'transfer % is not a draft', p_id using errcode = 'P0001'; end if;
  perform cash_move(t.from_box, (select id from shifts where box_id = t.from_box and status = 'open'),
                    'transfer_out', -t.amount_piasters, p_date, 'money_transfer', p_id, p_user);
end $$;

create function receive_money_transfer(p_id bigint, p_date date, p_user uuid) returns void language plpgsql as $$
declare t money_transfers;
begin
  update money_transfers set status = 'received', received_date = p_date where id = p_id and status = 'in_transit' returning * into t;
  if not found then raise exception 'transfer % is not in transit', p_id using errcode = 'P0001'; end if;
  perform cash_move(t.to_box, (select id from shifts where box_id = t.to_box and status = 'open'),
                    'transfer_in', t.amount_piasters, p_date, 'money_transfer', p_id, p_user);
end $$;

create view money_in_transit as
select id, from_box, to_box, amount_piasters, sent_date from money_transfers where status = 'in_transit';
```

Bank to bank at once: call `send_money_transfer` and `receive_money_transfer` in the same transaction. This replaces a one-sided `deposit_to_bank` movement: a deposit is a transfer from the drawer to the bank account. If the bank counts less than was sent, receive the transfer in full and record the difference as a shortage with a reason (an over/short movement in the bank account with a manager's approval), the same way as a shift variance.

Tested: drawer 10,000.00 → send 8,000.00 to the bank → drawer 2,000.00, in transit 8,000.00, bank 0 → receive → bank 8,000.00, nothing in transit, both mismatch views empty; sending 5,000.00 from a 2,000.00 drawer → refused; bank A → bank B in one transaction → both balances right; editing a received transfer → refused.

## 3. Bank reconciliation: statement lines matched to movements

**What goes wrong:** "match" is done by editing the posted receipt's amount to what the bank shows, or by adding a `reconciled` column to posted rows. The immutability trigger refuses it, so the trigger gets disabled.

**Rules**
- Import the bank statement into **its own table**, idempotent by a key built from the bank's file (account, date, bank reference, amount, line number), so importing the same file twice adds nothing.
- A **match** is a row in `bank_matches(statement_line, movement, amount)`: one line can match several movements (one deposit of three receipts) and the other way round. The same account and the same sign are required, and the matched amounts can't exceed the line or the movement. **Posted rows are never edited.**
- A fee, interest or a transfer that appears only on the statement becomes **a new document** (a `bank_fee` movement or a receipt from the customer it belongs to), then it is matched.
- **Reconciliation as of a date:** bank statement balance = book balance − movements not yet on the statement + statement lines not yet in the books. Show both lists; when they're empty, the two balances are equal.
- Undoing a match deletes the match row (it is not money), with the user and time in the audit log.

```sql
create table bank_statement_lines (
  id              bigint generated always as identity primary key,
  account_id      bigint not null references cash_boxes,          -- a kind = 'bank' account
  line_date       date not null,
  amount_piasters bigint not null check (amount_piasters <> 0),  -- + money in, - money out, as the bank shows it
  description     text,
  bank_ref        text,
  import_key      text not null unique                            -- from the bank file; a re-import is skipped
);
create table bank_matches (
  id                bigint generated always as identity primary key,
  statement_line_id bigint not null references bank_statement_lines,
  movement_id       bigint not null references cash_movements,
  amount_piasters   bigint not null check (amount_piasters > 0),
  matched_by        uuid not null,
  matched_at        timestamptz not null default now()
);

create function match_bank_line(p_line bigint, p_movement bigint, p_amount bigint, p_user uuid) returns void language plpgsql as $$
declare l bank_statement_lines; m cash_movements;
begin
  select * into l from bank_statement_lines where id = p_line for update;   -- locks serialize two matches on the same line
  select * into m from cash_movements where id = p_movement for update;      -- and on the same movement (no update trigger fires)
  if l.id is null or m.id is null then raise exception 'line or movement not found' using errcode = 'P0001'; end if;
  if l.account_id <> m.box_id then raise exception 'different accounts' using errcode = 'P0001'; end if;
  if sign(l.amount_piasters) <> sign(m.amount_piasters) then raise exception 'money in vs money out' using errcode = 'P0001'; end if;
  if p_amount + coalesce((select sum(amount_piasters) from bank_matches where statement_line_id = p_line), 0) > abs(l.amount_piasters) then
    raise exception 'more than the statement line' using errcode = 'P0001';
  end if;
  if p_amount + coalesce((select sum(amount_piasters) from bank_matches where movement_id = p_movement), 0) > abs(m.amount_piasters) then
    raise exception 'more than the movement' using errcode = 'P0001';
  end if;
  insert into bank_matches (statement_line_id, movement_id, amount_piasters, matched_by) values (p_line, p_movement, p_amount, p_user);
end $$;

-- the two lists of a reconciliation as of a date (signed amounts still unmatched)
create function bank_reconciliation(p_account bigint, p_as_of date)
returns table (side text, ref_id bigint, item_date date, open_piasters bigint) language sql stable as $$
  select 'books only', m.id, m.movement_date,
         m.amount_piasters - sign(m.amount_piasters) * coalesce((select sum(x.amount_piasters) from bank_matches x where x.movement_id = m.id), 0)::bigint
    from cash_movements m where m.box_id = p_account and m.movement_date <= p_as_of
  union all
  select 'statement only', l.id, l.line_date,
         l.amount_piasters - sign(l.amount_piasters) * coalesce((select sum(x.amount_piasters) from bank_matches x where x.statement_line_id = l.id), 0)::bigint
    from bank_statement_lines l where l.account_id = p_account and l.line_date <= p_as_of
$$;
-- statement balance = book balance - sum('books only') + sum('statement only'); rows with open_piasters = 0 are fully matched
```

Tested: book movements +8,000.00 (transfer), +3,000.00 and +2,000.00 (two customer transfers), −1,500.00 (supplier payment); statement lines +8,000.00, +5,000.00 (the two customer transfers in one line), −25.00 (fee, statement only). Matching 3,000.00 and 2,000.00 to the 5,000.00 line → fine; a third match on it → refused; matching a money-in line to the payment → refused; then the fee is posted as a `bank_fee` movement and matched. Result: book 11,475.00, books-only −1,500.00 (the payment not yet on the statement), statement 12,975.00 = 11,475.00 + 1,500.00. The same import key twice → `on conflict do nothing` skipped it.

## 4. A general ledger, only at Group level

Most businesses here don't need one: their accountant takes the monthly export into their own software. Build it only at **Group level or when the accountant asks for full accounts inside the system**, and agree the chart of accounts and the mapping with the accountant; don't invent them.

**Rules**
- **One mapping table** from document type to accounts. Journal lines are written **only by the posting function**, from that mapping, in the same transaction as the document. No screen writes journal lines, and no screen has its own `if` chain of accounts.
- **Every entry balances and has at least two lines**: sum of debits = sum of credits, checked by deferred constraint triggers on the lines and on the entry, so a half-written entry or an empty header fails at commit.
- Lines are append-only. Cancelling a document posts a **reversing entry dated today**, never a delete.
- Accounts have a type (asset, liability, equity, income, expense). The trial balance is a sum per account as of a Cairo date. **The balance sheet adds the current period's profit** (income − expenses not yet closed into retained earnings) to equity, and assets = liabilities + equity is a nightly check.
- A document with several parts (an invoice with VAT and cost of sales, a sale with bank financing and a commission) needs more than one mapping row; the shape below has one pair per type. Extend it with the accountant.

```sql
create table accounts (code text primary key, name text not null,
  type text not null check (type in ('asset','liability','equity','income','expense')));
create table gl_mapping (doc_type text primary key,
  debit_account text not null references accounts, credit_account text not null references accounts);
create table journal_entries (
  id          bigint generated always as identity primary key,
  document_id bigint not null references documents,
  entry_date  date not null,
  created_at  timestamptz not null default now()
);
create table journal_lines (
  id       bigint generated always as identity primary key,
  entry_id bigint not null references journal_entries,
  account  text not null references accounts,
  debit    bigint not null default 0 check (debit >= 0),
  credit   bigint not null default 0 check (credit >= 0),
  check ((debit = 0) <> (credit = 0))
);
create trigger journal_entries_guard before insert or update or delete on journal_entries
  for each row execute function append_only_dated('entry_date');
create trigger journal_lines_guard before update or delete on journal_lines for each row execute function append_only();

create function check_entry_balanced() returns trigger language plpgsql as $$
begin
  if (select sum(debit) - sum(credit) from journal_lines where entry_id = new.entry_id) <> 0 then
    raise exception 'journal entry % does not balance', new.entry_id using errcode = 'P0001';
  end if;
  return null;
end $$;
create constraint trigger journal_balanced after insert on journal_lines
  deferrable initially deferred for each row execute function check_entry_balanced();

-- an entry header with no lines (or one) never reaches the line trigger: check the header at commit too
create function check_entry_has_lines() returns trigger language plpgsql as $$
begin
  if (select count(*) from journal_lines where entry_id = new.id) < 2 then
    raise exception 'journal entry % needs at least two lines', new.id using errcode = 'P0001';
  end if;
  return null;
end $$;
create constraint trigger journal_has_lines after insert on journal_entries
  deferrable initially deferred for each row execute function check_entry_has_lines();

-- called at the end of post_document (p_sign 1, the document date) and cancel_document (p_sign -1, cairo_today())
create function post_journal(p_doc bigint, p_date date, p_sign int) returns void language plpgsql as $$
declare d documents; m gl_mapping; e bigint;
begin
  select * into d from documents where id = p_doc;
  select * into m from gl_mapping where doc_type = d.doc_type;
  if not found then raise exception 'no account mapping for %: ask the accountant', d.doc_type using errcode = 'P0001'; end if;
  insert into journal_entries (document_id, entry_date) values (p_doc, p_date) returning id into e;
  insert into journal_lines (entry_id, account, debit, credit) values
    (e, case when p_sign > 0 then m.debit_account else m.credit_account end, d.amount_piasters, 0),
    (e, case when p_sign > 0 then m.credit_account else m.debit_account end, 0, d.amount_piasters);
end $$;

-- trial balance and the balance-sheet check as of a Cairo date
select a.type, a.code, sum(l.debit) as debit, sum(l.credit) as credit
  from journal_lines l join journal_entries j on j.id = l.entry_id join accounts a on a.code = l.account
 where j.entry_date <= date '2026-12-31' group by a.type, a.code order by a.code;
select coalesce(sum(l.debit - l.credit) filter (where a.type = 'asset'), 0)                       as assets,
       coalesce(sum(l.credit - l.debit) filter (where a.type in ('liability','equity')), 0)       as liabilities_and_equity,
       coalesce(sum(l.credit - l.debit) filter (where a.type in ('income','expense')), 0)         as current_profit
  from journal_lines l join journal_entries j on j.id = l.entry_id join accounts a on a.code = l.account
 where j.entry_date <= date '2026-12-31';
-- nightly: assets = liabilities_and_equity + current_profit
```

Tested: an entry with a debit of 1,000.00 and a credit of 999.99 → refused at `commit`; an entry header with no lines → refused at `commit`; a posted invoice and receipt through `post_journal` → balanced entries, and a cancel → a reversing entry dated today; assets = liabilities and equity + current profit.

## 5. Fixed assets, cost centers and the cash flow statement (Group level only)

These are the accountant's decisions. Build them only at Group level or when the accountant asks, and take the method, useful lives, accounts and classification from the accountant; don't invent them, and don't state tax depreciation rules (ask the accountant).

- **Fixed assets:** a register (the asset, the purchase document it came from, cost in piasters, date in service, useful life in months, residual value, method, all set by the accountant). Depreciation is **one posted depreciation document per month**, dated the month's last day, one line per asset; straight-line = (cost − residual) ÷ months in integer piasters with the remainder in the last month (the installment split in `cheques-installments-financing.md` §2), posted to the journal through the mapping like any document. Nothing is recomputed in place: a change of life or method applies from the next month, and selling or scrapping an asset is its own document.
- **Cost centers:** a dimension column (`cost_center_id`) on document lines and journal lines, filled at posting, so reports can group by it. Not separate ledgers or separate companies.
- **Cash flow statement:** built from the journal's cash and bank accounts, each movement classified by the account on the other side, or produced by the accountant's own software from the export. Agree the classification with the accountant.
