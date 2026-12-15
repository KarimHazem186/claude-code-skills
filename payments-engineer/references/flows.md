# Flows: data model, checkout, webhooks, refunds, test cases

Read this before writing payment code in Build or Fix mode. Examples use Next.js App Router + Prisma (the user's usual stack); the same shape works with Supabase/Postgres or Express. Names like `getPaymob()` or `createProviderPayment()` are placeholders: adapt to the project and **check the provider's current docs** for request fields. Provider-specific facts are in providers.md.

---

## 1. Data model

```prisma
enum OrderStatus {
  pending              // created, waiting for payment
  awaiting_cod         // cash on delivery chosen
  awaiting_transfer_review // manual InstaPay/wallet transfer, admin must confirm
  paid
  fulfilled
  failed
  expired
  cancelled
  partially_refunded
  refunded
}

model Order {
  id            String      @id @default(cuid())
  userId        String
  status        OrderStatus @default(pending)
  totalCents    Int         // integer piasters/cents, computed on the server
  currency      String      @default("EGP")
  method        String      // card | wallet | cod | transfer (a Fawry reference: `pending` until its expiry, providers.md)
  expiresAt     DateTime?   // stock reservation / payment deadline
  items         OrderItem[]
  payments      Payment[]
  createdAt     DateTime    @default(now())
  updatedAt     DateTime    @updatedAt
  @@index([status, createdAt])
}

model OrderItem {
  id             String @id @default(cuid())
  orderId        String
  productId      String
  quantity       Int
  unitPriceCents Int     // price at time of purchase
  order          Order  @relation(fields: [orderId], references: [id])
}

model Payment {
  id                String   @id @default(cuid())
  orderId           String
  provider          String   // paymob | kashier | fawry | stripe | manual
  providerTxId      String?  @unique // the provider's transaction id: idempotency for webhooks
  idempotencyKey    String   @unique // one payment attempt per key (e.g. orderId + attempt)
  amountCents       Int
  currency          String
  status            String   // initiated | succeeded | failed | refunded | partially_refunded
  refundedCents     Int      @default(0)
  method            String?  // card | wallet | cod | transfer (required for cod/transfer: the unique key below needs it)
  transferReference String?  // manual transfer: bank/InstaPay reference typed by the admin (normalized)
  receivedCents     Int?     // manual transfer: amount the admin saw arrive
  confirmedBy       String?  // staff id for COD/transfer confirmations
  confirmedAt       DateTime? // when staff confirmed COD/transfer
  order             Order    @relation(fields: [orderId], references: [id])
  refunds           Refund[]
  disputes          Dispute[]
  createdAt         DateTime @default(now())
  @@unique([method, transferReference])  // one real transfer can't confirm two orders (providers.md §6)
}

model Dispute {              // chargeback / dispute (subscriptions-and-reconciliation.md §7)
  id                String   @id @default(cuid())
  paymentId         String
  providerDisputeId String?  @unique
  amountCents       Int
  reason            String?
  status            String   // open | won | lost
  evidenceDueAt     DateTime?
  payment           Payment  @relation(fields: [paymentId], references: [id])
  createdAt         DateTime @default(now())
  closedAt          DateTime?
}

model Refund {
  id               String   @id @default(cuid())
  paymentId        String
  requestId        String   @unique // once-only guard for the "Refund" click
  amountCents      Int
  reason           String
  createdByUserId  String
  providerRefundId String?  @unique
  status           String   // requested | succeeded | failed
  payment          Payment  @relation(fields: [paymentId], references: [id])
  createdAt        DateTime @default(now())
}

model PaymentEvent {         // every webhook/callback delivery, raw
  id          String   @id @default(cuid())
  provider    String
  providerEventId String? // tx id or event id
  verified    Boolean
  result      String   // received (until processed) | processed | duplicate | rejected | ignored | error
  payload     Json     // never contains full card numbers (providers send masked PAN)
  receivedAt  DateTime @default(now())
  @@index([provider, providerEventId])   // a log of every delivery; dedupe happens on Payment.providerTxId (unique)
}
```

Use `Decimal` instead of `Int` if the project already does; never `Float`. Supabase/Postgres: `bigint` or `numeric(12,2)`, never `real`/`double precision`.

## 2. Allowed transitions (one place)

```ts
// lib/payments/state.ts
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending: ['paid', 'failed', 'expired', 'cancelled'],
  awaiting_cod: ['paid', 'cancelled'],
  awaiting_transfer_review: ['paid', 'expired', 'cancelled'],
  paid: ['fulfilled', 'partially_refunded', 'refunded'],
  fulfilled: ['partially_refunded', 'refunded'],
  partially_refunded: ['partially_refunded', 'refunded'],
  expired: ['paid'],  // only for a late verified payment, after stock is re-reserved (section 4)
  failed: [], cancelled: [], refunded: [],
};

// Conditional update: only one worker can move the order out of `from`.
export async function transition(tx: Prisma.TransactionClient, orderId: string, from: OrderStatus, to: OrderStatus) {
  if (!NEXT[from].includes(to)) throw new Error(`illegal transition ${from} -> ${to}`);
  const { count } = await tx.order.updateMany({ where: { id: orderId, status: from }, data: { status: to } });
  return count === 1; // false = someone else already moved it (duplicate/out-of-order): do nothing
}
```

## 3. Checkout: the server computes the amount

```ts
// app/checkout/actions.ts
'use server';
import { z } from 'zod';

const Input = z.object({
  items: z.array(z.object({ productId: z.string(), quantity: z.number().int().min(1).max(20) })).min(1),
  method: z.enum(['card', 'wallet', 'cod', 'transfer']),
  idempotencyKey: z.string().uuid(), // generated once in the browser when the checkout page opens
});

export async function startCheckout(raw: unknown) {
  const user = await requireUser();                 // auth: security-engineer's pattern
  const { items, method, idempotencyKey } = Input.parse(raw); // NO price/total accepted from the client

  // Same key again (double click, retry) → return the same payment, don't create a second one.
  const existing = await db.payment.findUnique({ where: { idempotencyKey }, include: { order: true } });
  if (existing) return resume(existing);

  const products = await db.product.findMany({ where: { id: { in: items.map(i => i.productId) } } });
  const lines = items.map(i => {
    const p = products.find(p => p.id === i.productId);
    if (!p || p.stock < i.quantity) throw new Error('OUT_OF_STOCK');
    return { productId: p.id, quantity: i.quantity, unitPriceCents: p.priceCents };
  });
  const totalCents = computeTotal(lines);           // one function: subtotal, discount, shipping, VAT, rounding

  const order = await db.$transaction(async (tx) => {
    // reserve stock (conditional decrement), create order + payment attempt
    for (const l of lines) {
      const r = await tx.product.updateMany({ where: { id: l.productId, stock: { gte: l.quantity } }, data: { stock: { decrement: l.quantity } } });
      if (r.count !== 1) throw new Error('OUT_OF_STOCK');
    }
    return tx.order.create({
      data: {
        userId: user.id, totalCents, currency: 'EGP', method,
        status: method === 'cod' ? 'awaiting_cod' : method === 'transfer' ? 'awaiting_transfer_review' : 'pending',
        expiresAt: new Date(Date.now() + 60 * 60_000), // at least the provider's payment-session lifetime (Paymob: about an hour, check docs)
        items: { create: lines },
        payments: { create: { provider: method === 'cod' || method === 'transfer' ? 'manual' : 'paymob', idempotencyKey, amountCents: totalCents, currency: 'EGP', status: 'initiated' } },
      },
    });
  });

  if (method === 'cod' || method === 'transfer') return { redirect: `/orders/${order.id}` };

  // Provider call with the amount FROM THE ORDER. Field names: check current provider docs.
  const { checkoutUrl } = await createProviderPayment({
    amountCents: order.totalCents, currency: order.currency, reference: order.id,
    notificationUrl: `${process.env.APP_URL}/api/payments/paymob/webhook`,
    redirectionUrl: `${process.env.APP_URL}/orders/${order.id}`,
  });
  return { redirect: checkoutUrl };
}
```

## 4. Webhook, kind A: field-list HMAC (Paymob processed callback)

```ts
// app/api/payments/paymob/webhook/route.ts
import crypto from 'node:crypto';

// Copy the exact field list and order from Paymob's current "HMAC Transaction Callback" docs.
const FIELDS = ['amount_cents','created_at','currency','error_occured','has_parent_transaction','id',
  'integration_id','is_3d_secure','is_auth','is_capture','is_refunded','is_standalone_payment',
  'is_voided','order.id','owner','pending','source_data.pan','source_data.sub_type','source_data.type','success'];

const get = (o: any, path: string) => path.split('.').reduce((v, k) => v?.[k], o);

function safeEqualHex(a: string, b: string) {
  const A = Buffer.from(a, 'hex'), B = Buffer.from(b, 'hex');
  return A.length === B.length && crypto.timingSafeEqual(A, B); // length check first: timingSafeEqual throws otherwise
}

export async function POST(req: Request) {
  const hmac = new URL(req.url).searchParams.get('hmac') ?? '';
  const body = await req.json();                     // fine here: Paymob signs fields, not the raw body
  const obj = body?.obj ?? {};
  const signed = FIELDS.map(f => String(get(obj, f) ?? '')).join('');
  const expected = crypto.createHmac('sha512', process.env.PAYMOB_HMAC_SECRET!).update(signed).digest('hex');
  const verified = !!hmac && safeEqualHex(expected, hmac);

  const txId = String(obj.id ?? '');
  const ev = await db.paymentEvent.create({ data: { provider: 'paymob', providerEventId: txId, verified,
    result: verified ? 'received' : 'rejected',
    payload: verified ? body : { id: txId, reason: 'bad hmac' } } }); // rejected: a few fields only, junk can't fill the DB
  if (!verified) return new Response('bad hmac', { status: 401 });

  const orderId = String(obj.order?.merchant_order_id ?? obj.special_reference ?? ''); // where your reference comes back: check docs
  // Problems with a verified callback are recorded and alerted, but still answered 2xx:
  // a 500 makes Paymob retry the same bad event again and again.
  const outcome = await db.$transaction(async (tx) => {
    const dup = await tx.payment.findUnique({ where: { providerTxId: txId } });
    if (dup) return 'duplicate';                                     // repeat delivery: no-op
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) return 'unknown_order';
    if (obj.amount_cents !== order.totalCents || obj.currency !== order.currency) return 'amount_mismatch';
    const payment = await tx.payment.findFirst({ where: { orderId, status: 'initiated' } });
    if (!payment) return 'no_open_payment';
    if (obj.success === true && obj.pending === false && !obj.is_refunded && !obj.is_voided) {
      await tx.payment.update({ where: { id: payment.id }, data: { providerTxId: txId, status: 'succeeded' } });
      // false = the order already left `pending` (expired/cancelled while the customer was still paying):
      // money was taken, so never swallow it. Alert; then re-reserve stock and move expired → paid,
      // or refund through the provider with the admin's yes.
      if (!(await transition(tx, orderId, 'pending', 'paid'))) return 'paid_after_close';
    } else if (obj.success === false && obj.pending === false) {
      // A declined attempt: record it as its own Payment row and leave the order `pending` with its open
      // payment, so a retry on the hosted page can still succeed. The expiry job (section 8) decides.
      await tx.payment.create({ data: { orderId, provider: 'paymob', providerTxId: txId, idempotencyKey: `paymob:${txId}`,
        amountCents: obj.amount_cents, currency: obj.currency, status: 'failed' } });
    }
    return 'processed';
  });
  await db.paymentEvent.update({ where: { id: ev.id }, data: { result: outcome === 'processed' || outcome === 'duplicate' ? outcome : 'error' } });
  if (outcome !== 'processed' && outcome !== 'duplicate') await alertOps('paymob callback', { txId, orderId, outcome }); // devops-engineer wires alerts
  return new Response('ok');                                         // 2xx fast; emails/fulfilment run after, from a job
}
```

Refund/void callbacks for the same transaction also arrive here (with `is_refunded`/`is_voided`): handle them by updating the Refund row and the order state, keyed by the provider's ids.

## 5. Webhook, kind B: header signature over the raw body (Stripe, Paddle, Lemon Squeezy)

Kashier is not this kind: it signs a string built from the keys listed in the payload's `signatureKeys` (a field-list scheme like Paymob's, section 4), sent in the `x-kashier-signature` header. Take the exact string format from Kashier's current docs.

When the provider has an official SDK verify function (Stripe `constructEvent`, Paddle's SDK, svix-style helpers), use it: some signatures include a timestamp or several parts (Paddle's header carries `ts` and `h1`), so a plain HMAC like the sketch below won't match. Check the provider's current docs for the exact scheme.

```ts
export async function POST(req: Request) {
  const raw = await req.text();                      // RAW body first; JSON.parse only after verifying
  const sig = req.headers.get('x-signature') ?? '';  // header name per provider docs
  const expected = crypto.createHmac('sha256', process.env.LS_WEBHOOK_SECRET!).update(raw).digest('hex');
  if (!sig || !safeEqualHex(expected, sig)) return new Response('bad signature', { status: 401 });
  const event = JSON.parse(raw);
  const txId = String(event.data?.id ?? '');         // the provider's transaction/order id: field name per provider docs
  await db.paymentEvent.create({ data: { provider: 'lemonsqueezy', providerEventId: txId, verified: true, result: 'received', payload: event } });
  // Subscription events: data.id is the SUBSCRIPTION id and repeats across subscription_created,
  // subscription_updated, ... so don't dedupe them on Payment.providerTxId. Dedupe on a provider event id,
  // or on (event name + data.id + updated_at/period), stored with a unique key in its own table
  // (subscriptions-and-reconciliation.md), not in Payment.
  // Order events: dedupe on the order/transaction id.
  const eventName = String(event.meta?.event_name ?? ''); // field name per provider docs
  if (eventName.startsWith('subscription_')) return handleSubscriptionEvent(event); // its own dedupe key + state machine
  const dup = await db.payment.findUnique({ where: { providerTxId: txId } });
  if (dup) return new Response('duplicate');         // repeat delivery: no-op (the unique constraint also guards races)
  // ...then the same steps as above: check amount/currency against the order, transition(), 2xx.
  return new Response('ok');
}
```

Stripe: `stripe.webhooks.constructEvent(raw, req.headers.get('stripe-signature')!, process.env.STRIPE_WEBHOOK_SECRET!)`. Express: mount `express.raw({ type: 'application/json' })` on the webhook route **before** any `express.json()`. Pages Router: `export const config = { api: { bodyParser: false } }` and read the stream.

## 6. The status page (success/return URL)

```tsx
// app/orders/[id]/page.tsx: shows status, never sets it
export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await getOwnOrder(id);               // ownership check (security-engineer)
  if (order.status === 'pending') {
    // optional: ask the provider server-side and apply the same verified update path as the webhook
    return <PendingNotice />;                        // "Payment being confirmed…", auto-refresh
  }
  return <OrderStatus order={order} />;
}
```

Never: `if (searchParams.success === 'true') await db.order.update({ status: 'paid' })`. Even a valid HMAC on the redirect only proves what to *show*; the processed callback or a status query decides.

## 7. Refund (admin)

```ts
export async function refundOrder(input: { orderId: string; amountCents: number; reason: string; requestId: string }) {
  const admin = await requireRole('admin');          // server-side role check
  const existing = await db.refund.findUnique({ where: { requestId: input.requestId } });
  if (existing) return existing;                     // second click: same refund

  const refund = await db.$transaction(async (tx) => {
    const payment = await tx.payment.findFirstOrThrow({ where: { orderId: input.orderId, status: { in: ['succeeded', 'partially_refunded'] } } });
    // Lock the payment row so two refunds (two admins, or a new requestId) can't both pass the check,
    // and count refunds still waiting for the provider, not only confirmed ones.
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${payment.id} FOR UPDATE`; // table name as mapped
    const { _sum } = await tx.refund.aggregate({ where: { paymentId: payment.id, status: { in: ['requested', 'succeeded'] } }, _sum: { amountCents: true } });
    const remaining = payment.amountCents - (_sum.amountCents ?? 0);
    if (input.amountCents <= 0 || input.amountCents > remaining) throw new Error('REFUND_EXCEEDS_PAID');
    return tx.refund.create({ data: { paymentId: payment.id, requestId: input.requestId, amountCents: input.amountCents, reason: input.reason, createdByUserId: admin.id, status: 'requested' } });
  });

  const res = await providerRefund({ /* provider tx id, amount: check docs */ }); // ask before running on live keys
  // Mark succeeded from the provider's response or refund webhook; update refundedCents and order state
  // (partially_refunded / refunded) with transition(); restock if items come back.
  return res;
}
```

## 8. Expiry job (pending orders without a webhook)

Every 5–15 minutes (cron, Vercel Cron, a worker): for orders `pending` past their `expiresAt` (never shorter than the provider's payment-session lifetime), **query the provider server-side** by your reference; apply `paid`/`failed` via the same code path as the webhook; if the provider has no successful transaction, `expired` + release stock. Log every change. Details in subscriptions-and-reconciliation.md.

## 9. Money cases `qa-engineer` must test

1. Tampered request: client sends a lower price/total → charged amount is still the DB total.
2. Success URL opened by hand (or with `?success=true`) → order stays pending.
3. Webhook with a wrong HMAC/signature → 401, no state change, event stored as rejected.
4. Same valid webhook delivered twice → one payment, one state change.
5. Out-of-order: "failed"/"pending" after "paid" → stays paid.
6. Amount or currency in the webhook differs from the order → rejected and alerted.
7. Double click on Pay (same idempotency key) → one payment attempt.
8. Last item bought by two users at once → one succeeds, the other gets "out of stock".
9. Pending order with no webhook → job queries, then marks paid or expired and releases stock.
10. Refund: non-admin → 403; two clicks → one refund; amount > remaining → rejected; partial then full → `refunded`.
11. COD/transfer: only an admin can confirm; confirmation is logged.
12. Subscriptions (if any): failed renewal → `past_due` → access removed after grace; cancel at period end keeps access until `current_period_end`.

Run them in sandbox with the provider's published test cards; never on live keys.
