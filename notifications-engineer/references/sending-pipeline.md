# Sending pipeline: module, jobs, idempotency, providers, environments, cost

Read this before building or reviewing any code that sends a message (email, SMS, WhatsApp, web push), when choosing a provider, and in Fix mode for "users got the same email 5 times", "the order fails when the email fails" or "staging emailed real customers". Provider SDK option names change: **check current docs** before relying on a parameter name. Checked December 2026.

---

## 1. One messaging module

```
lib/messaging/
  email.ts        provider client (server-only), FROM addresses from env, sendEmail()
  sms.ts          SMS/WhatsApp client, sendSms(), country allow-list
  templates/      React Email components (or MJML) per message, ar + en
  suppress.ts     isSuppressed(address), suppress(address, reason)
  send.ts         sendMessage({ type, to, data, idempotencyKey }) → checks suppression + preferences, renders, sends, records
```

- Add `import 'server-only'` (Next.js) at the top of provider files so a client import fails the build.
- Routes and jobs call `sendMessage(...)`; nothing else imports the provider SDK.
- From addresses come from env: `EMAIL_FROM_TRANSACTIONAL="Shop <orders@mail.example.com>"`, `EMAIL_FROM_MARKETING="Shop <news@news.example.com>"`, `EMAIL_REPLY_TO=support@example.com` (reply-to can be a real support inbox).

## 2. Commit first, then send from a job

```ts
// app/api/orders/route.ts (shape)
const order = await db.transaction(async (tx) => {
  const o = await tx.order.create({ data });
  await tx.outbox.create({ data: { kind: 'order.created', payload: { order_id: o.id } } }); // same transaction
  return o;
});
return Response.json({ orderId: order.id }); // the user never waits for the email provider
```

**The one outbox table.** Every skill that writes side effects for a job uses this shape (booking's cancellations and waitlist offers, store's order messages, system-designer's outgoing webhooks with `kind = 'webhook.<event>'`), so one worker and one prune job serve them all:

```sql
create table outbox (
  id           bigint generated always as identity primary key,
  kind         text not null,                   -- 'order.created', 'booking.cancelled', 'webhook.order.created'
  payload      jsonb not null,                  -- ids only ({"order_id": ...}); the worker reads fresh data
  created_at   timestamptz not null default now(),
  attempts     int not null default 0,
  next_try_at  timestamptz not null default now(),
  locked_until timestamptz,
  sent_at      timestamptz,                     -- set when handled: the message sent, or the side effect done
  last_error   text
);
create index outbox_pending on outbox (next_try_at) where sent_at is null;

-- each worker run claims a batch; rows another worker holds are skipped
with c as (
  update outbox set attempts = attempts + 1, locked_until = now() + interval '5 minutes'
  where id in (select id from outbox
               where sent_at is null and next_try_at <= now() and (locked_until is null or locked_until < now())
                 and attempts < 8
               order by id limit 20 for update skip locked)
  returning id, kind, payload, attempts)
select * from c;
-- success: update outbox set sent_at = now(), locked_until = null where id = $1;
-- failure: update outbox set last_error = $2, locked_until = null,
--            next_try_at = now() + interval '1 minute' * power(2, attempts) where id = $1;
-- rows that reach attempts = 8 stay undone: show them on an admin "failed" list with a resend button
```

The outbox says **what to do**; `messages_sent` (§3) is the per-message send-once record. Sent rows are pruned with the message logs (`devops-engineer` operations.md §11; period from `privacy-legal`). On Supabase: RLS on with no client policy, only the worker's service role touches it.

Tested on Postgres 16: two workers claiming at the same time get rows 1–20 and 21–30, a third gets none while they are locked; a failed row moves `next_try_at` into the future; a sent row is never claimed again.

A worker (cron every minute, or the queue's trigger) runs the claim, sends, and sets `sent_at`. With a queue tool instead of an outbox:

| Tool | Fits | Note |
|---|---|---|
| Inngest / Trigger.dev | Next.js on Vercel, no server to run | Retries and step functions built in; check current free tier |
| QStash (Upstash) | Serverless HTTP callbacks | Retries; verify its signature on the receiving route |
| BullMQ | Node server with Redis | You run a worker process; Redis with `noeviction`, a prefix per environment, `jobId` = the message idempotency key (`devops-engineer` operations.md section 12) |
| pg-boss / Graphile Worker | Postgres already there, Node server | Queue in your DB |
| Supabase Queues (pgmq) + cron / Edge Function | Supabase projects | Check current Supabase docs for setup |
| `after()` / `waitUntil` | Next.js, low volume | Runs after the response but **no retries**: acceptable only with a try/catch and a "failed messages" table you can resend from |

**Retries:** exponential backoff, 3–5 attempts; give up into a `failed` state you can see and resend. Don't retry 4xx validation errors (bad address); do retry timeouts and 5xx/429.

**Receipts:** trigger the job from the **verified payment event** (webhook or server-side verification, owned by `payments-engineer`), never from the browser's success page.

## 3. Idempotency: send once

Two layers, because the provider's key alone doesn't cover your own double triggers:

```sql
create table messages_sent (
  id bigserial primary key,
  message_type text not null,          -- 'order_confirmation'
  entity_id text not null,             -- order id
  channel text not null,               -- 'email' | 'sms' | 'whatsapp' | 'push'
  provider_message_id text,
  status text not null default 'queued', -- queued | sending | sent | delivered | read | undelivered | failed | suppressed
  error_code text,                     -- from the provider's status webhook
  attempts int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (message_type, entity_id, channel)
);
```

- **Claim the row before sending**, so retries still work:
  ```sql
  insert into messages_sent (message_type, entity_id, channel, status) values ($1, $2, $3, 'sending')
  on conflict (message_type, entity_id, channel) do update
    set status = 'sending', attempts = messages_sent.attempts + 1, updated_at = now()
    where messages_sent.status = 'failed'
       or (messages_sent.status in ('queued', 'sending') and messages_sent.updated_at < now() - interval '10 minutes')
  returning id;
  ```
  No row returned → already sent or another worker is on it: stop. After the provider call set `status = 'sent'` (with `provider_message_id`), or `'failed'` on error so the queue's retry can claim it again.
- Also pass an idempotency key to the provider where supported (Resend accepts one per send; others differ: check current docs), e.g. `order-confirmation/<orderId>`.
- Webhooks from payment providers and queues are delivered more than once by design; the unique row is what saves you.
- **Delivery status after the send** (WhatsApp, SMS and email providers report it by signed webhook; WhatsApp in [otp-sms-whatsapp.md](otp-sms-whatsapp.md) §4). Map the provider's "failed" to `undelivered`, not `failed`: `failed` means "our send call errored" and the claim above would resend on the same channel, while `undelivered` means "accepted, then not delivered". Statuses can arrive out of order, so only move forward:
  ```sql
  create index on messages_sent (provider_message_id);
  update messages_sent set status = $2, error_code = $3, updated_at = now()
  where provider_message_id = $1
    and array_position(array['sending','sent','delivered','read','undelivered'], status)
      < array_position(array['sending','sent','delivered','read','undelivered'], $2)
  returning message_type, entity_id, channel;
  ```
  **0 rows and no row has this id yet** means the status arrived before the sender stored `provider_message_id` (the send call returned, the row update hadn't run). Dropping it loses a `failed`, and with it the fallback. Keep it (or answer 500 so the provider retries), and apply it right after the send stores the id:
  ```sql
  create table message_status_inbox (
    provider_message_id text not null,
    status text not null,
    error_code text,
    received_at timestamptz not null default now()
  );
  alter table message_status_inbox enable row level security;  -- server-only: no policies
  create index on message_status_inbox (provider_message_id);
  -- webhook, after 0 rows:
  insert into message_status_inbox (provider_message_id, status, error_code)
  select $1, $2, $3 where not exists (select 1 from messages_sent where provider_message_id = $1);
  -- sender, right after storing the id: apply what came early, furthest status wins
  with ev as (
    delete from message_status_inbox where provider_message_id = $1 returning status, error_code
  ), best as (
    select status, error_code from ev
    order by array_position(array['sending','sent','delivered','read','undelivered'], status) desc limit 1
  )
  update messages_sent m set status = best.status, error_code = best.error_code, updated_at = now()
  from best
  where m.provider_message_id = $1
    and array_position(array['sending','sent','delivered','read','undelivered'], m.status)
      < array_position(array['sending','sent','delivered','read','undelivered'], best.status)
  returning m.message_type, m.entity_id, m.channel, m.status;
  ```
  A webhook can land between the sender's two statements, so a periodic job runs the same apply step for inbox rows whose id now exists. Tested on Postgres 16: a `sending` row with its id moves to `delivered`; an `undelivered` that arrived before the id is kept, applied when the id is stored (the inbox empties); a late event for a known id doesn't go to the inbox.
  When a transactional message becomes `undelivered`, enqueue the same message on the next channel (e.g. WhatsApp → SMS or email): it is a new row, because the unique key includes `channel`. Tested on Postgres 16: a late `delivered` after `read` changes nothing, an `undelivered` row is not re-claimed on the same channel, and the fallback row on `sms` is claimed.

## 4. Providers (pick for the job, check current pricing and coverage)

| Need | Common choices | Notes |
|---|---|---|
| Transactional email, simple DX | Resend, Postmark | React Email works natively with Resend; Postmark separates transactional and broadcast "message streams" |
| Cheapest at volume, AWS already | Amazon SES | Starts in a sandbox (verified recipients only) until you request production access; more setup |
| Email + marketing in one | SendGrid, Brevo, Mailgun | Keep transactional and marketing on separate subdomains/streams |
| Supabase Auth emails | Supabase custom SMTP pointing at one of the above | The built-in sender is for development only, with low limits: check current Supabase docs |
| SMS globally | Twilio, Vonage, Infobip, Sinch | Check Egypt coverage, sender ID rules and fraud controls |
| SMS in Egypt via a local aggregator | e.g. Cequens, others | Ask about NTRA sender ID registration, operator coverage and pricing |
| WhatsApp | WhatsApp Business Platform (Cloud API) directly or through a BSP (Twilio, Infobip, 360dialog…) | Templates, opt-in and per-message pricing: see `otp-sms-whatsapp.md` |
| Web push | `web-push` with VAPID keys | Native app push is `mobile-engineer`'s |

Never claim a provider's free tier, price or regional availability as fact without checking its current page.

## 5. Environments: never email real users by accident

| Environment | Email | SMS / WhatsApp |
|---|---|---|
| Local dev | Mailpit (Docker, catches all SMTP mail with a web UI) or provider test mode | Log a masked "would send" line, or provider test credentials / magic numbers |
| Preview / staging | Provider sandbox or a separate test domain + **allow-list of team addresses** enforced in `sendMessage` | Test numbers only, allow-list enforced |
| Production | Live keys, real domain | Live keys, fraud protection on |

```ts
// decide "live" from the platform's production flag; elsewhere require APP_ENV, because staging builds also run with NODE_ENV=production
const live = process.env.VERCEL_ENV
  ? process.env.VERCEL_ENV === 'production'
  : (process.env.APP_ENV ?? (() => { throw new Error('APP_ENV is required (production | staging | development)'); })()) === 'production';
if (!live && !ALLOWED_TEST_RECIPIENTS.includes(to)) {
  console.info('message_blocked_non_live', { type }); return { skipped: true };
}
```

Never gate live sending on a hand-set flag that defaults to "off" in production: a missed env var means receipts and codes quietly stop. Tie it to the platform's production signal, or fail loudly at startup in production if the flag is missing.

Production data copied to staging must have emails/phones scrubbed or the allow-list must be on.

## 6. Cost estimate (formula, not prices)

```
monthly cost per channel ≈ messages per day × 30 × price per message (for that country and category)
email: messages/month vs the provider plan's included volume, then the overage price
SMS: per segment; Arabic text uses UCS-2, so one segment holds fewer characters (about 70 vs 160 for plain GSM text): long Arabic SMS = several segments
WhatsApp: per delivered template message, by category (marketing / utility / authentication) and recipient country
```

Fill in the user's numbers, then: **"check current pricing on the provider's page"**. Example sentence: "1,000 OTPs a day by SMS to Egypt = 30,000 SMS a month × the per-SMS price for Egypt on your provider's pricing page; by email the same codes are usually inside a basic plan."

Suggest a spend/usage alert in every provider dashboard (user's step).

## 7. Observability

- Log per message: type, channel, entity id, provider message id, status, latency. Never the body, the code or the full address (mask it).
- A small "failed messages" admin view (or a query over `failed` and `undelivered`) and a resend button for Lifecycle level and up.
- Alert when `undelivered` jumps for one message type or template (a paused WhatsApp template fails every send while the API still returns 200).
- Delivery, open and click stats stay in the provider dashboard; don't copy addresses into product analytics.
