# Time zones, DST, working hours, holidays, Ramadan and the slot algorithm

Read this before writing or reviewing anything that turns a date and a time into an instant, builds the list of free slots, checks working hours, minimum notice or the booking horizon, handles holidays or Ramadan hours, builds a recurring series, or migrates booking times away from `timestamp without time zone` or a fixed offset. Library APIs change: check current docs (`date-fns-tz`, Luxon, Temporal; checked 2026-12).

---

## 1. The rules

- **Store instants:** Postgres `timestamptz`, Prisma `DateTime @db.Timestamptz(3)`, Mongo `Date` (always UTC). A `timestamptz` stores the instant, not the zone; the business zone lives in config (`BUSINESS_TZ=Africa/Cairo`, or `branches.time_zone`).
- **Working hours are wall-clock times in the business zone:** `working_hours(resource_id, weekday smallint check (weekday between 0 and 6), opens time, closes time)`, `breaks(resource_id, weekday, starts time, ends time)`. Never store them as UTC: "9:00" stays 9:00 Cairo across DST.
- **Weekday numbering: 0 = Sunday … 5 = Friday, 6 = Saturday**, the same as Postgres `extract(dow …)` and JS `getDay()`/`getUTCDay()` (§7 below; Temporal and Luxon use 1–7 with Monday = 1: convert once). `store-engineer` reuses this model for restaurant hours.
- **Overnight hours:** `closes <= opens` means the window ends the next day (18:00–02:00 belongs to the day it opens). The slot builder therefore also takes the **previous day's** overnight window when it runs past midnight: Saturday 01:00 is open under Friday's 18:00–02:00 row. 24 hours = `opens = closes = 00:00`. A tested check with this rule (including DST nights) is `store-engineer`'s opening-hours code (restaurant-and-own-delivery.md §2).
- **Convert local → instant with a tz library**, per day. Never `new Date(\`${date}T${time}\`)` (it uses the server's zone; Vercel and most servers run UTC), never `setHours` on the server, never `+2`, `+02:00`, `GMT+2`, `2 * 60 * 60 * 1000` as a zone offset.
- **Egypt's summer time:** Egypt reinstated DST in 2023. From the tz database: summer time (UTC+3) starts at midnight on the last Friday of April (2023-04-28, 2024-04-26, 2025-04-25, 2026-04-24) and ends at midnight after the last Thursday of October (winter time again from 2023-10-27, 2024-11-01, 2025-10-31, 2026-10-30). **The tz database handles it; never hard-code an offset or these dates**, and keep the runtime's tz data updated (Node ships ICU with tz data; update Node).
- **Date-only things** (rentals by the day, a holiday, a birthday) use `date` / `daterange`, not instants at midnight.
- **Show** times in `Africa/Cairo` (`Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', … })`); add the zone name when the customer may be abroad (online sessions, tourists). The browser's zone is a display preference, never the source of truth.

## 2. Local → instant, in code

```ts
// date-fns-tz v3
import { fromZonedTime, toZonedTime, formatInTimeZone } from 'date-fns-tz';
const TZ = process.env.BUSINESS_TZ ?? 'Africa/Cairo';
const startsAt = fromZonedTime('2026-05-01T10:00', TZ);      // Date at 07:00Z (summer, UTC+3)
const label = formatInTimeZone(startsAt, TZ, 'yyyy-MM-dd HH:mm');

// Luxon
import { DateTime } from 'luxon';
const s = DateTime.fromISO('2026-05-01T10:00', { zone: 'Africa/Cairo' }).toUTC().toJSDate();

// Temporal (native where available, else @js-temporal/polyfill)
const inst = Temporal.PlainDateTime.from('2026-05-01T10:00').toZonedDateTime('Africa/Cairo').toInstant();
```

A local time that doesn't exist (the hour skipped when the clocks go forward) or exists twice (when they go back) only matters if the business opens at night; the libraries pick a documented answer. In Egypt the switch is at midnight, so a 00:00–01:00 slot on that night is the only risk: skip slots that don't round-trip (local → instant → local gives a different time).

**DST test (keep it in the test suite):**

```ts
expect(fromZonedTime('2026-04-23T10:00', 'Africa/Cairo').toISOString()).toBe('2026-04-23T08:00:00.000Z'); // winter, UTC+2
expect(fromZonedTime('2026-04-24T10:00', 'Africa/Cairo').toISOString()).toBe('2026-04-24T07:00:00.000Z'); // summer, UTC+3
expect(fromZonedTime('2026-10-29T10:00', 'Africa/Cairo').toISOString()).toBe('2026-10-29T07:00:00.000Z'); // last summer day
expect(fromZonedTime('2026-10-30T10:00', 'Africa/Cairo').toISOString()).toBe('2026-10-30T08:00:00.000Z'); // back to winter
```

Run the tests with `TZ=UTC` and with `TZ=Africa/Cairo`; both must pass.

## 3. The slot algorithm

```ts
// lib/booking/availability.ts (server only)
export async function getAvailability(db, { resourceIds, serviceId, from, to }) {   // from/to: local dates 'YYYY-MM-DD'
  const service = await loadService(db, serviceId);
  const rules = await loadRules(db, resourceIds, from, to);   // hours, breaks, closures, overrides: one query each
  const busy  = await db.$queryRaw`
    select resource_id, lower(blocked) s, upper(blocked) e from bookings
     where resource_id = any(${resourceIds}) and status in ('held','confirmed')
       and not (status = 'held' and expires_at < now())
       and blocked && tstzrange(${fromInstant}, ${toInstant}, '[)')`;               // one query for the range
  const earliest = Date.now() + rules.minNoticeMin * 60_000;
  const latest   = Date.now() + rules.horizonDays * 86_400_000;
  const slots = [];
  for (const day of eachLocalDay(from, to)) {
    for (const r of resourceIds) {
      const windows = openWindows(rules, r, day);             // weekday hours (+ the previous day's overnight tail) → minus closures/leave → override (Ramadan) → minus breaks
      for (const w of windows) {
        for (let t = w.start; t + service.duration_min <= w.end; t += GRID_MIN) {
          const startsAt = fromZonedTime(`${day}T${hhmm(t)}`, TZ);
          if (startsAt.getTime() < earliest || startsAt.getTime() > latest) continue;
          const blockS = startsAt.getTime() - service.buffer_before_min * 60_000;
          const blockE = startsAt.getTime() + (service.duration_min + service.buffer_after_min) * 60_000;
          if (busy.some((b) => b.resource_id === r && b.s.getTime() < blockE && blockS < b.e.getTime())) continue;
          slots.push({ resourceId: r, startsAt });
        }
      }
    }
  }
  return slots;   // "any available" = group by startsAt; the booking tries each free resource in turn (book_slot, no-double-booking-and-states.md §3) and the constraint decides
}
```

- The grid (`GRID_MIN`, e.g. 15 or 30) is separate from the service length; a 45-minute service on a 15-minute grid can start at 10:00, 10:15, ….
- A buffer may extend outside working hours or not; decide once (usually the buffer may not run past closing).
- `index (resource_id, starts_at)` plus the gist index from the constraint keeps the busy query fast; many staff over months ahead is `speed-engineer`'s area (cache per day, invalidate on booking).
- The client shows this list; **the booking insert re-checks rules and the constraint decides**.

## 4. Holidays, Ramadan, the weekend, leave

- `closures(resource_id null = whole business, during daterange or tstzrange, reason)`: official holidays, Eid, a staff member's leave, maintenance. The owner enters them; **holiday and Ramadan dates move every year (Islamic calendar) and some are announced late: never hard-code them**; at most offer to pre-fill from a list the owner confirms.
- `hours_overrides(resource_id, during daterange, weekday null = every day, opens, closes)`: Ramadan hours (often later and split around iftar), summer hours. Overrides beat the weekly hours.
- The weekend: the official one is Friday and Saturday (the default assumption here, like the other skills); many shops and clinics close only on Friday, so the real working days always come from the business's hours. It's just a weekday with no hours, not a special case.
- Existing bookings that fall into a newly added closure are **listed for the owner** (to contact and move); never cancel them automatically.

## 5. Minimum notice, horizon, cutoffs

- Minimum notice (e.g. 1 hour, or "not after 20:00 for tomorrow morning") and horizon (e.g. 30 days) are settings per business or service, checked in `getAvailability` **and** in the booking transaction.
- Cancellation/reschedule cutoff: `now() < starts_at - cutoff` on instants; the message shows the deadline in Cairo time.
- "Today" means today in Cairo, not in UTC: between 22:00 and 24:00 Cairo (winter) UTC is still on the previous day; derive the local date with the tz library.

## 6. Migrating away from naive timestamps or a fixed offset

The usual broken state: `starts_at timestamp without time zone` (Prisma `DateTime` without `@db.Timestamptz`), and code that adds or subtracts a fixed 2 hours. Since summer time came back, everything booked for summer dates is an hour off, and reminders fire an hour early or late.

1. **Find out what the column really holds** (read-only): look at the code that writes it and a few known bookings. Usually it is the **wall-clock Cairo time the customer picked** (the booking for "10:00" is stored as `10:00`). If the code converted with a fixed `-2` before saving, the values are "UTC assuming +2", and summer rows are off by one hour: then the conversion is different (`AT TIME ZONE 'UTC'`, then fix summer rows), so stop and show the user examples before choosing.
2. **Read-only checks:** count rows, min/max dates, rows in summer months, a few sample ids with their stored values next to what the customer saw (no personal data in the output).
3. **Backup** (a fresh dump or a provider snapshot); run the migration **on a copy first**, then production **only with the user's yes**, in a quiet hour (not local 00:00–03:00 if jobs run then).
4. If the column holds Cairo wall-clock times:

```sql
begin;
alter table bookings
  alter column starts_at type timestamptz using starts_at at time zone 'Africa/Cairo',
  alter column ends_at   type timestamptz using ends_at   at time zone 'Africa/Cairo';
commit;
```

   `timestamp AT TIME ZONE 'Africa/Cairo'` interprets the naive value as Cairo local time and returns the instant, using the right offset for each row's date (verified: `2026-04-20 10:00` → `08:00Z`, `2026-05-10 10:00` → `07:00Z`, `2026-11-10 10:00` → `08:00Z`). The result doesn't depend on the server's TimeZone setting. Prisma: change the fields to `@db.Timestamptz(3)` and put this `USING` clause in the migration SQL (`migrate dev --create-only`), since Prisma's generated `ALTER … TYPE` has no `USING … AT TIME ZONE 'Africa/Cairo'`.
5. **Remove every fixed offset** in the same change (UI formatting, reminder job, slot builder) and use the tz library; otherwise times move twice.
6. **Verify:** the same sample bookings show the same Cairo time as before for winter dates and the correct time for summer dates; the DST test passes; reminders for tomorrow's bookings are due at `starts_at − 24 h`.
7. Tell the user which customers already got a wrong-time reminder (count, not names) so the owner can decide whether to message them.

## 7. Daily and nightly rentals (chalets, apartments, cars, equipment by the day)

A stay is a range of **Cairo calendar dates**, not instants: `check_in date`, `check_out date` (the day they leave). **Nights = `check_out − check_in`** (Postgres `date − date` gives an integer; JS: difference of `Date.UTC` of the two dates, or Temporal `PlainDate.until`). Never `(end − start) / 86 400 000` on instants: around Egypt's DST change a Cairo midnight-to-midnight span is 47 or 49 hours, so `floor` gives 1 night for 2025-04-24 → 04-26 and `ceil` gives 3 for 2025-10-30 → 11-01; both are 2. Check-in and check-out times (e.g. 14:00 and 12:00) are wall-clock settings; reminders build the instant from the date + that time in `Africa/Cairo` as in §2.

**Price = the sum of each night's rate**, computed on the server and **snapshotted per night** (an old stay keeps its prices when rates change). Rates are dated rows with an optional weekday override for the nights the owner calls weekend (often Thursday and Friday nights for chalets: the owner sets which):

```sql
create extension if not exists btree_gist;
create table night_rates (
  id bigint generated always as identity primary key,
  resource_id bigint not null references resources,
  valid_from date not null, valid_to date not null,          -- inclusive range of nights (Cairo dates): a season
  dow smallint check (dow between 0 and 6),                  -- null = every night; Postgres dow: 0 = Sunday … 4 = Thursday, 5 = Friday (JS getUTCDay is the same; Temporal/Luxon 1-7, Monday = 1: use % 7)
  price_piasters int not null check (price_piasters >= 0),
  check (valid_to >= valid_from),
  exclude using gist (resource_id with =, daterange(valid_from, valid_to, '[]') with &&, coalesce(dow, -1) with =)  -- no two rates for one night
);
create table stays (
  id bigint generated always as identity primary key,
  resource_id bigint not null references resources,
  check_in date not null, check_out date not null, check (check_out > check_in),
  price_piasters bigint not null,                            -- sum of stay_nights
  status text not null default 'confirmed',
  exclude using gist (resource_id with =, daterange(check_in, check_out) with &&) where (status in ('held','confirmed'))
);  -- '[)' range: the day one guest leaves, the next can arrive
create table stay_nights (stay_id bigint not null references stays, night date not null, price_piasters int not null,
  primary key (stay_id, night));

-- one price per night: the weekday row beats the every-night row; a night with no rate → null (refused below, never a silent 0)
create function quote_nights(p_resource bigint, p_in date, p_out date)
returns table (night date, price_piasters int) language sql stable as $$
  select d::date, (select r.price_piasters from night_rates r
                    where r.resource_id = p_resource and d::date between r.valid_from and r.valid_to
                      and (r.dow is null or r.dow = extract(dow from d)::int)
                    order by r.dow is null limit 1)
    from generate_series(p_in::timestamp, (p_out - 1)::timestamp, interval '1 day') d   -- timestamp, not timestamptz: no zone involved
$$;

create function book_stay(p_resource bigint, p_in date, p_out date) returns bigint language plpgsql as $$
declare v_id bigint; v_total bigint;
begin
  if p_out <= p_in then raise exception 'check-out must be after check-in' using errcode = 'P0001'; end if;
  if exists (select 1 from quote_nights(p_resource, p_in, p_out) q where q.price_piasters is null) then
    raise exception 'no rate for some nights' using errcode = 'P0001';
  end if;
  select sum(q.price_piasters) into v_total from quote_nights(p_resource, p_in, p_out) q;
  insert into stays (resource_id, check_in, check_out, price_piasters) values (p_resource, p_in, p_out, v_total)
  returning id into v_id;                                    -- an overlapping stay fails here with 23P01 → "taken" (§2 of the SKILL)
  insert into stay_nights select v_id, q.night, q.price_piasters from quote_nights(p_resource, p_in, p_out) q;
  return v_id;
end $$;
```

Minimum nights, a cleaning fee, a deposit and per-person extras are owner settings added on top in the same function; holds and deposits follow the usual hold flow (no-double-booking-and-states.md). A resource rented by the night is booked through `stays` only: its EXCLUDE doesn't see the hourly `bookings` table, so one resource never takes both kinds.

Tested on Postgres 16 and node (2026-12): 2025-04-24 → 04-26 and 2025-10-30 → 11-01 → 2 nights each (the ms version gives 1 and 3); a season of 1,500.00 with Thursday and Friday nights at 2,000.00: Wed 2026-06-24 → Sat 06-27 → 5,500.00 with 3 `stay_nights` summing to it; Mon 06-29 → Thu 07-02 across a season change (2,500.00 from 07-01) → 1,500 + 1,500 + 2,500; Thu 2026-04-23 → Sun 04-26 across the April DST change, session time zone Cairo → 3 nights, 5,500.00; the June stay priced the same with the session time zone set to Los Angeles; a night with no rate → refused; an overlapping rate row → refused; an overlapping stay → `23P01`; a stay arriving on another's check-out day → accepted; check-out = check-in → refused.

## 8. Recurring bookings (every Tuesday at 20:00 for 3 months)

A weekly pitch slot, weekly tutoring or therapy. AI builds the series as `starts_at + n * 7 * 86_400_000` ms, so every occurrence after the late-April or late-October clock change is an hour off; or it inserts the occurrences one by one, so a clash in week 5 leaves half a series and the customer is never told. Store the **rule as wall-clock time**, build each occurrence from **its own Cairo date + that time**, show the result before anything is booked, then book all chosen dates in one transaction.

```sql
create table booking_series (
  id           bigint generated always as identity primary key,
  resource_id  bigint not null references resources,
  service_id   bigint not null references services,
  customer_id  uuid not null,
  weekday      smallint not null check (weekday between 0 and 6),   -- 0 = Sunday, as in §1
  local_time   time not null,                                       -- 20:00 Cairo wall clock, never an instant
  first_date   date not null,
  last_date    date not null check (last_date >= first_date),
  created_at   timestamptz not null default now()
);
alter table bookings add column series_id bigint references booking_series;
-- each occurrence = its own Cairo date + the wall-clock time, converted per date (so 20:00 stays 20:00 across DST)
create or replace function series_preview(p_series bigint)
returns table (local_date date, starts_at timestamptz, state text) language sql stable set search_path = public as $$
  with o as (
    select d::date as local_date, (d::date + s.local_time) at time zone 'Africa/Cairo' as starts_at,
           s.resource_id, v.duration_min, v.buffer_before_min, v.buffer_after_min
      from booking_series s join services v on v.id = s.service_id,
           generate_series(s.first_date::timestamp, s.last_date::timestamp, interval '1 day') d
     where s.id = p_series and extract(dow from d) = s.weekday)
  select o.local_date, o.starts_at,
         case when not slot_is_open(o.resource_id, o.starts_at, o.starts_at + make_interval(mins => o.duration_min)) then 'closed'
              when exists (select 1 from bookings b
                            where b.resource_id = o.resource_id and b.status in ('held','confirmed')
                              and not (b.status = 'held' and b.expires_at < now())
                              and b.blocked && tstzrange(o.starts_at - make_interval(mins => o.buffer_before_min),
                                                         o.starts_at + make_interval(mins => o.duration_min + o.buffer_after_min), '[)'))
              then 'taken' else 'free' end
    from o order by o.local_date
$$;

-- books every date except the ones the customer chose to skip, all in one transaction
create or replace function book_series(p_series bigint, p_skip date[] default '{}')
returns int language plpgsql set search_path = public as $$
declare s booking_series; v services; o record; n int := 0;
begin
  select * into s from booking_series where id = p_series;
  select * into v from services where id = s.service_id and active;
  if not found then raise exception 'unknown service' using errcode = '22023'; end if;
  for o in select * from series_preview(p_series) loop
    continue when o.local_date = any(p_skip);
    if o.state <> 'free' then                              -- changed since the preview: nothing is booked, preview again
      raise exception 'date % is %', o.local_date, o.state using errcode = '23P01';
    end if;
    update bookings set status = 'expired'                -- stale holds stop blocking, as in book_slot
     where resource_id = s.resource_id and status = 'held' and expires_at < now()
       and blocked && tstzrange(o.starts_at - make_interval(mins => v.buffer_before_min),
                                o.starts_at + make_interval(mins => v.duration_min + v.buffer_after_min), '[)');
    insert into bookings (resource_id, service_id, customer_id, starts_at, ends_at, blocked, status, series_id,
                          service_name, duration_min, price_piasters)
    values (s.resource_id, s.service_id, s.customer_id, o.starts_at, o.starts_at + make_interval(mins => v.duration_min),
            tstzrange(o.starts_at - make_interval(mins => v.buffer_before_min),
                      o.starts_at + make_interval(mins => v.duration_min + v.buffer_after_min), '[)'),
            'confirmed', p_series, v.name, v.duration_min, v.price_piasters);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function book_series(bigint, date[]) from public, anon, authenticated;   -- called by the server after checks
```

- **Show the preview first:** every date with `free`, `taken` or `closed` (a holiday or closure inside the series is listed, never silently booked or skipped). The customer or staff pick per clashing date: skip it, or book another time for that date as a normal booking. Then `book_series(id, skipped_dates)` books the rest; if a date was taken since the preview, nothing is booked and the preview is shown again.
- Reminders, deposits and the cap: each occurrence is a normal booking (reminders per occurrence; a deposit, if any, is the owner's choice per series). The per-customer cap (no-double-booking-and-states.md §6) is for one-off bookings; a series is created by staff or for a customer the owner allows.
- **Cancel "this one"** = the normal conditional cancel of that booking. **"This and following"** = `update bookings set status = 'cancelled', … where series_id = $1 and starts_at >= $2 and status in ('held','confirmed')`, then `last_date` = the day before, in one transaction. "Move all following to 21:00" = cancel the following ones and create a new series from that date.
- `slot_is_open` is the hours check from no-double-booking-and-states.md §3.

Tested on Postgres 16 (2026-12): Thursday 20:00 Cairo gives `18:00Z` on 2026-04-23 and `17:00Z` on 2026-04-30 (and `17:00Z` on 2026-10-29, `18:00Z` on 2026-11-05); a 2027 series with a holiday and a taken date previewed both, `book_series` without skips booked nothing, with both skipped booked 4 dates all at 20:00 Cairo; "this and following" cancelled the last 2; a series over another customer's expired hold expired it and booked all 3 dates.
