# Flows: data model, checkout, webhooks, refunds, test cases

Read this before writing payment code in Build or Fix mode. Examples use Next.js App Router + Prisma (the user's usual stack); the same shape works with Supabase/Postgres or Express. Names like `getPaymob()` or `createProviderPayment()` are placeholders: adapt to the project and **check the provider's current docs** for request fields. Provider-specific facts are in providers.md.

---

## 1. Data model

**If the project has `store-engineer`'s tables, use them:** its `orders` (`id uuid`, `total_piasters bigint`, `status`, `paid_at`, `expires_at`) and `order_lines`, and its one transitions map (`lib/store/order-states.ts`). This skill then adds only the payment tables below (`Payment`, `Refund`, `Dispute`, `PaymentEvent`, with `orderId` pointing at the store's uuid) and owns only the moves into `paid`, `failed`, `expired` and the refunds; never a second `transition()` on the same column. The `Order`/`OrderItem` models below are the shape for an app without a store (digital goods, services), with the same names.

```prisma
enum OrderStatus {        // the store's names (store-engineer pricing-stock-orders.md §5), the subset a payments-only app needs
  awaiting_payment     // created, waiting for the online payment
  pending              // cash on delivery chosen, waiting for confirmation / collection
  awaiting_transfer_review // manual InstaPay/wallet transfer, admin must confirm
  paid
  fulfilled            // payments-only apps (digital goods, services); a store uses its own shipping states instead
  failed
  expired
  cancelled
  refunded             // everything refunded; partial refunds live on Payment (status + refundedPiasters)
}

model Order {
  id            String      @id @default(uuid()) @db.Uuid   // uuid like store-engineer's orders.id
  userId        String
  status        OrderStatus @default(awaiting_payment)
  totalPiasters BigInt      // integer minor units of `currency`, computed on the server; the provider's `amount_cents` at the API edge
  currency      String      @default("EGP") // the currency CHARGED; totalPiasters is in it (minor units)
  // Only when charging in a currency other than the price list (FX snapshot, §3a); null otherwise
  listTotalMinor BigInt?    // the total in the price-list currency
  listCurrency   String?    // e.g. "EGP"
  fxRate         Decimal?   @db.Decimal(18, 8) // 1 listCurrency = fxRate currency, fixed at order creation
  fxRateSource   String?    // where the rate came from (provider quote, bank, your daily table)
  fxRateAt       DateTime?
  method        String      // card | wallet | cod | transfer | none (a 0 total, §3) (a Fawry reference: `awaiting_payment` until its expiry, providers.md)
  expiresAt     DateTime?   // stock reservation / payment deadline (store-engineer: expires_at)
  paidAt        DateTime?   // set once when the money came in: revenue and analytics read it (COD: when the cash is collected)
  items         OrderItem[]
  payments      Payment[]
  createdAt     DateTime    @default(now())
  updatedAt     DateTime    @updatedAt
  @@index([status, createdAt])
}

model OrderItem {          // store-engineer's order_lines when it exists
  id                String @id @default(cuid())
  orderId           String @db.Uuid
  productId         String
  quantity          Int
  unitPricePiasters Int    // price at time of purchase (one unit: Int is enough; totals are BigInt)
  order             Order  @relation(fields: [orderId], references: [id])
}

model Payment {
  id                String   @id @default(cuid())
  orderId           String   @db.Uuid
  provider          String   // paymob | kashier | fawry | stripe | manual | none (a 0 total, §3)
  providerTxId      String?  @unique // the provider's transaction id: idempotency for webhooks
  idempotencyKey    String   @unique // one payment attempt per key (e.g. orderId + attempt)
  amountPiasters    BigInt
  currency          String
  status            String   // initiated | authorized (held, not captured) | voided (the hold released, nothing taken) | succeeded | failed | refunded | partially_refunded
  refundedPiasters  BigInt   @default(0)
  method            String?  // card | wallet | cod | transfer (required for cod/transfer: the unique key below needs it)
  transferReference String?  // manual transfer: bank/InstaPay reference typed by the admin (normalized)
  receivedPiasters  BigInt?  // manual transfer: amount the admin saw arrive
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
  amountPiasters    BigInt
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
  amountPiasters   BigInt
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
  @@index([receivedAt])                  // devops-engineer's retention job prunes old rows by it
}
```

Use `Decimal` instead of integers if the project already does; never `Float`. `Int` holds up to 21,474,836.47 EGP per row, so totals, payments, refunds and sums are `BigInt` (column names `*_piasters`, like `store-engineer` and `erp-engineer`; `amount_cents` only where it is the provider's own field). Prisma `BigInt` is a JavaScript `bigint`: compare with `BigInt(x)` (`0n`, never `=== 0`), never mix it with a `number` in `+`/`-`, and convert with `Number()` at the API boundary (provider calls, JSON, analytics; `erp-engineer` documents-and-balances.md §9). Supabase/Postgres: `bigint` or `numeric(12,2)`, never `real`/`double precision`.

**If the project uses Prisma `Decimal`** (a decimal.js object; prefer integer piasters, and integer basis points for rates such as 2.75% = 275): plain JS operators are wrong on it. `a + b` joins strings (`10.5` + `2` → `"10.52"`), `a > b` compares strings (`Decimal('10') > Decimal('9')` is `false`), `===` compares object references, `JSON.stringify` sends a string so the browser's `sum += row.amount` concatenates, and `Number(d)` loses precision on large values. Do math only with its methods (`.plus`, `.minus`, `.times`, `.cmp`, `.equals`, `.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)`), and convert once at the API boundary to integer piasters or a string:

```ts
import { Prisma } from '@prisma/client';                 // Prisma.Decimal is decimal.js
export function decimalToPiasters(d: Prisma.Decimal | string): bigint {   // not erp's toPiasters (already piasters → bigint)
  const p = new Prisma.Decimal(d).times(100);
  if (!p.isInteger()) throw new Error('NOT_WHOLE_PIASTERS');  // 1.005 means a rounding step was skipped
  return BigInt(p.toFixed(0));
}
```

Review: grep for `+`, `-`, `>`, `<`, `===`, `Number(`, `parseFloat(` on Decimal fields. Tested with node and decimal.js (2026-12): `"10.52"`, the `false` comparison, `'1234.50'` serialized as `"1234.5"`, `toDecimalPlaces` 2.345 → 2.35, `decimalToPiasters('199.99')` → `19999n`, `'1.005'` → error.

## 2. Allowed transitions (one place)

With `store-engineer`, **don't write this file**: import its `TRANSITIONS` and `transition()`; the moves this skill makes (`awaiting_payment → paid | failed | expired`, `awaiting_transfer_review → paid`, `expired → paid` for a late verified payment) are already in that map, and `paid_at` is set by it. Without a store, the same names:

```ts
// lib/payments/state.ts (payments-only app; a store uses store-engineer's lib/store/order-states.ts)
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  awaiting_payment: ['paid', 'failed', 'expired', 'cancelled'],
  pending: ['paid', 'cancelled'],                    // COD: paid when the cash is collected (admin/courier confirms, logged)
  awaiting_transfer_review: ['paid', 'expired', 'cancelled'],
  paid: ['fulfilled', 'refunded'],                   // partial refunds stay on Payment; `refunded` = all of it
  fulfilled: ['refunded'],
  expired: ['paid'],  // only for a late verified payment, after stock is re-reserved (section 4); else refund
  failed: [], cancelled: [], refunded: [],           // money arriving on failed/cancelled → refund, never revive
};

// Conditional update: only one worker can move the order out of `from`. paidAt is set once, here.
export async function transition(tx: Prisma.TransactionClient, orderId: string, from: OrderStatus, to: OrderStatus) {
  if (!NEXT[from].includes(to)) throw new Error(`illegal transition ${from} -> ${to}`);
  const { count } = await tx.order.updateMany({
    where: { id: orderId, status: from },
    data: { status: to, ...(to === 'paid' ? { paidAt: new Date() } : {}) },
  });
  return count === 1; // false = someone else already moved it (duplicate/out-of-order): do nothing
}
```

Tested with node (2026-12): every move this skill makes (`awaiting_payment → paid | failed | expired`, `awaiting_transfer_review → paid`, `expired → paid`) exists in this map and in store-engineer's `TRANSITIONS`, and neither `expired` nor `failed` can go to `cancelled`; the webhook's old `obj.amount_cents !== order.totalPiasters` is always true against a bigint (every payment would be `amount_mismatch`), the `BigInt(...)` comparison in §4 matches; the refund's remaining amount computes in bigint.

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
    return { productId: p.id, quantity: i.quantity, unitPricePiasters: p.pricePiasters };
  });
  const totalPiasters = BigInt(computeTotal(lines)); // one function: subtotal, discount, shipping, VAT, rounding (store-engineer's computeTotals)

  const order = await db.$transaction(async (tx) => {
    // reserve stock (conditional decrement), create order + payment attempt
    for (const l of lines) {
      const r = await tx.product.updateMany({ where: { id: l.productId, stock: { gte: l.quantity } }, data: { stock: { decrement: l.quantity } } });
      if (r.count !== 1) throw new Error('OUT_OF_STOCK');
    }
    const free = totalPiasters === 0n;                // SERVER total is 0: 100% coupon, store credit covers all, free sample
    const o = await tx.order.create({
      data: {
        userId: user.id, totalPiasters, currency: 'EGP', method: free ? 'none' : method,
        status: free ? 'awaiting_payment' : method === 'cod' ? 'pending' : method === 'transfer' ? 'awaiting_transfer_review' : 'awaiting_payment',
        // per method: card/wallet at least the provider's payment-session lifetime (Paymob: about an hour, check docs);
        // transfer: the N hours the owner chose to wait for the money; COD and a 0 total: none (the COD confirmation step decides)
        expiresAt: free || method === 'cod' ? null
          : method === 'transfer' ? new Date(Date.now() + config.transferReviewHours * 3_600_000)
          : new Date(Date.now() + 60 * 60_000),
        items: { create: lines },
        // 0: no gateway call (gateways refuse a 0 amount); a 'none' row of 0 keeps the idempotency key, so a double click
        // can't create a second free order. Coupon / credit spends happen in this same transaction.
        payments: { create: free
          ? { provider: 'none', idempotencyKey, amountPiasters: 0n, currency: 'EGP', status: 'succeeded' }
          : { provider: method === 'cod' || method === 'transfer' ? 'manual' : 'paymob', idempotencyKey, amountPiasters: totalPiasters, currency: 'EGP', status: 'initiated' } },
      },
    });
    if (free) await transition(tx, o.id, 'awaiting_payment', 'paid');   // the same transition (and paid side effects) as the webhook path
    return o;
  });

  if (order.totalPiasters === 0n || method === 'cod' || method === 'transfer') return { redirect: `/orders/${order.id}` };

  // Provider call with the amount FROM THE ORDER (bigint → number at the edge). Field names: check current provider docs.
  const { checkoutUrl } = await createProviderPayment({
    amountCents: Number(order.totalPiasters), currency: order.currency, reference: order.id,
    notificationUrl: `${process.env.APP_URL}/api/payments/paymob/webhook`,
    redirectionUrl: `${process.env.APP_URL}/orders/${order.id}`,
  });
  return { redirect: checkoutUrl };
}
```

- **Zero total:** only the server-computed total decides it; the daily reconciliation skips `provider = 'none'` rows (nothing to match at the provider); a body field like `isFree: true` is never read (the zod schema above drops it). If a gift card or store credit leaves a remainder below the provider's minimum charge (check its docs), refuse that split and ask the customer to change it instead of charging it.
- **Passing the gateway fee to the customer** (a business decision; check the provider's merchant terms first, some don't allow surcharges on cards): adding the fee to the net isn't enough, because the fee is then taken on the bigger amount. Gross up in integers and show it as its own line before payment. VAT on the provider's fee, and whether the shop may show it, come from the merchant terms and the accountant.

```ts
// pctBp: percentage fee in basis points (2.75% = 275); fixedMinor: fixed fee per transaction, in minor units
export function grossUp(netMinor: number, pctBp: number, fixedMinor: number) {
  if (![netMinor, pctBp, fixedMinor].every(Number.isSafeInteger) || netMinor < 0 || pctBp < 0 || pctBp >= 10000 || fixedMinor < 0) throw new Error('BAD_INPUT');
  const num = (BigInt(netMinor) + BigInt(fixedMinor)) * 10000n, den = BigInt(10000 - pctBp);
  return Number((num + den - 1n) / den);           // ceil: the shop never gets less than net
}
// grossUp(100000, 275, 300) → 103137: the fee on 1,031.37 leaves 1,000.01. Adding the fee naively (1,030.50) leaves 999.16.
```

Tested with node (2026-12): the example above.

### 3a. Charging in another currency (Gulf or abroad)

Only when the price list is in one currency (say EGP) and the customer is charged in another (USD, SAR). A customer paying in EGP with a foreign card needs none of this: their bank converts. The rate moves daily, so an order that doesn't keep the rate it used gives wrong refunds and reports later.

- **At order creation, store the charged currency and amount and the rate** (fields in §1): `totalPiasters`/`currency` hold what is charged (minor units of that currency), `listTotalMinor`/`listCurrency` the price-list total, `fxRate` (`Decimal`/`numeric`, never `Float`), its source and time. The webhook and reconciliation keep comparing with `totalPiasters`/`currency`, so they check the charged amount.
- **Where the rate comes from:** if the provider converts and quotes a rate, store the rate and amount it reports; otherwise your own daily rate table set by the owner (with a margin the owner chooses). Don't call a rates API you haven't checked in its current docs.
- **Refunds are in the charged currency and amount:** refund up to `payment.amountPiasters` in `payment.currency` (already the cap in §7), never recomputed from today's rate. A partial refund in the price-list currency for reports = `round(refund × listTotalMinor / totalPiasters)`.
- **Reports in one base currency** (usually EGP) using the stored rate (or `listTotalMinor`), never today's rate. Show the customer the charged currency on the checkout page, the receipt and the refund message.
- **Minor units differ by currency:** most have 2 digits; KWD, BHD and OMR have 3 (ISO 4217). Check what the provider expects for each currency before sending an amount.

```ts
// lib/money/fx.ts
// Digits after the decimal point per currency (ISO 4217). Check what the provider expects.
const MINOR_DIGITS = { EGP: 2, USD: 2, EUR: 2, SAR: 2, AED: 2, KWD: 3, BHD: 3, OMR: 3 } as const;
type Currency = keyof typeof MINOR_DIGITS;

// amountMinor in `from` → minor units of `to`. rate = how many `to` for 1 `from`, as a decimal STRING
// (stored as numeric/Decimal on the order, never a float). Integer math, rounded half up.
export function convertMinor(amountMinor: number, from: Currency, to: Currency, rate: string): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new Error('BAD_AMOUNT');
  if (typeof rate !== 'string' || !/^\d+(\.\d+)?$/.test(rate)) throw new Error('BAD_RATE');
  if (!(from in MINOR_DIGITS) || !(to in MINOR_DIGITS)) throw new Error('UNKNOWN_CURRENCY');
  const [int, frac = ''] = rate.split('.');
  let num = BigInt(amountMinor) * BigInt(int + frac);
  let den = 10n ** BigInt(frac.length);
  const shift = MINOR_DIGITS[to] - MINOR_DIGITS[from];
  if (shift > 0) num *= 10n ** BigInt(shift); else den *= 10n ** BigInt(-shift);
  return Number((num * 2n + den) / (2n * den));
}

// listTotal 100000 (1,000 EGP) at '0.0203' → 2030 (20.30 USD); at '0.00625' to KWD → 6250 (6.250 KWD); at '0.0077' to BHD → 7700 (7.700 BHD)
// Tested with node (2026-12): these three and OMR at '0.0079' → 7900. Analytics and ad `value` use the same table (major = minor / 10 ** digits).
// const totalPiasters = BigInt(convertMinor(Number(listTotalMinor), 'EGP', 'USD', rate.toString())); // rate: Decimal from your rate table, stored on the order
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
    // Refund/void callbacks first: the dedupe below would drop one that reuses the charge's id,
    // and the amount check would alert on one with a new id and a smaller amount.
    if (obj.is_refunded === true || obj.is_voided === true) return applyReversal(tx, obj, txId);
    const dup = await tx.payment.findUnique({ where: { providerTxId: txId } });
    if (dup && !(dup.status === 'authorized' && obj.is_capture === true && obj.success === true)) return 'duplicate'; // repeat delivery: no-op
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) return 'unknown_order';
    // amount_cents is a JSON number, totalPiasters a bigint: compare as bigint (a plain !== is always true)
    if (!Number.isSafeInteger(obj.amount_cents) || BigInt(obj.amount_cents) !== order.totalPiasters || obj.currency !== order.currency) return 'amount_mismatch';
    const payment = await tx.payment.findFirst({ where: { orderId, status: { in: ['initiated', 'authorized'] } } });
    if (!payment) return 'no_open_payment';
    if (obj.success === true && obj.pending === false && obj.is_auth === true && obj.is_capture !== true) {
      // Authorize-only integration: the money is held, not taken. Never `paid` (nothing to ship yet): the admin
      // captures (or voids) before the hold lapses, and the capture's callback marks paid; the expiry job (§8) skips
      // orders with an `authorized` payment. Most accounts capture at once (a sale): then this branch never runs. Flags: check docs.
      await tx.payment.update({ where: { id: payment.id }, data: { providerTxId: txId, status: 'authorized' } });
    } else if (obj.success === true && obj.pending === false) {
      await tx.payment.update({ where: { id: payment.id }, data: { providerTxId: txId, status: 'succeeded' } });
      // false = the order already left `awaiting_payment` (expired/failed/cancelled while the customer was still paying):
      // money was taken, so never swallow it. Alert; then, for `expired`, re-take the stock and move expired → paid
      // (store-engineer's map); for failed/cancelled, or when the stock is gone, refund through the provider with the admin's yes.
      if (!(await transition(tx, orderId, 'awaiting_payment', 'paid'))) return 'paid_after_close';
    } else if (obj.success === false && obj.pending === false) {
      // A declined attempt: record it as its own Payment row and leave the order `awaiting_payment` with its open
      // payment, so a retry on the hosted page can still succeed. The expiry job (section 8) decides.
      await tx.payment.create({ data: { orderId, provider: 'paymob', providerTxId: txId, idempotencyKey: `paymob:${txId}`,
        amountPiasters: BigInt(obj.amount_cents), currency: obj.currency, status: 'failed' } });
    }
    return 'processed';
  });
  await db.paymentEvent.update({ where: { id: ev.id }, data: { result: outcome === 'processed' || outcome === 'duplicate' ? outcome : 'error' } });
  if (outcome !== 'processed' && outcome !== 'duplicate') await alertOps('paymob callback', { txId, orderId, outcome }); // devops-engineer wires alerts
  return new Response('ok');                                         // 2xx fast; emails/fulfilment run after, from a job
}
```

**Refund and void callbacks** come to the same URL. They are matched to the admin's `Refund` row (§7), which is marked `succeeded` once; the payment's refunded amount is raised atomically. Which fields mark a refund or void, carry its amount and point at the original charge is not settled here (assumed below: `is_refunded`/`is_voided`, `refunded_amount_cents`, `parent_transaction`): **check Paymob's current callback docs** and log one real sandbox refund callback before relying on it. In particular, check whether `refunded_amount_cents` is this refund or the running total in the current Paymob docs; the code below accepts either reading and alerts (`ambiguous_refund_amount`) when both would match a waiting refund. A void of an `authorized` payment (never captured) isn't a refund: it marks the payment `voided`, with no `Refund` row.

```ts
// same file: called inside the callback's transaction, before the dedupe and amount checks
async function applyReversal(tx: Prisma.TransactionClient, obj: any, txId: string) {
  const parentTxId = String(obj.parent_transaction ?? txId);        // the original charge (field name: check docs)
  const payment = await tx.payment.findUnique({ where: { providerTxId: parentTxId } });
  if (!payment) return 'unknown_payment';
  if (obj.success !== true) return 'refund_failed';                  // the Refund stays `requested`: alert, the admin retries
  if (obj.is_voided === true && (payment.status === 'authorized' || payment.status === 'voided')) {
    // a void of a hold that was never captured: no money was taken, so no Refund row and nothing refunded.
    // The order stays `awaiting_payment` with no open payment; the expiry job (§8) then expires it and releases the stock.
    const { count } = await tx.payment.updateMany({ where: { id: payment.id, status: 'authorized' }, data: { status: 'voided' } });
    return count === 1 ? 'processed' : 'duplicate';
  }
  if (txId !== parentTxId && await tx.refund.findFirst({ where: { providerRefundId: txId } })) return 'duplicate'; // keyed on the refund's own id
  // Check whether refunded_amount_cents is this refund or the running total in the current Paymob docs (and in a
  // logged sandbox callback of a SECOND partial refund). Until then this is safe for either: the field itself, or the
  // field minus what is already recorded on the payment; only a `requested` refund of one of those amounts matches.
  const raw = obj.is_voided === true ? Number(payment.amountPiasters) : obj.refunded_amount_cents ?? obj.amount_cents;
  if (!Number.isSafeInteger(raw) || raw <= 0) return 'bad_refund_amount';
  const reported = BigInt(raw);
  const sinceLast = reported - payment.refundedPiasters;            // this refund, if the field is the running total
  const amounts = obj.is_voided !== true && sinceLast > 0n && sinceLast !== reported ? [reported, sinceLast] : [reported];
  // the oldest `requested` refund of that amount (the admin's click); conditional, so a repeat delivery changes nothing
  const rs = await tx.refund.findMany({ where: { paymentId: payment.id, status: 'requested', amountPiasters: { in: amounts } }, orderBy: { createdAt: 'asc' } });
  if (new Set(rs.map((x) => x.amountPiasters)).size > 1) return 'ambiguous_refund_amount'; // both readings match: settle the field first
  const r = rs[0];
  const seen = await tx.refund.findFirst({ where: { paymentId: payment.id, status: 'succeeded', amountPiasters: { in: amounts } } });
  if (!r) return seen ? 'duplicate' : 'no_matching_refund';          // none: a refund made in the dashboard, record it by hand
  // the callback reuses the charge's id (no refund id to key on) and the same amount already succeeded: a repeat of
  // that one or a new refund can't be told apart, so never guess
  if (seen && txId === parentTxId) return 'ambiguous_refund_amount';
  const { count } = await tx.refund.updateMany({ where: { id: r.id, status: 'requested' }, data: { status: 'succeeded', providerRefundId: txId === parentTxId ? null : txId } });
  if (count !== 1) return 'duplicate';
  const p = await tx.payment.update({ where: { id: payment.id }, data: { refundedPiasters: { increment: r.amountPiasters } } }); // row lock: parallel refunds add up
  await tx.payment.update({ where: { id: p.id }, data: { status: p.refundedPiasters >= p.amountPiasters ? 'refunded' : 'partially_refunded' } });
  // the order moves only per the order map (all refunded, or the store's returned → refunded)
  return 'processed';
}
```

If the refund API's own response already confirms the refund (§7), mark it there the same way (the same conditional update), and the later callback becomes a `duplicate`.

Tested with node (2026-12) against an in-memory stand-in for the Prisma calls, running the handler's transaction body and `applyReversal` as written here: a charge → `paid`, repeated → `duplicate`; a 200.00 refund callback on the charge's id → Refund `succeeded`, payment `partially_refunded` 200.00, repeated → `duplicate` with no second increment; a 300.00 refund with a new id and `parent_transaction` → `refunded` 500.00; an unmatched refund → `no_matching_refund` (alert); an authorize-only callback → payment `authorized`, order still `awaiting_payment`, repeated → `duplicate`; its capture on the same id → `paid`. `applyReversal` again (2026-12), with `refunded_amount_cents` sent both ways (this refund, and the running total): 200.00 then 300.00 → `refunded` 500.00 either way, each repeat → `duplicate`; waiting refunds that match both readings → `ambiguous_refund_amount`; a repeat of a 200.00 refund on the charge's own id while a second 200.00 refund waits → `ambiguous_refund_amount`, the waiting one untouched; a void of an `authorized` payment → `voided`, nothing refunded, no Refund row, repeated → `duplicate`.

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

## 5a. The callback URL must reach the handler (no redirects)

Providers send the callback as a POST. Don't rely on a provider following a 3xx on a POST (Stripe doesn't; most fail the delivery), so treat a 3xx as a failed delivery: every paid order stays `awaiting_payment` and the event is lost after the provider's retries. The usual causes:

- **Locale middleware** (next-intl) rewrites `/api/webhooks/paymob` to `/ar/api/...`.
- **Auth middleware** sends the unauthenticated request to `/login` (307).
- **Host redirects:** apex → `www` (or the reverse), `http` → `https`, and `trailingSlash: true` in `next.config` (308 to the `/` version).
- **Preview protection:** Vercel Deployment Protection answers 401 on preview URLs; test payments against a URL the provider can reach.

Fix:

```ts
// middleware.ts (proxy.ts in Next.js 16): the matcher skips api routes, so webhooks never pass through it
export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
// If the middleware must run on /api (e.g. auth for other API routes), return early for webhooks instead:
// if (req.nextUrl.pathname.startsWith('/api/webhooks/')) return NextResponse.next();
```

- Register the **exact final URL** in the provider dashboard: the host the site really answers on (`https://www.myshop.example.com` or the apex, whichever doesn't redirect), the path with or without the trailing slash the way the app serves it. Changing the domain later means updating it there too (the user's step).
- Check it from outside:

```bash
curl -i -X POST https://www.myshop.example.com/api/webhooks/paymob -H 'content-type: application/json' -d '{}'
```

The first line must be your handler's own answer: 401/400 for this unsigned test (it reached the handler and rejected the signature), 2xx for a real test event sent from the provider dashboard. `301`, `302`, `307`, `308`, a `location:` header or an HTML login page means it is being redirected. Repeat after every domain, middleware or i18n change.

## 6. The status page (success/return URL)

```tsx
// app/orders/[id]/page.tsx: shows status, never sets it
export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await getOwnOrder(id);               // ownership check (security-engineer)
  if (order.status === 'awaiting_payment') {
    // optional: ask the provider server-side and apply the same verified update path as the webhook
    return <PendingNotice />;                        // "Payment being confirmed…", auto-refresh
  }
  return <OrderStatus order={order} />;
}
```

Never: `if (searchParams.success === 'true') await db.order.update({ status: 'paid' })`. Even a valid HMAC on the redirect only proves what to *show*; the processed callback or a status query decides.

## 7. Refund (admin)

```ts
export async function refundOrder(input: { orderId: string; amountPiasters: number; reason: string; requestId: string }) {
  if (!Number.isSafeInteger(input.amountPiasters)) throw new Error('BAD_AMOUNT');
  const amount = BigInt(input.amountPiasters);       // the columns are BigInt: never mix bigint and number
  const admin = await requireRole('admin');          // server-side role check
  const existing = await db.refund.findUnique({ where: { requestId: input.requestId } });
  if (existing) return existing;                     // second click: same refund

  const refund = await db.$transaction(async (tx) => {
    const payment = await tx.payment.findFirstOrThrow({ where: { orderId: input.orderId, status: { in: ['succeeded', 'partially_refunded'] } } });
    // Lock the payment row so two refunds (two admins, or a new requestId) can't both pass the check,
    // and count refunds still waiting for the provider, not only confirmed ones.
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${payment.id} FOR UPDATE`; // table name as mapped
    const { _sum } = await tx.refund.aggregate({ where: { paymentId: payment.id, status: { in: ['requested', 'succeeded'] } }, _sum: { amountPiasters: true } });
    const remaining = payment.amountPiasters - (_sum.amountPiasters ?? 0n);
    if (amount <= 0n || amount > remaining) throw new Error('REFUND_EXCEEDS_PAID');
    return tx.refund.create({ data: { paymentId: payment.id, requestId: input.requestId, amountPiasters: amount, reason: input.reason, createdByUserId: admin.id, status: 'requested' } });
  });

  const res = await providerRefund({ /* provider tx id, amount: check docs */ }); // ask before running on live keys
  // Mark succeeded from the provider's response or refund webhook; update refundedPiasters and the payment's status
  // (partially_refunded / refunded); the order moves only per the order map (all refunded, or store's returned → refunded); restock if items come back.
  return res;
}
```

Releasing an `authorized` payment (held, never captured) is a void, not `refundOrder` (which only takes `succeeded`/`partially_refunded` payments): the admin's "void" calls the provider's void endpoint, and its callback sets the payment `voided` (§4). No `Refund` row, nothing counted as refunded, because no money was taken.

## 8. Expiry job (unpaid orders without a webhook)

Every 5–15 minutes (cron, Vercel Cron, a worker): for orders `awaiting_payment` past their `expiresAt` (`expires_at` in store-engineer's orders) (never shorter than the provider's payment-session lifetime), **query the provider server-side** by your reference; apply `paid`/`failed` via the same code path as the webhook; if the provider has no successful transaction, `expired` + release stock. Orders with an `authorized` payment are left for the admin to capture or void. **Manual transfers** (`awaiting_transfer_review` past their `expiresAt`, the owner's N hours) move to `expired` and release stock with no provider query; a transfer the admin finds later goes `expired → paid` like any late payment, if the stock can be re-taken. Log every change. Details in subscriptions-and-reconciliation.md.

## 9. Money cases `qa-engineer` must test

1. Tampered request: client sends a lower price/total → charged amount is still the DB total.
2. Success URL opened by hand (or with `?success=true`) → order stays `awaiting_payment`.
3. Webhook with a wrong HMAC/signature → 401, no state change, event stored as rejected.
4. Same valid webhook delivered twice → one payment, one state change.
5. Out-of-order: "failed"/"pending" provider events after "paid" → stays paid.
5b. Late verified payment on an `expired` order → `paid` if the stock can be re-taken, else recorded and listed for refund; on `cancelled`/`failed` → refund list, never revived.
6. Amount or currency in the webhook differs from the order → rejected and alerted.
7. Double click on Pay (same idempotency key) → one payment attempt.
8. Last item bought by two users at once → one succeeds, the other gets "out of stock".
9. Unpaid (`awaiting_payment`) order with no webhook → job queries, then marks paid or expired and releases stock.
10. Refund: non-admin → 403; two clicks → one refund; amount > remaining → rejected; partial then full → `refunded`.
11. COD/transfer: only an admin can confirm; confirmation is logged.
12. Another charge currency (if any): the order stores the charged currency, amount and rate; a refund after the rate moved returns the charged amount in the charged currency; reports use the stored rate.
13. Subscriptions (if any): failed renewal → `past_due` → access removed after grace; cancel at period end keeps access until `current_period_end`. Self-run schedule: Jan 31 → Feb 28 → Mar 31; Feb 29 in a leap year; a late payment in grace doesn't move the period; an upgrade on the last day charges one day (subscriptions-and-reconciliation.md §1b).
14. Zero total: a 100% coupon order becomes `paid` with no gateway call (one `provider: 'none'` row of 0); a double click gives one order; `isFree: true` in the body on a non-zero order changes nothing.
15. Fee passed to the customer (if any): the charged amount minus the provider's fee is never below the net.
16. Refund callback: the admin's refund becomes `succeeded` once, the payment `partially_refunded`/`refunded`; the same callback twice adds nothing; no "callback error" alert for a normal refund.
17. Not captured yet: an authorize-only callback (Paymob) or Stripe `checkout.session.completed` with `payment_status: 'unpaid'` leaves the order unpaid until the capture or `async_payment_succeeded`.

Run them in sandbox with the provider's published test cards; never on live keys.
