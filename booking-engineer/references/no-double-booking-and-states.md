# Data model, no double booking, capacity, holds, states, cancel and no-show

Read this before writing or reviewing the bookings table, the route or action that creates a booking, anything that changes a booking's status (confirm, cancel, reschedule, no-show, expire), deposits, or classes with seats. Taking the payment itself belongs to `payments-engineer`; sending messages to `notifications-engineer`; who may press which admin button to `admin-dashboard`. ORM APIs change between versions: check current docs (Prisma, Supabase, Mongoose; checked 2026-12).

The SQL below was run on Postgres 16 (btree_gist, EXCLUDE, the partial unique index, the trigger, the expire-then-insert transaction and two concurrent sessions). The Prisma and supabase-js error shapes were **not** run; test them in the project.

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

Do the booking in a Postgres function called with `rpc()`, so the expire-then-insert runs in one transaction:

```sql
create or replace function book_slot(p_resource bigint, p_service bigint, p_starts timestamptz, p_hold_minutes int default 10)
returns bigint language plpgsql security invoker as $$
declare s services; v_id bigint; v_ends timestamptz; v_range tstzrange;
begin
  select * into s from services where id = p_service and active;
  if not found then raise exception 'unknown service' using errcode = '22023'; end if;
  v_ends  := p_starts + make_interval(mins => s.duration_min);
  v_range := tstzrange(p_starts - make_interval(mins => s.buffer_before_min), v_ends + make_interval(mins => s.buffer_after_min), '[)');
  -- availability rules (hours, closures, minimum notice) are re-checked here or by a helper function
  update bookings set status = 'expired'
   where resource_id = p_resource and status = 'held' and expires_at < now() and blocked && v_range;
  insert into bookings (resource_id, service_id, customer_id, starts_at, ends_at, blocked, status, expires_at,
                        service_name, duration_min, price_piasters, deposit_piasters)
  values (p_resource, p_service, auth.uid(), p_starts, v_ends, v_range,
          case when s.deposit_piasters > 0 then 'held' else 'confirmed' end,
          case when s.deposit_piasters > 0 then now() + make_interval(mins => p_hold_minutes) end,
          s.name, s.duration_min, s.price_piasters, s.deposit_piasters)
  returning id into v_id;
  return v_id;
end $$;
```

```ts
const { data, error } = await supabase.rpc('book_slot', { p_resource, p_service, p_starts });
if (error?.code === '23P01' || error?.code === '23505') return slotTaken();   // PostgREST passes the Postgres SQLSTATE in error.code; confirm in a test
```

RLS still applies (`security invoker`); the customer may insert only their own bookings, and reading other customers' bookings stays closed (`security-engineer`). Availability for the public needs busy times, not who booked: expose a view or function that returns only `blocked` ranges.

---

## 4. The booking transaction (any SQL stack)

1. Validate input: resource, service, start instant; the service is offered by that resource.
2. Re-check the rules on the server: start is on the grid, inside working hours for that local day, not in a break or closure, `>= now() + minimum notice`, `<= horizon`.
3. `UPDATE bookings SET status='expired' WHERE resource_id=$1 AND status='held' AND expires_at < now() AND blocked && $range` (stale holds stop blocking).
4. `INSERT` the booking (status `held` with `expires_at` if a deposit is needed, else `confirmed`) with the snapshots.
5. Commit. A `23P01`/`23505` → 409 "just taken" with fresh slots.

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
- Side effects in the same transaction or written to an outbox table and processed by a job, **exactly once**: free the seat counter, refund request per policy (`payments-engineer`), cancellation message (`notifications-engineer`), offer the slot to the waitlist (Multi-branch).
- `confirmed` for deposit bookings comes **only** from `payments-engineer`'s verified webhook: `WHERE id = $1 AND status = 'held'`. A replayed webhook changes nothing. A payment for a hold that already expired: try to confirm if the range is still free (re-insert under the constraint); otherwise refund and tell the customer.

---

## 6. Cancel, reschedule, no-show

- **Never delete** a booking to cancel it; history, no-show counts and refunds need the row.
- **Who can cancel:** the customer through their account, or a link with a **random token** (32 bytes, base64url) stored as a SHA-256 hash in `cancel_token_hash`, expiring at the booking start; or an HMAC of `bookingId.expiry` with a server secret, compared in constant time. Never `/cancel/123`. Staff cancel from the admin (permission from `admin-dashboard`, logged in its audit log).
- **Cutoff:** `now() < starts_at - interval '3 hours'` on instants; show "you can cancel until 7:00 PM Cairo time" in the message.
- **Reschedule:** in one transaction, cancel the old booking and insert the new one (the new insert is checked by the constraint; if it fails, the old booking stays), or `UPDATE … SET starts_at, ends_at, blocked` on the same row (the constraint re-checks updates). Deposit carries over; policy decides whether late moves count as cancellations.
- **No-show:** marked by staff only, only after `starts_at`; keep a per-customer count; a rule such as "after 2 no-shows, online booking needs a deposit" is a policy choice for the owner. Fees only if the published policy says so (`privacy-legal` writes that page; Egypt's consumer law applies to it).
