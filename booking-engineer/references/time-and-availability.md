# Time zones, DST, working hours, holidays, Ramadan and the slot algorithm

Read this before writing or reviewing anything that turns a date and a time into an instant, builds the list of free slots, checks working hours, minimum notice or the booking horizon, handles holidays or Ramadan hours, or migrates booking times away from `timestamp without time zone` or a fixed offset. Library APIs change: check current docs (`date-fns-tz`, Luxon, Temporal; checked 2026-12).

---

## 1. The rules

- **Store instants:** Postgres `timestamptz`, Prisma `DateTime @db.Timestamptz(3)`, Mongo `Date` (always UTC). A `timestamptz` stores the instant, not the zone; the business zone lives in config (`BUSINESS_TZ=Africa/Cairo`, or `branches.time_zone`).
- **Working hours are wall-clock times in the business zone:** `working_hours(resource_id, weekday 0–6, opens time, closes time)`, `breaks(resource_id, weekday, starts time, ends time)`. Never store them as UTC: "9:00" stays 9:00 Cairo across DST.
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
      const windows = openWindows(rules, r, day);             // weekday hours → minus closures/leave → override (Ramadan) → minus breaks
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
  return slots;   // "any available" = group by startsAt; the booking picks a free resource and the constraint decides
}
```

- The grid (`GRID_MIN`, e.g. 15 or 30) is separate from the service length; a 45-minute service on a 15-minute grid can start at 10:00, 10:15, ….
- A buffer may extend outside working hours or not; decide once (usually the buffer may not run past closing).
- `index (resource_id, starts_at)` plus the gist index from the constraint keeps the busy query fast; many staff over months ahead is `speed-engineer`'s area (cache per day, invalidate on booking).
- The client shows this list; **the booking insert re-checks rules and the constraint decides**.

## 4. Holidays, Ramadan, the weekend, leave

- `closures(resource_id null = whole business, during daterange or tstzrange, reason)`: official holidays, Eid, a staff member's leave, maintenance. The owner enters them; **holiday and Ramadan dates move every year (Islamic calendar) and some are announced late: never hard-code them**; at most offer to pre-fill from a list the owner confirms.
- `hours_overrides(resource_id, during daterange, weekday null = every day, opens, closes)`: Ramadan hours (often later and split around iftar), summer hours. Overrides beat the weekly hours.
- The weekend: Friday for most businesses, Friday and Saturday for many offices and clinics; it's just a weekday with no hours, not a special case.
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
