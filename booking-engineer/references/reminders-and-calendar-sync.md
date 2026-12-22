# Confirmations, reminders, calendar feeds, Google Calendar and the admin calendar

Read this before writing or reviewing booking confirmations and reminders, the job that sends them, a calendar feed (ICS) for staff, Google Calendar sync, or the admin day/week calendar. The sending itself (providers, templates, queues, deliverability, cost) belongs to `notifications-engineer`; roles and the audit log to `admin-dashboard`; how the calendar looks to `ux-designer`. Provider and Google APIs change: check current docs (checked 2026-12).

---

## 1. Which message, and when (this skill decides)

| Message | When | Notes |
|---|---|---|
| Booking received / held | Right after a held booking | "Pay the deposit before {expires_at in Cairo time} to confirm" + the pay link (the hold length depends on the payment method) |
| Confirmed | Right after `confirmed` (pay-at-place: right after booking) | Date and time in Cairo time, place, cancel/reschedule link, cutoff |
| Reminder 1 | `starts_at − 24 h` | With the cancel link while the cutoff is still open |
| Reminder 2 (optional) | `starts_at − 2 h` | Short; skip if the booking was made less than 3 hours ago |
| Cancelled / moved | Right after the change | The new time, or the refund status from `payments-engineer` |
| Held expired | When a hold expires unpaid | "The slot was released"; optional |

- **Computed from the instant** (`starts_at - interval '24 hours'`), never from local strings or a fixed offset.
- **Quiet hours:** don't send between 23:00 and 08:00 Cairo. If a reminder falls in that window, send it at 22:00 the evening before or at 08:00, unless the booking itself is before 10:00 (then 22:00 the day before is fine). Scheduled jobs avoid local 00:00–03:00.
- **No personal or health details in the text** (no diagnosis, no reason for the visit, no notes): name of the business, time, place, link.
- WhatsApp messages started by the business need approved templates; the template text, provider and costs are `notifications-engineer`'s area.

## 2. How reminders are sent reliably

- **Not `setTimeout` / `setInterval` in the API process**: lost on every restart or deploy, duplicated when the app runs on two instances, never runs on serverless.
- A table of due messages and one scheduled job (cron every 5 minutes: Vercel Cron, Supabase `pg_cron`, a worker) or the queue `notifications-engineer` already uses:

```sql
create table booking_reminders (
  booking_id bigint not null references bookings on delete cascade,
  kind       text   not null check (kind in ('confirm','r24','r2','cancelled','moved')),
  due_at     timestamptz not null,
  sent_at    timestamptz,
  primary key (booking_id, kind)            -- one reminder of each kind per booking, ever
);
create index booking_reminders_due on booking_reminders (due_at) where sent_at is null;
```

- On confirm: insert `r24` and `r2` rows (`on conflict do nothing`). On reschedule: update `due_at` and clear `sent_at` for the not-yet-sent kinds. On cancel: delete unsent reminder rows (or the job skips them).
- The job claims rows atomically, then sends:

```sql
update booking_reminders r set sent_at = now()
  from bookings b
 where r.booking_id = b.id and r.sent_at is null and r.due_at <= now()
   and b.status = 'confirmed'                          -- cancelled bookings get nothing
   and b.starts_at > now()                             -- too late: the booking already started
   and r.booking_id in (select booking_id from booking_reminders where sent_at is null and due_at <= now()
                        order by due_at limit 100 for update skip locked)
returning r.booking_id, r.kind;
```

  Then hand each row to the sender with an idempotency key `booking:{id}:{kind}`. If the provider call fails, the sender's retry logic (owned by `notifications-engineer`) handles it; don't resend from scratch.
- Very late reminders (the job was down for hours) are skipped if `starts_at` already passed (the `b.starts_at > now()` line; they stay unsent and the report shows them).

## 3. Calendar feed for staff (ICS), the first sync

- One URL per staff member: `/api/calendar/{random-token}.ics` with a long random token (32 bytes, base64url) stored hashed and **revocable** (staff leaves, phone lost). Not `/calendar/{staffId}.ics`.
- The feed contains that staff member's confirmed bookings for the next N weeks, with times in UTC (`DTSTART:20260501T070000Z`) or `TZID=Africa/Cairo`, a stable `UID` per booking (`booking-123@example.com`) and `SEQUENCE` bumped on changes. **Cancelled bookings stay in the feed for a while (e.g. until their date passes) as `STATUS:CANCELLED` with a bumped `SEQUENCE`**: an event that simply disappears from the feed may stay in a subscribed calendar. Title: the service and first name at most; for clinics, no diagnosis or notes.
- Calendar apps refresh subscribed feeds on their own schedule (often hours); tell the staff it's a view, not live.

## 4. Google Calendar API (only when asked, or Multi-branch)

- **Push:** create/update/delete an event in the staff member's calendar when a booking changes (OAuth consent per staff member, store refresh tokens encrypted, minimal scope for events). Run it from the outbox job, idempotently (store the Google event id on the booking).
- **Pull busy times back** (the doctor blocks a private appointment in Google): read free/busy for the range and treat it as closures in availability; still let the DB constraint decide for bookings made in the app.
- **Two things that silently stop a sync:** push-notification channels expire, so a scheduled job renews each channel before its expiry (stored with the channel) or changes stop arriving with no error; and an incremental-sync token can be refused as invalid (HTTP 410), after which the code must drop the token and run a full resync. Channel lifetimes and limits: check current Google docs.
- Two-way sync has edge cases (edits on both sides, deleted events, token expiry, rate limits). **Check current Google Calendar API docs for scopes, quotas and push notifications**; don't invent field names. Start with the ICS feed unless the business really needs busy times from Google.

## 5. The admin calendar

- Day and week view per resource; filters by branch and staff; the booking's status visible (held with a countdown, confirmed, no-show).
- Staff see **only their own** bookings; reception sees the branch; the owner sees all (the permission matrix and audit log for cancels, moves and no-show marks belong to `admin-dashboard`).
- Staff actions go through the same server functions as customers (the constraint, the conditional transitions), never direct table edits.
- Walk-ins and phone bookings: created by staff with `source = 'walk_in' | 'phone'`, through the same booking function.
- Layout, RTL and phone view: `ux-designer`. Busy days over many staff: `speed-engineer`.
