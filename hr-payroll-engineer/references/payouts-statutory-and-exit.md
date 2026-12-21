# Payouts, bank salary files, statutory outputs, go-live and the final settlement

Read this before writing or reviewing how salaries leave the company (bank salary files, cash payroll sheets, payroll cards or wallets, split payouts, payments to third parties), employee bank-detail changes, held and returned salaries, control totals between payslips, payout files, remittances and the books, statutory payroll outputs and their calendar, year-end, moving to the system in the middle of a year (imported history, a parallel run against the old Excel), an employee leaving (the final settlement worksheet), or a customer leaving the app. The run, its states and the rule tables are in `payroll-run-and-rules.md`. This file's SQL **runs after that file's SQL** and replaces two hook functions defined there. It starts with a small stand-in block with the same names, so it can also run on its own; **skip the stand-in when the real run tables exist**.

The SQL below was run on Postgres 16 (a throwaway container), both on the stand-in block and on top of `payroll-run-and-rules.md`'s SQL (a run calculated, approved, released, filed, paid and locked through `set_run_status`, with the bank snapshot taken under that file's payslip lock). Tested:
- **Bank details and approval:** a bank-detail change approved by its requester (refused); a run approved by someone who requested a bank-detail change in it (refused); approval with a bank payslip that has no approved bank details (refused) while a held one is let through; bank details snapshotted on the payslips at approval while the payslip lock is on; a newer bank detail approved after the run's approval (an alert row, then generation refused and the employee named).
- **Splits and payees:** split payouts that don't add up to the net (refused at approval); a split to a second account plus a court-order line to an approved third-party payee (filed, three lines); a third-party payee approved by its requester (refused); splits changed after approval (refused).
- **Bank files:** a bank file from a run that isn't released (refused) or from a parallel run (refused); a second file for the same run while the first is live (refused: nothing left to reserve); replacing the stored file content (refused); voiding by the person who asked for the void (refused); the live-payout hook (which blocks un-release) true while a file is live; a void with a second approver and then a new file (the same lines reserved again); a line released by a direct update or deleted without a void (refused); a void after the bank paid a line (refused).
- **Holds and returns:** a held payslip left out of the file and not blocking `paid`; a hold placed after release (left out of the file, `paid` allowed) and a hold on a payslip already in a live file (refused); the hold released after the run is `paid`, its old split replaced and filed alone from that run; a returned salary re-issued for exactly the settled amount (a different amount refused), and to bank details approved before the return (refused).
- **Paid and locked:** marking the run paid with a cash split not yet signed for, or a cash payout of the wrong amount (refused); `locked` while a line is still pending at the bank (refused); `locked` while an open exception has no owner (refused).
- **Records:** the control totals; imported history edited (refused); an interim settlement line without the accountant's signature (refused); the duplicate-payment query finding a split in two live files when the reservation index was dropped.
- **Shared accounts and links:** a bank detail without `account_hmac` (refused); two employees paid in the period on the same account listed, while an employee not paid in the period, a superseded detail, and one employee with two slots on the same account are not; on top of the run file, an `employment_periods.exit_type` missing from `exit_types` and a deduction order with an unknown payee (both refused). The two foreign keys are added only when the run file's tables exist, so the stand-in load still passes.

File layouts for real banks were **not** tested and are never invented here.

**Never invent a bank file layout, a statutory form, a deadline or a legal formula.** The layout comes from the company's bank (its specification or sample file); form names, fields and deadlines come from the accountant and the official source; end-of-service and leave-pay formulas come from the lawyer or accountant as dated rule rows. Examples below use example values only.

```sql
-- ── STAND-IN: skip this block when payroll-run-and-rules.md's SQL is loaded (same names, fewer columns) ──
-- stand-in only: no employment periods, and its lock refuses the stale/held moves; run the hold tests on top of payroll-run-and-rules.md
create table entities (id bigint generated always as identity primary key, name text not null);
create table employees (id bigint generated always as identity primary key, entity_id bigint not null references entities, code text not null);
create table rule_rows (id bigint generated always as identity primary key, rule_code text not null);
create table salary_packages (id bigint generated always as identity primary key, employee_id bigint not null references employees,
  created_by text not null, approved_by text, created_at timestamptz not null default now());
create table payroll_runs (
  id bigint generated always as identity primary key, entity_id bigint not null references entities,
  period_start date not null, period_end date not null, pay_date date not null,
  kind text not null default 'regular' check (kind in ('regular','adjustment','off_cycle','parallel')),
  off_cycle_type text check (off_cycle_type in ('final_settlement','bonus','encashment','advance')),
  status text not null default 'draft' check (status in ('draft','calculated','approved','released','paid','locked','cancelled')),
  calculated_by text, approved_by text, released_by text);
create table payroll_run_events (run_id bigint not null references payroll_runs, to_status text not null, at timestamptz not null default now());
create table payslips (
  id bigint generated always as identity primary key, run_id bigint not null references payroll_runs,
  employee_id bigint not null references employees, gross_piasters bigint not null, net_piasters bigint not null check (net_piasters >= 0),
  payout_method text not null check (payout_method in ('bank','cash','wallet','card')),
  inputs_hash text, status text not null default 'calculated' check (status in ('calculated','stale','held')),
  bank_detail_id bigint, unique (run_id, employee_id));
create table payslip_lines (id bigint generated always as identity primary key, payslip_id bigint not null references payslips,
  component text not null, amount_piasters bigint not null);
create function guard_payslip_change() returns trigger language plpgsql as $$
begin
  if (select status from payroll_runs where id = coalesce(new.run_id, old.run_id)) not in ('draft','calculated') then
    raise exception 'payroll run is closed: corrections go into an adjustment run' using errcode = 'P0001'; end if;
  return coalesce(new, old);
end $$;
create trigger payslips_lock before insert or update or delete on payslips for each row execute function guard_payslip_change();
create function last_run_approval(p_run bigint) returns timestamptz language sql stable as $$
  select coalesce(max(e.at), '-infinity') from payroll_runs r join payroll_runs o on o.entity_id = r.entity_id and o.id <> r.id
    and o.period_start <= r.period_start join payroll_run_events e on e.run_id = o.id and e.to_status = 'approved' where r.id = p_run
$$;
-- ── end of stand-in ──
```

---

## 1. Bank details: maker-checker, a cut-off and a snapshot at approval

**What goes wrong:** an HR admin (or a hijacked account) changes an employee's IBAN to their own the day before payroll and also approves the run. A "please update my bank account" email is applied by phone. A change requested by A and approved by B after the run was approved, effective this period, goes silently into the file that C generates. Nobody knows which account was paid.

**Rules**
- **A bank-detail change is a request approved by a second person** (`requested_by` ≠ `approved_by`), with a check of the account holder's name with the employee where the bank allows it. The employee is notified of the change on a channel they already had (`notifications-engineer`).
- **It applies from the first run after the cut-off** (`effective_from_period`). An employee can have more than one account (`slot` 1 is the main one; others take part in split payouts, section 2).
- **Snapshot at approval.** When the run is approved, each payslip records `bank_detail_id`, the approved detail in force for the run's `period_start`. The file uses only the snapshot. **If a newer approved detail exists for the period, generation refuses** and names the employees; to pick up the new detail, revoke the run to `calculated` and approve it again.
- **A bank-detail approval for an employee in an approved or released run raises an alert** to the run's approver (`payroll_alerts`).
- **Whoever requested or approved a bank-detail change for an employee in the run can't approve or release that run** (the `approver_conflict` hook below).
- The account number is **encrypted in the application** (AES-256-GCM with a random IV per value and a versioned key from the environment or a KMS, never a database function with the key in the SQL text; `security-engineer` owns the mechanics) and shown masked (last 4). Revealing it is permission-checked and audited (`admin-dashboard`). Because the IV is random, two equal accounts never have equal ciphertexts: the app also stores a **keyed HMAC of the normalized number** (`account_hmac`, a separate key) so duplicates can be found without decrypting (section 5).
- **The holder name is stored as the bank will receive it** (`holder_name_bank`), in the character set and length in the bank's specification, checked by the app against that specification and against the account holder where the bank offers a check.

```sql
create table payroll_alerts (                    -- kind: bank_detail_changed_in_open_run, filing_overdue_at_entry, bank_ack_mismatch, ...
  id bigint generated always as identity primary key, kind text not null, run_id bigint references payroll_runs,
  employee_id bigint references employees, message text not null, created_at timestamptz not null default now(), acknowledged_by text
);
create table bank_details (
  id bigint generated always as identity primary key, employee_id bigint not null references employees,
  slot                  smallint not null default 1 check (slot >= 1),     -- 1 = main account
  bank_code             text   not null,
  account_ciphertext    text   not null,                       -- encrypted by the app, never by the DB
  account_last4         text   not null check (account_last4 ~ '^[0-9A-Za-z]{4}$'),
  account_hmac          text   not null,                       -- keyed HMAC of the normalized account number, computed by the app: finds duplicates without decrypting
  holder_name_bank      text   not null,                       -- as the bank receives it, in its character set
  status                text   not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by text not null, requested_at timestamptz not null default now(), approved_by text, approved_at timestamptz,
  effective_from_period date,                                    -- first period_start it applies to
  check (approved_by is null or approved_by <> requested_by),
  check (status <> 'approved' or (approved_by is not null and approved_at is not null and effective_from_period is not null))
);
create unique index one_pending_bank_detail on bank_details (employee_id, slot) where status = 'pending';
alter table payslips add constraint payslips_bank_detail_fk foreign key (bank_detail_id) references bank_details;  -- the snapshot

-- the approved details in force for a period
create function bank_detail_for(p_employee bigint, p_period date, p_slot smallint default 1) returns bank_details language sql stable as $$
  select * from bank_details where employee_id = p_employee and slot = p_slot and status = 'approved' and effective_from_period <= p_period
   order by effective_from_period desc, approved_at desc limit 1
$$;

-- a newly approved detail for someone in an approved or released run: tell the approver
create function alert_bank_detail_change() returns trigger language plpgsql as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    insert into payroll_alerts (kind, run_id, employee_id, message)
    select 'bank_detail_changed_in_open_run', r.id, new.employee_id,
           'bank details approved after this run was approved: revoke and re-approve to use them'
      from payslips p join payroll_runs r on r.id = p.run_id
     where p.employee_id = new.employee_id and r.status in ('approved','released') and r.kind <> 'parallel';
  end if;
  return new;
end $$;
create trigger bank_details_alert after insert or update of status on bank_details for each row execute function alert_bank_detail_change();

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

## 2. Payees, split payouts and holds

**What goes wrong:** a court-ordered deduction is typed in as a "voluntary" deduction and nobody pays the beneficiary. A salary split between two accounts is entered as two payslips. A "stop salary" either deletes pay the employee is still owed, or blocks the whole run from becoming `paid`.

**Rules**
- **Every payout goes to a payee.** A payee is either the employee's approved bank detail or an **approved third-party account** (a court-order beneficiary, heirs, an authority), created by one person and approved by another. The beneficiary of a deduction order (`deduction_orders` in `payroll-run-and-rules.md`) is a third-party payee, and the amount deducted under the order is paid to it as a `deduction` split tied to the payslip line.
- **Split payouts:** a payslip can be paid by several splits (two accounts, bank plus cash, or heirs' accounts). **The `net` splits add up exactly to the net.** If the app writes no split, approval writes one split for the whole net to the snapshotted account. Splits are fixed from approval onward.
- **A held payslip** (a "stop salary": the employee absconded, a dispute, missing bank details) is **calculated in full** and marked `held` with a reason, the person who held it and a second approver. It stays an **open liability**, is **left out of files and cash sheets**, and **does not block the run from becoming `paid`**. The hold is a `payslip_holds` row (a hold can be placed after approval too); the payslip's status stays `held`, and releasing it is recorded on that row, again by two people. The released pay is then filed alone from its own run, even when that run is already `paid` or `locked`.
- A payment that is due but has no wage to come from is `payroll-run-and-rules.md`'s business. Examples: contributions during unpaid leave, or a negative net.

```sql
create table payees (
  id bigint generated always as identity primary key,
  employee_id    bigint not null references employees,             -- whose pay or deduction this payee receives
  kind           text not null check (kind in ('employee','third_party')),
  bank_detail_id bigint unique references bank_details,            -- kind employee: that employee's approved detail
  name text, purpose text check (purpose in ('court_order','heirs','authority','other')),       -- kind third_party
  bank_code text, account_ciphertext text, account_last4 text, holder_name_bank text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')), requested_by text not null, approved_by text,
  check (approved_by is null or approved_by <> requested_by),
  check ((kind = 'employee') = (bank_detail_id is not null)),
  check (kind = 'employee' or (name is not null and purpose is not null and bank_code is not null
                               and account_ciphertext is not null and holder_name_bank is not null))
);
-- deduction orders pay their payee (only when payroll-run-and-rules.md's tables are loaded; the stand-in has none)
do $$ begin
  if to_regclass('deduction_orders') is not null then
    alter table deduction_orders add constraint deduction_orders_payee_fk foreign key (payee_id) references payees;
  end if;
end $$;
-- the payee row for an employee's approved detail (created on first use)
create function employee_payee(p_detail bigint) returns bigint language sql as $$
  insert into payees (employee_id, kind, bank_detail_id, status, requested_by, approved_by)
  select employee_id, 'employee', id, 'approved', requested_by, approved_by from bank_details where id = p_detail and status = 'approved'
  on conflict (bank_detail_id) do update set status = payees.status
  returning id
$$;

create table payout_splits (
  payslip_id bigint not null references payslips, split_no smallint not null check (split_no >= 1),
  purpose         text not null default 'net' check (purpose in ('net','deduction')),
  payslip_line_id bigint references payslip_lines,                 -- purpose deduction: the line paid to its payee
  method          text not null check (method in ('bank','cash','wallet','card')),
  payee_id        bigint references payees,
  amount_piasters bigint not null check (amount_piasters > 0),
  auto            boolean not null default false,                  -- written by the approval snapshot
  primary key (payslip_id, split_no),
  check ((method = 'bank') = (payee_id is not null)), check ((purpose = 'deduction') = (payslip_line_id is not null))
);
create table payslip_holds (                                       -- the payslip's status stays 'held'; release is recorded here
  payslip_id bigint primary key references payslips, reason text not null check (length(trim(reason)) >= 5),
  held_by text not null, hold_approved_by text not null check (hold_approved_by <> held_by), held_at timestamptz not null default now(),
  release_requested_by text, release_approved_by text check (release_approved_by <> release_requested_by), released_at timestamptz,
  check ((released_at is null) = (release_approved_by is null))
);

-- splits change only before approval; a released hold may replace its splits, before anything is paid
create function guard_payout_split() returns trigger language plpgsql as $$
declare st text; released boolean; ps bigint := coalesce(new.payslip_id, old.payslip_id);
begin
  select r.status, (p.status = 'held' and h.released_at is not null) into st, released
    from payslips p join payroll_runs r on r.id = p.run_id left join payslip_holds h on h.payslip_id = p.id where p.id = ps;
  if st in ('draft','calculated') then return coalesce(new, old); end if;
  if tg_op in ('INSERT','DELETE') and released
     and not exists (select 1 from bank_file_lines where payslip_id = ps)
     and not exists (select 1 from cash_payouts where payslip_id = ps) then return coalesce(new, old); end if;
  raise exception 'payout splits are fixed once the run is approved' using errcode = 'P0001';
end $$;

-- a hold stops nothing that is already on its way: void the file first
create function guard_hold() returns trigger language plpgsql as $$
begin
  if exists (select 1 from bank_file_lines where payslip_id = new.payslip_id and active)
     or exists (select 1 from cash_payouts where payslip_id = new.payslip_id) then
    raise exception 'payslip % is already in a live file or paid in cash: void the file first', new.payslip_id using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger payslip_holds_guard before insert on payslip_holds for each row execute function guard_hold();

-- everything that must be true before a payslip's splits are approved or filed
create function payout_problems(p_run bigint) returns table (payslip_id bigint, employee_code text, problem text) language sql stable as $$
  with r as (select * from payroll_runs where id = p_run),
  ps as (select p.*, e.code from payslips p join employees e on e.id = p.employee_id left join payslip_holds h on h.payslip_id = p.id
          where p.run_id = p_run and p.net_piasters > 0 and (p.status <> 'held' or h.released_at is not null))
  select ps.id, ps.code, 'net splits don''t add up to the net' from ps
   where ps.net_piasters <> (select coalesce(sum(amount_piasters), 0) from payout_splits s where s.payslip_id = ps.id and s.purpose = 'net')
  union all
  select ps.id, ps.code, 'a newer approved bank detail exists for this period' from ps cross join r
    join payout_splits s on s.payslip_id = ps.id join payees y on y.id = s.payee_id join bank_details d on d.id = y.bank_detail_id
   where d.id <> (bank_detail_for(ps.employee_id, r.period_start, d.slot)).id
      or (d.slot = 1 and ps.status <> 'held' and ps.bank_detail_id <> d.id)   -- not the snapshot taken at approval
  union all
  select ps.id, ps.code, 'payee not approved' from ps join payout_splits s on s.payslip_id = ps.id join payees y on y.id = s.payee_id
   where y.status <> 'approved'
  union all
  select ps.id, ps.code, 'a deduction split must pay its line''s amount to a third party' from ps
    join payout_splits s on s.payslip_id = ps.id and s.purpose = 'deduction' join payslip_lines l on l.id = s.payslip_line_id
    left join payees y on y.id = s.payee_id
   where l.payslip_id <> ps.id or s.amount_piasters <> abs(l.amount_piasters) or y.kind is distinct from 'third_party'
  union all
  select p.id, e.code, 'held without a hold record' from payslips p join employees e on e.id = p.employee_id
   where p.run_id = p_run and p.status = 'held' and not exists (select 1 from payslip_holds h where h.payslip_id = p.id)
$$;

-- at approval (BEFORE the status changes, while payslips are still editable): snapshot bank details, write default splits, check
create function snapshot_payouts_at_approval() returns trigger language plpgsql as $$
declare bad text;
begin
  if not (new.status = 'approved' and old.status = 'calculated' and new.kind <> 'parallel') then return new; end if;
  update payslips p set bank_detail_id = (bank_detail_for(p.employee_id, new.period_start)).id where p.run_id = new.id;
  select string_agg(e.code, ', ') into bad from payslips p join employees e on e.id = p.employee_id
   where p.run_id = new.id and p.payout_method = 'bank' and p.net_piasters > 0 and p.status <> 'held' and p.bank_detail_id is null;
  if bad is not null then raise exception 'no approved bank details for this period: % (hold them or fix the details)', bad using errcode = 'P0001'; end if;
  delete from payout_splits s using payslips p where p.id = s.payslip_id and p.run_id = new.id and s.auto;
  insert into payout_splits (payslip_id, split_no, method, payee_id, amount_piasters, auto)
  select p.id, 1, p.payout_method, case when p.payout_method = 'bank' then employee_payee(p.bank_detail_id) end, p.net_piasters, true
    from payslips p where p.run_id = new.id and p.net_piasters > 0 and p.status <> 'held'
     and not exists (select 1 from payout_splits s where s.payslip_id = p.id and s.purpose = 'net');
  select string_agg(distinct employee_code || ': ' || problem, '; ') into bad from payout_problems(new.id);
  if bad is not null then raise exception 'payouts not ready: %', bad using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger payroll_runs_snapshot before update of status on payroll_runs for each row execute function snapshot_payouts_at_approval();
```

The `payout_splits` guard trigger is created in section 3, after the tables it reads.

---

## 3. The bank salary file: reserve, store, re-download, void

**What goes wrong:** "regenerate file" builds a new file from the same run, both files are uploaded to the bank, and part of the company is paid twice. The file is rebuilt after a salary was edited, so it no longer matches the payslips. Nobody can prove which file went to the bank. A file is deleted to "start over".

**Rules**
- **Files come only from a `released` run** (never from a `parallel` run). The one exception is a released hold, which is filed alone from its `paid` or `locked` run. Generating a file **reserves its lines**: one live line per payslip split (a partial unique index), so a second file for the same splits is refused.
- **The file's bytes and their SHA-256 are stored once.** **Re-download returns the identical stored file** (same hash), never a rebuild. Show the hash and the control totals on the screen the uploader uses, so they can compare them with the bank portal.
- **Generating and downloading are separate permissions** (the person who builds the file isn't necessarily the one who uploads it), and every download is logged. When the bank acknowledges a file, **store the hash it reports and compare it** with the stored hash; a mismatch raises an alert.
- **A new file only after voiding the old one**, with a reason, **requested by one person and approved by another**. Voiding releases its lines. A file whose lines the bank already paid can't be voided (that is a return or an adjustment, not a void).
- **No revoke, un-release, recalculate or cancel of the run while a non-void file or a cash payout exists** (the `payroll_run_has_live_payout` hook below).
- **The layout is the bank's** (fixed width, CSV or the bank's portal template, header and trailer, control totals, value date). Get the specification or a sample from the bank and test one small file with them first. Upload to the bank (portal or host-to-host) and any file encryption the bank requires follow the bank's instructions. Generated files live in private storage with short-lived links.
- **Payroll cards and wallets** are payout methods to confirm with the bank or provider (their own file or API). **Paying salaries from the app through a payment gateway** is `payments-engineer`'s area.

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
  bank_ack_sha256   text,                                        -- the hash in the bank's acknowledgement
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
  id bigint generated always as identity primary key, file_id bigint not null references bank_files,
  payslip_id bigint not null, split_no smallint not null, payee_id bigint not null references payees,
  amount_piasters bigint not null check (amount_piasters > 0),
  active          boolean not null default true,
  result          text not null default 'pending' check (result in ('pending','paid','returned')),
  result_at       timestamptz,
  foreign key (payslip_id, split_no) references payout_splits
);
create unique index one_live_line_per_split on bank_file_lines (payslip_id, split_no) where active;
create table bank_file_downloads (file_id bigint not null references bank_files, by_user text not null, at timestamptz not null default now());
create table cash_payouts (
  payslip_id bigint not null, split_no smallint not null, amount_piasters bigint not null check (amount_piasters > 0),
  paid_by text not null, paid_at timestamptz not null default now(),
  signed_sheet_path text not null,                                 -- the scanned signed sheet, private storage
  primary key (payslip_id, split_no),                              -- once per split
  foreign key (payslip_id, split_no) references payout_splits
);
create trigger payout_splits_guard before insert or update or delete on payout_splits for each row execute function guard_payout_split();

-- lines are never deleted or rewritten; they are released only by voiding their file; results only move forward
create function guard_bank_file_line() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'bank file lines are never deleted: void the file' using errcode = 'P0001'; end if;
  if (new.file_id, new.payslip_id, new.split_no, new.payee_id, new.amount_piasters)
     is distinct from (old.file_id, old.payslip_id, old.split_no, old.payee_id, old.amount_piasters) then
    raise exception 'bank file line % is fixed', old.id using errcode = 'P0001';
  end if;
  if new.active is distinct from old.active
     and (new.active or (select status from bank_files where id = old.file_id) <> 'void') then
    raise exception 'a line is released only by voiding its file (with a second approver)' using errcode = 'P0001';
  end if;
  if new.result is distinct from old.result then
    if not (old.result = 'pending' and new.result in ('paid','returned')) then
      raise exception 'line result can only move from pending to paid or returned' using errcode = 'P0001';
    end if;
    new.result_at := coalesce(new.result_at, now());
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
  if old.bank_ack_sha256 is not null and new.bank_ack_sha256 is distinct from old.bank_ack_sha256 then
    raise exception 'the bank acknowledgement of file % is recorded once', old.id using errcode = 'P0001';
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

-- reserve the splits of a released run (or its released holds, later) for one bank; the app then builds the layout
create function generate_bank_file(p_run bigint, p_bank text, p_user text) returns bigint language plpgsql as $$
declare r payroll_runs; f bigint; bad text;
begin
  select * into r from payroll_runs where id = p_run for update;               -- one generation per run at a time
  if r.kind = 'parallel' then raise exception 'a parallel run never produces files' using errcode = 'P0001'; end if;
  if r.status not in ('released','paid','locked') then
    raise exception 'bank files come only from a released run (it is %)', r.status using errcode = 'P0001';
  end if;
  select string_agg(distinct employee_code || ': ' || problem, '; ') into bad from payout_problems(p_run) x
   where r.status = 'released' or exists (select 1 from payslip_holds h where h.payslip_id = x.payslip_id and h.released_at is not null);
  if bad is not null then raise exception 'can''t generate: % (revoke to calculated, or replace a released hold''s splits)', bad using errcode = 'P0001'; end if;
  insert into bank_files (run_id, bank_code, generated_by) values (p_run, p_bank, p_user) returning id into f;
  insert into bank_file_lines (file_id, payslip_id, split_no, payee_id, amount_piasters)
  select f, s.payslip_id, s.split_no, s.payee_id, s.amount_piasters
    from payout_splits s join payslips p on p.id = s.payslip_id join payees y on y.id = s.payee_id
    left join bank_details d on d.id = y.bank_detail_id left join payslip_holds h on h.payslip_id = p.id
   where p.run_id = p_run and s.method = 'bank' and coalesce(d.bank_code, y.bank_code) = p_bank
     and (p.status <> 'held' or h.released_at is not null)
     and (r.status = 'released' or (p.status = 'held' and h.released_at is not null))   -- paid/locked run: released holds only
     and not exists (select 1 from bank_file_lines l where l.payslip_id = s.payslip_id and l.split_no = s.split_no and l.active);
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

## 4. Cash payroll, returned salaries, open exceptions, paid and locked

**What goes wrong:** a run goes `paid` and then `locked` with returned salaries never re-issued, and nobody owns them. A returned salary is re-sent to the same wrong account.

**Rules**
- **Cash salaries** are paid from a **cash payroll sheet** printed from the released run: one line per cash split with the amount, and the employee's signature (or thumbprint) on receipt. The signed sheet (scanned, private storage) is the proof. Each split is recorded once (`cash_payouts`) by the person who handed it out. The cash itself leaves a cash box in the books (`erp-engineer`).
- **A returned salary** (closed account, wrong number) is marked `returned` from the bank's return report and **re-issued for exactly the amount that was in the settled file** (not a recalculated net), once per returned line. **A re-issue by bank goes only to bank details approved after the return.**
- **Returned lines without a re-issue and held payslips not yet paid are open exceptions with an owner**, listed on an **aging report**. The app never writes them off.
- **`paid`** needs every split of every payslip that isn't held to have the bank's result or a signed cash payout. Held payslips don't block it. **`locked`** needs no line still pending at the bank and an owner on every open exception.

```sql
create table payout_reissues (
  line_id         bigint primary key references bank_file_lines,   -- one re-issue per returned line
  method          text not null check (method in ('cash','bank')),
  bank_detail_id  bigint references bank_details,
  amount_piasters bigint not null, reissued_by text not null, reissued_at timestamptz not null default now(),
  check ((method = 'bank') = (bank_detail_id is not null))
);
create function guard_reissue() returns trigger language plpgsql as $$
declare l bank_file_lines; d bank_details;
begin
  select * into l from bank_file_lines where id = new.line_id;
  if l.result <> 'returned' then raise exception 'only a returned line can be re-issued' using errcode = 'P0001'; end if;
  if new.amount_piasters <> l.amount_piasters then
    raise exception 're-issue the settled amount % piasters, not %', l.amount_piasters, new.amount_piasters using errcode = 'P0001';
  end if;
  if new.method = 'bank' then
    select * into d from bank_details where id = new.bank_detail_id;
    if d.status <> 'approved' or d.approved_at <= l.result_at
       or d.employee_id <> (select employee_id from payslips where id = l.payslip_id) then
      raise exception 're-issue by bank only to the employee''s details approved after the return' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger payout_reissues_guard before insert or update on payout_reissues for each row execute function guard_reissue();

create function guard_cash_payout() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from payout_splits s join payslips p on p.id = s.payslip_id join payroll_runs r on r.id = p.run_id
                  left join payslip_holds h on h.payslip_id = p.id
                  where s.payslip_id = new.payslip_id and s.split_no = new.split_no and s.method = 'cash'
                    and (p.status <> 'held' or h.released_at is not null)
                    and s.amount_piasters = new.amount_piasters and r.kind <> 'parallel' and r.status in ('released','paid','locked')) then
    raise exception 'a cash payout pays exactly one cash split of a released run (not a held payslip)' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger cash_payouts_guard before insert or update on cash_payouts for each row execute function guard_cash_payout();

create table payout_exception_owners (
  payslip_id bigint not null references payslips, kind text not null check (kind in ('returned','held')),
  owner text not null, assigned_by text not null, assigned_at timestamptz not null default now(),
  primary key (payslip_id, kind)
);
-- open exceptions with their age (the aging report reads this)
create view open_payout_exceptions as
select l.payslip_id, 'returned'::text as kind, l.amount_piasters, l.result_at as since, o.owner,
       current_date - l.result_at::date as age_days
  from bank_file_lines l left join payout_exception_owners o on o.payslip_id = l.payslip_id and o.kind = 'returned'
 where l.result = 'returned' and not exists (select 1 from payout_reissues x where x.line_id = l.id)
union all
select p.id, 'held', p.net_piasters, h.held_at, o.owner, current_date - h.held_at::date   -- held, or released but not yet paid
  from payslips p join payslip_holds h on h.payslip_id = p.id
  left join payout_exception_owners o on o.payslip_id = p.id and o.kind = 'held'
 where p.status = 'held' and p.net_piasters > 0
   and not exists (select 1 from bank_file_lines l where l.payslip_id = p.id and l.result = 'paid')
   and not exists (select 1 from cash_payouts c where c.payslip_id = p.id);

-- replaces the hook in payroll-run-and-rules.md
create or replace function payroll_run_has_live_payout(p_run bigint) returns boolean language sql stable as $$
  select exists (select 1 from bank_files where run_id = p_run and status <> 'void')
      or exists (select 1 from cash_payouts c join payslips p on p.id = c.payslip_id where p.run_id = p_run)
$$;

-- paid: every split accounted for (held payslips have none yet); locked: nothing pending at the bank, every exception owned
create function guard_run_payout_states() returns trigger language plpgsql as $$
begin
  if new.status = 'paid' and old.status <> 'paid' and exists (
       select 1 from payout_splits s join payslips p on p.id = s.payslip_id left join payslip_holds h on h.payslip_id = p.id
        where p.run_id = new.id and (p.status <> 'held' or h.released_at is not null) and (
            s.method in ('wallet','card')                                   -- add their confirmation table before using them
         or (s.method = 'bank' and not exists (select 1 from bank_file_lines l where l.payslip_id = s.payslip_id
                                                 and l.split_no = s.split_no and l.active and l.result <> 'pending'))
         or (s.method = 'cash' and not exists (select 1 from cash_payouts c where c.payslip_id = s.payslip_id and c.split_no = s.split_no)))) then
    raise exception 'run % still has unpaid or unconfirmed payouts', new.id using errcode = 'P0001';
  end if;
  if new.status = 'locked' and old.status <> 'locked' then
    if exists (select 1 from bank_file_lines l join payslips p on p.id = l.payslip_id where p.run_id = new.id and l.active and l.result = 'pending') then
      raise exception 'run % has lines still pending at the bank', new.id using errcode = 'P0001';
    end if;
    if exists (select 1 from open_payout_exceptions x join payslips p on p.id = x.payslip_id where p.run_id = new.id and x.owner is null) then
      raise exception 'run % has returned or held pay without an owner', new.id using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger payroll_runs_paid before update of status on payroll_runs for each row execute function guard_run_payout_states();
```

---

## 5. Control totals and duplicate checks

**Rules**
- **Payslips ↔ splits ↔ files ↔ books:** the sum of bank splits equals the sum of live file lines and the files' header totals. Cash splits equal the cash payouts. Gross, deductions and employer costs equal the payroll journal the books receive (`erp-engineer` posts it). Show the totals before release, before upload and after the bank's result.
- **Each statutory remittance equals the sum of its payslip lines** (the components the accountant lists for that obligation, `statutory_obligations.components`) for the month, taken by `payslips.assigned_month` across all released, non-parallel runs. For each obligation, add up the absolute values of its components' lines; remitted − rounding true-up − that sum must be zero. A difference that the authority's own rounding method creates is booked as a **named rounding true-up line**, never spread silently over payslips.
- **Before any data change after a "paid twice" report, run read-only queries** (below): a split in more than one live file or paid both in cash and by bank, and payslips whose live `net` lines add up to more than the net. Show counts and totals (no names or account numbers), then act with the user's yes. **Getting money back is the business's step with the bank and the employees**; the app never contacts them by itself.
- **Shared accounts:** two employees paid in the period whose approved bank details in force have the same `account_hmac` (a ghost-employee sign) are listed before approval (`shared_bank_accounts` below); the approver clears each one with a reason. One employee with two slots on the same account is not flagged.

```sql
create view run_control_totals as
select r.id as run_id,
       (select coalesce(sum(s.amount_piasters), 0) from payout_splits s join payslips p on p.id = s.payslip_id
         where p.run_id = r.id and s.method = 'bank')                                                                    as bank_splits,
       (select coalesce(sum(l.amount_piasters), 0) from bank_file_lines l join bank_files f on f.id = l.file_id
         where f.run_id = r.id and l.active)                                                                              as live_file_lines,
       (select coalesce(sum(total_piasters), 0) from bank_files where run_id = r.id and status <> 'void')                 as live_file_headers,
       (select coalesce(sum(s.amount_piasters), 0) from payout_splits s join payslips p on p.id = s.payslip_id
         where p.run_id = r.id and s.method = 'cash')                                                                    as cash_splits,
       (select coalesce(sum(c.amount_piasters), 0) from cash_payouts c join payslips p on p.id = c.payslip_id where p.run_id = r.id) as cash_paid,
       (select coalesce(sum(net_piasters), 0) from payslips where run_id = r.id and status = 'held')                     as held_open
  from payroll_runs r where r.kind <> 'parallel';

-- read-only: splits that may have been paid twice (several live lines, or bank and cash)
select s.payslip_id, s.split_no, count(distinct l.id) filter (where l.active) as live_lines, bool_or(c.payslip_id is not null) as also_cash
  from payout_splits s left join bank_file_lines l on l.payslip_id = s.payslip_id and l.split_no = s.split_no
  left join cash_payouts c on c.payslip_id = s.payslip_id and c.split_no = s.split_no
 group by s.payslip_id, s.split_no
having count(distinct l.id) filter (where l.active) > 1 or (count(distinct l.id) filter (where l.active) >= 1 and bool_or(c.payslip_id is not null));

-- read-only, before approval: accounts shared by two or more employees paid in the run's period (details in force, every slot)
create function shared_bank_accounts(p_run bigint) returns table (account_hmac text, employees bigint, codes text) language sql stable as $$
  with r as (select * from payroll_runs where id = p_run),
  paid as (select distinct p.employee_id from payslips p join payroll_runs o on o.id = p.run_id, r
            where o.entity_id = r.entity_id and o.period_start = r.period_start and o.status <> 'cancelled' and o.kind <> 'parallel'),
  in_force as (select distinct on (b.employee_id, b.slot) b.employee_id, b.account_hmac from bank_details b, r
                where b.employee_id in (select employee_id from paid) and b.status = 'approved' and b.effective_from_period <= r.period_start
                order by b.employee_id, b.slot, b.effective_from_period desc, b.approved_at desc)
  select f.account_hmac, count(distinct f.employee_id), string_agg(distinct e.code, ', ')
    from in_force f join employees e on e.id = f.employee_id
   group by f.account_hmac having count(distinct f.employee_id) > 1
$$;
```

If the data predates this design, "paid twice" usually means two files were built from the same run; the queries above then need the files' stored contents or the bank's statement, since the old code kept no lines.

---

## 6. Statutory outputs, the compliance calendar and year-end

**Rules**
- **Statutory outputs are a calendar, not a memory:** a table of obligations per entity (monthly tax and social-insurance remittance, quarterly or annual tax forms, hire and exit notifications, yearly statements the authority requires, the annual tax settlement, and anything else the accountant lists). Each has its **due rule and source filled in by the accountant**, and a filing row per period. The app reminds; the accountant files.
- **Event obligations** (a hire, an exit, a change) are filed per event: each stores the `event_date` and when it was `entered_at`. The due date is computed from the event date with the offset the accountant gives (an obligation without one refuses the entry). **An event entered already overdue raises an alert at once** (`filing_overdue_at_entry`: a backdated hire or exit).
- **Outputs are generated from locked runs** and the rule rows they used, in the format the authority publishes (never invented), and kept with the run. **The first version produces unsigned files: the employer signs and uploads them.** Any direct submission to an authority's portal needs a credentials vault, the tenant's written consent and an audit trail of every submission (`security-engineer`); never store an employer's e-signature or portal password in plain settings.
- **Engine vs authority:** when the authority's system computes its own figure (tax or contributions per employee), import it (per employee, obligation and period, with its source) before remitting. A per-employee report compares it with what the engine withheld, and every difference gets a written explanation before the remittance.
- **January checklist** (confirmed with the accountant each year): new rule rows loaded with dates (and the old rows given an end date), insurable wage changes per employee, leave accruals for the new year, the annual tax settlement of last year, and year-to-date counters reset by tax year, not by a manual edit.
- **Employee documents** come from the locked runs: an **income and tax statement at exit** (for the next employer) and **yearly for everyone**, a salary certificate and an experience letter on request.
- **Retention** of payroll, attendance and contract records follows labour and tax law (years: ask the lawyer or accountant). An employee's "delete my account" never deletes payroll records the employer must keep (`privacy-legal`).

```sql
create table statutory_obligations (
  id               bigint generated always as identity primary key,
  entity_id        bigint not null references entities,
  code             text not null,                                -- the accountant's name for it
  frequency        text not null check (frequency in ('monthly','quarterly','yearly','event')),
  due_rule         text not null,                                -- as the accountant wrote it, with its source
  due_offset_days  int,                                          -- event obligations: days after the event, from the accountant
  components       text[] not null default '{}',                 -- payslip line components this obligation remits
  source           text not null,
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
create table statutory_event_filings (                            -- one row per hire, exit or change
  id bigint generated always as identity primary key, obligation_id bigint not null references statutory_obligations,
  employee_id bigint not null references employees, event_date date not null, entered_at timestamptz not null default now(),
  due_date date not null,                                          -- event_date + the obligation's due_offset_days
  status text not null default 'due' check (status in ('due','filed','not_applicable')), filed_at date, reference text,
  unique (obligation_id, employee_id, event_date)
);

create table statutory_remittances (                              -- checked against the payslip lines of its components
  obligation_id            bigint not null references statutory_obligations,
  month                    date   not null,                         -- payslips.assigned_month
  remitted_piasters        bigint not null,
  rounding_trueup_piasters bigint not null default 0,              -- the named true-up, booked as its own journal line
  primary key (obligation_id, month)
);
```

---

## 7. Moving in during the year: imported history and the parallel run

**What goes wrong:** a raise backdated to a month before go-live can't be differenced because there is no original payslip. A "parallel run" is run as a real run: it consumes loan installments, writes leave lines, can be released and filed, and blocks the live run for that month.

**Rules**
- **Import year-to-date figures per employee** (taxable income, tax withheld, insurable wage and contributions, other statutory amounts), **leave balances by origin year**, **open loan balances** and **original hire dates** (service length drives leave and end-of-service). Each comes from the old system's figures, as opening rows with a source, idempotent by (employee, tax year).
- **Import per-employee, per-month history** for the look-back window the accountant names: gross, insurable wage, contributions, tax and net, as **read-only `imported_history` rows** with a source. An adjustment for a month before go-live uses them as the original (`payroll-run-and-rules.md` section 7). **With no imported row, the only option is a manual difference** with the basis attached, prepared by one person and **signed by the payroll approver**.
- **Parallel run:** for one or two months the new system runs next to the old Excel as `kind = 'parallel'`. It is never released, never produces bank, cash or authority files (refused above), and writes no ledger, loan, carry or YTD effects. The old sheet's figures for those months are imported into `imported_history`. A **per-employee variance report** compares the two (gross, insurable wage, contributions, tax and net, by the payslip's `assigned_month`, plus anyone missing on either side). **Explain every variance** (a rounding point, a formula error in the sheet, a missing allowance) and fix the system only where it is wrong. "Match the old sheet to the piaster" assumes the sheet is right; the accountant decides which is.
- **Go-live order:** import → parallel month(s) with every variance explained → the accountant signs off → the first live regular run. The old system's last month stays the "original" for any later correction.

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
create table imported_history (                                    -- read-only, per employee-month
  employee_id bigint not null references employees, month date not null check (extract(day from month) = 1),
  gross_piasters bigint not null, insurable_piasters bigint not null,
  employee_contrib_piasters bigint not null, employer_contrib_piasters bigint not null,
  tax_piasters bigint not null, net_piasters bigint not null,
  source text not null, imported_by text not null, imported_at timestamptz not null default now(),   -- source: the file or system
  primary key (employee_id, month)
);
create function guard_imported_history() returns trigger language plpgsql as $$
begin raise exception 'imported history is read-only: record a correction as an adjustment' using errcode = 'P0001'; end $$;
create trigger imported_history_ro before update or delete on imported_history for each row execute function guard_imported_history();

```

---

## 8. The final settlement worksheet

**Rules**
- **Leaving is a worksheet, not a formula in code.** It has lines for the last month's prorated pay, unused (or overdrawn) leave, end-of-service amount, notice, any bonus due, open loans and advances, employee custody held (`erp-engineer`), open deduction orders, and statutory deductions. **Each amount comes from a dated rule row** (the formula and its inputs: service length, last wage, exit type) and **the accountant signs the worksheet** before payment.
- **`exit_type` comes from a dated list the lawyer confirms**, for example resignation, termination, probation ended by the employer, probation ended by the employee, end of a fixed-term contract, retirement, death, and `transfer` to another entity of the same group (no end-of-service by default; service-continuity rules are rule rows). The type must be valid on the exit date (checked when the worksheet is saved). `employment_periods.exit_type` uses the same codes. Notice, eligibility and the end-of-service formula are keyed on it. Free-text reasons go in a separate note.
- Amounts the law protects and amounts the employee owes stay **separate lines**; offsetting one against the other is a lawyer's question.
- **An open valuation question never delays the payment deadline:** the accountant may sign an **interim amount** for that line, marked `tenant_assumption`. The difference is paid or recovered later by an adjustment once the answer is known.
- Paid through an **off-cycle run** (`off_cycle_type = 'final_settlement'`) or the next regular run, with states, approvals and payouts as usual; the employee is then excluded from that period's regular run (`payroll-run-and-rules.md`). After a death, the payout goes to the heirs as third-party payees (section 2). Deadlines for paying: ask the lawyer.

```sql
create table exit_types (
  code         text primary key,                                  -- resignation, termination, probation_end_employer, transfer, ...
  label        text not null,
  valid_from   date not null,
  valid_to     date,
  source       text not null,
  confirmed_by text not null                                      -- the lawyer
);
-- employment periods end with a listed exit type (only when payroll-run-and-rules.md's tables are loaded)
do $$ begin
  if to_regclass('employment_periods') is not null then
    alter table employment_periods add constraint employment_periods_exit_type_fk foreign key (exit_type) references exit_types;
  end if;
end $$;
create table settlement_worksheets (
  id          bigint generated always as identity primary key,
  employee_id bigint not null references employees,
  exit_date   date   not null,
  exit_type   text   not null references exit_types,
  exit_note   text,
  status      text   not null default 'draft' check (status in ('draft','reviewed','signed','paid','cancelled')),
  prepared_by text   not null,
  signed_by   text,                                                -- the accountant
  check (signed_by is null or signed_by <> prepared_by),
  check (status not in ('signed','paid') or signed_by is not null)
);
create table settlement_lines (
  worksheet_id      bigint not null references settlement_worksheets,
  code              text   not null,                              -- last_month_pay, leave_balance, end_of_service, loan_open, ...
  amount_piasters   bigint not null,
  rule_row_id       bigint references rule_rows,
  basis             text   not null default 'confirmed' check (basis in ('confirmed','tenant_assumption')),
  interim_signed_by text,                                          -- the accountant, for an interim amount
  explanation       text   not null,                              -- inputs used, in words the employee can read
  primary key (worksheet_id, code),
  check (basis <> 'tenant_assumption' or interim_signed_by is not null)
);
```

---

## 9. When the customer leaves the app, or stops paying

**What goes wrong:** a company that cancels can't answer a tax audit or a labour claim two years later, because its data was deleted at churn (deleting it may also breach the employer's own retention duty). A lapsed subscription blocks an approved run, and wages are paid late.

**Rules**
- **Full export on exit:** open formats (CSV or JSON, plus the stored payslip PDFs, bank files, authority files and signed sheets), covering employees, employment periods, packages, runs, payslips and lines, the rule rows used, leave and loan ledgers, run events, filings and the audit log. Include a **manifest listing every file with its SHA-256 and row counts**. The export is generated by the server, downloadable by the customer's owner only, and logged.
- **Then a read-only archive period** (the customer can still sign in, view and export, but nothing changes), and **deletion after a stated window with a deletion certificate** (what was deleted, when, which backups expire when). Who keeps the records for the legal retention period, the customer or the app, is written in the contract; **the lawyer confirms the terms** (`privacy-legal`).
- **A lapsed or unpaid subscription never blocks** export, payslip release, or downloading the bank file or cash sheet of a run that was already approved. Limit new runs or new features instead, after notice.
- **Billable employees** (if the app charges per employee) are counted by one rule: a distinct person with a payslip in the month, once across the customer's companies, parallel runs excluded.
