# Payouts, bank salary files, statutory outputs, go-live and the final settlement

Read this before writing or reviewing how salaries leave the company (bank salary files, cash payroll sheets, payroll cards or wallets), employee bank-detail changes, returned salaries, control totals between payslips, payout files and the books, statutory payroll outputs and their calendar, year-end, moving to the system in the middle of a year (year-to-date balances, a parallel run against the old Excel), or an employee leaving (the final settlement worksheet). The run, its states and the rule tables are in `payroll-run-and-rules.md`; this file's SQL **runs after that file's SQL** (it replaces two hook functions defined there).

The SQL below was run on Postgres 16 (a throwaway container) on top of `payroll-run-and-rules.md`, including: a bank-detail change approved by its requester (refused), a run approved by someone who requested a bank-detail change in it (refused), a bank file from a run that isn't released (refused), a bank payslip with no approved bank details (refused), a second file for the same run while the first is live (refused: nothing left to reserve), replacing the stored file content (refused), voiding by the person who asked for the void (refused), un-releasing the run while a file is live (refused), void with a second approver then un-release (allowed), a new file after the void (the same lines reserved again), a line released by a direct update or deleted without a void (refused, and a second file still refused), a void after the bank paid a line (refused), a returned salary re-issued for exactly the settled amount (a different amount refused), marking the run paid with a cash payslip not yet signed for (refused), the control totals matching, and a duplicate-payment query finding a payslip in two live files when the reservation index and the line guard were dropped (simulating the old code). File layouts for real banks were **not** tested and are never invented here.

**Never invent a bank file layout, a statutory form, a deadline or a legal formula.** The layout comes from the company's bank (its specification or sample file); form names, fields and deadlines from the accountant and the official source; end-of-service and leave-pay formulas from the lawyer or accountant as dated rule rows. Examples below use example values only.

---

## 1. Bank details: maker-checker and a cut-off

**What goes wrong:** an HR admin (or a hijacked account) changes an employee's IBAN to their own the day before payroll and also approves the run; a "please update my bank account" email is applied by phone; the change lands after the file was generated and nobody knows which account was paid.

**Rules**
- **A bank-detail change is a request approved by a second person** (`requested_by` ≠ `approved_by`), with a check of the account holder's name with the employee where the bank allows it; the employee is notified of the change on a channel they already had (`notifications-engineer`).
- **It applies from the first run after the cut-off** (`effective_from_period`); the file uses the approved details in force for the run's period, and each file line records which detail row it used.
- **Whoever requested or approved a bank-detail change for an employee in the run can't approve or release that run** (the `approver_conflict` hook below).
- The account number is **encrypted in the application** (AES-256-GCM with a random IV per value and a versioned key from the environment or a KMS, never a database function with the key in the SQL text; `security-engineer` owns the mechanics) and shown masked (last 4). Revealing it is permission-checked and audited (`admin-dashboard`).

```sql
create table bank_details (
  id                    bigint generated always as identity primary key,
  employee_id           bigint not null references employees,
  bank_code             text   not null,
  account_ciphertext    text   not null,                       -- encrypted by the app, never by the DB
  account_last4         text   not null check (account_last4 ~ '^[0-9A-Za-z]{4}$'),
  status                text   not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by          text   not null,
  requested_at          timestamptz not null default now(),
  approved_by           text,
  approved_at           timestamptz,
  effective_from_period date,                                    -- first run period it applies to
  check (approved_by is null or approved_by <> requested_by),
  check (status <> 'approved' or (approved_by is not null and effective_from_period is not null))
);
create unique index one_pending_bank_detail on bank_details (employee_id) where status = 'pending';

-- the approved details in force for a period
create function bank_detail_for(p_employee bigint, p_period date) returns bank_details language sql stable as $$
  select * from bank_details where employee_id = p_employee and status = 'approved' and effective_from_period <= p_period
   order by effective_from_period desc, approved_at desc limit 1
$$;

-- replaces the hook in payroll-run-and-rules.md: salary changes AND bank-detail changes
create or replace function approver_conflict(p_run bigint, p_user text) returns text language sql stable as $$
  select case
    when exists (select 1 from salary_packages sp join payslips ps on ps.employee_id = sp.employee_id and ps.run_id = p_run
                  where (sp.created_by = p_user or sp.approved_by = p_user) and sp.created_at > last_run_approval(p_run))
      then 'you created or approved a salary change for an employee in this run'
    when exists (select 1 from bank_details b join payslips ps on ps.employee_id = b.employee_id and ps.run_id = p_run
                  where (b.requested_by = p_user or b.approved_by = p_user) and b.requested_at > last_run_approval(p_run))
      then 'you requested or approved a bank-detail change for an employee in this run'
  end
$$;
```

---

## 2. The bank salary file: reserve, store, re-download, void

**What goes wrong:** "regenerate file" builds a new file from the same run, both files are uploaded to the bank, and part of the company is paid twice; the file is rebuilt after a salary was edited, so it no longer matches the payslips; nobody can prove which file went to the bank; a file is deleted to "start over".

**Rules**
- **Files come only from a `released` run.** Generating a file **reserves its lines**: one live line per payslip (a partial unique index), so a second file for the same payslips is refused.
- **The file's bytes and their SHA-256 are stored once**; **re-download returns the identical stored file** (same hash), never a rebuild. Show the hash and the control totals on the screen the uploader uses, so they can compare with the bank portal.
- **A new file only after voiding the old one**, with a reason, **requested by one person and approved by another**; voiding releases its lines. A file whose lines the bank already paid can't be voided (that is a return or an adjustment, not a void).
- **No revoke, un-release, recalculate or cancel of the run while a non-void file or a cash payout exists** (the `payroll_run_has_live_payout` hook below).
- **The layout is the bank's** (fixed width, CSV or the bank's portal template, header and trailer, control totals, value date); get the specification or a sample from the bank and test one small file with them first. Upload to the bank (portal or host-to-host) and any file encryption the bank requires follow the bank's instructions; generated files live in private storage with short-lived links, and downloads are logged.
- **Payroll cards and wallets** are payout methods to confirm with the bank or provider (their own file or API); **paying salaries from the app through a payment gateway** is `payments-engineer`'s area.

```sql
create table bank_files (
  id                bigint generated always as identity primary key,
  run_id            bigint not null references payroll_runs,
  bank_code         text   not null,
  status            text   not null default 'generated' check (status in ('generated','void')),
  line_count        int    not null default 0,
  total_piasters    bigint not null default 0,
  content           bytea,                                       -- the exact bytes sent to the bank, stored once
  sha256            text,
  generated_by      text   not null,
  generated_at      timestamptz not null default now(),
  void_reason       text,
  void_requested_by text,
  void_approved_by  text,
  voided_at         timestamptz,
  check (void_approved_by is null or void_approved_by <> void_requested_by),
  check (status <> 'void' or (length(trim(void_reason)) >= 5 and void_approved_by is not null))
);
create table bank_file_lines (
  id              bigint generated always as identity primary key,
  file_id         bigint not null references bank_files,
  payslip_id      bigint not null references payslips,
  bank_detail_id  bigint not null references bank_details,
  amount_piasters bigint not null check (amount_piasters > 0),
  active          boolean not null default true,
  result          text not null default 'pending' check (result in ('pending','paid','returned'))
);
create unique index one_live_line_per_payslip on bank_file_lines (payslip_id) where active;

-- lines are never deleted or rewritten; they are released only by voiding their file; results only move forward
create function guard_bank_file_line() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'bank file lines are never deleted: void the file' using errcode = 'P0001'; end if;
  if (new.file_id, new.payslip_id, new.bank_detail_id, new.amount_piasters) is distinct from (old.file_id, old.payslip_id, old.bank_detail_id, old.amount_piasters) then
    raise exception 'bank file line % is fixed', old.id using errcode = 'P0001';
  end if;
  if new.active is distinct from old.active
     and (new.active or (select status from bank_files where id = old.file_id) <> 'void') then
    raise exception 'a line is released only by voiding its file (with a second approver)' using errcode = 'P0001';
  end if;
  if new.result is distinct from old.result and not (old.result = 'pending' and new.result in ('paid','returned')) then
    raise exception 'line result can only move from pending to paid or returned' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger bank_file_lines_guard before update or delete on bank_file_lines for each row execute function guard_bank_file_line();

create function guard_bank_file() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'bank files are never deleted: void them' using errcode = 'P0001'; end if;
  if old.content is not null and (new.content is distinct from old.content or new.sha256 is distinct from old.sha256) then
    raise exception 'bank file % is stored once: re-download it, or void it and generate a new one', old.id using errcode = 'P0001';
  end if;
  if old.status = 'void' and new.status <> 'void' then raise exception 'a void file stays void' using errcode = 'P0001'; end if;
  if (new.run_id, new.bank_code, new.line_count, new.total_piasters, new.generated_by)
     is distinct from (old.run_id, old.bank_code, old.line_count, old.total_piasters, old.generated_by)
     and coalesce(current_setting('payroll.bank_file', true), '') <> old.id::text then
    raise exception 'bank file % header is fixed', old.id using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger bank_files_guard before update or delete on bank_files for each row execute function guard_bank_file();

-- reserve the lines of a released run for one bank; the app then builds the bank's layout and calls store_bank_file
create function generate_bank_file(p_run bigint, p_bank text, p_user text) returns bigint language plpgsql as $$
declare r payroll_runs; f bigint; missing int;
begin
  select * into r from payroll_runs where id = p_run for update;               -- one generation per run at a time
  if r.status <> 'released' then raise exception 'bank files come only from a released run (it is %)', r.status using errcode = 'P0001'; end if;
  select count(*) into missing from payslips p
   where p.run_id = p_run and p.payout_method = 'bank' and p.net_piasters > 0 and (bank_detail_for(p.employee_id, r.period)).id is null;
  if missing > 0 then raise exception '% bank payslip(s) have no approved bank details for this period', missing using errcode = 'P0001'; end if;
  insert into bank_files (run_id, bank_code, generated_by) values (p_run, p_bank, p_user) returning id into f;
  insert into bank_file_lines (file_id, payslip_id, bank_detail_id, amount_piasters)
  select f, p.id, d.id, p.net_piasters
    from payslips p cross join lateral bank_detail_for(p.employee_id, r.period) d
   where p.run_id = p_run and p.payout_method = 'bank' and p.net_piasters > 0 and d.bank_code = p_bank
     and not exists (select 1 from bank_file_lines l where l.payslip_id = p.id and l.active);
  if not found then raise exception 'nothing left to pay for bank % in run %: re-download the existing file', p_bank, p_run using errcode = 'P0001'; end if;
  perform set_config('payroll.bank_file', f::text, true);
  update bank_files set line_count = (select count(*) from bank_file_lines where file_id = f),
                        total_piasters = (select sum(amount_piasters) from bank_file_lines where file_id = f)
   where id = f;
  perform set_config('payroll.bank_file', '', true);
  return f;
end $$;

-- store the exact bytes once (the app computed the layout and the hash)
create function store_bank_file(p_file bigint, p_content bytea) returns text language plpgsql as $$
declare h text := encode(sha256(p_content), 'hex');
begin
  update bank_files set content = p_content, sha256 = h where id = p_file and content is null and status = 'generated';
  if not found then raise exception 'file % is already stored or void: re-download it', p_file using errcode = 'P0001'; end if;
  return h;
end $$;

create function request_bank_file_void(p_file bigint, p_reason text, p_user text) returns void language plpgsql as $$
begin
  update bank_files set void_reason = p_reason, void_requested_by = p_user
   where id = p_file and status = 'generated' and void_requested_by is null and length(trim(p_reason)) >= 5;
  if not found then raise exception 'file % can''t be asked to void (already void, already asked, or no reason)', p_file using errcode = 'P0001'; end if;
end $$;

create function approve_bank_file_void(p_file bigint, p_user text) returns void language plpgsql as $$
declare f bank_files;
begin
  select * into f from bank_files where id = p_file for update;
  if f.status <> 'generated' or f.void_requested_by is null then raise exception 'no void request on file %', p_file using errcode = 'P0001'; end if;
  if f.void_requested_by = p_user then raise exception 'a second person must approve the void' using errcode = 'P0001'; end if;
  if exists (select 1 from bank_file_lines where file_id = p_file and result <> 'pending') then
    raise exception 'the bank already paid or returned lines of file %: handle returns, don''t void', p_file using errcode = 'P0001';
  end if;
  update bank_files set status = 'void', void_approved_by = p_user, voided_at = now() where id = p_file;
  update bank_file_lines set active = false where file_id = p_file;
end $$;
```

---

## 3. Cash payroll, returned salaries and the paid state

**Rules**
- **Cash salaries** are paid from a **cash payroll sheet** printed from the released run: one line per employee with the net, and the employee's signature (or thumbprint) on receipt; the signed sheet (scanned, private storage) is the proof. Each payment is recorded once (`cash_payouts`, unique per payslip) by the person who handed it out. The cash itself leaves a cash box in the books (`erp-engineer`).
- **A returned salary** (closed account, wrong number) is marked `returned` from the bank's return report and **re-issued for exactly the amount that was in the settled file** (not a recalculated net), by cash or in a later file after the bank details are corrected; a re-issue happens once per returned line.
- **A run becomes `paid` only when every bank line has the bank's result and every cash payslip has a signed payout**; then `locked`.

```sql
create table cash_payouts (
  payslip_id      bigint primary key references payslips,          -- once per payslip
  amount_piasters bigint not null check (amount_piasters > 0),
  paid_by         text not null,
  paid_at         timestamptz not null default now(),
  signed_sheet_path text not null                                  -- the scanned signed sheet, private storage
);
create table payout_reissues (
  line_id         bigint primary key references bank_file_lines,   -- one re-issue per returned line
  method          text not null check (method in ('cash','bank')),
  amount_piasters bigint not null,
  reissued_by     text not null,
  reissued_at     timestamptz not null default now()
);
create function guard_reissue() returns trigger language plpgsql as $$
declare l bank_file_lines;
begin
  select * into l from bank_file_lines where id = new.line_id;
  if l.result <> 'returned' then raise exception 'only a returned line can be re-issued' using errcode = 'P0001'; end if;
  if new.amount_piasters <> l.amount_piasters then
    raise exception 're-issue the settled amount % piasters, not %', l.amount_piasters, new.amount_piasters using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger payout_reissues_guard before insert or update on payout_reissues for each row execute function guard_reissue();

-- replaces the hook in payroll-run-and-rules.md
create or replace function payroll_run_has_live_payout(p_run bigint) returns boolean language sql stable as $$
  select exists (select 1 from bank_files where run_id = p_run and status <> 'void')
      or exists (select 1 from cash_payouts c join payslips p on p.id = c.payslip_id where p.run_id = p_run)
$$;

-- a run is paid only when every payout is accounted for
create function guard_run_paid() returns trigger language plpgsql as $$
begin
  if new.status = 'paid' and old.status <> 'paid' and exists (
       select 1 from payslips p where p.run_id = new.id and p.net_piasters > 0 and (
         (p.payout_method = 'bank' and not exists (select 1 from bank_file_lines l where l.payslip_id = p.id and l.active and l.result <> 'pending'))
      or (p.payout_method = 'cash' and not exists (select 1 from cash_payouts c where c.payslip_id = p.id))
      or (p.payout_method in ('wallet','card'))                       -- add their confirmation table before using them
       )) then
    raise exception 'run % still has unpaid or unconfirmed payslips', new.id using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger payroll_runs_paid before update of status on payroll_runs for each row execute function guard_run_paid();
```

---

## 4. Control totals and duplicate checks

**Rules**
- **Payslips ↔ files ↔ books:** the sum of bank payslip nets equals the sum of live file lines and the files' header totals; cash payslips equal the cash payouts; gross, deductions and employer costs equal the payroll journal the books receive (`erp-engineer` posts it). Show the totals before release, before upload and after the bank's result.
- **Before any data change after a "paid twice" report, run read-only queries** (below): payslips in more than one live file or paid both in cash and by bank, and files generated for the same run; show counts and totals (no names or account numbers), then act with the user's yes. **Getting money back is the business's step with the bank and the employees**; the app never contacts them by itself.

```sql
-- control totals for one run
create view run_control_totals as
select r.id as run_id,
       (select coalesce(sum(net_piasters), 0) from payslips where run_id = r.id and payout_method = 'bank')                       as bank_payslips,
       (select coalesce(sum(l.amount_piasters), 0) from bank_file_lines l join bank_files f on f.id = l.file_id
         where f.run_id = r.id and l.active)                                                                                       as live_file_lines,
       (select coalesce(sum(total_piasters), 0) from bank_files where run_id = r.id and status <> 'void')                          as live_file_headers,
       (select coalesce(sum(net_piasters), 0) from payslips where run_id = r.id and payout_method = 'cash')                       as cash_payslips,
       (select coalesce(sum(c.amount_piasters), 0) from cash_payouts c join payslips p on p.id = c.payslip_id where p.run_id = r.id) as cash_paid
  from payroll_runs r;

-- read-only: payslips that may have been paid twice (several live lines, or bank and cash)
select l.payslip_id, count(*) filter (where l.active) as live_lines,
       count(*) as all_lines, bool_or(c.payslip_id is not null) as also_cash, sum(l.amount_piasters) filter (where l.active) as live_amount
  from bank_file_lines l left join cash_payouts c on c.payslip_id = l.payslip_id
 group by l.payslip_id
having count(*) filter (where l.active) > 1 or (count(*) filter (where l.active) >= 1 and bool_or(c.payslip_id is not null));
```

Before this design existed, "paid twice" usually means two files were built from the same run; the query above then has to compare the files' stored contents or the bank's statement, since the old code kept no lines.

---

## 5. Statutory outputs, the compliance calendar and year-end

**Rules**
- **Statutory outputs are a calendar, not a memory:** a table of obligations per entity (monthly tax and social-insurance remittance, quarterly or annual tax forms, hire and exit notifications, the yearly statement of changes, the annual tax settlement, and anything else the accountant lists), each with its **due rule and source filled by the accountant**, and a filing row per period (status, filed date, reference, who). The app reminds; the accountant files.
- **Outputs are generated from locked runs** and the rule rows they used, in the format the authority publishes (never invented), and kept with the run.
- **January checklist** (confirmed with the accountant each year): new rule rows loaded with dates (and the old rows given an end date), insurable wage changes per employee, leave accruals for the new year, the annual tax settlement of last year, year-to-date counters reset by tax year, not by a manual edit.
- **Employee documents on request** (income and tax statement, salary certificate, experience letter) come from the locked runs.
- **Retention** of payroll, attendance and contract records follows labour and tax law (years: ask the lawyer or accountant); an employee's "delete my account" never deletes payroll records the employer must keep (`privacy-legal`).

```sql
create table statutory_obligations (
  id        bigint generated always as identity primary key,
  entity_id bigint not null references entities,
  code      text not null,                                     -- the accountant's name for it
  frequency text not null check (frequency in ('monthly','quarterly','yearly','event')),
  due_rule  text not null,                                     -- as the accountant wrote it, with its source
  source    text not null,
  unique (entity_id, code)
);
create table statutory_filings (
  obligation_id bigint not null references statutory_obligations,
  period        date   not null,
  status        text   not null default 'due' check (status in ('due','prepared','filed','paid','not_applicable')),
  filed_at      date,
  reference     text,
  by_user       text,
  primary key (obligation_id, period)
);
```

---

## 6. Moving in during the year

**Rules**
- **Import year-to-date figures per employee** (taxable income, tax withheld, insurable wage and contributions, other statutory amounts), **leave balances by origin year**, **open loan balances** and **original hire dates** (service length drives leave and end-of-service), each from the old system's figures, as opening rows with a source, idempotent by (employee, tax year).
- **Parallel run:** run the new system for one or two months next to the old Excel. **Explain every variance per employee and component** (a rounding point, a formula error in the sheet, a missing allowance), and fix the system only where it is wrong. "Match the old sheet to the piaster" assumes the sheet is right; the accountant decides which is.

```sql
create table payroll_opening_ytd (
  employee_id             bigint not null references employees,
  tax_year                int    not null,
  taxable_piasters        bigint not null,
  tax_withheld_piasters   bigint not null,
  insurable_piasters      bigint not null,
  insurance_paid_piasters bigint not null,
  source                  text   not null,
  imported_by             text   not null,
  primary key (employee_id, tax_year)
);
```

---

## 7. The final settlement worksheet

**Rules**
- **Leaving is a worksheet, not a formula in code:** lines for the last month's prorated pay, unused (or overdrawn) leave, end-of-service amount, notice, any bonus due, open loans and advances, employee custody held (`erp-engineer`), and statutory deductions. **Each amount comes from a dated rule row** (the formula and its inputs: service length, last wage, reason for leaving) and **the accountant signs the worksheet** before payment.
- Amounts the law protects and amounts the employee owes stay **separate lines**; offsetting one against the other is a lawyer's question.
- Paid through an off-cycle or the next regular run (states, approvals, payouts as usual); deadlines for paying it: ask the lawyer.

```sql
create table settlement_worksheets (
  id          bigint generated always as identity primary key,
  employee_id bigint not null references employees,
  exit_date   date   not null,
  exit_reason text   not null,
  status      text   not null default 'draft' check (status in ('draft','reviewed','signed','paid','cancelled')),
  prepared_by text   not null,
  signed_by   text,                                                -- the accountant
  check (signed_by is null or signed_by <> prepared_by),
  check (status not in ('signed','paid') or signed_by is not null)
);
create table settlement_lines (
  worksheet_id    bigint not null references settlement_worksheets,
  code            text   not null,                                  -- last_month_pay, leave_balance, end_of_service, loan_open, ...
  amount_piasters bigint not null,
  rule_row_id     bigint references rule_rows,
  explanation     text   not null,                                  -- inputs used, in words the employee can read
  primary key (worksheet_id, code)
);
```
