# Providers: Egypt and abroad

Read this in Plan mode when choosing a provider, and in Build/Fix mode before writing provider-specific code. Facts here were checked in December 2026 against public docs and may change: **check the provider's current docs, fees and your merchant contract before relying on any detail.** Never present a fee, limit or method as certain if you haven't seen it in the provider's current docs or the user's dashboard.

---

## 1. Quick choice

| Situation | Usual choice | Notes |
|---|---|---|
| Egyptian business, Egyptian customers, EGP | A local gateway: **Paymob**, **Kashier**, or **Fawry** (FawryPay) | Cards, mobile wallets, often Fawry reference/kiosk and installments in one integration; methods depend on what the provider enables on your account |
| MVP, no merchant account yet | **Cash on delivery** and/or **manual transfer** (InstaPay, mobile wallet) confirmed by an admin | Zero integration risk; add a gateway when volume justifies it |
| Digital product / SaaS sold abroad in USD | A **merchant of record**: **Paddle** or **Lemon Squeezy** | They are the legal seller and handle sales tax/VAT; digital goods only; check their current seller and payout rules for Egypt |
| Company registered abroad (US/UK/UAE) | **Stripe** on that company | Stripe does not list Egypt as a supported country for accounts. Opening a company abroad is a legal and tax decision for the user and an accountant |
| Money for other sellers (marketplace) | A provider with split payments / payouts | Ask the provider; **check legal requirements** (Central Bank of Egypt regulates payment and e-money services) |

Account opening, KYC, contracts and enabling methods are **the user's steps**. Give a checklist, never ask for passwords.

---

## 2. Paymob (Egypt)

What the public docs describe (verify each against the current Paymob developer docs before coding):

- **Flow (Intention API + Unified Checkout):** your server creates a payment *intention* (amount, currency, allowed payment methods as integration ids, items, billing data, your own reference such as `special_reference`), gets back a client secret, and sends the customer to Paymob's hosted **Unified Checkout** page (a URL on the Egypt host with your public key and the client secret). Third-party sources describe the endpoint as `POST /v1/intention/` on `https://accept.paymob.com` with `Authorization: Token <secret key>` and a client secret that is single-use and expires after about an hour: **check current docs** before relying on those details.
- **Amounts** are in minor units (`amount_cents`): 150.00 EGP = `15000`.
- **Test vs live:** the same base URL; mode is set by the keys and integration ids you use. Test integration ids and test cards come from the dashboard and docs.
- **Two callbacks:**
  - **Transaction processed callback**: server-to-server `POST` with JSON (transaction under `obj`). This is the source of truth. Set it as the notification URL (per intention or in the integration settings).
  - **Transaction response callback**: the customer's browser is redirected (`GET`) with the result in query parameters. Use it only to show a status page.
- **HMAC verification:** HMAC-**SHA512**, keyed with the **HMAC secret** from the dashboard (not the API/secret key), over the values of a documented, fixed, ordered list of fields concatenated with no separator; compare with the `hmac` **query parameter**. The fields (per the current docs page "HMAC Transaction Callback") are `amount_cents, created_at, currency, error_occured, has_parent_transaction, id, integration_id, is_3d_secure, is_auth, is_capture, is_refunded, is_standalone_payment, is_voided, order.id, owner, pending, source_data.pan, source_data.sub_type, source_data.type, success` (for the processed POST, `id` is `obj.id` and `order.id` is `obj.order.id`; the GET redirect uses flat names like `id` and `order_id`). **Copy the list from the current docs, not from here.** Booleans must be stringified the way Paymob sends them (`true`/`false`).
- **Reading the result:** there is no event name per outcome; read `success`, `pending`, `is_refunded`, `is_voided`, `is_capture`, and match `amount_cents` + `currency` + your reference to the order. Duplicate deliveries happen: dedupe on the transaction id. **`success` isn't always captured money:** on an authorize-only integration a successful authorization (`is_auth` true, not captured) is held money, so the payment is `authorized`, not `paid`, until a capture succeeds; ask Paymob which type your integration is and check the flags in current docs (flows.md §4). Refund and void callbacks arrive at the same URL (flows.md §4, `applyReversal`).
- **Methods:** cards (with 3-D Secure), Egyptian mobile wallets, kiosk/reference payments, installments/BNPL partners (e.g. valU), Apple Pay; availability depends on your account. InstaPay merchant acceptance status was unclear at the time of writing: ask Paymob.
- **Refunds/voids:** available through the API and the dashboard; check the current endpoints and whether same-day void vs refund applies to your method.

## 3. Kashier (Egypt)

- Hosted payment page / iframe and APIs; check the current Kashier developer docs for the exact flow.
- **Webhooks** are signed with HMAC-SHA256 using your Payment API key; the signature arrives in the `x-kashier-signature` header. The payload lists the keys used for the signature (`signatureKeys`); you build the signed string from those keys per the docs. Payout (transfer) webhooks use a different key.
- Redirect responses also carry a hash you can verify; still confirm "paid" from the webhook or a server status query.
- Unacknowledged webhooks are retried for a limited time: return 2xx fast.

## 4. Fawry / FawryPay (Egypt)

- Customers can pay with a **reference number** at Fawry outlets, ATMs and apps, or online with cards/wallets depending on the integration.
- Requests and status queries are signed with SHA-256 over concatenated fields plus your secure key; the exact concatenation differs per call (charge, status, refund). **Take the exact strings from Fawry's current developer docs or your integration pack; don't copy them from blog posts.**
- **Reference payments are asynchronous:** the order stays `awaiting_payment` (with `expiresAt` = the reference expiry, which the store's reservation then follows) until Fawry notifies you (server notification) or your server queries the status. Expire the order after the reference expires.

## 5. Abroad

- **Stripe:** Checkout Sessions or Payment Intents; webhooks signed in the `Stripe-Signature` header over the **raw body** (use `stripe.webhooks.constructEvent(rawBody, sig, whsec)`); idempotency keys on create calls. Only for a business entity in a supported country. **`checkout.session.completed` is not always paid:** with delayed methods (bank debits and similar) it arrives with `payment_status: 'unpaid'`; mark paid only when `payment_status === 'paid'`, otherwise wait for `checkout.session.async_payment_succeeded` (paid) or `checkout.session.async_payment_failed` (failed).
- **Paddle / Lemon Squeezy (merchant of record):** they sell to the customer and pay you out; webhooks signed over the raw body with a header signature (Paddle `Paddle-Signature`, which includes a timestamp; Lemon Squeezy `X-Signature`): verify with the provider's SDK or exactly as its current docs describe. Digital products only; payouts to Egypt per their current rules.

## 6. Cash on delivery and manual transfers

- **COD:** order starts as `pending` (store-engineer's name for COD). With a store it follows the store's shipping states and `paid_at` is set when the customer hands over the cash (delivered; store-engineer pricing-stock-orders.md §5); the courier's settlement report is reconciled into erp-engineer's courier clearing account (banks-and-general-ledger.md §3b). Without a store: `pending → paid` when the courier/admin confirms collection (logged with who and when) → `fulfilled`. Track refused deliveries (`cancelled`, restock). Consider a COD limit or a small deposit for high values (a business decision; ask).
- **Manual InstaPay / wallet transfer:** show the account/handle and the exact amount plus the order number as the reference → customer uploads proof (upload safety belongs to `security-engineer`) → `awaiting_transfer_review` → an **admin** confirms after seeing the money in the bank/wallet app (not just the screenshot) → `paid`. Log who confirmed. Expire unconfirmed orders after N hours (the owner picks N; `expiresAt` per method and the expiry job, flows.md §3 and §8) and release stock.
- **One real transfer must not confirm two orders.** The common fraud after fake screenshots is reuse: the same transfer (or a friend's older one, or a smaller one) submitted for two orders, and a busy admin sees "money arrived" twice. So on confirmation the admin **types the transaction reference from the bank/InstaPay/wallet app and the amount actually received**; the screenshot is never the evidence.
  - Store them on the payment row: `transferReference`, `receivedPiasters`, `confirmedBy`, `confirmedAt`, with a **unique constraint on (method, reference)** (Prisma `@@unique([method, transferReference])`; Postgres treats NULLs as distinct, so unconfirmed rows don't clash). Normalize the reference before saving (trim, remove spaces, uppercase) so `ab 123` and `AB123` collide.
  - A duplicate reference → refuse with "this transfer already confirmed order #…", and leave the order in review.
  - `receivedPiasters` must equal the order total in the same currency; less (or more) → the order stays in `awaiting_transfer_review` with a note, and the owner decides (ask for the rest, or refund the difference). Never round "close enough" up to paid.
  - Show the admin the transfer's sender name or number next to the customer's name and phone, so a transfer from a stranger stands out.
  - Do the check and the `paid` transition in one transaction; a unique-constraint error is the "already used" message, not a 500.
- These keep the same state machine and reports as card payments, so switching to a gateway later is a small change.

## 7. Questions to ask the provider (give the user this list)

1. Which methods are enabled on my account (cards, wallets, reference/kiosk, installments, Apple Pay)?
2. Fees per method, settlement time, and who pays refunds' fees?
3. Do you support recurring/subscription charges or saved cards for my account and which methods?
4. Webhook/callback: retries, IP list, how to see delivery logs in the dashboard?
5. Refunds: full/partial, time limits, void vs refund?
6. Split payments / payouts to third parties (only if marketplace) and the legal requirements?
7. Is my integration capture-at-once (sale) or authorize-then-capture, and how long does an authorization hold?
8. Which PCI self-assessment (SAQ) do you or my acquiring bank expect each year for the hosted page or iframe, and which domains must my payment page's Content-Security-Policy allow?
