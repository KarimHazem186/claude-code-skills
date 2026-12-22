---
name: booking-engineer
description: Gets appointments and reservations right in AI-built apps (clinics, salons, tutors, classes, pitches, tables, rooms, daily rentals), sized to the business. ALWAYS use it, even for a quick question, when two people booked the same slot, times are an hour off after the clocks change, slots show in the past or on a holiday, a cancelled booking still blocks its slot, reminders come at 3 AM or twice, or the user wants online booking, time slots, deposits or a cancel link. Covers a DB constraint against double booking, capacity, expiring holds, Africa/Cairo time and DST, hours, breaks, holidays and Ramadan, booking states, cancel and no-show rules, reminder timing and calendar sync. Also use for booking reviews. Not needed for selling products (store-engineer), taking the deposit (payments-engineer), sending messages (notifications-engineer) or calendar looks (ux-designer). Triggers include "booking", "appointments", "double booking", "حجز", "مواعيد", "اتنين حجزوا نفس الميعاد", "حجز ملعب", "المواعيد متأخرة ساعة".
---

# Booking Engineer: one slot, one booking, at the right hour, every time

AI usually builds booking as a nice calendar and a `bookings` table with `date` and `time` as strings, plus a JavaScript check "is this slot free?" before the insert. So two customers press "Book" at the same second and both get the 10:00 slot with the doctor; the server runs in UTC and builds slots with `new Date('2026-05-01T10:00')`, so every time is two hours off, and after the clocks change in April it becomes three; a hard-coded `+2` hides the bug until summer; slots are offered in the past, during the doctor's break or on Eid; cancelling deletes the row (history lost) or sets a status that the "is it free?" check ignores, so the slot stays blocked; no-shows are never recorded; and reminders are a `setTimeout` in the API process, lost on every deploy, or a cron that sends at 3 AM, twice. This skill makes you build booking the way a careful senior engineer would, **sized to how big the business really is**.

Five principles drive every decision:

1. **The database makes double booking impossible.** One atomic insert guarded by a constraint, never read-then-insert in JavaScript. Postgres: a `blocked tstzrange` column and `EXCLUDE USING gist (resource_id WITH =, blocked WITH &&) WHERE (status IN ('held','confirmed'))` (needs the `btree_gist` extension). Fixed slots: a unique index on `(resource_id, starts_at)` for active rows. Capacity: a conditional counter update. The constraint error becomes "this time was just taken, pick another", never a 500.
2. **Time is an instant plus the business time zone.** Store `timestamptz` (a UTC instant); build slots from wall-clock working hours in `Africa/Cairo` with a time-zone library, so DST days work; never hard-code `+2`; all-day rentals use `date` columns.
3. **Availability is computed on the server from rules.** Working hours per weekday per resource, breaks, buffers, minimum notice, booking horizon, holidays, Ramadan hours, staff leave, minus active bookings. The slot list the browser shows is a hint; the insert re-checks.
4. **Every booking state change happens once.** `held → confirmed → completed / cancelled / no_show`; each transition is a conditional update on the current status, and its side effects (free the slot, refund per policy, message, waitlist offer) run exactly once. A waitlist offers a freed slot to one person at a time as a `held` booking with a short expiry, never to everyone at once.
5. **Size it to the business.** One barber with 10 bookings a day needs atomic booking, Cairo time, hours, breaks, holidays, a cancel link and one reminder, not multi-branch resources, two-way calendar sync, waitlists and dynamic pricing on day one.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "I want online booking for my clinic / pitch / salon", "what does a booking system need", "should I sync with Google Calendar" | Ask, pick the calendar level, list what to build now and the trigger for each bigger piece |
| **Build** | "Add booking / time slots / a deposit / a cancel link / reminders / staff hours / holidays / classes with seats" | Map what exists, build following the matching reference, then the self-check |
| **Review** | "Review our booking system before launch / راجع نظام الحجز" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "Two people booked the same slot", "times are an hour off since the clocks changed", "slots show in the past / on the holiday", "cancelled booking still blocks the slot", "reminders at 3 AM / twice / never", "hold never expires" | Find the cause, fix it, add the guard (constraint, conditional update, DST test) that would have caught it |

For a small change (one more service, a new holiday) keep it light: use the existing availability rules and booking function, done.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Stack:** Next.js route handlers / server actions, Express/Nest; Prisma, Drizzle, Supabase (`rpc`, SQL in `supabase/migrations`), raw `pg`, Mongoose.
- **Booking path:** the route or action that creates a booking; whether it reads first (`findFirst`, `findOne`, `select … where`) and then inserts; whether a constraint exists (`EXCLUDE USING gist`, a unique index on resource + start, Prisma `@@unique`); what happens on a constraint error.
- **Data model:** `bookings`/`appointments`/`reservations` columns: `date` + `time` strings, `timestamp` vs `timestamptz` (Prisma `DateTime` is `timestamp(3)` without time zone on Postgres unless `@db.Timestamptz`), `ends_at` or duration, `resource_id`/`staff_id`, `status`, `expires_at`; resources, services (duration, buffer, price), working hours, breaks, closures.
- **Time handling:** `new Date(\`${date}T${time}\`)`, `setHours(` on the server, hard-coded `+2`, `+02:00`, `2 * 60 * 60 * 1000`; which tz library (`date-fns-tz`, Luxon, `@js-temporal/polyfill`, dayjs tz); server `TZ`.
- **Cancel / reschedule / no-show:** public routes taking only an id, signed tokens, `.delete(` vs status update, cutoff rules.
- **Deposits:** payment provider and webhook route (belongs to `payments-engineer`), how a booking becomes confirmed.
- **Reminders:** `setTimeout`/`setInterval` in API code, cron, queue, provider (`notifications-engineer`).
- **Who can see bookings:** admin or staff pages and APIs that list bookings (names, phones, patient notes) without a sign-in or role check. Flag it as a top risk even when it isn't what was asked (the fix belongs to `admin-dashboard` / `security-engineer`).
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## Booking profile` (and `## Payments profile`, `## Messaging profile`, `## Admin profile`). If it exists, use it and skip Step 2.

Then run [`scripts/booking-check.mjs`](scripts/booking-check.mjs) (read-only, Node only). It gives candidates, not verdicts: read the code behind each one.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan and Review: ask first. Build and Fix with a concrete request: **state your assumptions in one line and build**, then ask what to adjust. Fix: if the cause is visible (read-then-insert, naive timestamps, hard-coded offset), **say it and fix it first**.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; "Other" is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line.

Pick the most useful 4 from this pool:

1. **What is booked** — "Who or what does the customer book?" Options: One person or one place (one doctor, one pitch) · Several staff, customer picks or "any available" · Rooms/equipment plus staff together · Seats in a class or session
2. **Slot shape** — "How are times offered?" Options: Fixed slots (every 30 min / every hour) · Depends on the service length · Whole days (rentals) · Help me decide
3. **Hours and days off** — "Where do working hours and holidays come from?" Options: Same hours every day, closed Friday and Saturday (or Friday only) · Different hours per day and per staff · Plus Ramadan hours and official holidays · I'll enter them in an admin screen
4. **Payment** — "Does the customer pay when booking?" Options: Pay at the place (no online payment) · A deposit online to confirm · Full payment online · Help me decide
5. **Cancellation** — "Until when can a customer cancel or move a booking?" Options: Any time · Up to 24 hours before · Up to 2–3 hours before · No cancellation online
6. **No-shows** — "What happens when someone doesn't come?" Options: Nothing, just record it · Deposit is kept · Block online booking after 2–3 no-shows · Help me decide
7. **Reminders** — "How should customers be reminded?" Options: WhatsApp · SMS · Email · No reminders yet
8. **Volume** — "How many bookings a day now, and in 6 months?" Options: Under 20 · 20–100 · 100–1,000 · More, or several branches

If the user can't be asked or doesn't know: state the assumed answers in one line and continue. Assume **one business in `Africa/Cairo`, Friday and Saturday off (the official weekend) unless told otherwise, slots from the service duration on a 15/30-minute grid, pay at the place, cancel and reschedule up to 3 hours before, no-shows recorded only, one WhatsApp or SMS reminder the day before, minimum notice 1 hour, horizon 30 days, money in integer piasters, Calendar level Solo (Team if there are several staff)**.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## Booking profile
- Calendar level: Solo | Team | Multi-branch   (decided YYYY-MM-DD)
- Business: clinic / salon / pitch / class / table / rental; time zone: Africa/Cairo (tz database, never a fixed +2)
- Resources: 3 stylists (staff), 1 room; services: haircut 30 min + 10 min buffer, 25000 piasters; colour 90 min
- Slots: service length on a 15-min grid; min notice 1 h; horizon 30 days
- Hours: working_hours table per resource per weekday; breaks; closures table (holidays); Ramadan = date-range override
- No double booking: bookings.blocked tstzrange + EXCLUDE USING gist WHERE status IN ('held','confirmed'); btree_gist
- States: held (expires_at: 10 min for card/wallet, longer for a delayed cash reference) → confirmed → completed / cancelled / no_show; lib/booking/states.ts
- Policy: cancel/reschedule up to 3 h before (Cairo time); no-show recorded; deposit: none (pay at place)
- Reminders: WhatsApp 24 h and 2 h before, not 23:00–08:00 unless the booking is early (notifications-engineer sends)
- Always use the `booking-engineer` skill when changing bookings, slots, hours, holidays, cancellation, reminders or calendar sync.
```

---

## Step 3 — Pick the calendar level

Sized by **how many people or places are booked, and how many branches**, not by how big the app wants to look. Write it as `Calendar level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Solo: one doctor or one pitch, so the database itself refuses a second booking for the same time, every time is right in Cairo time even when the clocks change, holidays and breaks never show as free, and the customer gets a cancel link and one reminder"); never the bare label.

| Calendar level | When | What it includes |
|---|---|---|
| **Solo** | One person or one resource (one doctor, one court, one chair) | Atomic booking with a DB constraint, Cairo time, working hours, breaks, holidays, minimum notice and horizon, cancel/reschedule with a cutoff and a signed link, one reminder |
| **Team** | Several staff or resources, services of different lengths | Solo + staff choice or "any available", per-staff hours and leave, buffers inside the constraint, deposits or no-show rules, admin day/week calendar, confirmation + reminders |
| **Multi-branch** | Branches with their own hours (maybe their own zone), rooms or equipment combined with staff, classes with capacity | Team + per-branch rules, multi-resource bookings in one transaction, capacity classes, waitlist, calendar sync (ICS feed or Google Calendar API), reports |

Name the trigger that moves the level up (e.g. "when you hire a second stylist, it becomes Team; when you open a second branch, Multi-branch; add a waitlist when popular slots are full most weeks").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Data model, constraints (Postgres, Prisma, Supabase, Mongo), capacity, holds, states, cancel and no-show are in [references/no-double-booking-and-states.md](references/no-double-booking-and-states.md); time zones, DST, the slot algorithm, Ramadan and holidays, and the migration away from naive timestamps in [references/time-and-availability.md](references/time-and-availability.md); reminders, confirmations, ICS feeds, Google Calendar and the admin calendar in [references/reminders-and-calendar-sync.md](references/reminders-and-calendar-sync.md). **Read the matching reference before writing code.**

### 1. Data model

**Why:** `date` + `time` strings can't be compared across days or zones, and a booking that points at the current service price changes old receipts.

**Do:** `resources` (staff, room, court, table; `kind`, `branch_id`, `active`), `services` (`duration_min`, `buffer_before_min`, `buffer_after_min`, `price_piasters`, which resources can do it), `bookings` (`resource_id`, `service_id`, customer id or phone in E.164, `starts_at timestamptz`, `ends_at timestamptz`, `blocked tstzrange`, `status`, `expires_at`, `source`, **snapshot of service name, duration and price**), `working_hours` (resource, weekday, open/close as local `time`), `breaks`, `closures` (date ranges: holidays, leave, Ramadan overrides). **Prisma: `@db.Timestamptz(3)` on booking times**, since plain `DateTime` is `timestamp(3)` without time zone. Index `(resource_id, starts_at)`. Rentals by the day use `start_date date`, `end_date date` and a `daterange`. **Clinics: one account (the phone that books) has many `patients`** (a mother and three children); the phone is never unique on patients, bookings and records point at the patient id, and clinical notes are append-only (a correction is a new note pointing at the old one); reads of patient files are logged (`admin-dashboard`) and record retention is `privacy-legal`'s (reference §1, "Clinics").

**Verify:** a booking still shows its original price after the service price changes; the times in the DB are instants (`…+00`), not local wall clock.

### 2. No double booking

**Why:** "check, then insert" lets two requests both see the slot free and both insert, even inside a transaction.

**Do:** **the database refuses the overlap.** Postgres: `CREATE EXTENSION btree_gist` (available on Supabase as an extension), a `blocked tstzrange` = `[starts_at − buffer_before, ends_at + buffer_after)` **set by the server or a `BEFORE INSERT/UPDATE` trigger** (a generated column is rejected: `timestamptz ± interval` is not immutable), and `EXCLUDE USING gist (resource_id WITH =, blocked WITH &&) WHERE (status IN ('held','confirmed'))`. Fixed-slot systems may use a partial unique index on `(resource_id, starts_at) WHERE status IN ('held','confirmed')`. Capacity (12 seats): `UPDATE sessions SET booked = booked + 1 WHERE id = $1 AND booked < capacity` and check rows affected, in the same transaction as the booking row. Mongo: a unique index on `(resourceId, slotStart)` for fixed slots, or a transaction that updates a per-resource-per-day lock document first. **Catch SQLSTATE `23P01` (exclusion) and `23505` (unique)** and answer `409` "this time was just taken, pick another" with fresh slots. Prisma can't express EXCLUDE in `schema.prisma`: `prisma migrate dev --create-only`, then add the SQL; how Prisma surfaces `23P01` differs by version, so match on the code, meta and message (see the reference) and test it. supabase-js returns the Postgres code in `error.code`; confirm in a test. **Supabase: book through one `security definer` function** (customer from `auth.uid()`, status and prices set inside, hours re-checked) and give customers **no INSERT/UPDATE policy** on `bookings`, or the browser inserts a confirmed, free booking directly. A booking that needs several resources (stylist + room) inserts all rows in **one transaction**, locking resources in a fixed order (by id).

**Verify:** a script firing 10 parallel bookings for the same slot creates 1 and gets 9 friendly "taken" answers, no 500s; a cancelled booking doesn't block a new one.

### 3. Time zones, DST and the calendar

**Why:** a server in UTC turns "10:00" into 12:00 Cairo; a hard-coded `+2` is right in winter and an hour off in summer.

**Do:** **store instants (`timestamptz`), compute in `Africa/Cairo`** with a tz library (Temporal / `date-fns-tz` / Luxon) from wall-clock hours; never `new Date(\`${date}T${time}\`)` or `setHours` on the server, never `+2`/`+02:00`/`2 * 60 * 60 * 1000` as an offset (and never "fix" it by changing it to `+3`). Egypt brought back summer time in 2023 (in recent years it runs from the last Friday of April to the end of the last Thursday of October); **the tz database handles it, so never hard-code an offset or the dates**. Show times in Cairo time and add the zone when the customer may be abroad. Weekend is Friday (and Saturday for many offices); Ramadan hours and official holidays are date-range overrides entered by the owner (holiday dates move every year: don't hard-code them). Minimum notice and horizon are checked on the server; past slots never appear. **Daily and nightly rentals** are Cairo `date`s: nights = check-out date − check-in date (never ms / 86 400 000, which is wrong on DST days); price = the sum of each night's rate from dated season rows with a weekday override, computed on the server and snapshotted per night (time-and-availability.md §7).

**Verify:** a test builds the 10:00 slot on a day before and a day after the April change and gets `08:00Z` and `07:00Z`; the server's `TZ` doesn't change the result.

### 4. Availability computation

**Why:** a slot list built in the browser shows breaks, holidays and past times as free, and is slow when each slot runs its own query.

**Do:** **one server function `getAvailability(resourceIds, serviceId, fromDate, toDate)`**: for each local day, take the weekday's hours, apply closures and overrides, subtract breaks, step on the grid by the service duration, convert each local start to an instant in `Africa/Cairo`, drop slots before now + minimum notice or after the horizon, then subtract **active bookings loaded with one query for the whole range** (`status IN ('held','confirmed')`, unexpired holds) using `blocked` overlap. "Any available" = union across staff; the booking function tries each eligible one in a fixed order, each insert in a savepoint, and answers "taken" only when all fail. **Recurring series** (every Tuesday 20:00 for 3 months): store weekday + wall-clock time + date range, build each occurrence from its own Cairo date + time (never + 7 days in ms), show free/taken/closed per date, then book the chosen dates in one transaction; "this one" vs "this and following" are conditional status changes. Heavy cases (many staff, months ahead) go to `speed-engineer`.

**Verify:** the doctor's break, Friday, a holiday and past times never appear; the list for a week runs a fixed number of queries; two "any available" requests at once get two different staff; a weekly series keeps the same Cairo time across the clock change.

### 5. Holds, deposits and payment

**Why:** a booking marked confirmed before the money arrives, or a hold that never expires, locks a slot forever.

**Do:** when a deposit is needed: insert `status='held'` with `expires_at` (the constraint blocks it like a confirmed one) **at least as long as the payment can still be made**: at least the chosen payment method's `expiresAt` (`payments-engineer`), never past the slot start minus the notice, or a late payment is confirmed by hand if the slot is still free; offer slow methods only for slots far enough ahead; **only the verified payment webhook confirms it** (`UPDATE … SET status='confirmed' WHERE id=$1 AND status='held'`), owned by `payments-engineer`. Postgres can't use `now()` inside the constraint, so **the booking insert first expires overlapping stale holds in the same transaction** (`UPDATE bookings SET status='expired' WHERE resource_id=$1 AND status='held' AND expires_at < now() AND blocked && $range`), then inserts; a sweeper job only tidies up. A payment that arrives after the hold expired: confirm if the slot is still free, otherwise refund via `payments-engineer` and tell the customer. Default in Egypt: pay at the place. Deposits in integer piasters, snapshotted on the booking.

**Verify:** an unpaid hold stops blocking after expiry; a replayed webhook confirms once; nothing but the webhook sets `confirmed` for deposit bookings.

### 6. Cancel, reschedule and no-show

**Why:** a public `/cancel/123` lets anyone cancel anyone; deleting the row loses history and no-show data.

**Do:** **cancel is a status change, never a delete**, done with `WHERE status IN ('held','confirmed')` so it runs once; it frees the slot (the constraint only looks at active statuses) and triggers the refund-per-policy and message once. Customers cancel through their account or **a signed, expiring token in the link** (random token stored hashed, or an HMAC of booking id + expiry), never a bare id. The link opens a confirm page and the change is a POST (chat apps open GET links to build previews). Cutoff in hours, computed on instants and shown in Cairo time. Reschedule = cancel + new booking in one transaction (or an update of the same row that the constraint re-checks). **Cap active future bookings per phone or account** (owner setting, e.g. 2–3) inside the booking transaction under a per-customer lock; a guest booking stays `held` until the phone is confirmed (OTP via `notifications-engineer`), against fake and hoarded bookings. **No-show is marked by staff only**, after the start time; a late-cancellation or no-show fee only if the policy page says so (`privacy-legal` owns that page).

**Verify:** two parallel cancels give one success; a cancel link with a changed id or an old token is refused; a cancelled slot is bookable again; two parallel bookings from one customer at the cap give one success.

### 7. Reminders and confirmations

**Why:** `setTimeout` reminders vanish on restart; a cron that recomputes from local strings sends at 3 AM or twice.

**Do:** **booking-engineer decides which message and when; `notifications-engineer` sends** (provider, templates, queue). Confirmation right after confirm; reminders at `starts_at − 24 h` and `− 2 h` computed from the instant; a scheduled job or queue (not `setTimeout`) picks due reminders; **idempotent per booking per kind** (a `booking_reminders` row unique on `(booking_id, kind)`, or a sent-at column set conditionally); skip cancelled bookings at send time; no sends 23:00–08:00 Cairo unless the booking itself is early; each message carries the cancel/reschedule link. WhatsApp business-initiated messages need approved templates.

**Verify:** restarting the server doesn't lose reminders; running the job twice sends once; a booking cancelled after scheduling gets no reminder.

### 8. Calendar sync and the admin view

**Why:** a staff member's phone calendar out of sync leads to double booking by hand; a calendar feed URL with only the staff id leaks every patient.

**Do:** start with **a read-only ICS feed per staff with a long random secret token** (revocable), showing only what the staff needs (for clinics: no diagnosis or notes). Google Calendar API push (and pulling busy times back) only at Multi-branch or when asked; check current Google docs for scopes and limits. Admin calendar: day/week view per resource, staff see only their own bookings; roles, the permission matrix and the audit log belong to `admin-dashboard`; how it looks (RTL, phone) to `ux-designer`.

**Verify:** the feed URL without the token returns 404; a staff member can't open another staff's bookings.

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3.
2. Propose what to build for this level only (typically: data model with `timestamptz`, the DB constraint, server availability from hours/breaks/closures, states with side effects once, cancel link with a token, one reminder), and the trigger for each bigger piece (deposits, buffers, staff choice, waitlist, calendar sync, branches).
3. Offer to save the profile. Hand payments to `payments-engineer`, messages to `notifications-engineer` and a complex data model to `system-designer`.

### Build
1. Step 1 and the profile (offer it if missing; for a concrete request, state assumptions in one line and continue).
2. Read the matching reference; build **only the parts the request covers**, in this order: `timestamptz` columns and the constraint → booking insert with the friendly "taken" error → availability from rules → states and side effects once → holds/deposit hook → cancel/reschedule → reminder timing. Use the ORM and libraries already in the project; **don't switch libraries or rewrite unrelated pages**.
3. Run `scripts/booking-check.mjs` again, then the self-check. Give `qa-engineer` the cases (10 parallel bookings for one slot, an expired hold, a double cancel, a day on each side of the DST change, a holiday, a past slot).
4. Tell the user what's left outside the code: entering hours, breaks, holidays and Ramadan hours, the cancellation policy text, the payment and messaging accounts.

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/booking-check.mjs`](scripts/booking-check.mjs), then read the real code behind each finding (the script can be wrong). Don't report what is already done right: a correct working-hours table or a proper constraint goes under **Already fine**, with at most one Low hardening line.
3. Report in the user's language:
   - **Profile** (2–4 lines: stack, what is booked, payment, calendar level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = harm × likelihood: read-then-insert with no constraint, times built in the server's zone or with a fixed offset, a public cancel link with only an id, a booking confirmed without a verified payment are High (Critical if real money or patient data is exposed); cancelled bookings still blocking, past/holiday slots offered, `setTimeout` reminders, naive `timestamp` columns are Medium; deleting cancelled rows, missing snapshots and wording are Low.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
- **Two people booked the same slot:** add the constraint (exclusion on `blocked`, or the partial unique index for fixed slots) in a migration, after listing existing overlaps for the owner (the migration fails while they exist; never cancel bookings unasked); make the insert catch `23P01`/`23505` into "just taken"; keep the route's response shape; add a parallel-bookings test.
- **An hour off since the clocks changed:** find the fixed offset and the naive `timestamp`; migrate to `timestamptz` with `USING starts_at AT TIME ZONE 'Africa/Cairo'` **only if the old values are Cairo wall-clock times** (check with read-only queries first, take a backup, run on a copy, then production with the user's yes); compute in `Africa/Cairo` with a tz library; fix the reminder computation; add a test on each side of the change.
- **Slots in the past / on holidays / in breaks:** move availability to the server function with closures, breaks, minimum notice and horizon; re-check in the insert.
- **Cancelled booking still blocks:** the check or constraint must look at active statuses only; cancel sets a status, never deletes.
- **Reminders at 3 AM / twice / never:** compute from the instant, quiet hours in Cairo, a job with a unique `(booking_id, kind)` record, not `setTimeout`; sending problems go to `notifications-engineer`.
- **Hold never expires:** expire stale overlapping holds inside the booking transaction, add the sweeper, confirm only from the payment webhook.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns the booking logic: resources, services and durations, working hours, breaks, holidays and Ramadan hours, availability and slot computation, preventing double booking, holds, capacity, booking states and their side effects, cancel/reschedule/no-show rules, reminder timing, calendar sync and time-zone correctness for bookings. Taking deposits and payments, payment webhooks and refunds stay with `payments-engineer` (this skill decides when a booking needs one and what happens to the booking); sending the messages with `notifications-engineer` (this skill decides which message and when); staff roles, back-office permissions and the audit log with `admin-dashboard`; how the calendar and slot picker look with `ux-designer`; the cancellation/no-show policy page and health-data rules for clinics with `privacy-legal`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path (including seat-map ticketing at scale) to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; a store's selling logic: cart, prices and totals, stock, coupons, shipping, order states, returns and invoices to `store-engineer` (a shop that also books services uses both); a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never weaken an existing auth or permission check** to make booking, cancel or the admin calendar work (no removed guard, no disabled RLS, no service-role key in the browser, no cancel route opened to a bare id). Never weaken tests to make something pass.
- **Never run destructive commands or data changes on production without the user's yes** (time-zone migrations, cancelling overlapping bookings, bulk reschedules, deleting rows). Show what will change (counts, which bookings) first; **run read-only checks, take a fresh backup and try it on a copy first**.
- **Never cancel, move or merge existing customer bookings to make a constraint fit.** List the overlaps and let the owner decide.
- **Never print secrets or personal data** (env values, tokens, calendar feed tokens, customer phones and emails, patient notes). Mask phones and emails (`+2010•••••678`); clinic notes and reasons for a visit are sensitive health data: never in logs, reminders or calendar feeds.
- **Never invent provider endpoints, template rules, prices or holiday dates.** Say "check current docs" and give the date you checked; holiday and Ramadan dates come from the owner each year.
- **Push back politely** on oversized setups for a small business (two-way sync with every calendar, waitlist, branches and dynamic pricing for one salon with 3 stylists): explain what it needs now and the trigger for the rest, offer the right-sized version **as a plan, and ask before writing files**. Don't copy a specific product's look or treat its feature list as requirements.
- **Ask before** paid tools or services (SMS/WhatsApp providers, scheduling SaaS, paid calendar plugins).
- **Stay inside the request.** Build what was asked, plus only what that part can't be safe without. A first booking build needs: `timestamptz` times in `Africa/Cairo`, the DB constraint and the friendly "taken" error, availability on the server with hours, breaks, closures, minimum notice and no past slots, cancel as a conditional status change. With a deposit: the hold with `expires_at`, expire-then-insert and confirmation only from the payment webhook. Next steps unless asked or already present: staff choice, buffers, waitlist, calendar sync, capacity classes, branches, no-show penalties, reports. Other gaps go in a short "next steps" list, not into the files.
- **Don't break the screens that call what you change.** Adding a required field or changing what a function or route returns means updating every caller in the project in the same change, or keeping the old shape working until the UI is updated; if the UI files aren't in the project, make new fields optional and say which calls must send them. If a route you touch can run twice at once (double booking, double cancel, a replayed webhook), fix that too or name it as the first next step.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`, the script's name); say what to do instead.
- Explain each step in one line a non-expert understands ("now the database itself refuses a second booking that overlaps the first, so even two clicks at the same second can't both win"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Booking times are `timestamptz` (Prisma `@db.Timestamptz`); slots built in `Africa/Cairo` with a tz library; no fixed `+2`, no `new Date(date + time)` or `setHours` on the server
- [ ] A DB constraint refuses overlaps (EXCLUDE on `blocked` with `btree_gist`, or a partial unique index for fixed slots); buffers are inside `blocked`; `23P01`/`23505` become a friendly "taken" answer
- [ ] Availability computed on the server from hours, breaks, closures/Ramadan, minimum notice and horizon, minus active bookings in one query; the insert re-checks; "any available" retries the next free staff; a series is built from local date + time
- [ ] Holds have `expires_at` no shorter than the payment method's `expiresAt` (payments-engineer); stale holds are expired inside the booking transaction; only the verified payment webhook confirms a deposit hold; a waitlist (if any) offers one person at a time as a hold and moves on when it expires
- [ ] State changes use `WHERE status = :from`; cancel is a status, never a delete; side effects run once
- [ ] Cancel/reschedule links use a signed or random token, not a bare id; cutoff computed on instants; no-show marked by staff only
- [ ] Reminders from a job or queue, computed from `starts_at`, unique per booking per kind, quiet hours respected, skipped if cancelled
- [ ] A DST test (a day on each side of the change) and a parallel-booking test exist or were handed to `qa-engineer`; nightly stays count nights by dates and price each night
- [ ] Existing callers still work; races in touched routes fixed or named
- [ ] No secrets or personal data printed; no invented endpoints, holiday dates or prices; production changes only with the user's yes
- [ ] Calendar level explained in plain words; profile offered; next steps listed, not built
