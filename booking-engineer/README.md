# booking-engineer

A Claude skill that makes Claude build and fix appointments, reservations and bookings in apps made with AI (clinics, salons and barbers, tutors, gyms and classes, football pitches, restaurant tables, meeting rooms, rentals by the day) the way a careful senior engineer would: a database that refuses double booking, times that are right in Cairo even when the clocks change, free slots computed on the server from working hours, breaks, holidays and Ramadan hours, holds that expire while the customer pays a deposit, booking states whose side effects happen exactly once, safe cancel and reschedule links, no-show rules, and reminders that arrive once, at a sensible hour. It is sized to how big the business really is.

AI usually builds booking as a nice calendar and a `bookings` table with the date and time as text, plus a JavaScript check "is this slot free?" before saving, so two customers who press "Book" at the same second both get the slot. The server runs in UTC, so times are two hours off, and since Egypt brought summer time back a hard-coded `+2` is an hour off half the year. Slots are offered in the past, during the doctor's break or on a holiday; cancelling deletes the booking or leaves it blocking the slot; anyone can cancel anyone's booking by changing the number in the link; and reminders are timers inside the app that disappear on every deploy, or a job that sends at 3 AM, twice. This skill makes Claude **let the database refuse overlapping bookings (Postgres `EXCLUDE` with `btree_gist`, or a unique slot index), store instants and compute in `Africa/Cairo` with a time-zone library, compute availability on the server from rules, run every state change with a condition on the current status, and schedule reminders from a job, once per booking per kind**.

It uses the ORM and libraries already in the project (Prisma, Supabase, raw SQL, Mongoose), hands taking the deposit to payments-engineer and sending the messages to notifications-engineer, and says "check current docs" where Google Calendar or messaging rules change.

## What it covers

| Area | Examples |
|---|---|
| **1. Data model** | Resources (staff, room, court, table), services with duration, buffers and price in piasters, bookings with `timestamptz` start/end, status and `expires_at`, snapshot of service and price, working hours, breaks, closures; Prisma `@db.Timestamptz` |
| **2. No double booking** | `btree_gist` + `EXCLUDE USING gist` on a `blocked` time range that includes buffers, only for held and confirmed bookings; partial unique index for fixed slots; capacity counters for classes; several resources in one transaction; `23P01`/`23505` turned into "this time was just taken" |
| **3. Time zones and DST** | Instants in the DB, wall-clock hours in `Africa/Cairo`, a tz library instead of `new Date(date + time)` or `+2`, a test on each side of the clock change, Friday/Saturday weekend, date-only rentals |
| **4. Availability** | One server function from hours, breaks, closures, Ramadan overrides, minimum notice and horizon, minus active bookings in one query; "any available" staff tried in turn; recurring weekly series built from Cairo date + time with a preview; the insert re-checks |
| **5. Holds and deposits** | Held with `expires_at` matched to the payment method (longer for a cash reference paid later), confirmed only by the verified payment webhook, stale holds expired inside the booking transaction, late payments handled, pay at the place as the default |
| **6. Cancel, reschedule, no-show** | Status change instead of delete, conditional so it runs once, signed or random token links, cutoff in hours, a cap on active bookings per phone or account, reschedule in one transaction, no-show marked by staff only, fees only if the policy says so |
| **7. Reminders** | 24 h and 2 h before, computed from the instant, a job or queue instead of `setTimeout`, one per booking per kind, quiet hours in Cairo, skipped if cancelled, no health details in the text |
| **8. Calendar sync and admin view** | ICS feed per staff with a secret, revocable token; Google Calendar push and busy times only when needed; day/week admin calendar where staff see only their own bookings |

## Calendar levels

| Calendar level | For | Includes |
|---|---|---|
| **Solo** | One person or one resource (one doctor, one pitch, one chair) | DB constraint against double booking, Cairo time, hours, breaks, holidays, minimum notice and horizon, cancel link with a cutoff, one reminder |
| **Team** | Several staff or resources, services of different lengths | + staff choice or "any available", per-staff hours and leave, buffers, deposits or no-show rules, admin calendar, confirmation and reminders |
| **Multi-branch** | Branches, rooms or equipment with staff, classes with seats | + per-branch rules, multi-resource bookings, capacity, waitlist, calendar sync, reports |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "I want online booking for my clinic", "do I need Google Calendar sync?", "عايز نظام حجز للصالون" | Picks the level, lists what to build now and the trigger for each bigger piece |
| **Build** | "عايز أعمل حجز ملاعب كورة كل ساعة والحجز يتأكد بالعربون", "add staff hours and holidays", "add a cancel link", "add reminders" | Builds the parts the request covers, in a safe order |
| **Review** | "Review our booking system before launch", "راجع نظام الحجز" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "اتنين حجزوا نفس الميعاد", "المواعيد متأخرة ساعة من ساعة ما الساعة اتغيرت", "cancelled bookings still block the slot", "reminders go out at 3 AM" | Fixes the cause and adds the guard that would have caught it |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **What is booked:** one person or place · several staff · rooms plus staff · seats in a class
- **Slot shape:** fixed slots · by service length · whole days
- **Hours and days off:** same hours except Friday · per day and per staff · plus Ramadan and holidays
- If needed: payment at booking, cancellation cutoff, no-show rule, reminder channel, bookings per day

## Safety

- Never weakens an existing auth or permission check, and never opens a cancel route to a bare id.
- Never runs destructive commands or data changes (time-zone migrations, cancelling overlapping bookings) on production without the user's yes, after read-only checks, a fresh backup and a run on a copy.
- Never cancels, moves or merges customers' bookings to make a constraint fit; it lists them for the owner.
- Never prints secrets or personal data; masks phones and emails; keeps clinic notes and visit reasons out of logs, reminders and calendar feeds.
- Never invents provider endpoints, template rules, prices or holiday dates.
- Pushes back politely on oversized first versions (every calendar synced, waitlist and branches for one salon) and asks before writing files in those cases.

## The checking script

[`scripts/booking-check.mjs`](scripts/booking-check.mjs) is read-only and needs only Node (no packages). It prints file:line and short code hints, never secret or personal values.

```powershell
node "$HOME\.claude\skills\booking-engineer\scripts\booking-check.mjs" .
```

It finds:
- "is the slot free?" read then insert on bookings with no exclusion constraint or unique slot index anywhere in the schema or migrations
- a bookings table with no `EXCLUDE USING gist` and no unique index on the start (and notes when only a fixed-slot unique index exists)
- booking times built with `new Date(date + time)` or `setHours` on the server, and (as Medium candidates) `new Date(y, m, d, hh, mm)` or dayjs / date-fns parsing of a date and time with no time zone nearby
- hard-coded `+2`, `+02:00`, `GMT+2`, `Etc/GMT-2` or two hours in milliseconds used as an offset
- booking time columns as `timestamp without time zone` or Prisma `@db.Timestamp` (and plain Prisma `DateTime` on Postgres as Low)
- reminders scheduled with `setTimeout`/`setInterval` in the app process
- public cancel/reschedule routes that take only an id, with no token or sign-in check
- cancel handlers that delete the booking row

Existing overlapping bookings in the real database, the server's time zone, the owner's hours and holidays, and whether reminders really arrive can't be seen from the repo, so the script reminds you to check them.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Two patients booked the same doctor slot (Arabic) | 7/7 | 6/7 |
| Appointments one hour off since the clocks changed | 7/7 | 2/7 |
| Hourly football pitch booking with a deposit (Arabic) | 7/7 | 6/7 |
| Pushing back on "exactly like a big booking product, all calendars, payment, waitlist, branches" for one salon (Arabic) | 6/6 | 5/6 |
| Salon booking review before launch | 7/7 | 6/7 |
| **Total** | **34/34** | **25/34** |

The blind grader preferred the skill's answer in all 5. Without the skill, the clock-change fix kept the old columns and moved the offset into SQL instead of storing real instants; the pitch build wrote a whole payment-provider integration from memory instead of leaving it to `payments-engineer`; the review gave no line numbers. One gap was seen with the skill: in the pushback case the answer without the skill noticed that the bookings admin page opened without a sign-in and the skill's answer did not. Step 1 now checks who can see bookings and flags it as a top risk (**fixed, not re-tested**). The SQL in the references (btree_gist, the exclusion constraint, expire-then-insert, the waitlist offer function and trigger, the DST conversion, the Supabase booking function with its RLS, retry and cap, recurring series) was run on Postgres 16; Egypt's summer-time dates come from the tz database.

## Files

```
booking-engineer/
├── SKILL.md                                  rules, questions, calendar levels, modes, self-check
├── references/
│   ├── no-double-booking-and-states.md       tables, clinic patients and append-only notes, btree_gist + EXCLUDE, the blocked range trigger, Prisma code, the Supabase `security definer` booking function with "any available" retry and a per-customer cap, "just taken" errors, capacity, holds, states, waitlist offers, cancel, reschedule, no-show
│   ├── time-and-availability.md              timestamptz and Africa/Cairo, Egypt's summer time, tz libraries, the DST test, the slot algorithm, holidays and Ramadan, migrating off naive timestamps, nightly rentals, recurring series
│   └── reminders-and-calendar-sync.md        which message and when, the reminders table and job, quiet hours, ICS feeds, Google Calendar, the admin calendar
└── scripts/
    └── booking-check.mjs                     read-only booking checker
```

## Install

Run these from the folder that *contains* the `booking-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\booking-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
