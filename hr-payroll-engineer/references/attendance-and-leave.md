# Attendance, shifts, devices and the leave ledger

Read this before writing or reviewing anything that stores punches (fingerprint, face or card devices, a USB export, a device that pushes to the server, a mobile, QR or web check-in, an Excel import from a device), shifts and rosters (including night shifts that cross midnight), late and overtime minutes, holiday calendars and Ramadan hours, manual attendance corrections, or leave balances (accrual, requests, cancellations, carry-forward, opening balances at go-live, leave at exit). How attendance turns into pay (absence deductions, overtime pay, proration) is in `payroll-run-and-rules.md`; leave pay at exit in `payouts-statutory-and-exit.md`.

The SQL below is self-contained and was run on Postgres 16 (a throwaway container), on its own and, without its stand-in block, after `payroll-run-and-rules.md`'s and `payouts-statutory-and-exit.md`'s SQL in one database (the same checks passed both ways), including: the same device file imported twice (the second import added nothing); an overlapping file imported after the device's clock offset was corrected (only the new punch was added, the old one kept its time, and the batch recorded the offset it used); a fixed-offset device that ignores summer time; a night shift 22:00–06:00 whose morning punch landed on the previous work day; a punch outside every rostered window, an unknown PIN, a punch outside the employee's employment period and punches dated in the future or before the device was installed (each listed as an exception, not guessed); a PIN reused after a leaver, as a safety net (old punches stayed with the leaver, new ones went to the new hire, no duplicated rows; an overlapping mapping was refused); two taps 20 seconds apart on two devices (one punch, flagged as a single punch, raw taps kept); the device health view flagging a log at 90 % of capacity (above the 80 % example threshold), an overdue sync and a clock drift; a manual correction approved by its own requester (refused); an update and a delete on the leave ledger (refused); a manual adjustment with no second person or signed by its maker (refused); a monthly accrual job run twice (one row); a 5-day leave taken from the carried year first and then this year's policy and statutory days, its cancellation restoring exactly those buckets, a request above the balance (refused) and a second cancel of the same request (refused); an unknown-origin opening balance (used first; a second one and one without evidence refused); and at exit, approved future leave cancelled while past leave stayed, and a leave spanning the exit date refused; absence candidates over five rostered days (a day the only device recorded nobody gave one device incident for 3 employees and no `no_punch` rows; a day on approved leave and a holiday gave no candidate; one employee without punches on a normal day was a candidate, and HR's `unpaid_absence` decision showed on it; an employee enrolled on no device was a plain `no_punch`, never a device incident, and a day on an approved mission was no candidate). The JavaScript (the push receiver with a fake data layer: a resend acknowledged in full and adding nothing, an unknown serial and a wrong IP storing nothing, a malformed line held aside, a database failure answered 503, `Shell` and log-delete commands never sent; the FIFO with an unknown-origin bucket; the cumulative accrual totalling exactly the year) was run with Node 24. Prisma and MySQL notes at the end were **not** run; test them in the project.

**Never put a legal number in code or in this file's tables from memory** (annual leave days, sick-leave tiers, overtime limits, Ramadan hours, public holidays). They are rows filled from HR's policy and the lawyer's or accountant's confirmation, each with a source. The values in the tests below are **example values, not real entitlements**.

---

## 1. Punches: UTC instants, idempotent imports, devices keep the fingerprints

**What goes wrong:** the device's local time is stored as if it were UTC, so every punch is 2–3 hours off (and off by one more hour in summer time); the same file is imported twice and everyone has double punches; a device's clock offset is corrected and the next overlapping import adds every punch again at the new time; a device with a wrong clock makes a whole branch "late"; a leaver's device PIN is given to a new hire and the old punches move to the new person; fingerprint templates are copied into the app's database.

**Rules**
- **Keep the raw device local time and store the real instant as UTC (`timestamptz`).** Devices give local wall-clock time with no zone: convert it with the **entity's IANA zone** (`Africa/Cairo`, never a fixed `+02:00`) after the device's measured clock offset. A device set to a fixed offset that never follows summer time is a per-device setting (`clock_mode`), not a guess.
- **Import is idempotent by `(device_id, device_user_id, device_local_time)`**, the raw time, not the converted one: a unique key and `on conflict do nothing`. Re-importing a file, an overlapping range, a retried push or a re-pull after the offset was corrected adds nothing. Each **import batch** stores the channel, the parser, the file hash, the **offset it used** and the server receive time, so changing a device's offset later never rewrites old punches.
- **Measure the clock at every sync** (device time minus server time) and store it on the device and the batch; then set the device's time from the server. A large drift, a punch dated after the batch arrived, or before the device was installed goes to review, not to payroll.
- **Map device users to employees in a dated table** (`device_user_map` with `valid_from`/`valid_to`, no overlaps), never by name and never assuming the PIN is the employee code. A punch maps to whoever held that PIN on its local date. Closing the mapping is part of the exit checklist; punches outside the employee's `employment_periods` (who is employed where and when) are exceptions. **Never reuse a PIN.**
- **Every punch has a `source`**: `device`, `vendor_cloud`, `mobile`, `qr`, `web` or `manual`. Mobile, QR and web check-ins are modelled as one pseudo-device per channel and entity (`devices.kind`), with the employee's app user as the device user and the **server's** receive time as the punch time (a phone's clock is the user's). A mobile punch stores the **geofence result** (`inside`/`outside`/`unknown`, plus accuracy if needed), not a location history; GPS can be faked, so outside or unknown goes to review. QR codes **rotate** (short-lived, signed by the server) so a photo of the code doesn't work from home. Location consent goes to `privacy-legal`; a vendor cloud sync uses its own credentials (`security-engineer`) and the same idempotent insert.
- **The device keeps the biometric template; the app stores only punches.** Fingerprint or face templates are sensitive personal data: if the app must hold them, `privacy-legal` decides consent and retention and `security-engineer` the storage. Never log raw device payloads that contain them.
- **Manual corrections** (forgot to punch, device down) are separate rows with a reason, requested by one person and **approved by another**, never an edit of a device punch.

```sql
create extension if not exists btree_gist;                          -- for the no-overlap rule on the dated PIN map
-- ── STAND-IN: skip this block when payroll-run-and-rules.md's SQL is loaded (the full tables are there) ──
-- entities, employees and employment_periods are minimal stand-ins so this file's SQL also runs on its own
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
create table employment_periods (
  id          bigint generated always as identity primary key,
  employee_id bigint not null references employees,
  entity_id   bigint not null references entities,
  start_date  date   not null,
  end_date    date,                                                    -- inclusive; null = still employed
  exit_type   text
);
-- ── end of stand-in ──
create table attendance_policy (                                       -- HR's choices, dated (test values are examples)
  entity_id             bigint not null references entities,
  valid_from            date   not null,
  duplicate_tap_seconds int    not null check (duplicate_tap_seconds between 0 and 600),
  leave_year            text   not null check (leave_year in ('calendar','hire_anniversary')),
  primary key (entity_id, valid_from)
);
create table devices (
  id                   bigint generated always as identity primary key,
  entity_id            bigint not null references entities,
  serial               text not null unique,                       -- printed on the device: an identifier, not a secret
  kind                 text not null default 'terminal' check (kind in ('terminal','vendor_cloud','mobile','qr','web')),
  active               boolean not null default true,              -- retired or not yet approved: refused
  installed_on         date not null,
  clock_mode           text not null default 'zone' check (clock_mode in ('zone','fixed_offset')),
  fixed_offset_minutes int,                                        -- only for a device that never follows summer time
  clock_offset_seconds int not null default 0,                     -- last measured: device clock minus real time
  sync_every           interval not null default '1 day',          -- expected: push/pull daily, a USB device maybe weekly
  capacity_records     int,                                        -- from the datasheet or the device's capacity screen
  last_record_count    int,
  last_seen_at         timestamptz,
  check ((clock_mode = 'fixed_offset') = (fixed_offset_minutes is not null))
);
create table device_user_map (                                       -- device PIN -> employee, dated, never by name
  device_id      bigint not null references devices,
  device_user_id text   not null,                                   -- the device's user id (PIN), not the employee code
  employee_id    bigint not null references employees,
  valid_from     date   not null,
  valid_to       date,                                              -- inclusive; closed at exit
  primary key (device_id, device_user_id, valid_from),
  check (valid_to is null or valid_to >= valid_from),
  exclude using gist (device_id with =, device_user_id with =, daterange(valid_from, valid_to, '[]') with &&)
);
create table import_batches (
  id                  bigint generated always as identity primary key,
  device_id           bigint not null references devices,
  channel             text not null check (channel in ('usb_file','lan_pull','push','vendor_api','app')),
  parser              text not null,                               -- e.g. 'attlog-tsv-v1', written against a real sample
  file_sha256         text,                                        -- USB files: hash of the stored original
  offset_seconds_used int  not null,                               -- the clock offset this batch was converted with
  server_received_at  timestamptz not null default now(),
  rows_read           int  not null default 0,
  rows_new            int  not null default 0,
  imported_by         text not null
);
create table punches (
  id                bigint generated always as identity primary key,
  device_id         bigint not null references devices,
  device_user_id    text   not null,
  device_local_time timestamp   not null,                          -- exactly what the device said, no zone
  punched_at        timestamptz not null,                          -- the real instant, converted once
  source            text not null default 'device' check (source in ('device','vendor_cloud','mobile','qr','web','manual')),
  device_state      smallint,                                      -- the in/out key: stored, never trusted
  verify_mode       smallint,                                      -- finger, face, card, PIN (codes vary by firmware)
  geofence          text check (geofence in ('inside','outside','unknown')),   -- mobile: the result, not the location
  import_batch_id   bigint not null references import_batches,
  unique (device_id, device_user_id, device_local_time)            -- the raw time: a corrected offset never duplicates
);

-- one call per file, pull or push body; rows: {user, local, state, verify}; p_drift = device clock minus server clock now
create function import_punches(p_device bigint, p_channel text, p_parser text, p_sha text, p_rows jsonb, p_user text,
                               p_drift int default null, p_record_count int default null) returns int
language plpgsql as $$
declare d devices; tz_ text; b bigint; n int;
begin
  select * into d from devices where id = p_device and active for update;
  if not found then raise exception 'unknown or inactive device %', p_device using errcode = 'P0001'; end if;
  select tz into tz_ from entities where id = d.entity_id;
  d.clock_offset_seconds := coalesce(p_drift, d.clock_offset_seconds);
  update devices set clock_offset_seconds = d.clock_offset_seconds, last_seen_at = now(),
                     last_record_count = coalesce(p_record_count, last_record_count) where id = p_device;
  insert into import_batches (device_id, channel, parser, file_sha256, offset_seconds_used, rows_read, imported_by)
  values (p_device, p_channel, p_parser, p_sha, d.clock_offset_seconds, jsonb_array_length(p_rows), p_user) returning id into b;
  insert into punches (device_id, device_user_id, device_local_time, punched_at, source, device_state, verify_mode, import_batch_id)
  select p_device, trim(r->>'user'), (r->>'local')::timestamp,
         (case when d.clock_mode = 'zone' then (r->>'local')::timestamp at time zone tz_
               else ((r->>'local')::timestamp - make_interval(mins => d.fixed_offset_minutes)) at time zone 'UTC' end)
           - make_interval(secs => d.clock_offset_seconds),
         case d.kind when 'terminal' then 'device' else d.kind end, (r->>'state')::smallint, (r->>'verify')::smallint, b
    from jsonb_array_elements(p_rows) r
  on conflict (device_id, device_user_id, device_local_time) do nothing;
  get diagnostics n = row_count;
  update import_batches set rows_new = n where id = b;
  return n;
end $$;
```

A local time that falls in the summer-time change hour is ambiguous or missing; Postgres picks one reading. Flag those punches for HR rather than trusting them blindly.

---

## 2. Time-attendance devices (fingerprint, face, card)

**What goes wrong:** the app parses the device's Excel report, which the device already summarised against its own schedule, instead of the raw log; the in/out key is trusted, so one forgotten press turns a day into an absence; the on-site agent clears the device after each pull, an upload fails, and a month is gone; the log fills up and the device silently overwrites its oldest punches (or stops recording, depending on a device setting); a device that was offline for two weeks uploads everything after payroll was approved; the push endpoint stores whatever any serial number sends; a parser is written from a guessed file layout.

ZKTeco is the common example in Egypt; other vendors work the same way, with different details. **Models and firmware differ** (file columns, codes, push options): never invent a layout or a code. **Get a sample export or push capture from the customer's real device**, write one parser per format, test it on that sample, and refuse a binary or garbled file with a clear error.

**Four ways in, one idempotent insert**

| Path | Use it when | What it needs |
|---|---|---|
| **USB export file** | Standalone devices with no network (USB only), or as a fallback | The **raw attendance log** (often `<n>_attlog.dat`: tab-separated, no header, PIN and local date-time first, then state, verify and work-code columns whose order varies by model; check the layout on a file from the real unit). **Import the raw log, never the SSR Excel report**: it is already first/last punch per day, computed against the device's own schedule. Store the original file and its hash. Exporting doesn't empty the device, so the next file overlaps: the dedup key handles it. |
| **LAN pull with an on-site agent** | The device is on the office network and the app is in the cloud | A small agent (a PC or mini computer on site) talks to the device's binary protocol (TCP port 4370 on many models: check on the real unit; open-source libraries exist for Python and Node) and sends the punches to the app over HTTPS with its own token. Set a **non-zero comm key**, put the devices on their own VLAN, **never port-forward 4370 to the internet**. Some newer face devices don't answer the old protocol: test first. |
| **PUSH (ADMS / "Cloud Server Setting")** | The firmware has ADMS. It is **optional on some models: check the device menu on the real unit before promising live sync** | The device calls the server (`/iclock/cdata` for the handshake and uploads, `/iclock/getrequest` to poll for commands, `/iclock/devicecmd` for results). Reply `OK: <n>` or it resends the same batch on every heartbeat. Paths, replies and retry behaviour are what common firmware does: confirm them with a capture from the real unit. Rules below. |
| **The vendor's server software** (its own attendance server with an API) | The customer already runs it, or the firmware is one your receiver can't handle | The customer hosts and **patches** it; change its **default admin password** (default passwords on such servers have been exploited); read the API docs on their installed version, since field names change between versions. Pull incrementally by time, same insert. |

**Push endpoint rules** (`security-engineer` for the edge)
- On most firmware the serial number (`SN` in the query) is the device's only identity and is printed on it; check on the real unit whether it offers anything more. **Store punches only from registered, active serials** (an admin approves a new one); an unknown serial gets a plain `OK` (not `OK: <n>`), nothing is stored, and it is listed for approval (backfill later with the firmware's attendance query command, e.g. `DATA QUERY ATTLOG`, or a USB file). Pin the source IP where possible and **rate-limit** per serial and IP.
- Serve it over **HTTPS through a reverse proxy**; if the device can only speak HTTP, keep that leg on the customer's LAN or VPN to a relay, never plain HTTP from the open internet with nothing else checking.
- Store the raw body first, then parse; a line that doesn't parse is **held aside**, not dropped. Reply `OK: <lines received>` (duplicates included, or the device keeps resending); reply **5xx when the database is down** so the device keeps the punches and resends them (test this on the real unit: unplug the database during a trial push and check nothing is lost).
- **Never queue `Shell` commands** (they run on the device's OS) and never a log-delete command from the app. Treat `Return=0` on `devicecmd` as the only proof a command ran (the success code on common firmware; confirm on the real unit).

**Rules for every path**
- **Punch state codes: store, don't trust.** The in/out key depends on someone pressing it (some modes carry yesterday's choice over, some firmware always sends the same value). **Derive in and out from the shift window** (first and last punch, §3); show the device state only as a hint and flag conflicts. Store the **verify mode** too (finger, face, card, PIN): a pattern of PIN-only punches is worth a look.
- **Device clock:** local time with no zone; attach the entity's zone. Note whether the device follows summer time or keeps a fixed offset, measure the drift at each sync and **set the time from the server** (push: the firmware's set-time command, e.g. `SET OPTIONS DateTime=` on common firmware, checked on the real unit; pull: the library's set-time call). Store server receive time next to device time. A clock that jumps (punches in the future, before installation, or a big drift) goes to review. Anyone with the device's admin menu can change its clock, so detect rather than trust.
- **Log capacity:** the device's log has a fixed size; when full it may **overwrite the oldest records** (a device setting) or stop recording. Pull often, store each device's capacity and last record count, and **alert at about 80 %** (an example threshold) or when a device hasn't synced on schedule.
- **Never clear the device's log from the app or the agent.** Clearing is permanent with no undo. If the log must be emptied, do it from the device menu by date range, only for a range the app has stored and verified (counts per day match).
- **Late uploads:** a device that was offline uploads in bulk later. The insert is idempotent; a late punch before the run is released makes the affected payslips `stale` (their `payslips.inputs_hash` no longer matches; a stale payslip blocks approval and release until that employee is recalculated); a late punch into a month that is `released` or later goes to an **adjustment run** (`payroll-run-and-rules.md`). Never edit a closed month.
- **Users and PINs:** PIN ≠ employee id; the map is dated (§1); never reuse a PIN; at exit, **delete the leaver from every device** and confirm the device's success reply, then close the map. Unknown PINs are held aside in the exceptions list. Enrollment (fingerprint, face) happens on the device and the templates stay there; with several devices, enroll on each or use the vendor's own sync.
- **Duplicate taps:** keep every raw punch. When computing first in and last out, **collapse taps within a short window** (a policy row, e.g. 60 seconds) across **all the entity's devices**: two taps at the door are one arrival, so the day shows a missing check-out instead of a 0-minute shift.

```sql
-- devices to look at today (80 % and the 2-minute drift are example thresholds: make them policy rows)
create view device_health as
select d.id, d.serial, d.last_seen_at, d.last_record_count, d.capacity_records, d.clock_offset_seconds,
       array_remove(array[
         case when d.capacity_records > 0 and d.last_record_count >= 0.8 * d.capacity_records then 'log_80pct_full' end,
         case when d.kind <> 'mobile' and coalesce(d.last_seen_at, '-infinity') < now() - d.sync_every then 'sync_overdue' end,
         case when abs(d.clock_offset_seconds) > 120 then 'clock_drift' end], null) as problems
  from devices d where d.active;
-- select * from device_health where cardinality(problems) > 0;
```

The push receiver as plain functions (any framework; `db` is your data layer, `importPunches` wraps `import_punches` in one transaction with the raw body and held-aside lines):

```js
const LINE = /^\s*(\S+)\t(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\t?(\d*)\t?(\d*)/;          // PIN, local time, state, verify
const ALLOWED = /^(DATA (UPDATE|DELETE|QUERY) USERINFO|DATA QUERY ATTLOG|SET OPTIONS DateTime=|INFO$|CHECK$)/;  // common firmware's commands (check on the real unit); never Shell, never a log delete

export async function handleCdata({ query, body, ip }, db) {                     // POST /iclock/cdata?SN=…&table=ATTLOG
  const device = await db.activeDeviceBySerial(String(query.SN ?? ''));
  if (!device || (device.allowedIp && device.allowedIp !== ip)) {
    await db.noteUnknownSerial(String(query.SN ?? ''), ip);                     // listed for approval, nothing stored
    return { status: 200, text: 'OK' };
  }
  if (query.table !== 'ATTLOG') return { status: 200, text: 'OK' };             // other tables: decide; never store templates
  const lines = String(body ?? '').split(/\r?\n/).filter((l) => l.trim());
  const rows = [], heldAside = [];
  for (const l of lines) {
    const m = LINE.exec(l);
    if (m) rows.push({ user: m[1], local: m[2], state: m[3] || null, verify: m[4] || null }); else heldAside.push(l);
  }
  try { await db.importPunches(device.id, 'push', { rawBody: body, rows, heldAside }); }
  catch { return { status: 503, text: 'retry later' }; }                       // the device keeps them and resends
  return { status: 200, text: `OK: ${lines.length}` };                          // all received lines, duplicates included
}

export async function handleGetRequest({ query }, db) {                         // GET /iclock/getrequest?SN=…
  const device = await db.activeDeviceBySerial(String(query.SN ?? ''));
  if (!device) return { status: 200, text: 'OK' };
  await db.touchDevice(device.id);                                              // last_seen_at
  const cmd = await db.nextCommand(device.id);                                  // queued by the app, maker-checked if it deletes users
  return { status: 200, text: cmd && ALLOWED.test(cmd.text) ? `C:${cmd.id}:${cmd.text}` : 'OK' };
}
```

---

## 3. Shifts, rosters and which day a punch belongs to

**What goes wrong:** a night shift from 22:00 to 06:00 is split into two half-days, so the employee is "absent" on one day and has a punch with no check-in on the next; the day is taken from the UTC date, so anyone punching between midnight and 02:00 Cairo time lands on the wrong day; late minutes are counted from the wrong shift; two taps at the door within seconds look like a full day that lasted zero minutes.

**Rules**
- **A punch belongs to the rostered shift whose window contains it**, not to its calendar date. The window is the shift start minus an early allowance to the shift end plus a late allowance, in the entity's zone; a shift whose end is not after its start crosses midnight and ends the next day.
- **Rosters say who works which shift on which work date** (`roster(employee, work_date, shift)`); a fixed weekly pattern can generate them. Rest days and holidays are roster facts too.
- **A punch that fits no window is an exception** for HR to resolve (unrostered work, wrong device user), never assigned by guessing. So are unknown PINs, punches outside an employment period and punches with a suspect clock.
- **First in and last out per (employee, work date)**, after collapsing duplicate taps across devices, give worked minutes, computed from UTC instants, so a summer-time night counts its real hours. A day with one punch left is a missing check-in or check-out for HR. Late, early leave and overtime minutes come from the shift with **grace minutes and rounding rules as policy rows** (HR decides; the law may limit them: ask).
- **Overtime counts only when approved** (pre-approval or approval after the fact, by someone other than the employee); unapproved extra minutes are shown, not paid. Rates are rule rows (`payroll-run-and-rules.md`); **overtime-hour limits are rule rows too** (per day, week or year, warn or block, values from the lawyer). **Time off in lieu** is a leave type fed from approved overtime (an accrual line keyed by the overtime approval), with any expiry from policy.
- **Absence is a candidate list, never an automatic deduction.** A rostered day becomes a candidate only when it has no punches, no approved correction, no approved leave, no holiday and no approved mission or work from home; HR confirms each one before the attendance cut-off (`absence_candidates` and `absence_decisions`, end of section 4). **A device that recorded nobody all day is a device incident** (`device_incidents`): fix the punches, don't dock the whole branch.
- **Holiday calendars and Ramadan hours are per entity and per year**, entered by HR each year with their dates (`holidays(entity, holiday_date, name)`, `shift_overrides(entity, from, to, shift)`), never computed or hard-coded. A group with entities in two countries has two calendars and two zones.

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

-- each punch with the employee its PIN belonged to on that local date (at most one: the map can't overlap)
create view punch_employee as
select p.*, d.entity_id, en.tz, (p.punched_at at time zone en.tz)::date as local_date, m.employee_id
  from punches p join devices d on d.id = p.device_id join entities en on en.id = d.entity_id
  left join device_user_map m on m.device_id = p.device_id and m.device_user_id = p.device_user_id
   and daterange(m.valid_from, m.valid_to, '[]') @> (p.punched_at at time zone en.tz)::date;

-- duplicate taps: across all devices, a tap within the policy window after the previous one is not a new punch
create view punches_collapsed as
select * from (
  select pe.*, lag(pe.punched_at) over (partition by pe.employee_id order by pe.punched_at, pe.id) as prev_at,
         coalesce((select a.duplicate_tap_seconds from attendance_policy a where a.entity_id = pe.entity_id
                    and a.valid_from <= pe.local_date order by a.valid_from desc limit 1), 0) as tap_window
    from punch_employee pe where pe.employee_id is not null) x
 where prev_at is null or punched_at - prev_at > make_interval(secs => tap_window);

-- each punch with the work date of the rostered shift whose window contains it (nearest shift start wins)
create view punch_work_days as
select c.id as punch_id, c.employee_id, c.punched_at, w.work_date, w.shift_id
  from punches_collapsed c
  left join lateral (
    select r.work_date, r.shift_id
      from roster r join shifts s on s.id = r.shift_id
     where r.employee_id = c.employee_id
       and r.work_date between c.local_date - 1 and c.local_date + 1
       and c.punched_at >= ((r.work_date + s.starts) at time zone c.tz) - make_interval(mins => s.early_minutes)
       and c.punched_at <  (((r.work_date + case when s.ends <= s.starts then 1 else 0 end) + s.ends) at time zone c.tz)
                           + make_interval(mins => s.late_minutes)
     order by abs(extract(epoch from c.punched_at - ((r.work_date + s.starts) at time zone c.tz)))
     limit 1
  ) w on true;

create view attendance_days as
select employee_id, work_date, shift_id, min(punched_at) as first_in, max(punched_at) as last_out,
       count(*) as punches, count(*) = 1 as single_punch,         -- a missing in or out for HR, not a 0-minute day
       (extract(epoch from max(punched_at) - min(punched_at)) / 60)::int as worked_minutes
  from punch_work_days where work_date is not null
 group by employee_id, work_date, shift_id;

-- punches HR must resolve; none is dropped or guessed
create view punch_exceptions as
select punch_id as id, 'no_shift_window' as problem from punch_work_days where work_date is null
union all
select id, 'unknown_device_user' from punch_employee where employee_id is null
union all
select pe.id, 'outside_employment' from punch_employee pe where pe.employee_id is not null and not exists (
  select 1 from employment_periods ep where ep.employee_id = pe.employee_id and ep.entity_id = pe.entity_id
     and pe.local_date between ep.start_date and coalesce(ep.end_date, 'infinity'))
union all
select p.id, 'clock_suspect' from punches p join import_batches b on b.id = p.import_batch_id join devices d on d.id = p.device_id
 where p.punched_at > b.server_received_at + interval '5 minutes' or p.device_local_time::date < d.installed_on;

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

## 4. The leave ledger: balances by origin year, never an editable number

**What goes wrong:** `employees.leave_balance` is a number HR edits, so nobody can say why it is 14; a cancelled leave adds back days to the wrong year (or twice); the monthly accrual job runs twice after a restart and doubles everyone's accrual; 0.83 days a month (10 days a year, an example) is rounded each month and the year ends short; carried-over days are lost or kept forever by accident; a policy expiry wipes days the law protects; at go-live everyone starts at zero; sick leave is paid at 100 % because nothing links the leave type to its pay rule; an employee leaves with an approved leave next month still deducted from the balance.

**Rules**
- **A balance is the sum of an append-only ledger** per (employee, leave type, source, origin year): `opening`, `accrual`, `taken`, `restore`, `adjustment`, `encashment`, `exit_payout`. Store **hundredths of a day as integers** (2.5 days = 250; minutes for hourly leave), never floats. A DB trigger refuses update and delete.
- **Each line has `source = statutory | policy`**: the legal entitlement and what the company adds on top. **Caps, expiry and forfeiture apply only to policy lines** unless the lawyer confirms otherwise. Which source is used first within a year is a policy decision (the code below uses policy days first).
- **Each leave type points at a pay-treatment rule** (`pay_rule_code` → dated rule rows in `payroll-run-and-rules.md`: pay percentage per tier, which base, who bears it, any third-party reimbursement). Values come from the accountant or lawyer.
- **Taking leave consumes the oldest origin year first (FIFO)** and writes one `taken` line per bucket it used, linked to the request. **Cancel writes the exact opposite lines** (same buckets, same amounts) and only once. The request row is locked while this happens, so a double click can't take the days twice.
- **Accrual is cumulative and idempotent**: each run books *entitlement to date minus what was already accrued*, with one named rounding rule, so remainders never drift; one line per (employee, type, source, accrual key such as `2026-03`), a partial unique index, `on conflict do nothing`. The amount comes from the policy row in force (entitlement can depend on service years, age or job type: ask HR and the lawyer; never hard-code).
- **The leave year is a policy row** (calendar year or hire anniversary, `attendance_policy.leave_year`); `origin_year` follows it.
- **Carry-forward, expiry and caps are policy questions with legal limits.** Don't invent an expiry or a cap; if HR wants one, the lawyer confirms it first. The FIFO buckets make any confirmed rule easy to apply later.
- **Opening balances at go-live** are one `opening` line per (employee, type, source, origin year) from HR's sheet, imported idempotently, totals checked with HR. If HR has no year breakdown, import it into an **unknown-origin bucket** (`origin_year` null, evidence in `reason`), consumed first.
- **Manual adjustments are maker-checker:** the line is written when a second person approves it (`created_by` ≠ `signed_off_by`, enforced).
- **A negative balance** is allowed only if the leave type's policy allows it (advance leave), up to a limit. **At exit, cancel approved leave dated after the exit date** (exact restore) before the balance is read; the remaining balance (positive or negative) goes to the final settlement worksheet as a line for the accountant to value (`payouts-statutory-and-exit.md`).
- **Sick and other medical leave documents are sensitive** (`privacy-legal`): store the file privately, show only "documented" to managers.

```sql
create table leave_types (
  code                    text primary key,
  pay_rule_code           text not null,                  -- rule_rows.rule_code for its pay treatment (dated, confirmed)
  max_negative_hundredths int  not null default 0 check (max_negative_hundredths >= 0)
);
create table leave_ledger (
  id            bigint generated always as identity primary key,
  employee_id   bigint not null references employees,
  leave_type    text   not null references leave_types,
  source        text   not null check (source in ('statutory','policy')),
  origin_year   int,                                       -- null = unknown origin (go-live without a breakdown)
  kind          text   not null check (kind in ('opening','accrual','taken','restore','adjustment','encashment','exit_payout')),
  hundredths    int    not null check (hundredths <> 0),   -- hundredths of a day
  request_id    bigint,
  accrual_key   text,
  reason        text,
  created_by    text   not null,
  signed_off_by text,
  created_at    timestamptz not null default now(),
  check ((kind in ('taken','restore')) = (request_id is not null)),
  check ((kind = 'accrual') = (accrual_key is not null)),
  check (kind not in ('adjustment','encashment','exit_payout') or reason is not null),
  check (origin_year is not null or kind in ('taken','restore') or (kind = 'opening' and reason is not null)),
  check (kind <> 'adjustment' or (signed_off_by is not null and signed_off_by <> created_by))
);
create unique index leave_accrual_once on leave_ledger (employee_id, leave_type, source, accrual_key) where kind = 'accrual';
create unique index leave_opening_once on leave_ledger (employee_id, leave_type, source, origin_year) nulls not distinct
  where kind = 'opening';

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
  hundredths   int    not null check (hundredths > 0),
  status       text   not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  requested_by text   not null,
  decided_by   text,
  check (decided_by is null or decided_by <> requested_by)
);

-- approve: lock the employee, unknown origin first, then the oldest year (policy days first), one 'taken' line per bucket
create function approve_leave(p_request bigint, p_user text) returns void language plpgsql as $$
declare r leave_requests; b record; left_ int; take int; neg int; cur_year int;
begin
  select * into r from leave_requests where id = p_request for update;
  if r.status <> 'pending' then raise exception 'request % is %', p_request, r.status using errcode = 'P0001'; end if;
  if r.requested_by = p_user then raise exception 'you cannot approve your own leave' using errcode = 'P0001'; end if;
  perform 1 from employees where id = r.employee_id for update;          -- one balance change per employee at a time
  left_ := r.hundredths;
  for b in select origin_year, source, sum(hundredths) as bal from leave_ledger
            where employee_id = r.employee_id and leave_type = r.leave_type
            group by origin_year, source having sum(hundredths) > 0
            order by origin_year nulls first, source = 'statutory' loop
    exit when left_ = 0;
    take := least(b.bal, left_);
    insert into leave_ledger (employee_id, leave_type, source, origin_year, kind, hundredths, request_id, created_by)
    values (r.employee_id, r.leave_type, b.source, b.origin_year, 'taken', -take, r.id, p_user);
    left_ := left_ - take;
  end loop;
  if left_ > 0 then                                                       -- only advance leave the policy allows
    select max_negative_hundredths into neg from leave_types where code = r.leave_type;
    cur_year := extract(year from r.starts);   -- calendar leave year shown; with hire_anniversary compute the origin year from the policy row
    if left_ > neg + least(0, coalesce((select sum(hundredths) from leave_ledger where employee_id = r.employee_id
                                         and leave_type = r.leave_type and origin_year = cur_year), 0)) then
      raise exception 'not enough % balance (% hundredths short)', r.leave_type, left_ using errcode = 'P0001';
    end if;
    insert into leave_ledger (employee_id, leave_type, source, origin_year, kind, hundredths, request_id, created_by)
    values (r.employee_id, r.leave_type, 'policy', cur_year, 'taken', -left_, r.id, p_user);
  end if;
  update leave_requests set status = 'approved', decided_by = p_user where id = r.id;
end $$;

-- cancel: the exact opposite of what was taken, bucket by bucket, once
create function cancel_leave(p_request bigint, p_user text) returns void language plpgsql as $$
declare r leave_requests;
begin
  select * into r from leave_requests where id = p_request for update;
  if r.status <> 'approved' then raise exception 'only an approved request can be cancelled (it is %)', r.status using errcode = 'P0001'; end if;
  insert into leave_ledger (employee_id, leave_type, source, origin_year, kind, hundredths, request_id, created_by)
  select employee_id, leave_type, source, origin_year, 'restore', -sum(hundredths), request_id, p_user
    from leave_ledger where request_id = r.id and kind in ('taken','restore')
   group by employee_id, leave_type, source, origin_year, request_id
  having sum(hundredths) <> 0;
  update leave_requests set status = 'cancelled' where id = r.id;
end $$;

-- at exit: approved leave after the exit date is cancelled (exact restore) before the balance goes to the settlement
create function cancel_leave_after_exit(p_period bigint, p_user text) returns int language plpgsql as $$
declare p_employee bigint; x date; r record; n int := 0;
begin
  select employee_id, end_date into p_employee, x from employment_periods where id = p_period;
  if x is null then raise exception 'employment period % has no end date', p_period using errcode = 'P0001'; end if;
  perform 1 from employees where id = p_employee for update;
  if exists (select 1 from leave_requests where employee_id = p_employee and status = 'approved' and starts <= x and ends > x) then
    raise exception 'an approved leave spans the exit date: HR shortens it first' using errcode = 'P0001';
  end if;
  for r in select id from leave_requests where employee_id = p_employee and status = 'approved' and starts > x loop
    perform cancel_leave(r.id, p_user); n := n + 1;
  end loop;
  return n;
end $$;

create view leave_balances as
select employee_id, leave_type, source, origin_year, sum(hundredths) as hundredths
  from leave_ledger group by employee_id, leave_type, source, origin_year;

-- the monthly accrual job: amount = entitlement to date minus already accrued (example call; the value is HR's)
-- insert into leave_ledger (employee_id, leave_type, source, origin_year, kind, hundredths, accrual_key, created_by)
-- select e.employee_id, 'annual', 'statutory', 2026, 'accrual', <due to date from the policy row> - <already accrued>, '2026-03', 'job:accrual'
--   from employment_periods e where e.start_date <= date '2026-03-31' and (e.end_date is null or e.end_date >= date '2026-03-01')
-- on conflict (employee_id, leave_type, source, accrual_key) where kind = 'accrual' do nothing;
```

Cancelling a leave that already started (or was paid in a closed payroll) is a policy decision: either refuse after the start date or restore only the days not yet taken; if pay was affected, the difference goes into an adjustment run (`payroll-run-and-rules.md`), never an edit of the closed payslip.

**Absence candidates (section 3).** A rostered past work day with no attendance is a *candidate*, after taking out approved leave, holidays, missions and work from home, and approved corrections. HR confirms each one before the attendance cut-off; only a confirmed `unpaid_absence` reaches the payroll inputs. A day on which none of the employee's devices recorded anybody is a **device incident**: one item for HR (collect the punches, approve corrections), never an absence for every employee on it.

```sql
create table holidays (entity_id bigint not null references entities, holiday_date date not null, name text not null,
                       primary key (entity_id, holiday_date));                    -- HR enters them each year
create table away_approvals (                                                     -- missions and work from home
  id          bigint generated always as identity primary key,
  employee_id bigint not null references employees,
  kind        text not null check (kind in ('mission','wfh')),
  starts      date not null, ends date not null check (ends >= starts),
  approved_by text not null
);
create table absence_decisions (                                                  -- HR confirms before the attendance cut-off
  employee_id bigint not null references employees,
  work_date   date   not null,
  decision    text   not null check (decision in ('unpaid_absence','not_absent')),
  reason      text   not null check (length(trim(reason)) >= 3),
  decided_by  text   not null,
  decided_at  timestamptz not null default now(),
  primary key (employee_id, work_date)
);

-- rostered past work days with no punch, no leave, no holiday, no mission or WFH and no approved correction.
-- A candidate, never a deduction: only an 'unpaid_absence' decision goes into the payslip's inputs.
create view absence_candidates as
select r.employee_id, r.work_date, r.shift_id, ep.entity_id,
       case when exists (select 1 from device_user_map m where m.employee_id = r.employee_id
                           and daterange(m.valid_from, m.valid_to, '[]') @> r.work_date)
             and not exists (                                       -- enrolled, and none of their devices recorded anyone that day
              select 1 from device_user_map m join punch_employee pe on pe.device_id = m.device_id and pe.local_date = r.work_date
               where m.employee_id = r.employee_id and daterange(m.valid_from, m.valid_to, '[]') @> r.work_date)
            then 'device_incident' else 'no_punch' end as kind,
       d.decision
  from roster r
  join employment_periods ep on ep.employee_id = r.employee_id
   and r.work_date between ep.start_date and coalesce(ep.end_date, 'infinity')
  join entities en on en.id = ep.entity_id
  left join absence_decisions d on d.employee_id = r.employee_id and d.work_date = r.work_date
 where r.work_date < (now() at time zone en.tz)::date
   and not exists (select 1 from attendance_days a where a.employee_id = r.employee_id and a.work_date = r.work_date)
   and not exists (select 1 from attendance_corrections c where c.employee_id = r.employee_id and c.work_date = r.work_date and c.status = 'approved')
   and not exists (select 1 from holidays h where h.entity_id = ep.entity_id and h.holiday_date = r.work_date)
   and not exists (select 1 from leave_requests l where l.employee_id = r.employee_id and l.status = 'approved' and r.work_date between l.starts and l.ends)
   and not exists (select 1 from away_approvals w where w.employee_id = r.employee_id and r.work_date between w.starts and w.ends);

-- a device that recorded nobody on a rostered day is one incident, not one absence per employee
create view device_incidents as
select m.device_id, c.work_date, count(distinct c.employee_id) as employees_affected
  from absence_candidates c join device_user_map m on m.employee_id = c.employee_id
   and daterange(m.valid_from, m.valid_to, '[]') @> c.work_date
 where c.kind = 'device_incident'
 group by m.device_id, c.work_date;
```

The same FIFO and the cumulative accrual in JavaScript (hundredths as integers), used in tests and previews:

```js
function consumeFifo(buckets, hundredths) {   // buckets: [{ originYear (null = unknown), balance }] -> consumption lines
  const lines = [];
  let left = hundredths;
  for (const b of [...buckets].sort((a, z) => (a.originYear ?? -Infinity) - (z.originYear ?? -Infinity))) {
    if (left === 0) break;
    const take = Math.min(b.balance, left);
    if (take > 0) { lines.push({ originYear: b.originYear, hundredths: -take }); left -= take; }
  }
  if (left > 0) throw new Error('not enough balance');
  return lines;
}
// 3 days carried from 2025 + 20 days in 2026 (made-up example values), a 5-day leave:
// consumeFifo([{originYear:2025,balance:300},{originYear:2026,balance:2000}], 500)
//   -> [{originYear:2025,hundredths:-300},{originYear:2026,hundredths:-200}]; cancel = the same lines negated

function accrualDue(annualHundredths, monthsElapsed, alreadyAccrued) {   // cumulative: remainders never drift
  return Math.floor(annualHundredths * monthsElapsed / 12) - alreadyAccrued;   // floor = the named rounding rule here
}
// 10 days a year (example): months 1..12 book 83, 83, 84, 83, 83, 84, … and the year totals exactly 1000
```

---

## 5. Prisma and MySQL 8 notes

- **Prisma can't declare `CHECK` constraints, partial unique indexes, exclusion constraints or triggers.** Put them in a raw SQL migration (`prisma migrate dev --create-only`, then edit the SQL). MySQL enforces `CHECK` from 8.0.16; it has **no partial indexes**: emulate `where kind = 'accrual'` with a generated column that is `NULL` for other kinds and a unique index on it (`NULL`s don't collide). It has **no exclusion constraints**: check the dated PIN map for overlaps in the same transaction that inserts it, with the device row locked.
- **MySQL `TIMESTAMP` is stored as UTC but converted with the session time zone; `DATETIME` has no zone at all.** Use `DATETIME(3)` holding UTC written by the app (Prisma does this) and set the connection to `+00:00`; keep the raw device time in a second `DATETIME` column labelled as local; convert to the entity's zone only for display and for the work-date rule (in the app with the IANA zone, e.g. `Intl.DateTimeFormat` with `timeZone: 'Africa/Cairo'`, never a fixed offset).
- **Idempotent import:** `@@unique([deviceId, deviceUserId, deviceLocalTime])` and `createMany({ data, skipDuplicates: true })` (MySQL `INSERT IGNORE`; note it also hides other errors, so validate rows first).
- **Locking:** `SELECT … FOR UPDATE` works in MySQL InnoDB inside `prisma.$transaction(async (tx) => …)` with `tx.$queryRaw`; Prisma's normal reads don't lock.
- **No RLS in MySQL:** every query needs the tenant (company) filter; a Prisma client extension that adds it is the usual pattern, plus raw queries and background jobs checked by hand (`security-engineer` owns tenant isolation).
