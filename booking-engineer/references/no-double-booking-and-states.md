# Data model, no double booking, capacity, holds, states, cancel and no-show

Read this before writing or reviewing the bookings table, the route or action that creates a booking, anything that changes a booking's status (confirm, cancel, reschedule, no-show, expire), deposits, classes with seats, a waitlist, or clinic patients and their notes. Taking the payment itself belongs to `payments-engineer`; sending messages to `notifications-engineer`; who may press which admin button to `admin-dashboard`. ORM APIs change between versions: check current docs (Prisma, Supabase, Mongoose; checked 2026-12).

The SQL below was run on Postgres 16 (btree_gist, EXCLUDE, the partial unique index, the trigger, the expire-then-insert transaction, two concurrent sessions, the waitlist offer function and trigger, and `book_slot` with stub `auth.uid()` and roles: a direct client insert refused by RLS, `anon` refused, another customer's stale hold expired, two concurrent "any available" requests getting stylists A and B, two concurrent requests from one customer at the cap giving one success, a break, closed hours and a too-close cash reference refused). The Prisma and supabase-js error shapes were **not** run; test them in the project.

---

## 1. Tables (Postgres / Supabase)

```sql
create extension if not exists btree_gist;   -- on Supabase: also available from Dashboard → Database → Extensions

create table resources (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('staff','room','court','table','equipment')),
  name        text not null,
  branch_id   bigint,
  active      boolean not null default true
);

create table services (
  id                 bigint generated always as identity primary key,
  name               text not null,
  duration_min       int  not null check (duration_min > 0),
  buffer_before_min  int  not null default 0,
  buffer_after_min   int  not null default 0,
  price_piasters     int  not null check (price_piasters >= 0),
  deposit_piasters   int  not null default 0,
  active             boolean not null default true
);
create table resource_services (resource_id bigint references resources, service_id bigint references services, primary key (resource_id, service_id));

create table bookings (
  id               bigint generated always as identity primary key,
  resource_id      bigint not null references resources,
  service_id       bigint not null references services,
  customer_id      uuid,                       -- or customer_phone text (E.164) for guests
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  blocked          tstzrange   not null,       -- [starts_at - buffer_before, ends_at + buffer_after)
  status           text not null default 'held'
                   check (status in ('held','confirmed','completed','cancelled','no_show','expired')),
  expires_at       timestamptz,                -- only for 'held'
  service_name     text not null,              -- snapshot
  duration_min     int  not null,              -- snapshot
  price_piasters   int  not null,              -- snapshot
  deposit_piasters int  not null default 0,    -- snapshot
  source           text not null default 'web',-- web, admin, phone, walk_in
  cancel_token_hash text,                      -- see §6
  cancelled_at     timestamptz,
  cancelled_by     text,
  created_at       timestamptz not null default now(),
  check (ends_at > starts_at),
  check (status <> 'held' or expires_at is not null),
  constraint bookings_no_overlap
    exclude using gist (resource_id with =, blocked with &&)
    where (status in ('held','confirmed'))
);
create index bookings_resource_start on bookings (resource_id, starts_at);
```

### `blocked` is set by the server or a trigger, not a generated column

`GENERATED ALWAYS AS (tstzrange(starts_at - …, ends_at + …)) STORED` fails with `42P17: generation expression is not immutable` (`timestamptz ± interval` depends on the session time zone). Either compute it in the booking function, or:

```sql
create or replace function bookings_set_blocked() returns trigger language plpgsql as $$
begin
  new.blocked := tstzrange(
    new.starts_at - make_interval(mins => coalesce((select buffer_before_min from services where id = new.service_id), 0)),
    new.ends_at   + make_interval(mins => coalesce((select buffer_after_min  from services where id = new.service_id), 0)),
    '[)');
  return new;
end $$;
create trigger bookings_blocked before insert or update of starts_at, ends_at, service_id on bookings
  for each row execute function bookings_set_blocked();
```

A BEFORE trigger runs before the NOT NULL check, so inserts may leave `blocked` out and the trigger fills it (verified).

`'[)'` means 10:00–10:30 and 10:30–11:00 don't overlap. Buffers are inside `blocked`, so the 10-minute cleanup after a haircut can't be booked by a parallel request either.

### Why not `now()` in the constraint

`WHERE (status = 'held' AND expires_at > now())` is rejected (`42P17: functions in index predicate must be marked IMMUTABLE`). The constraint covers `status in ('held','confirmed')` only; expired holds are turned into `expired` inside the booking transaction (§4).

### Adding the constraint to a table that already has overlaps

The `ALTER TABLE … ADD CONSTRAINT` fails while overlaps exist. List them first (read-only) and show the owner; never cancel bookings unasked:

```sql
select a.id, b.id, a.resource_id, a.starts_at, b.starts_at
from bookings a join bookings b
  on a.resource_id = b.resource_id and a.id < b.id
 and a.status in ('held','confirmed') and b.status in ('held','confirmed')
 and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(b.starts_at, b.ends_at, '[)');
```

### Fixed slots only (every slot the same length, no buffers)

A partial unique index is enough and works on MySQL-like setups too (MySQL has no partial indexes: use a nullable `active_slot` column that is set only for active rows and a unique index on `(resource_id, active_slot)`):

```sql
create unique index bookings_active_slot on bookings (resource_id, starts_at) where status in ('held','confirmed');
```

### Clinics: the account is not the patient, and clinical notes are never edited in place

AI makes `phone` unique on patients, or treats the signed-in user as the patient. A mother booking for three children, or a family sharing one number, then gets one merged history, and the doctor reads the wrong person's allergies. **One account (the phone that books and receives reminders) has many patients**; bookings and records point at the patient id. **Clinical notes are append-only:** a correction is a new note that points at the old one, with its author, time and reason, so what was first written is never lost.

```sql
-- the account (auth user, the phone that books) is not the patient
create table patients (
  id          bigint generated always as identity primary key,
  account_id  uuid references auth.users on delete set null, -- who books and gets reminders; many patients per account
  full_name   text not null,
  birth_year  int  check (birth_year between 1900 and 2100),
  relation    text not null default 'self' check (relation in ('self','child','parent','spouse','other')),
  created_at  timestamptz not null default now()
);                                                   -- no unique on phone or name: families share both
create index patients_account on patients (account_id);
alter table bookings add column patient_id bigint references patients;   -- bookings and records point at the patient
alter table resources add column staff_user_id uuid references auth.users; -- the doctor's login, for kind = 'staff'

-- clinical notes: append-only; a correction is a new row pointing at the old one
create table clinical_notes (
  id           bigint generated always as identity primary key,
  patient_id   bigint not null references patients,
  booking_id   bigint references bookings,
  author_id    uuid   not null default auth.uid(),
  body         text   not null,
  corrects_id  bigint references clinical_notes,     -- set when this note corrects an earlier one
  reason       text,                                 -- why it was corrected
  created_at   timestamptz not null default now(),
  check (corrects_id is null or reason is not null)
);
create function clinical_notes_append_only() returns trigger language plpgsql as $$
begin raise exception 'clinical notes are append-only: add a correction instead'; end $$;
create trigger clinical_notes_no_change before update or delete on clinical_notes
  for each row execute function clinical_notes_append_only();
-- what the doctor sees by default: notes that no later note corrects (the history stays one click away)
create view clinical_notes_current with (security_invoker = true) as
  select n.* from clinical_notes n
  where not exists (select 1 from clinical_notes c where c.corrects_id = n.id);
```

Run on Postgres 16: three patients on one account; `update` and `delete` on a note are refused; a correction without a reason is refused; the current view shows the correction and the history keeps both; deleting the login account keeps the patient and notes with `account_id` null.

- **Who sees a patient file:** a doctor sees only patients who have a booking with them (`bookings.resource_id` → `resources.staff_user_id`), unless the owner grants more. Staff open a file **only through `admin-dashboard`'s logged `open_patient_file`** (its §9 read log): it checks that scope, writes who, which patient and when, then returns the file. Staff get **no direct `select` policy** on `patients` or `clinical_notes` (adding a note also goes through a server function), or the browser reads around the log. `security-engineer` reviews the grants.
- **"Delete my account"** removes the login and contact data; medical records are kept or anonymized for the period the rules require. That period isn't set here: `privacy-legal` covers it (check the current rules with a lawyer or the doctors' syndicate). Removing records when that period ends is a separate, logged job, the only thing allowed past the trigger.
- Reminders and calendar feeds still carry no diagnosis or notes (§7, §8 in SKILL.md).

---

## 2. Prisma

`schema.prisma` can't express EXCLUDE or a partial unique index. Keep the model, then add SQL by hand:

```prisma
model Booking {
  id            Int      @id @default(autoincrement())
  resourceId    Int
  serviceId     Int
  startsAt      DateTime @db.Timestamptz(3)
  endsAt        DateTime @db.Timestamptz(3)
  blocked       Unsupported("tstzrange")
  status        String   @default("held")
  expiresAt     DateTime? @db.Timestamptz(3)
  priceSnapshot Int
  // …
  @@index([resourceId, startsAt])
}
```

Plain `DateTime` maps to `timestamp(3)` **without** time zone on Postgres; use `@db.Timestamptz(3)` for booking times. A column of type `Unsupported(...)` can't be written through `create`; insert bookings with `$executeRaw`/`$queryRaw` in a transaction, or keep `blocked` out of the Prisma model entirely and let the trigger fill it.

```bash
npx prisma migrate dev --create-only --name booking_no_overlap
# edit the generated migration.sql: create extension btree_gist; the trigger; alter table … add constraint … exclude …
npx prisma migrate dev
```

### Catching "just taken"

Unique violations come back as `P2002`. An exclusion violation (`23P01`) has no dedicated Prisma code; depending on the version and whether a driver adapter is used it arrives as an unknown request error, or with the Postgres code or the constraint name in `meta` or the message. Match all of them, then **test it with two parallel requests**:

```ts
// lib/booking/errors.ts
export function isSlotTaken(e: unknown): boolean {
  const err = e as { code?: string; meta?: Record<string, unknown>; message?: string };
  if (err?.code === 'P2002' || err?.code === '23505' || err?.code === '23P01') return true;   // Prisma unique, pg, supabase-js
  const text = [err?.message, JSON.stringify(err?.meta ?? {})].join(' ');
  return /23P01|23505|exclusion constraint|bookings_no_overlap|bookings_active_slot/.test(text);
}
```

```ts
// inside the POST handler
try {
  const booking = await createBooking(db, input);        // one transaction, §4
  return Response.json({ id: booking.id, startsAt: booking.startsAt }, { status: 201 });
} catch (e) {
  if (isSlotTaken(e)) return Response.json({ error: 'slot_taken', message: 'This time was just taken, please pick another.' }, { status: 409 });
  throw e;
}
```

Keep the existing response shape for the screens that call the route; add `409` handling to the UI (or tell the user which call must handle it).

---

## 3. Supabase

Do the booking in one Postgres function called with `rpc()`, so the checks, expire-then-insert and the insert run in one transaction. It is **`security definer`**: customers get **no INSERT or UPDATE policy on `bookings`**, otherwise the browser can call `supabase.from('bookings').insert({ status: 'confirmed', price_piasters: 0, … })` directly and skip the deposit, the price snapshot and the hours check. The function takes the customer from `auth.uid()` and sets status, prices and expiry itself; as the table owner it can also expire another customer's stale hold, which an invoker function under RLS can't see.

```sql
-- the hours check the booking function re-runs (same-day windows; overnight tails and Ramadan overrides: time-and-availability.md §1, §4)
create or replace function slot_is_open(p_resource bigint, p_starts timestamptz, p_ends timestamptz)
returns boolean language sql stable set search_path = public, pg_temp as $$
  with l as (select (p_starts at time zone 'Africa/Cairo') s, (p_ends at time zone 'Africa/Cairo') e)   -- Cairo wall clock
  select exists (select 1 from working_hours h, l
                  where h.resource_id = p_resource and h.weekday = extract(dow from l.s)
                    and l.s::date = l.e::date and l.s::time >= h.opens and l.e::time <= h.closes)
     and not exists (select 1 from breaks b, l
                  where b.resource_id = p_resource and b.weekday = extract(dow from l.s)
                    and l.s::time < b.ends and l.e::time > b.starts)
     and not exists (select 1 from closures c, l
                  where (c.resource_id is null or c.resource_id = p_resource)
                    and c.during && daterange(l.s::date, l.e::date, '[]'))
$$;

-- p_resources: the staff the customer picked ({7}), or every eligible one for "any available", in the order to try
create or replace function book_slot(p_resources bigint[], p_service bigint, p_starts timestamptz, p_pay text default 'online')
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s services; v_id bigint; v_ends timestamptz; v_range tstzrange; v_exp timestamptz; r bigint; v_open boolean := false;
  v_customer   uuid     := auth.uid();                -- never a customer id from the request
  v_notice     interval := interval '60 minutes';      -- business settings (load them from a settings row)
  v_horizon    interval := interval '30 days';
  v_hold       interval := interval '10 minutes';      -- card / wallet hold
  v_cash_hold  interval := interval '6 hours';         -- cash reference / transfer: at least that method's expiresAt (§5)
  v_max_active int      := 3;                          -- active future bookings per customer (§6)
begin
  if v_customer is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select * into s from services where id = p_service and active;
  if not found then raise exception 'unknown service' using errcode = '22023'; end if;
  if p_starts < now() + v_notice or p_starts > now() + v_horizon then
    raise exception 'outside the booking window' using errcode = '22023';
  end if;
  v_ends  := p_starts + make_interval(mins => s.duration_min);
  v_range := tstzrange(p_starts - make_interval(mins => s.buffer_before_min), v_ends + make_interval(mins => s.buffer_after_min), '[)');
  if s.deposit_piasters > 0 then
    v_exp := now() + case when p_pay = 'cash_ref' then v_cash_hold else v_hold end;
    if v_exp > p_starts - v_notice then
      if p_pay = 'cash_ref' then raise exception 'pay by card or wallet for this slot' using errcode = '22023'; end if;
      v_exp := p_starts - v_notice;
    end if;
  end if;
  -- one request per customer at a time, so two parallel requests can't both pass the cap
  perform pg_advisory_xact_lock(hashtextextended('booking:' || v_customer::text, 0));
  if (select count(*) from bookings where customer_id = v_customer and status in ('held','confirmed')
        and starts_at > now() and not (status = 'held' and expires_at < now())) >= v_max_active then
    raise exception 'too many active bookings' using errcode = 'P0001';
  end if;
  foreach r in array p_resources loop
    continue when not exists (select 1 from resource_services where resource_id = r and service_id = p_service)
               or not slot_is_open(r, p_starts, v_ends);
    v_open := true;
    -- runs as the function owner, so another customer's stale hold is expired too
    update bookings set status = 'expired'
     where resource_id = r and status = 'held' and expires_at < now() and blocked && v_range;
    begin
      insert into bookings (resource_id, service_id, customer_id, starts_at, ends_at, blocked, status, expires_at,
                            service_name, duration_min, price_piasters, deposit_piasters)
      values (r, p_service, v_customer, p_starts, v_ends, v_range,
              case when s.deposit_piasters > 0 then 'held' else 'confirmed' end, v_exp,
              s.name, s.duration_min, s.price_piasters, s.deposit_piasters)
      returning id into v_id;
      return v_id;
    exception when exclusion_violation or unique_violation then
      null;                                            -- just taken on this resource: try the next one
    end;
  end loop;
  if not v_open then raise exception 'closed at that time' using errcode = '22023'; end if;
  raise exception 'slot taken' using errcode = '23P01';         -- the code the client already maps to "just taken"
end $$;
revoke execute on function book_slot(bigint[], bigint, timestamptz, text) from public, anon;
grant  execute on function book_slot(bigint[], bigint, timestamptz, text) to authenticated;

-- customers read their own rows; there is no insert or update policy: booking goes through book_slot only
alter table bookings enable row level security;
create policy bookings_own_read on bookings for select to authenticated using (customer_id = auth.uid());
```

```ts
const { data, error } = await supabase.rpc('book_slot', { p_resources: [resourceId], p_service, p_starts });   // "any available": every eligible id
if (error?.code === '23P01' || error?.code === '23505') return slotTaken();   // PostgREST passes the Postgres SQLSTATE in error.code; confirm in a test
```

- Functions are executable by `public` by default: the `revoke … from public, anon` matters, a grant alone leaves `anon` able to call it.
- **"Any available":** pass the eligible staff in a fixed order (by id, or least booked that day). Each insert runs in its own savepoint (`begin … exception`), so if a parallel request just took stylist A, the function tries B and C and answers "taken" only after all of them fail.
- Settings (notice, horizon, hold lengths, the cap) belong in a settings row the function reads; they are constants here to keep it short.
- Cancel and reschedule go through their own functions too (§6), with the same `security definer` pattern. Reading other customers' bookings stays closed (`security-engineer`). Availability for the public needs busy times, not who booked: expose a view or function that returns only `blocked` ranges.
- **Test it:** a direct insert as `authenticated` is refused (`42501`, RLS); `anon` can't execute the function.

---

## 4. The booking transaction (any SQL stack)

1. Validate input: resource, service, start instant; the service is offered by that resource.
2. Re-check the rules on the server: start is on the grid, inside working hours for that local day, not in a break or closure, `>= now() + minimum notice`, `<= horizon`.
3. `UPDATE bookings SET status='expired' WHERE resource_id=$1 AND status='held' AND expires_at < now() AND blocked && $range` (stale holds stop blocking).
4. `INSERT` the booking (status `held` with `expires_at` if a deposit is needed, else `confirmed`) with the snapshots. For "any available", run steps 3–4 per eligible resource in a fixed order, each insert in a savepoint, and stop at the first that succeeds (§3).
5. Commit. A `23P01`/`23505` (after every eligible resource failed) → 409 "just taken" with fresh slots.

Verified on Postgres 16: a second overlapping insert gets `23P01`; a concurrent second session **waits for the first to commit and then gets `23P01`** (no double booking even at the same instant); a `cancelled` row doesn't block; an expired hold blocks until step 3 runs, then the new booking succeeds.

A sweeper job (every few minutes, not at local 00:00–03:00 if it also sends messages) sets old holds to `expired` for tidy reports; it is not the guarantee.

### Several resources in one booking (stylist + room, doctor + device)

One booking row per resource (or a `booking_resources` table with its own `blocked` and the same EXCLUDE), all inserted in **one transaction**; if one fails, the whole booking rolls back. If you lock rows first (`SELECT … FOR UPDATE` on resources), lock them **in a fixed order (by id)** so two bookings can't deadlock.

### Capacity (a class with 12 seats, a pitch rented per player)

```sql
-- class_sessions(id, starts_at, capacity int, booked int default 0 check (booked <= capacity))
update class_sessions set booked = booked + 1 where id = $1 and booked < capacity;   -- rows affected = 0 → full
insert into class_bookings (session_id, customer_id, status) values ($1, $2, 'confirmed');
-- unique (session_id, customer_id) where status in ('held','confirmed') → the same person can't take two seats by double click
```

Both in one transaction; cancelling does `booked = booked - 1` in the same conditional status change (§5), once.

### Mongo / Mongoose

Fixed slots: a unique index on `{ resourceId: 1, slotStart: 1 }` with a `partialFilterExpression: { status: { $in: ['held','confirmed'] } }`; duplicate key error `11000` → "just taken". Variable lengths: a transaction that first `findOneAndUpdate`s a lock document `{ resourceId, day }` (`$inc: { v: 1 }`, upsert) so parallel bookings for the same resource and day serialize, then checks overlap and inserts. Mongo has no exclusion constraint; say so to the user.

---

## 5. States and side effects

```
held ──(payment webhook)──▶ confirmed ──(after end)──▶ completed
  │                            │  └─(staff, after start)──▶ no_show
  └─(expires_at passed)──▶ expired      └─(customer before cutoff / staff)──▶ cancelled
```

- One file (`lib/booking/states.ts`) lists the transitions and who may trigger each.
- **Every transition is conditional:** `UPDATE bookings SET status='cancelled', cancelled_at=now(), cancelled_by=$2 WHERE id=$1 AND status IN ('held','confirmed') RETURNING …`; Prisma `updateMany({ where: { id, status: { in: ['held','confirmed'] } }, data })` and `count === 1`. Zero rows = already changed: answer "already cancelled", run nothing.
- Side effects in the same transaction or written to an outbox table and processed by a job, **exactly once**: free the seat counter, refund request per policy (`payments-engineer`), cancellation message (`notifications-engineer`), offer the slot to the waitlist (Multi-branch; one person at a time, see "Waitlist" below).
- `confirmed` for deposit bookings comes **only** from `payments-engineer`'s verified webhook: `WHERE id = $1 AND status = 'held'`. A replayed webhook changes nothing. A payment for a hold that already expired: try to confirm if the range is still free (re-insert under the constraint); otherwise refund and tell the customer.
- **The hold lasts at least as long as the payment can still be made.** In Egypt the customer often gets a cash reference to pay at an outlet or wallet later, not within 10 minutes; if the hold expires first, someone else books the slot and the paid customer gets a refund instead of the appointment. `payments-engineer` sets each payment method's `expiresAt` and runs the expiry job (its `references/flows.md` §3 and §8). **The hold lasts at least as long as the chosen method's `expiresAt`** and never past the slot start minus the minimum notice (`book_slot` in §3: a short hold for card and wallet, a longer one for a delayed reference). If that doesn't fit, offer only the faster methods for that slot, or pay at the place; a payment that still arrives after the hold expired is confirmed manually if the slot is free, otherwise refunded (above).

### Waitlist: one offer at a time, as a hold

Build it when popular slots are full most weeks (Multi-branch, or asked). Never message the whole list "a slot is free": several people race for it, and the first one who never answers leaves it empty. Offer the freed slot to **one** waiting person as a `held` booking with a short expiry, through the same constraint, and move to the next person when the offer ends.

```sql
create table waitlist (
  id           bigint generated always as identity primary key,
  resource_id  bigint not null references resources,
  service_id   bigint not null references services,
  customer_id  uuid not null,
  starts_at    timestamptz not null,               -- the slot they want (or store a wanted window)
  status       text not null default 'waiting'
               check (status in ('waiting','offered','booked','expired','removed')),
  booking_id   bigint references bookings,          -- the held booking of the current offer
  created_at   timestamptz not null default now(),
  unique (resource_id, starts_at, customer_id)
);
create index waitlist_next on waitlist (resource_id, starts_at, created_at) where status = 'waiting';
-- the side-effects table the job reads: notifications-engineer's shared outbox (one per project; skip this if it exists).
-- The worker that claims, retries and marks rows sent: notifications-engineer references/sending-pipeline.md §2.
create table outbox (id bigint generated always as identity primary key, kind text not null, payload jsonb not null,
                     created_at timestamptz not null default now(), attempts int not null default 0,
                     next_try_at timestamptz not null default now(), locked_until timestamptz, sent_at timestamptz, last_error text);
-- an existing outbox from an older version of this file:
-- alter table outbox add column next_try_at timestamptz not null default now(), add column locked_until timestamptz, add column last_error text;

-- Run by the job (service role) after a cancel, not by the customer: the customer comes from the waitlist row.
create or replace function waitlist_offer_next(p_resource bigint, p_starts timestamptz, p_offer_minutes int default 30)
returns bigint language plpgsql as $$
declare w waitlist; s services; v_id bigint; v_ends timestamptz; v_range tstzrange; v_exp timestamptz;
begin
  -- the offer must end before the slot's minimum notice (60 min here: use the business setting)
  v_exp := least(now() + make_interval(mins => p_offer_minutes), p_starts - interval '60 minutes');
  if v_exp <= now() then return null; end if;          -- no time left: the slot stays public
  select * into w from waitlist
   where resource_id = p_resource and starts_at = p_starts and status = 'waiting'
   order by created_at, id limit 1 for update skip locked;
  if not found then return null; end if;               -- nobody waiting: the slot stays public
  select * into s from services where id = w.service_id and active;
  if not found then update waitlist set status = 'removed' where id = w.id; return null; end if;  -- service switched off
  v_ends  := p_starts + make_interval(mins => s.duration_min);
  v_range := tstzrange(p_starts - make_interval(mins => s.buffer_before_min), v_ends + make_interval(mins => s.buffer_after_min), '[)');
  update bookings set status = 'expired'
   where resource_id = p_resource and status = 'held' and expires_at < now() and blocked && v_range;
  begin
    insert into bookings (resource_id, service_id, customer_id, starts_at, ends_at, blocked, status, expires_at,
                          source, service_name, duration_min, price_piasters, deposit_piasters)
    values (p_resource, w.service_id, w.customer_id, p_starts, v_ends, v_range, 'held', v_exp,
            'waitlist', s.name, s.duration_min, s.price_piasters, s.deposit_piasters)
    returning id into v_id;
  exception when exclusion_violation or unique_violation then
    return null;                                       -- someone booked it, or an offer already holds it: stop
  end;
  update waitlist set status = 'offered', booking_id = v_id where id = w.id and status = 'waiting';
  insert into outbox (kind, payload) values ('waitlist_offer_message', jsonb_build_object('booking_id', v_id));
  return v_id;
end $$;

-- Every path that ends an unanswered offer (the sweeper, expire-then-insert in §4, "no thanks") moves the list on.
create or replace function bookings_waitlist_next() returns trigger language plpgsql as $$
begin
  update waitlist set status = case when new.status = 'expired' then 'expired' else 'removed' end
   where booking_id = new.id and status = 'offered';
  insert into outbox (kind, payload)
  values ('waitlist_offer_next', jsonb_build_object('resource_id', new.resource_id, 'starts_at', new.starts_at));
  return new;
end $$;
create trigger bookings_waitlist_next after update of status on bookings
  for each row when (old.status = 'held' and new.status in ('expired','cancelled') and new.source = 'waitlist')
  execute function bookings_waitlist_next();
```

- **One at a time is the constraint's job:** the held offer blocks the range like any hold, so a second offer job or a public booking gets `23P01` while it is open. Verified on Postgres 16: an offer while the slot is taken returns null and nobody is marked offered; after a cancel the first person gets a `held` booking; a public insert is refused while the offer is held; two concurrent offer jobs give exactly one hold; when the offer expires (by the sweeper, or by a public booking's expire-then-insert) the trigger marks the entry `expired` and queues "offer next", and the job offers to person 2.
- **The job** handles the cancel's "offer the slot to the waitlist" side effect and each `waitlist_offer_next` outbox row by calling the function, then sends **one** message to that person (`waitlist_offer_message`, through `notifications-engineer`; quiet hours from [reminders-and-calendar-sync.md](reminders-and-calendar-sync.md)). **During quiet hours the job doesn't call the function at all**: it leaves the outbox row until 08:00 and the slot stays public meanwhile, so the hold's clock starts only when the message can go out (otherwise offers expire unseen overnight and the list is used up by morning). If the function returns null, the slot is simply public; nobody else is messaged.
- **Supabase:** enable RLS on `waitlist` (customers read and add only their own rows) and `outbox` (no client policy), and `revoke execute on function waitlist_offer_next(bigint, timestamptz, int) from public, anon, authenticated;` so only the job's service role calls it.
- **Accepting:** a link with a random token like the cancel link (§6). No deposit: `UPDATE bookings SET status='confirmed', expires_at=null WHERE id=$1 AND status='held' AND source='waitlist' AND expires_at > now()`, then the waitlist row `offered → booked`, in one transaction; zero rows = "the offer expired". With a deposit, the link starts the payment and only the verified webhook confirms, as above. "No thanks" cancels the hold, and the trigger moves on.
- Expiry: short (15–30 min, or less close to the slot), always before the slot's minimum notice; the job never offers a slot already in the past. For classes with seats, the offer takes a seat with the same conditional counter update and gives it back on expiry.

---

## 6. Cancel, reschedule, no-show

- **Never delete** a booking to cancel it; history, no-show counts and refunds need the row.
- **Who can cancel:** the customer through their account, or a link with a **random token** (32 bytes, base64url) stored as a SHA-256 hash in `cancel_token_hash`, expiring at the booking start; or an HMAC of `bookingId.expiry` with a server secret, compared in constant time. Never `/cancel/123`. Staff cancel from the admin (permission from `admin-dashboard`, logged in its audit log).
- **Cutoff:** `now() < starts_at - interval '3 hours'` on instants; show "you can cancel until 7:00 PM Cairo time" in the message.
- **Reschedule:** in one transaction, cancel the old booking and insert the new one (the new insert is checked by the constraint; if it fails, the old booking stays), or `UPDATE … SET starts_at, ends_at, blocked` on the same row (the constraint re-checks updates). Deposit carries over; policy decides whether late moves count as cancellations.
- **Fake and hoarded bookings:** pay at the place and guest bookings by phone let a script or a rival book every evening slot with random numbers. Owner setting: **max active future bookings per phone or account** (e.g. 2–3), checked inside the booking transaction under a per-customer lock (`pg_advisory_xact_lock` in `book_slot`, §3), or two parallel requests both pass the count. A **guest** booking is inserted `held` with a short `expires_at` and becomes `confirmed` only after the phone is confirmed (OTP or a reply, sent by `notifications-engineer`); the cap counts by the E.164 phone. Rate limits and bot protection on the booking route: `security-engineer`.
- **No-show:** marked by staff only, only after `starts_at`; keep a per-customer count; a rule such as "after 2 no-shows, online booking needs a deposit" is a policy choice for the owner. Fees only if the published policy says so (`privacy-legal` writes that page; Egypt's consumer law applies to it).
