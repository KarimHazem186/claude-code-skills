# Attendance, shifts, devices and the leave ledger

Read this before writing or reviewing anything that stores punches (fingerprint, face or card devices, a mobile check-in, an Excel import from a device), shifts and rosters (including night shifts that cross midnight), late and overtime minutes, holiday calendars and Ramadan hours, manual attendance corrections, or leave balances (accrual, requests, cancellations, carry-forward, opening balances at go-live, leave at exit). How attendance turns into pay (absence deductions, overtime pay, proration) is in `payroll-run-and-rules.md`; leave pay at exit in `payouts-statutory-and-exit.md`.

The SQL below is self-contained and was run on Postgres 16 (a throwaway container), including: the same device file imported twice (the second import added nothing), a night shift 22:00–06:00 whose morning punch landed on the previous work day, a punch outside every rostered window (listed as an exception, not guessed), a manual correction approved by its own requester (refused), an update and a delete on the leave ledger (refused), a monthly accrual job run twice (one row), a 5-day leave taken from the carried year first and then this year, its cancellation restoring exactly those two buckets, a request above the balance (refused) and a second cancel of the same request (refused). The JavaScript was run with Node 24. Prisma and MySQL notes at the end were **not** run; test them in the project.

**Never put a legal number in code or in this file's tables from memory** (annual leave days, sick-leave tiers, overtime limits, Ramadan hours, public holidays). They are rows filled from HR's policy and the lawyer's or accountant's confirmation, each with a source. The values in the tests below are **example values, not real entitlements**.

---

## 1. Punches: UTC instants, idempotent imports, devices keep the fingerprints

**What goes wrong:** the device's local time is stored as if it were UTC, so every punch is 2–3 hours off (and off by one more hour in summer time); the same file is imported twice and everyone has double punches; a device with a wrong clock makes a whole branch "late"; fingerprint templates are copied into the app's database.

**Rules**
- **Store a punch as a UTC instant (`timestamptz`)** plus the device and the device's user id. Devices usually export local time without a zone: convert it with the **entity's IANA zone** (`Africa/Cairo`, never a fixed `+02:00`), after applying the device's known clock offset.
- **Import is idempotent by `(device_id, device_user_id, punched_at)`**: a unique key and `on conflict do nothing`. Re-importing a file, an overlapping date range or a retried push adds nothing. Keep an `import_batches` row (file hash, rows read, rows new, rows duplicate) so HR can see what happened.
- **Map device users to employees in a table** (`device_user_map`), never by name. An unmapped device user is an exception list for HR, not a silently dropped punch.
- **The device keeps the biometric template; the app stores only punches.** Fingerprint or face templates are sensitive personal data: if the app must hold them, `privacy-legal` decides consent and retention and `security-engineer` the storage. Never log raw device payloads that contain them.
- **Pull or push:** pulling from the device over the LAN needs a small agent on site; push (the device calls your server) needs the endpoint authenticated per device (`security-engineer`). Either way the same idempotent insert.
- **Manual corrections** (forgot to punch, device down) are separate rows with a reason, requested by one person and **approved by another**, never an edit of a device punch.

```sql
create table entities (
  id   bigint generated always as identity primary key,
  name text not null,
  tz   text not null default 'Africa/Cairo' check (now() at time zone tz is not null)   -- refuses an unknown zone
);
create table employees (
  id        bigint generated always as identity primary key,
  entity_id bigint not null references entities,
  code      text not null,
  hire_date date not null,
  exit_date date,
  unique (entity_id, code)
);
create table devices (
  id                   bigint generated always as identity primary key,
  entity_id            bigint not null references entities,
  serial               text not null unique,
  clock_offset_seconds int not null default 0          -- measured: device clock minus real time
);
create table device_user_map (
  device_id      bigint not null references devices,
  device_user_id text   not null,
  employee_id    bigint not null references employees,
  primary key (device_id, device_user_id)
);
create table import_batches (
  id          bigint generated always as identity primary key,
  device_id   bigint not null references devices,
  file_sha256 text not null,
  rows_read   int not null default 0,
  rows_new    int not null default 0,
  imported_by text not null,
  imported_at timestamptz not null default now()
);
create table punches (
  id              bigint generated always as identity primary key,
  device_id       bigint not null references devices,
  device_user_id  text   not null,
  punched_at      timestamptz not null,                 -- the real instant (UTC inside)
  import_batch_id bigint references import_batches,
  unique (device_id, device_user_id, punched_at)        -- the same punch twice is one punch
);

-- one call per file: rows come as (device_user_id, device local time without zone)
create function import_punches(p_device bigint, p_sha text, p_rows jsonb, p_user text) returns int
language plpgsql as $$
declare b bigint; tz_ text; off_ int; n int;
begin
  select e.tz, d.clock_offset_seconds into tz_, off_ from devices d join entities e on e.id = d.entity_id where d.id = p_device;
  if tz_ is null then raise exception 'unknown device %', p_device using errcode = 'P0001'; end if;
  insert into import_batches (device_id, file_sha256, rows_read, imported_by)
  values (p_device, p_sha, jsonb_array_length(p_rows), p_user) returning id into b;
  insert into punches (device_id, device_user_id, punched_at, import_batch_id)
  select p_device, r->>'user', ((r->>'local')::timestamp at time zone tz_) - make_interval(secs => off_), b
    from jsonb_array_elements(p_rows) r
  on conflict (device_id, device_user_id, punched_at) do nothing;
  get diagnostics n = row_count;
  update import_batches set rows_new = n where id = b;
  return n;
end $$;
```

A local time that falls in the summer-time change hour is ambiguous or missing; Postgres picks one reading. Flag those punches for HR rather than trusting them blindly.

---

## 2. Shifts, rosters and which day a punch belongs to

**What goes wrong:** a night shift from 22:00 to 06:00 is split into two half-days, so the employee is "absent" on one day and has a punch with no check-in on the next; the day is taken from the UTC date, so anyone punching between midnight and 02:00 Cairo time lands on the wrong day; late minutes are counted from the wrong shift.

**Rules**
- **A punch belongs to the rostered shift whose window contains it**, not to its calendar date. The window is the shift start minus an early allowance to the shift end plus a late allowance, in the entity's zone; a shift whose end is not after its start crosses midnight and ends the next day.
- **Rosters say who works which shift on which work date** (`roster(employee, work_date, shift)`); a fixed weekly pattern can generate them. Rest days and holidays are roster facts too.
- **A punch that fits no window is an exception** for HR to resolve (unrostered work, wrong device user), never assigned by guessing.
- **First in and last out per (employee, work date)** give worked minutes, computed from UTC instants, so a summer-time night counts its real hours. Late, early leave and overtime minutes come from the shift with **grace minutes and rounding rules as policy rows** (HR decides; the law may limit them: ask).
- **Overtime counts only when approved** (pre-approval or approval after the fact, by someone other than the employee); unapproved extra minutes are shown, not paid. Rates and limits are rule rows (`payroll-run-and-rules.md`).
- **Holiday calendars and Ramadan hours are per entity and per year**, entered by HR each year with their dates (`holidays(entity, date, name)`, `shift_overrides(entity, from, to, shift)`), never computed or hard-coded. A group with entities in two countries has two calendars and two zones.

```sql
create table shifts (
  id            bigint generated always as identity primary key,
  entity_id     bigint not null references entities,
  code          text not null,
  starts        time not null,
  ends          time not null,                             -- ends <= starts means it ends the next day
  early_minutes int  not null default 120 check (early_minutes between 0 and 480),
  late_minutes  int  not null default 180 check (late_minutes between 0 and 480),
  unique (entity_id, code)
);
create table roster (
  employee_id bigint not null references employees,
  work_date   date   not null,
  shift_id    bigint not null references shifts,
  primary key (employee_id, work_date)
);

-- each punch with the work date of the rostered shift whose window contains it (nearest shift start wins)
create view punch_work_days as
select p.id as punch_id, m.employee_id, p.punched_at, w.work_date, w.shift_id
  from punches p
  join device_user_map m on m.device_id = p.device_id and m.device_user_id = p.device_user_id
  join employees e on e.id = m.employee_id
  join entities en on en.id = e.entity_id
  left join lateral (
    select r.work_date, r.shift_id
      from roster r join shifts s on s.id = r.shift_id
     where r.employee_id = m.employee_id
       and r.work_date between ((p.punched_at at time zone en.tz)::date - 1) and ((p.punched_at at time zone en.tz)::date + 1)
       and p.punched_at >= ((r.work_date + s.starts) at time zone en.tz) - make_interval(mins => s.early_minutes)
       and p.punched_at <  (((r.work_date + case when s.ends <= s.starts then 1 else 0 end) + s.ends) at time zone en.tz)
                           + make_interval(mins => s.late_minutes)
     order by abs(extract(epoch from p.punched_at - ((r.work_date + s.starts) at time zone en.tz)))
     limit 1
  ) w on true;

create view attendance_days as
select employee_id, work_date, shift_id, min(punched_at) as first_in, max(punched_at) as last_out,
       count(*) as punches,
       (extract(epoch from max(punched_at) - min(punched_at)) / 60)::int as worked_minutes
  from punch_work_days where work_date is not null
 group by employee_id, work_date, shift_id;

-- punches HR must resolve: no rostered window, or an unmapped device user
create view punch_exceptions as
select p.id, p.device_id, 'no_shift_window' as problem from punch_work_days w join punches p on p.id = w.punch_id where w.work_date is null
union all
select p.id, p.device_id, 'unmapped_device_user' from punches p
 where not exists (select 1 from device_user_map m where m.device_id = p.device_id and m.device_user_id = p.device_user_id);

-- manual corrections: a reason, and approved by someone else
create table attendance_corrections (
  id           bigint generated always as identity primary key,
  employee_id  bigint not null references employees,
  work_date    date not null,
  punched_at   timestamptz not null,
  reason       text not null check (length(trim(reason)) >= 5),
  requested_by text not null,
  approved_by  text,
  status       text not null default 'pending' check (status in ('pending','approved','rejected')),
  check (approved_by is null or approved_by <> requested_by),
  check (status = 'pending' or approved_by is not null)
);
```

Approved corrections join the attendance view as extra punches (`union all` with `source = 'manual'`); keep them visible as manual on the employee's sheet.

---

## 3. The leave ledger: balances by origin year, never an editable number

**What goes wrong:** `employees.leave_balance` is a number HR edits, so nobody can say why it is 14; a cancelled leave adds back days to the wrong year (or twice); the monthly accrual job runs twice after a restart and doubles everyone's accrual; carried-over days are lost or kept forever by accident; at go-live everyone starts at zero; an employee leaves with a negative balance and nobody notices.

**Rules**
- **A balance is the sum of an append-only ledger** per (employee, leave type, origin year): `opening`, `accrual`, `taken`, `restore`, `adjustment`, `encashment`, `exit_payout`. Store **half-days as integers** (or minutes for hourly leave), never floats. A DB trigger refuses update and delete.
- **Taking leave consumes the oldest origin year first (FIFO)** and writes one `taken` line per bucket it used, linked to the request. **Cancel writes the exact opposite lines** (same buckets, same amounts) and only once. The request row is locked while this happens, so a double click can't take the days twice.
- **Accrual jobs are idempotent**: one line per (employee, type, accrual key such as `2026-03`), a partial unique index, `on conflict do nothing`. The amount comes from the policy row in force for that period (entitlement rules can depend on service years, age or job type: ask HR and the lawyer; never hard-code).
- **Carry-forward, expiry and caps are policy questions with legal limits.** Don't invent an expiry or a cap; if HR wants one, the lawyer confirms it first. The FIFO buckets make any confirmed rule easy to apply later.
- **Opening balances at go-live** are one `opening` line per (employee, type, origin year) from HR's sheet, imported idempotently (unique per employee and type), totals checked with HR.
- **A negative balance** is allowed only if the leave type's policy allows it (advance leave), up to a limit; at exit the remaining balance (positive or negative) goes to the final settlement worksheet as a line for the accountant to value (`payouts-statutory-and-exit.md`).
- **Sick and other medical leave documents are sensitive** (`privacy-legal`): store the file privately, show only "documented" to managers.

```sql
create table leave_types (
  code                   text primary key,
  max_negative_half_days int not null default 0 check (max_negative_half_days >= 0)
);
create table leave_ledger (
  id          bigint generated always as identity primary key,
  employee_id bigint not null references employees,
  leave_type  text   not null references leave_types,
  origin_year int    not null,
  kind        text   not null check (kind in ('opening','accrual','taken','restore','adjustment','encashment','exit_payout')),
  half_days   int    not null check (half_days <> 0),
  request_id  bigint,
  accrual_key text,
  reason      text,
  created_by  text   not null,
  created_at  timestamptz not null default now(),
  check ((kind in ('taken','restore')) = (request_id is not null)),
  check ((kind = 'accrual') = (accrual_key is not null)),
  check (kind not in ('adjustment','encashment','exit_payout') or reason is not null)
);
create unique index leave_accrual_once on leave_ledger (employee_id, leave_type, accrual_key) where kind = 'accrual';
create unique index leave_opening_once on leave_ledger (employee_id, leave_type, origin_year) where kind = 'opening';

create function leave_ledger_append_only() returns trigger language plpgsql as $$
begin raise exception 'leave_ledger is append-only: add an adjustment line with a reason' using errcode = 'P0001'; end $$;
create trigger leave_ledger_no_change before update or delete on leave_ledger
  for each row execute function leave_ledger_append_only();

create table leave_requests (
  id           bigint generated always as identity primary key,
  employee_id  bigint not null references employees,
  leave_type   text   not null references leave_types,
  starts       date   not null,
  ends         date   not null check (ends >= starts),
  half_days    int    not null check (half_days > 0),
  status       text   not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  requested_by text   not null,
  decided_by   text,
  check (decided_by is null or decided_by <> requested_by)
);

-- approve: lock the employee, consume oldest origin year first, one 'taken' line per bucket
create function approve_leave(p_request bigint, p_user text) returns void language plpgsql as $$
declare r leave_requests; b record; left_ int; take int; neg int; cur_year int;
begin
  select * into r from leave_requests where id = p_request for update;
  if r.status <> 'pending' then raise exception 'request % is %', p_request, r.status using errcode = 'P0001'; end if;
  if r.requested_by = p_user then raise exception 'you cannot approve your own leave' using errcode = 'P0001'; end if;
  perform 1 from employees where id = r.employee_id for update;          -- one balance change per employee at a time
  left_ := r.half_days;
  for b in select origin_year, sum(half_days) as bal from leave_ledger
            where employee_id = r.employee_id and leave_type = r.leave_type
            group by origin_year having sum(half_days) > 0 order by origin_year loop
    exit when left_ = 0;
    take := least(b.bal, left_);
    insert into leave_ledger (employee_id, leave_type, origin_year, kind, half_days, request_id, created_by)
    values (r.employee_id, r.leave_type, b.origin_year, 'taken', -take, r.id, p_user);
    left_ := left_ - take;
  end loop;
  if left_ > 0 then                                                       -- only advance leave the policy allows
    select max_negative_half_days into neg from leave_types where code = r.leave_type;
    cur_year := extract(year from r.starts);
    if left_ > neg + least(0, coalesce((select sum(half_days) from leave_ledger where employee_id = r.employee_id
                                         and leave_type = r.leave_type and origin_year = cur_year), 0)) then
      raise exception 'not enough % balance (% half-days short)', r.leave_type, left_ using errcode = 'P0001';
    end if;
    insert into leave_ledger (employee_id, leave_type, origin_year, kind, half_days, request_id, created_by)
    values (r.employee_id, r.leave_type, cur_year, 'taken', -left_, r.id, p_user);
  end if;
  update leave_requests set status = 'approved', decided_by = p_user where id = r.id;
end $$;

-- cancel: the exact opposite of what was taken, bucket by bucket, once
create function cancel_leave(p_request bigint, p_user text) returns void language plpgsql as $$
declare r leave_requests;
begin
  select * into r from leave_requests where id = p_request for update;
  if r.status <> 'approved' then raise exception 'only an approved request can be cancelled (it is %)', r.status using errcode = 'P0001'; end if;
  insert into leave_ledger (employee_id, leave_type, origin_year, kind, half_days, request_id, created_by)
  select employee_id, leave_type, origin_year, 'restore', -sum(half_days), request_id, p_user
    from leave_ledger where request_id = r.id and kind in ('taken','restore')
   group by employee_id, leave_type, origin_year, request_id
  having sum(half_days) <> 0;
  update leave_requests set status = 'cancelled' where id = r.id;
end $$;

create view leave_balances as
select employee_id, leave_type, origin_year, sum(half_days) as half_days
  from leave_ledger group by employee_id, leave_type, origin_year;

-- the monthly accrual job: amounts from the policy row in force (example call; the value is HR's)
-- insert into leave_ledger (employee_id, leave_type, origin_year, kind, half_days, accrual_key, created_by)
-- select e.id, 'annual', 2026, 'accrual', <half-days from the policy row>, '2026-03', 'job:accrual'
--   from employees e where e.hire_date <= date '2026-03-31' and (e.exit_date is null or e.exit_date >= date '2026-03-01')
-- on conflict (employee_id, leave_type, accrual_key) where kind = 'accrual' do nothing;
```

Cancelling a leave that already started (or was paid in a closed payroll) is a policy decision: either refuse after the start date or restore only the days not yet taken; if pay was affected, the difference goes into an adjustment run (`payroll-run-and-rules.md`), never an edit of the closed payslip.

The same FIFO in JavaScript (half-days as integers), used in tests and previews:

```js
function consumeFifo(buckets, halfDays) {      // buckets: [{ originYear, balance }] -> consumption lines
  const lines = [];
  let left = halfDays;
  for (const b of [...buckets].sort((a, z) => a.originYear - z.originYear)) {
    if (left === 0) break;
    const take = Math.min(b.balance, left);
    if (take > 0) { lines.push({ originYear: b.originYear, halfDays: -take }); left -= take; }
  }
  if (left > 0) throw new Error('not enough balance');
  return lines;
}
// 3 days carried from 2025 + 21 days in 2026 (example values), a 5-day leave:
// consumeFifo([{originYear:2025,balance:6},{originYear:2026,balance:42}], 10)
//   -> [{originYear:2025,halfDays:-6},{originYear:2026,halfDays:-4}]; cancel = the same lines negated
```

---

## 4. Prisma and MySQL 8 notes

- **Prisma can't declare `CHECK` constraints, partial unique indexes or triggers.** Put them in a raw SQL migration (`prisma migrate dev --create-only`, then edit the SQL). MySQL enforces `CHECK` from 8.0.16; it has **no partial indexes**: emulate `where kind = 'accrual'` with a generated column that is `NULL` for other kinds and a unique index on it (`NULL`s don't collide).
- **MySQL `TIMESTAMP` is stored as UTC but converted with the session time zone; `DATETIME` has no zone at all.** Use `DATETIME(3)` holding UTC written by the app (Prisma does this) and set the connection to `+00:00`; convert to the entity's zone only for display and for the work-date rule (in the app with the IANA zone, e.g. `Intl.DateTimeFormat` with `timeZone: 'Africa/Cairo'`, never a fixed offset).
- **Idempotent import:** `@@unique([deviceId, deviceUserId, punchedAt])` and `createMany({ data, skipDuplicates: true })` (MySQL `INSERT IGNORE`; note it also hides other errors, so validate rows first).
- **Locking:** `SELECT … FOR UPDATE` works in MySQL InnoDB inside `prisma.$transaction(async (tx) => …)` with `tx.$queryRaw`; Prisma's normal reads don't lock.
- **No RLS in MySQL:** every query needs the tenant (company) filter; a Prisma client extension that adds it is the usual pattern, plus raw queries and background jobs checked by hand (`security-engineer` owns tenant isolation).
