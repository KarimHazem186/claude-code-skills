# Audit log, activity timeline, dangerous and bulk actions, settings history

Read this before adding or reviewing an audit log or "who changed what" history, a per-user activity or security timeline, any refund, cancel, delete, price or stock change, a bulk action, an "archive/delete old data" job, a settings page, a "who opened this patient file" log, grades or results that get published, or a moderation queue for listings, reviews or posts. Retention periods come from `privacy-legal`; refund mechanics from `payments-engineer`. ORM APIs change between versions: check current docs.

---

## 1. Audit log table

```sql
create table audit_logs (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),        -- UTC
  actor_id    uuid,                                       -- null only for system jobs
  actor_role  text not null,                              -- role at the time of the action
  action      text not null,                              -- 'order.cancel', 'product.price_change', 'staff.role_change'
  target_type text not null,                              -- 'order', 'product', 'user', 'setting'
  target_id   text not null,
  changes     jsonb not null default '{}',                -- {"price": {"from": 12000, "to": 15000}}
  reason      text,                                       -- required for refund, cancel, price, stock
  ip          inet,
  user_agent  text,
  branch_id   uuid                                        -- Operations level
);
create index on audit_logs (target_type, target_id, created_at desc);
create index on audit_logs (actor_id, created_at desc);
create index on audit_logs (action, created_at desc);
```

Prisma/Mongoose: the same fields (`changes Json`, a Mongoose schema with `timestamps: { createdAt: true, updatedAt: false }`).

**What goes in `changes`:** only the fields that changed, as from → to. **Never** passwords, password hashes, tokens, OTPs, API keys, full card data. Personal data masked or left out (`phone: "changed"` or `01*******89`), because the log is kept for a long time and read by many people. Money as integers (piasters/cents).

**Reason:** required (server-side validation, min length) for `order.refund`, `order.cancel`, `product.price_change`, `stock.adjust`, `staff.role_change`; optional elsewhere.

**IP and user agent:** from the trusted proxy header your host sets (e.g. the first value your platform documents in `x-forwarded-for`; check your host's docs), never from a header the client can set freely when not behind that proxy.

## 2. Write it in the same transaction as the change

If the change commits and the audit write fails (or the reverse), the log lies. Write both or neither.

**Prisma (interactive transaction):**
```ts
await prisma.$transaction(async (tx) => {
  const before = await tx.order.findUniqueOrThrow({ where: { id }, select: { status: true, total: true } }) // for the diff only
  // CANCELLABLE = the states a cancel is allowed from, e.g. ['pending', 'confirmed']
  // the conditional update is the guard: of two parallel cancels only one matches, so stock is restored once
  const r = await tx.order.updateMany({ where: { id, status: { in: CANCELLABLE } }, data: { status: 'cancelled', cancelledAt: new Date() } })
  if (r.count !== 1) throw new Error('already cancelled')
  const after = { status: 'cancelled' }
  // restore stock here, inside the same transaction
  await tx.auditLog.create({ data: {
    actorId: staff.id, actorRole: staff.role, action: 'order.cancel', targetType: 'order', targetId: id,
    changes: diff(before, after), reason, ip, userAgent } })
})
```
A Prisma client extension can't know the actor or the reason, so prefer an explicit helper (`withAudit(tx, …)`) over a global hook. (Prisma 7 removed `$use` middleware.)

**Mongoose:** `const session = await mongoose.startSession(); await session.withTransaction(async () => { … , { session } })` for both writes. **Transactions need a replica set** (Atlas has one; a local standalone `mongod` doesn't): say so if the project runs standalone.

**Supabase:** the JS client can't open a multi-statement transaction. Do the change and the audit insert in one Postgres function called with `rpc()` (checks the caller's role inside, `security definer` with a fixed `search_path`), or a trigger on the table that writes the audit row. A trigger sees `auth.uid()` only for user-JWT requests: with the service-role key it's null, so pass the actor explicitly.

**`diff(before, after)`:** compare only the selected fields; drop unchanged ones; mask personal fields; skip secret ones by name (`password`, `token`, `secret`, `otp`).

## 3. Append-only

- The app has **no update or delete route, action or service method** for audit rows.
- In Postgres, protect it in the DB too:
  ```sql
  revoke update, delete, truncate on audit_logs from authenticated, anon;  -- Supabase roles; adapt to your app role
  create or replace function audit_logs_no_change() returns trigger language plpgsql as $$
  begin
    if tg_op = 'DELETE' and current_user = 'audit_retention' then return old; end if;  -- retention job only
    raise exception 'audit_logs is append-only';
  end $$;
  create trigger audit_logs_no_update before update or delete on audit_logs
    for each row execute function audit_logs_no_change();
  ```
  With Supabase RLS: enable RLS, a `select` policy for owner/manager only, inserts only through the server/RPC, no update/delete policies.
- Retention: a scheduled job deletes rows older than the period `privacy-legal` sets, running as the separate DB role `audit_retention`, the only role granted `delete` on `audit_logs` (the trigger above lets it through). Without a set period, don't delete.
- Operations level: periodic export of the log to storage the app can't write to.

## 4. Audit viewer page

Owner and manager (`audit.view`). Filters: actor, action, target type/id, date range in the **business time zone** (convert to UTC bounds on the server). Server-side pagination (cursor on `created_at desc, id desc`), newest first. Show before → after per field, reason, IP. Export: owner only, logged as `audit.export`. Link from an order/product page to "history of this item".

## 5. Activity and security timeline per user

Sources: the security log (sign-in, failed sign-in, lockout, password/2FA change, new device/IP; written by the auth layer, `security-engineer`) + the audit log (actions by and on this user) + orders. Merge newest first:

```sql
select created_at, 'security' as kind, event::text as what, ip from security_events where user_id = $1
union all
select created_at, 'admin', action::text, ip from audit_logs where actor_id = $1 or (target_type = 'user' and target_id = $1::text)
union all
select created_at, 'order', status::text, null::inet from orders where customer_id = $1
order by created_at desc limit 50 offset $2;   -- or a cursor
```
Indexes on each source by user + time. Visible to owner/manager only (`users.timeline`); shows IPs and device names, never tokens or session ids. After an attack: read the timeline, then hand containment (end sessions, rotate keys, reset passwords) to `security-engineer`.

## 6. Dangerous actions

| Action | Rule |
|---|---|
| Refund | Through `payments-engineer`'s flow (provider call, idempotency key, webhook-confirmed state); amount ≤ paid − already refunded; reason; audit row. Operations: second approver above an amount |
| Cancel order | State check in the transaction (only from allowed states); **restore stock exactly once**; reason; audit row; refund separately if paid |
| Price change | Reason; audit before/after; past orders keep their own price (store price on order items) |
| Stock adjust | Reason (damage, count, theft); store the adjustment as a row (+/- qty) rather than only overwriting the number |
| Delete product/customer | Soft delete/archive (`deletedAt`), hidden from lists; customer data removal = anonymize per `privacy-legal` |
| Orders, invoices, payments | **Never hard-deleted** (tax and accounting); cancel, void or archive |
| Change a published grade or result | Its own permission (not the teacher's), reason required, audit row in the same transaction (§10) |
| Approve / reject a listing or post | Conditional on `status = 'pending'`; reason on reject; audit row (§11) |

Confirmation dialog says what will happen in numbers ("Cancel order #1042, 3 items back to stock, refund EGP 450 separately"), in the user's language. Undo where possible (restore from archive within N days).

## 7. Bulk actions and "clean up old data"

1. **Preview:** the server counts what matches the filter and shows it ("1,284 orders older than 2025-01-01, 312 customers with no order in 12 months").
2. **Backup/export first** (and a fresh DB backup on production; `devops-engineer`).
3. **Dry run:** the same code path with `dryRun: true`, returning counts and a sample of ids, changing nothing.
4. **Run server-side in batches** (e.g. 500 per transaction), resumable, with progress; never in the browser loop.
5. Owner only; one audit row per batch with the filter and the count (or per item for money).
6. Prefer archive (move to an archive table or `archivedAt`) and anonymize (replace name/phone/email, keep the order totals) over delete. How long data is kept and what to anonymize → `privacy-legal`.

## 8. Settings history

Settings (tax rate, delivery fee, opening hours, payment methods) change through one server action with `settings.edit`; each change writes an audit row with before/after. A "history" tab on the settings page reads it. Secret settings (API keys) are never shown back or logged; show "set / changed on … by …" only.

## 9. Read log for sensitive records (patient files, children's records)

For a clinic (and any app with medical, children's or similar records), "who opened this file?" matters as much as "who changed it". The audit log above records writes only, and **Postgres has no SELECT triggers**, so reads are logged only if the one path that returns the full record writes the log row itself.

- **One server path returns a full patient file:** a guarded route/server action, or a `security definer` function. It checks scope (the doctor has a booking with this patient, or the owner granted more; see [access-and-roles.md](access-and-roles.md) §3), **inserts the read row, then returns the record, in the same transaction**: if the log insert fails, nothing is returned. List pages show names and next appointment only; the clinical details need the logged open.
- **Supabase: the client role gets no direct `select` on clinical tables** (no RLS select policy for `authenticated`, or `revoke`), or the browser reads around the function.
- **Append-only**, like `audit_logs` (same trigger idea); viewer for the owner (`records.readLog`): "who opened patient X" and "what did staff Y open", with a purpose (`visit`, `billing`), newest first. Unusual reads (a receptionist opening 200 files in an hour, a file opened with no booking) are an alert at Operations level.
- Retention of the log and of the records, and whether patients can ask for it: `privacy-legal`. Clinical notes themselves are append-only (corrections are new entries): `booking-engineer` owns the patient model.

```sql
create table record_reads (
  id bigint generated always as identity primary key,
  read_at timestamptz not null default now(),
  staff_id uuid not null, staff_role text not null,
  patient_id bigint not null,          -- booking-engineer's patients.id
  purpose text not null
);
create index on record_reads (patient_id, read_at desc);
create index on record_reads (staff_id, read_at desc);
-- + the append-only trigger from §3

revoke all on patients, clinical_notes, record_reads from authenticated;   -- the only way in is the function

create function open_patient_file(p_patient bigint, p_purpose text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me staff; result jsonb;
begin
  select * into me from staff where id = auth.uid();
  if me.id is null then raise exception 'not staff' using errcode = '42501'; end if;
  if me.role <> 'owner' and not exists (   -- a booking with this patient on the doctor's resource
       select 1 from bookings b join resources r on r.id = b.resource_id
       where b.patient_id = p_patient and r.staff_user_id = me.id) then
    raise exception 'not your patient' using errcode = '42501';
  end if;
  insert into record_reads (staff_id, staff_role, patient_id, purpose) values (me.id, me.role, p_patient, p_purpose);
  select jsonb_build_object('patient', to_jsonb(p), 'notes',
           coalesce((select jsonb_agg(n order by n.created_at) from clinical_notes n where n.patient_id = p.id), '[]'))
    into result from patients p where p.id = p_patient;
  return result;
end $$;
revoke all on function open_patient_file(bigint, text) from public;
grant execute on function open_patient_file(bigint, text) to authenticated;
```
Tested on Postgres 16 with `booking-engineer`'s `resources`, `bookings`, `patients` and `clinical_notes` (its clinic section): the doctor whose resource has a booking with the patient gets the file and one `record_reads` row; another doctor gets "not your patient" and no row; a direct `select` on `patients` as the app role is denied; deleting a read row is refused. Prisma/Express: the same order inside `$transaction` in the one service function that loads a full file.

## 10. Grades and results after publishing

- **Teachers edit only their classes' students** (scope from `teacher_classes`, [access-and-roles.md](access-and-roles.md) §3) **and only before publishing**: `UPDATE grades SET score = $3 WHERE id = $2 AND published_at IS NULL AND EXISTS (…teacher_classes…)`; 0 rows → "published or not your class".
- **Publishing** (`grades.publish`, per class and term) sets `published_at`; guardians see only published grades.
- **A change after publishing** is its own permission (`grades.changePublished`: principal/owner, not the teacher), requires a reason (appeal number, correction), and writes an audit row with from → to **in the same transaction**; the guardian sees the new value, and the history stays in the audit log. Never delete and re-insert a grade.

```sql
create function change_published_grade(p_actor uuid, p_grade bigint, p_score numeric, p_reason text) returns void
language plpgsql as $$
declare old numeric; r staff;
begin
  select * into r from staff where id = p_actor;
  if r.role not in ('owner', 'principal') then raise exception 'grades.changePublished denied' using errcode = '42501'; end if;
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception 'reason required'; end if;
  select score into old from grades where id = p_grade and published_at is not null for update;
  if not found then raise exception 'not a published grade'; end if;
  update grades set score = p_score where id = p_grade;
  insert into audit_logs (actor_id, actor_role, action, target_type, target_id, changes, reason)
  values (p_actor, r.role, 'grade.change_published', 'grade', p_grade::text,
          jsonb_build_object('score', jsonb_build_object('from', old, 'to', p_score)), p_reason);
end $$;
```
(`p_actor` comes from the session in the server code, never from the request.) Tested on Postgres 16: the teacher's update of another class's grade and of a published grade both change 0 rows; the teacher calling the function is refused; an empty reason is refused; the principal's change writes one audit row. Which guardian may see which student is `security-engineer`'s (guardian link).

## 11. Moderation queue (listings, reviews, user posts)

For a marketplace (cars, apartments) or any app where users publish content, so fake or duplicate listings don't go live instantly.

- **States:** `pending → active → sold / expired`, or `pending → rejected` (with a reason the seller sees). Public pages, the listing API, search and the sitemap show **only `active`** (in the query and in RLS).
- **What goes to the queue:** a new seller's first listings, and **any edit to price, title or photos sets an active listing back to `pending` in the same server update** (`status = case when status = 'active' then 'pending' else status end`). Trusted sellers can skip the queue for new listings (the owner decides the rule).
- **Approve / reject** (`listings.moderate`): conditional update `… WHERE id = $1 AND status = 'pending'`, so two moderators never both act (0 rows → "already handled"); audit row with the reason. The queue is a server-side table, oldest first, with the duplicate hints and the report count.
- **Duplicate hint** (shown to the moderator, not an automatic block): same seller, similar title (`pg_trgm` `similarity(a.title, b.title) > 0.4` with a GIN `gin_trgm_ops` index; Arabic normalization first, `search-engineer`), price within ±10%, or the same photo file (sha256 of the uploaded bytes). Plus a per-seller cap on active listings.
- **"Report listing"** with fixed reasons (fake, sold, wrong price, offensive), one report per user per listing, rate limited; N reports move it back to `pending`.
- **Expiry:** `expires_at` (e.g. 30 days) set on approve; a daily job sets `expired`; the seller renews with one click.
- Stripping GPS/EXIF from uploaded photos and hiding the seller's phone behind a reveal endpoint are `security-engineer`'s.

Tested on Postgres 16 (pg_trgm): "شقة 120 متر مدينة نصر" vs "شقه 120 متر بمدينة نصر" by the same seller at a 2% price gap is flagged (similarity 0.69, without normalization); a second moderator acting on a listing already approved changes 0 rows; a price edit returns an active listing to `pending`.
