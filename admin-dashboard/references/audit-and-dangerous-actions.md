# Audit log, activity timeline, dangerous and bulk actions, settings history

Read this before adding or reviewing an audit log or "who changed what" history, a per-user activity or security timeline, any refund, cancel, delete, price or stock change, a bulk action, an "archive/delete old data" job, or a settings page. Retention periods come from `privacy-legal`; refund mechanics from `payments-engineer`. ORM APIs change between versions: check current docs.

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
