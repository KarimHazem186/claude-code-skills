# Bank accounts, transfers between accounts, bank reconciliation, and a general ledger (Group level)

Read this when the business keeps money in bank accounts (transfers from customers or a financing bank, cleared cheques, supplier payments by transfer), moves money between cash boxes and bank accounts or between branches, wants to match the bank statement against the system (تسوية بنكية), takes card, wallet, gateway or courier COD money that a provider settles later net of a fee (§3b), runs several companies in one system (§6), closes the year (§7), or, at Group level only, wants journal entries, a trial balance and a balance sheet inside the system, fixed assets and depreciation, cost centers or a cash flow statement. It builds on `stock-cash-and-reports.md` §4 (`cash_boxes`, `cash_movements`, `cash_move`, shifts) and `documents-and-balances.md`.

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

## 3b. Clearing accounts: card, wallet, gateway and courier money that arrives later

**What goes wrong:** card terminal, gateway (Paymob, Kashier), wallet merchant account and courier COD money "never enters the drawer", and it goes nowhere else either. The provider later pays one bank line **net of its fee** (MDR, courier fee). Bank reconciliation can't match that line to anything, the fees are never booked (profit is overstated), and nothing shows how much the provider still owes the shop.

**Rules**
- Each provider or courier that pays you later is a money account with **`kind = 'clearing'`** (one per card bank, gateway, wallet account, courier). A sale or customer receipt paid that way is a `cash_move` **into its clearing account at the gross amount**, with no shift (`p_shift = null`). A refund through the provider is a negative movement there.
- **The settlement report posts once:** each sale and refund it covers is listed (by transaction id or tracking number, saved in `clearing_settlement_items`, each movement settled once), then **one `provider_fee` movement** for the fee and **one transfer clearing → bank for the net**, all in one transaction. The report's gross − fee must equal its net, or nothing posts. The fee is an expense in the reports and the accountant's export (`provider_fee` movements by month).
- **The clearing balance is what the provider still owes you.** A clearing account may go negative (a refund the provider will net from the next payout); a drawer or bank account still can't.
- **Alert** when an unsettled movement is older than the provider's usual settlement time (`settle_days` per account, e.g. 2 days for cards, the courier's cycle); ask the provider for the actual terms, don't assume them.
- Bank reconciliation (§3) then matches the single bank line to the transfer's `transfer_in` movement. A chargeback, a reserve held back or a payout that doesn't match the report is its own document with a reason, never an edit; disputes and provider APIs belong to `payments-engineer`, the courier's per-order report to `store-engineer`.

```sql
alter table cash_boxes add column settle_days int;   -- clearing accounts: expected days to settlement (from the provider)

create table clearing_settlements (
  id             bigint generated always as identity primary key,
  clearing_box   bigint not null references cash_boxes,
  bank_box       bigint not null references cash_boxes,
  provider_ref   text not null,                       -- the provider's payout / settlement id
  settled_date   date not null,
  gross_piasters bigint not null,
  fee_piasters   bigint not null check (fee_piasters >= 0),
  net_piasters   bigint not null check (net_piasters > 0),
  transfer_id    bigint references money_transfers,
  created_by     uuid not null,
  unique (clearing_box, provider_ref),                 -- the same report twice is refused
  check (gross_piasters - fee_piasters = net_piasters)
);
create table clearing_settlement_items (
  settlement_id bigint not null references clearing_settlements,
  movement_id   bigint not null unique references cash_movements   -- each sale or refund is settled once
);
create trigger clearing_settlements_guard before update or delete on clearing_settlements for each row execute function append_only();
create trigger clearing_items_guard before update or delete on clearing_settlement_items for each row execute function append_only();

create function post_clearing_settlement(p_clearing bigint, p_bank bigint, p_ref text, p_date date,
                                         p_fee bigint, p_net bigint, p_movements bigint[], p_user uuid)
returns bigint language plpgsql as $$
declare gross bigint; n int; s_id bigint; t_id bigint;
begin
  perform 1 from cash_boxes where id = p_clearing and kind = 'clearing' for update;
  if not found then raise exception 'box % is not a clearing account', p_clearing using errcode = 'P0001'; end if;
  if not exists (select 1 from cash_boxes where id = p_bank and kind = 'bank') then raise exception 'box % is not a bank account', p_bank using errcode = 'P0001'; end if;
  select coalesce(sum(amount_piasters), 0), count(*) into gross, n
    from cash_movements where id = any(p_movements) and box_id = p_clearing and kind in ('sale','refund','receipt');
  if n <> cardinality(p_movements) then raise exception 'some movements are not sales or refunds of this clearing account' using errcode = 'P0001'; end if;
  if gross - p_fee <> p_net then
    raise exception 'report does not add up: gross % - fee % <> net %', gross, p_fee, p_net using errcode = 'P0001';
  end if;
  insert into money_transfers (from_box, to_box, amount_piasters, created_by, note)
  values (p_clearing, p_bank, p_net, p_user, 'settlement ' || p_ref) returning id into t_id;
  insert into clearing_settlements (clearing_box, bank_box, provider_ref, settled_date, gross_piasters, fee_piasters, net_piasters, transfer_id, created_by)
  values (p_clearing, p_bank, p_ref, p_date, gross, p_fee, p_net, t_id, p_user) returning id into s_id;
  insert into clearing_settlement_items select s_id, unnest(p_movements);   -- unique movement_id: settled twice → refused
  if p_fee > 0 then perform cash_move(p_clearing, null, 'provider_fee', -p_fee, p_date, 'clearing_settlement', s_id, p_user); end if;
  perform send_money_transfer(t_id, p_date, p_user);      -- clearing → bank for the net, in this same transaction
  perform receive_money_transfer(t_id, p_date, p_user);
  return s_id;
end $$;

-- what each provider still owes, and what is late
create view clearing_unsettled as
select m.box_id, b.name, m.id as movement_id, m.movement_date, m.amount_piasters,
       cairo_today() - m.movement_date as days_waiting, (cairo_today() - m.movement_date) > coalesce(b.settle_days, 2) as late
  from cash_movements m join cash_boxes b on b.id = m.box_id and b.kind = 'clearing'
 where m.kind in ('sale','refund','receipt')
   and not exists (select 1 from clearing_settlement_items i where i.movement_id = m.id);
```

Tested: three card sales of 1,000.00, 2,000.00 and 500.00 into a card clearing account → clearing 3,500.00; a refund of 500.00 → 3,000.00; a settlement of all four with fee 75.00 and net 2,925.00 → clearing 0, bank +2,925.00, one `provider_fee` −75.00, `clearing_unsettled` empty; a report whose gross − fee ≠ net → refused; settling one of those sales again → refused; a card refund larger than the clearing balance → allowed (negative clearing) while the same on a drawer → refused; the bank statement line of 2,925.00 matches the `transfer_in` movement.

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

## 6. Several companies in one system (Group level)

**What goes wrong:** two sister companies share one warehouse and one system, so their sales, stock and cash mix; a sale from one to the other is done as a "stock transfer", so neither company's books show the sale or the debt; and the consolidated report counts the same goods twice.

**Rules**
- **Every branch belongs to one company** (`branches.company_id`), so every cash box, bank account, stock row and document belongs to one company through its branch. A shared warehouse is a branch of the company that owns the stock; the other company buys from it.
- **Separate per company:** tax number, the sales-invoice series (`store-engineer`; the tax authority sees one series per taxpayer), back-office numbering (already per branch), **the lock date** (one company may be closed while the other is not) and, at Group level, the chart of accounts and journal.
- **Staff access per company** (and per branch inside it) comes from the session and the staff row, like branch scoping (`admin-dashboard`).
- **A sale between sister companies is a sale in one and a purchase in the other**, never a stock transfer: an invoice in company A to a customer that is company B (`parties.sister_company_id`), and a supplier invoice in company B from a supplier that is company A, posted together and linked by one `intercompany_ref`. Prices between them are the accountant's decision.
- **Consolidated reports exclude intercompany documents** (sales, purchases, receivables and payables between sister companies), and stock moved between them is counted once.

```sql
create table companies (id bigint generated always as identity primary key, code text not null unique, name text not null, tax_number text);
alter table branches add column company_id bigint references companies;        -- set for every branch, then make it not null
alter table parties  add column sister_company_id bigint references companies;  -- this customer or supplier is another company of the group
alter table documents add column intercompany_ref text;                          -- the same value on the sale in A and the purchase in B
create table company_lock_dates (company_id bigint primary key references companies, lock_date date not null);

-- consolidated sales of the group between two Cairo dates: intercompany invoices left out
create function group_sales(p_from date, p_to date) returns table (company text, sales_piasters bigint) language sql stable as $$
  select c.code, coalesce(sum(d.amount_piasters), 0)::bigint
    from documents d join branches b on b.id = d.branch_id join companies c on c.id = b.company_id
    join parties p on p.id = d.party_id
   where d.doc_type in ('invoice','opening_invoice') and d.status = 'posted' and p.sister_company_id is null
     and d.document_date between p_from and p_to
   group by c.code
$$;
```

For a lock date per company, the guards read `greatest(settings.lock_date, company_lock_dates.lock_date)` for the document's branch → company instead of the single `settings` row; change every guard that reads `lock_date` in the same migration and test each one. Tested: `group_sales` with a 10,000.00 sale from company A to an outside customer and a 4,000.00 sale from A to sister company B → A 10,000.00 (the intercompany sale is left out); the per-company lock date in the guards was **not** run here.

## 7. Year-end closing (آخر السنة)

Closing a year is a checklist with the accountant, not a button that deletes or rewrites anything. Agree each step and the dates with the accountant (fiscal year vs calendar year, what they need before they file).

1. **Count the stock dated the last day of the year** (a count document per branch, `inventory-and-staff-extras.md` §3), posted with its adjustments and approvals.
2. **The accountant's adjustments as documents** dated in the year (accruals, write-offs, provisions, depreciation): new documents with a reason, never edits.
3. **Reconcile:** every bank account (§3), clearing account (§3b), cash box, customer and supplier balances (`balance_mismatches` empty), cheques in hand and in transit.
4. **Set the lock date to the year end** (per company at Group level), by the owner or the accountant's role, audited.
5. **At Group level, one closing journal entry** (from a posted `year_close` document; add that type to the document types and the mapping with the accountant) moves income and expense balances to retained earnings, balanced like any entry; balances of assets, liabilities and equity carry into the new year by themselves (they are sums, nothing is copied).
6. **New number series start by themselves** (the counters are per year); check the first document of the new year has number 000001.
7. **Archive the year-end export** (documents, trial balance, aging, stock valuation as of the last day) where the app can't change it; how many years to keep it: ask the accountant, don't state it.
