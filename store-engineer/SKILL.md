---
name: store-engineer
description: Gets the selling logic of an AI-built store right (shop, restaurant, pharmacy), sized to the shop. ALWAYS use it, even for a quick question, when an item sold twice or stock went negative, a coupon was overused, a customer changed the price in the request, a shipping fee is wrong, a cancel didn't return stock, an Excel import duplicated products, or the user wants a cart, coupons, shipping fees, variants, returns or invoices. Covers server-side totals, atomic stock and reservations, coupons, shipping by governorate and couriers (Bosta, Aramex), order states with side effects once, COD, returns, VAT, invoice snapshots, ETA e-receipts and Excel/CSV import. Also use for store reviews. Not needed for payment gateway setup or a charge that didn't arrive (payments-engineer), admin roles and audit logs (admin-dashboard), product search (search-engineer) or the returns policy page (privacy-legal). Triggers include "cart", "stock", "coupon", "المخزون بالسالب", "كوبون خصم", "مصاريف الشحن", "المنتج اتباع مرتين".
---

# Store Engineer: every price from the server, stock that can't go negative, and every order step done exactly once

AI usually builds the shop as a nice product page and a checkout that trusts the browser: the request body carries `price`, `total` and `shippingFee` and the server saves them; stock is read, checked in JavaScript and written back, so two customers buy the last phone at the same second and stock becomes -1; cancelling an order adds the stock back every time the button is pressed; a coupon checks `usedCount < maxUses` and increments it after the order, outside any transaction, so it is used 300 times; the order line doesn't store the price, so last month's invoices change when a price changes; VAT is `total * 0.14` in floats and is off by a piaster; the status endpoint accepts any status from the body, so an order jumps from `pending` to `delivered`; and the Excel import creates every product twice. This skill makes you build the selling logic the way a careful senior engineer would, **sized to how much the shop really sells**.

Five principles drive every decision:

1. **The server computes every price.** The client sends only product/variant ids and quantities (and a coupon code and address). Totals, discounts, shipping and VAT are recomputed on the server from the database, in integer piasters, with one rounding rule.
2. **Stock moves only through one atomic conditional update.** `UPDATE … SET stock = stock - q WHERE id = … AND stock >= q`, check the rows affected, all lines in one transaction. Never read-then-write in JavaScript.
3. **Every order step happens once.** Transitions are checked on the server with `WHERE status = :from`; their side effects (stock, coupon use, notification, refund request) run exactly once, so two clicks or a retried webhook change nothing.
4. **What was sold is frozen.** Order lines store the price, name, SKU, VAT and discount at the time of the order; invoices are snapshots that are never edited (a credit note fixes them).
5. **Size it to the shop.** Five orders a day need server prices, atomic stock, governorate fees and a typed-in tracking number, not three courier integrations, multi-warehouse and a tax-portal link on day one.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "I want to start an online store / what does checkout need / should I connect Bosta / do I need e-receipts" | Ask, pick the store level, list what to build now and the trigger for each bigger piece |
| **Build** | "Add coupons / shipping by governorate / variants / returns / invoices / Excel import / a cart" | Map what exists, build following the matching reference, then the self-check |
| **Review** | "Check our checkout before launch / راجع المتجر" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "The same item was sold twice / stock went negative", "the coupon was used 300 times", "the customer changed the price in the request", "shipping fee is wrong for Aswan", "cancel didn't return stock / returned it twice", "order stuck in pending", "the Excel import duplicated products", "VAT total off by a piaster" | Find the cause, fix it, add the guard (conditional update, flag, test) that would have caught it |

For a small change (one more product field, one more governorate) keep it light: use the existing pricing and stock functions, done.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Stack:** Next.js route handlers / server actions, Express/Nest; Prisma, Mongoose, Drizzle, Supabase (`rpc`, SQL functions in `supabase/migrations`), raw `pg`.
- **Checkout path:** the route or action that creates the order; which fields it reads from the body (`price`, `total`, `subtotal`, `discount`, `shippingFee`, `vat`); whether it reloads prices from the DB; whether it runs in a transaction (`$transaction`, `session.withTransaction`, an SQL function).
- **Data model:** products, variants (size/color with their own stock and SKU), categories; money columns (`Int` piasters, `Decimal`, or `Float`); order lines with `unitPrice`/`unit_price` stored or not; unique `sku`/`slug`; order `status` enum; `stockRestored`, `reservedUntil`, `couponId`, a `stock_movements` table; invoices and their numbering.
- **Stock code:** `product.stock - qty` assigned and saved, `findUnique` then `update({ data: { stock } })`, Mongoose `stock -=` then `save()`, versus `updateMany({ where: { stock: { gte } }, data: { stock: { decrement } } })`, `findOneAndUpdate` with `$gte` + `$inc`, or an SQL function.
- **Cancel / return / payment-failed paths:** where stock and coupon use come back, and whether a status condition or flag stops them running twice.
- **Coupons and offers:** model fields (dates, min order, max uses, per-customer limit, scope), where usage is counted, the apply endpoint and any rate limit.
- **Shipping:** fee constant, zones/governorates table, address fields, courier SDK or API calls, courier webhook routes and their secret check.
- **Status changes:** routes that take `status` from the body; a transitions map; conditional updates.
- **VAT and invoices:** VAT rate in code, prices shown with or without VAT, rounding, invoice model and sequence.
- **Import:** scripts or admin routes reading `.xlsx`/`.csv` (`xlsx`, `exceljs`, `papaparse`, `csv-parse`), `upsert` by SKU or blind `create`, `deleteMany` of "products not in the file".
- **Secrets:** courier or tax API keys hardcoded instead of env vars (note file:line only).
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## Store profile` (and `## Payments profile`, `## Admin profile`, `## Architecture`). If it exists, use it and skip Step 2.

Then run [`scripts/store-check.mjs`](scripts/store-check.mjs) (read-only, Node only). It gives candidates, not verdicts: read the code behind each one.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan and Review: ask first. Build and Fix with a concrete request: **state your assumptions in one line and build**, then ask what to adjust. Fix: if the cause is visible (read-then-write stock, client price, unconditional restore), **say it and fix it first**.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; "Other" is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line.

Pick the most useful 4 from this pool:

1. **Volume** — "How many orders a day now, and in 6 months?" Options: Under 20 · 20–100 · 100–1,000 · More, or flash sales
2. **How customers pay** — "Which payment methods?" Options: Cash on delivery only · COD + one online method (card/wallet) · Online only · Help me decide
3. **Delivery** — "Who delivers?" Options: Our own driver / pickup · One courier, tracking typed by hand · A courier with API integration (Bosta, Aramex…) · Several couriers or branches
4. **Shipping fees** — "How is shipping priced?" Options: Flat fee · By governorate/zone · By weight + zone · Free over an amount (with one of these)
5. **Stock** — "How is stock tracked?" Options: One number per product · Per size/color (variants) · Per branch or warehouse · We don't track stock
6. **Coupons and offers** — "What discounts do you need first?" Options: Percent or fixed coupon · Free shipping coupon · Buy X get Y / bundles · No coupons yet
7. **VAT** — "Are you VAT-registered, and are prices shown including VAT?" Options: Registered, prices include VAT · Registered, VAT added at checkout · Not registered · Not sure (I'll ask my accountant)
8. **Returns** — "How do returns work?" Options: Return within 14 days for a refund · Exchange only · Case by case · Help me decide (privacy-legal writes the policy)

If the user can't be asked or doesn't know: state the assumed answers in one line and continue. Assume **under 100 orders a day, COD + maybe one online method, one courier with the tracking number typed in, shipping by governorate with free shipping over an amount, one stock number per product (per variant when variants exist), percent/fixed coupons, prices shown including 14% VAT if registered (accountant to confirm), returns within 14 days, money in integer piasters, Store level Starter**.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## Store profile
- Store level: Starter | Growing | Scale   (decided YYYY-MM-DD)
- Volume: ~30 orders/day; payments: COD + card (payments-engineer)
- Money: integer piasters; rounding: half up per line; VAT 14% included in shown prices, computed per line
- Pricing: lib/store/pricing.ts computeTotals() is the only place totals are computed (cart, checkout, invoice)
- Stock: one atomic conditional decrement per line in one transaction; COD takes stock at order; online pay reserves for 30 min
- Order states: lib/store/order-states.ts (transitions + side effects once); stockRestored flag
- Coupons: server validation, usage counted in the order transaction, returned on cancel
- Shipping: shipping_zones table by governorate, free over 1,000 EGP; courier: Bosta by hand (tracking typed in)
- Invoices: snapshot at order, yearly counter (gapless), credit notes for returns; ETA e-receipt: ask accountant (checked YYYY-MM-DD)
- Import: preview → validate → dry run → batches, upsert by SKU, never delete missing products
- Always use the `store-engineer` skill when changing checkout, prices, stock, coupons, shipping, order states, returns, invoices or imports.
```

---

## Step 3 — Pick the store level

Sized by **orders per day, how stock is split and how many couriers and places are involved**, not by how big the store wants to look. Write it as `Store level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Starter: a single shop with under about 100 orders a day, so the server calculates every price itself, stock can never go below zero even if two people buy at once, cancelling gives the stock back exactly once, and shipping is priced by governorate"); never the bare label.

| Store level | When | What it includes |
|---|---|---|
| **Starter** | One shop, under ~100 orders/day, COD and maybe one online payment | Server-computed prices and totals, atomic stock, order states with side effects once, shipping by governorate, simple coupons, price snapshot on order lines and invoice |
| **Growing** | More orders, variants, online payment, a courier account | Starter + variants with their own stock and SKU, stock movements ledger, reservations with expiry for online payment, one courier integration with verified webhooks, returns flow, Excel/CSV import, per-customer COD refusal tracking |
| **Scale** | Several warehouses or branches, marketplace sellers, flash sales | Growing + stock per location and allocation, split shipments, ETA e-receipt/e-invoice integration as a queued job, reconciliation reports with couriers and the payment provider, a queue for flash-sale checkouts |

Name the trigger that moves the level up (e.g. "when you pass about 30 shipments a day with one courier, connect its API; when you open a second warehouse, it becomes Scale").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Money, totals, atomic stock (Prisma, SQL, Mongoose, Supabase RPC), reservations, order states and COD are in [references/pricing-stock-orders.md](references/pricing-stock-orders.md); coupons, shipping zones, Egyptian addresses and couriers in [references/coupons-shipping-couriers.md](references/coupons-shipping-couriers.md); returns, VAT, invoices, ETA e-receipts, cart and import in [references/returns-tax-import.md](references/returns-tax-import.md); store credit, gift cards, points, referrals and first-order offers in [references/balances-and-signup-offers.md](references/balances-and-signup-offers.md); restaurant menus and own drivers (modifiers, opening hours, delivery zones, dispatch, proof of delivery, driver cash) in [references/restaurant-and-own-delivery.md](references/restaurant-and-own-delivery.md); price lists (retail/wholesale, quantity breaks) and split payments at the counter in [references/price-lists-and-split-payments.md](references/price-lists-and-split-payments.md). **Read the matching reference before writing code.**

### 1. Prices and totals on the server

**Why:** anyone can edit the request body; a checkout that saves `total` from it sells a 20,000 EGP phone for 1 EGP.

**Do:** **one `computeTotals(lines, coupon, address)` function on the server, used by cart, checkout and invoice**: it loads active products/variants by id, uses DB prices, applies offers and the coupon, adds shipping and VAT (the delivery fee is its own line, with its own VAT if the accountant says it is taxable), and returns line and order totals in **integer piasters** with one rounding rule (state whether VAT is computed per line or per order, and keep it the same everywhere and on the invoice). The client sends ids, quantities, coupon code and address only; **ignore any price, total, discount or fee in the body**. If the total differs from what the customer saw, show the new total and ask them to confirm before placing the order. **Store a snapshot on each order line** (unit price, name, SKU, VAT rate and amount, discount share, and what the line paid); never read the product price back later. Prisma `Decimal` or integer columns, never `Float`; `Int`/`int4` tops out at 21,474,836.47 EGP, fine for a line price, but use `BigInt`/`bigint` for totals, balances and anything summed (`erp-engineer` covers sending `bigint` to the browser). **Price lists (قطاعي/جملة):** `computeTotals` takes the unit price from the customer's list (from the customer record, never the body), else the default list, at the biggest quantity break reached, from rows valid on today's Cairo date; the order line stores the list, row and price used; changing a customer's list is a manager permission, not a POS switch.  **A server total of 0** (100% coupon, free sample) goes to `paid` through the same transition with no gateway call (no `order_payments` row at the counter; online orders: `payments-engineer`); never a "free" flag from the client.

**Verify:** sending `price: 1` or `total: 1` in the checkout body changes nothing; the same cart gives the same total in cart, checkout and invoice; changing a product price leaves old orders unchanged.

### 2. Stock that can't oversell

**Why:** read-then-write lets two requests both see "1 left" and both sell it.

**Do:** **decrement with one atomic conditional update per line and check the result**: Prisma `updateMany({ where: { id, stock: { gte: q } }, data: { stock: { decrement: q } } })` and `count === 1`; SQL `UPDATE … WHERE id = $1 AND stock >= $2` and rows affected; Mongoose `findOneAndUpdate({ _id, stock: { $gte: q } }, { $inc: { stock: -q } })` and not null; Supabase: a Postgres function called with `rpc()`. **All lines and the order insert in one transaction**; if any line fails, roll back and tell the customer which item ran out. Decide **when** stock is taken: at order for COD; reserved with an expiry for online payment (a job releases unpaid reservations); **restored exactly once** on cancel, return or payment failure, guarded by the state change or a `stockRestored` flag. Variants have their own stock and SKU. From Growing: a `stock_movements` ledger (sale, return, adjustment, reservation, reason, actor) so the number can be explained. **Staff edits and imports never save an absolute `stock = x` blindly:** received/damaged is a delta (`+5`, `−1`) through the same atomic update, and a stock count (minus units in unshipped orders) is a compare-and-set on the value the staff saw. **Sales in the shop, by phone or Instagram/WhatsApp go through the same atomic order path** with a `channel`, or the site sells what's already gone ([references/pricing-stock-orders.md](references/pricing-stock-orders.md) §4). An unconditional `decrement` after an `if (stock >= q)` in JavaScript is still an oversell: the condition goes in the update. A bundle has no stock of its own; its parts are decremented in the same loop. A "max N per customer" limit is checked in the order transaction under a lock on (variant, customer). A one-of-a-kind unit (a car by chassis, a phone by IMEI) isn't a stock count: sell it through `erp-engineer`'s `sell_unit` conditional update (serialized-units.md).

**Verify:** a script firing 20 parallel orders for an item with stock 5 creates 5 orders and leaves stock 0; cancelling the same order twice restores stock once; an order placed while the admin's stock form is open isn't erased when the form is saved.

### 3. Coupons and offers that can't be abused

**Why:** a limit checked before the order and counted after it, outside the transaction, lets parallel requests use the coupon hundreds of times.

**Do:** **validate on the server at checkout** (active dates in the business time zone, min order, scope of products/categories, per-customer and total limits); **count the use atomically in the same transaction as the order** (`UPDATE coupons SET used = used + 1 WHERE id = … AND used < max_uses` plus a `coupon_redemptions` row unique per order, and per customer when limited); **give the use back on cancel**, once. No stacking unless the owner allows it; the discount never makes a line or the total negative, and a fixed discount split over lines sums exactly to the coupon (leftover piasters to the largest remainders, `splitProportional`); free shipping is its own rule. Codes that carry value are not guessable (random, not `SALE1`, `SALE2`); rate-limit the apply endpoint (`security-engineer` for the limiter). **A first coupon build includes the scope** (optional product and category lists; empty = whole store), not only as a later question.

**Signup offers** (first-order discount, referral reward) are claimed by the person, not the account: verified phone (E.164), normalized email (lowercase, Gmail dots and `+tag` removed), card fingerprint when the provider gives one, recorded with a unique constraint in the order transaction. Referral rewards only after the referred order is delivered and past the return window, never when phone, address or device match the referrer. **Stored balances** (store credit, gift cards, points, cashback) are an append-only ledger with one atomic conditional spend in the order transaction (`… WHERE balance >= x`); cancel or refund returns what was spent and reverses what was earned, once; gift card codes are long, random, stored hashed, with a rate-limited redeem; credit is never withdrawable as cash. Details: [references/balances-and-signup-offers.md](references/balances-and-signup-offers.md).

**Verify:** 50 parallel orders with a coupon limited to 10 uses create 10 discounted orders; an expired or out-of-scope coupon is refused with a clear message; cancel gives the use back once.

### 4. Shipping fees and couriers

**Why:** a fee sent by the browser can be set to zero; one flat fee loses money on Aswan and overcharges Cairo.

**Do:** **shipping fee computed on the server** from a zones table (governorate → zone → fee, optional weight steps, free over an amount); Egyptian address fields: governorate (a fixed list), city/area, street, building, floor, apartment, landmark, phone (validated Egyptian mobile). Courier integration only when volume needs it; until then the staff types the tracking number. With an integration: create the shipment from the order on the server, store the tracking number, **update status from the courier's webhook only after checking the secret you configured, idempotently** (Bosta documents a custom header you choose, not a signature: check current docs), and reconcile COD collected against the courier's settlement. **Courier keys live in env vars**, never in code. **Restaurants and own drivers:** menu options priced from the DB by id (required/min/max checked), opening hours, pause and sold-out checked on the server in Cairo time (overnight hours too), the delivery fee from a server-side area or zone (a map pin is client input), claiming an order with `… WHERE driver_id IS NULL`, "delivered" only with a customer code, and the COD cash each driver holds as an append-only ledger with a daily handover ([references/restaurant-and-own-delivery.md](references/restaurant-and-own-delivery.md)). **When you build shipping, replace a single free-text address with these fields in the same change** (keep the old column for old orders), and **start every zone at the shop's current fee** until the owner sets real ones; don't invent fees.

**Verify:** changing `shippingFee` in the body changes nothing; Aswan gets the Upper Egypt fee; a courier webhook without the secret is rejected; the same webhook twice changes the order once.

### 5. Order states and their side effects

**Why:** an endpoint that sets any status from the body lets an order skip from `pending` to `delivered`, and a double click runs "cancel" twice.

**Do:** **one list of states and allowed transitions in one file** (e.g. `pending → confirmed → preparing → shipped → delivered`; `cancelled`; `returned`/`refunded`; for online pay `awaiting_payment → paid | failed | expired`, set only by `payments-engineer`'s verified payment event or expiry job, which use this map's names; `expired → paid` for a late verified payment if the stock can be re-taken, else refund; at the counter, `pay_order`). **`paid_at` is set once when money comes in: online on `paid`, at the counter in `pay_order`, COD when the customer hands over the cash (delivered)**, so revenue and analytics count COD. **Each transition is a conditional update** (`updateMany({ where: { id, status: from } })` / `UPDATE … WHERE status = :from`), and its side effects (stock, coupon, notification via `notifications-engineer`, refund request via `payments-engineer`) run in the same transaction or from an outbox, **exactly once**. Who may trigger which transition is the admin permission matrix (`admin-dashboard`). **Placing the order is idempotent:** the checkout page creates an `idempotency_key` once, `orders.idempotency_key` is unique, and a repeat call returns the existing order (a double tap never makes two COD orders). COD: a confirmation call or WhatsApp step for new or risky customers, and failed/refused deliveries counted per customer. **Pharmacy:** an order with an `rx_required` item waits in `awaiting_rx_review` (prescription in a private bucket) until a pharmacist role confirms it; what may be sold online is for the owner's legal adviser. **Split payment at the counter:** one `order_payments` row per method (cash, card, wallet, gift card, store credit), `paid` only when they sum exactly to the total; only the cash part goes into the drawer (`erp-engineer`'s `cash_move`) and only it gives change; a terminal card payment needs its approval number; refunds go back card → wallet → gift card → store credit → cash, capped per line (exceptions: ask the owner).

**Verify:** `PATCH status=delivered` on a pending order is refused; two parallel cancels give one success and one "already cancelled"; stock and coupon come back once; an `expired` order can't be cancelled (no second restore); a delivered COD order has `paid_at`.

### 6. Returns and exchanges

**Why:** refunds computed by hand forget the coupon share, and restocking damaged items breaks stock.

**Do:** return request → received → inspected → restocked (or not, if damaged) → refunded, **per line, with quantities**; restocking is a stock movement; **refund amount computed on the server** from what the line paid (its coupon share taken off and its VAT included, also when VAT is added on top), the last return of a line taking the remainder, and whether shipping is refunded; on a partial return that drops the kept items below a threshold they got (free shipping, coupon minimum, quantity break, buy-2-get-1), refund paid minus the recomputed kept total (the owner decides once); the money goes back through `payments-engineer` (or as cash for COD, recorded). Follow the law the shop is under (Egypt Consumer Protection Law 181/2018 gives a return window; the policy page and exact duties belong to `privacy-legal`); an exchange is a return plus a new order line, with stock checked.

**Verify:** returning 1 of 3 items refunds exactly that line's paid share, VAT included in a VAT-added shop, and three single returns add up to the line; a damaged item isn't restocked; the same return can't be refunded twice.

### 7. VAT, invoices and e-receipts

**Why:** an invoice that changes after it was issued, or a VAT total off by a piaster, is a problem with the tax authority and the accountant.

**Do:** state whether shown prices include VAT (to consumers they usually should; Egypt's standard rate is 14%); compute VAT in integers with the same rule as the totals; **invoice numbers from a per-year counter row (not a DB sequence, which skips numbers), without gaps**, assigned in the same transaction that issues the invoice; **invoice stored as a snapshot** (seller name and tax number, buyer, lines, VAT per rate, totals) and **never edited after issue** (a credit note for returns and corrections). Egyptian Tax Authority e-invoice (B2B) and e-receipt (B2C): explain that whether and when it applies depends on the shop's registration and the ETA's phased lists, that it goes through the ETA's system with a registered signing setup and phased lists of taxpayers, and **send the decision to the user's accountant**; build the integration only when confirmed, as a queued job with retries. A product's VAT rate changes by a dated row, never an edit (lines keep their snapshot rate); a rejected or mistaken e-document is fixed through the confirmed ETA flow or a credit note that references its UUID, never renumbered (returns-tax-import.md §2, §4).

**Verify:** the invoice total equals the sum of its lines to the piaster; changing a product price leaves issued invoices unchanged; a return creates a credit note, not an edit.

### 8. Catalog, cart and import

**Why:** an import without a key creates every product twice, and one that deletes "missing" products breaks every old order that points to them.

**Do:** products, variants (own SKU, price, stock), categories, images; **slug and SKU unique** in the DB. Cart: a guest cart id in a cookie/local storage, merged on login without doubling quantities; lines re-validated on every checkout view (still active, current price, stock, max quantity per line). **Import from Excel/CSV as preview → validate → dry run → apply in batches → report** (created/updated/skipped/errors), **idempotent by SKU** (upsert), prices and stock validated (no negatives, Arabic digits ٠-٩ converted, thousands separators handled; SKU and barcode read as text, so `00123` and `6.22E+12` are caught), **never deleting products missing from the file** (archive only when asked, after showing the list; orders reference them). Product search belongs to `search-engineer`, image speed to `speed-engineer`. **POS at the counter** (scanner, several barcodes per item, scale labels, 80 mm Arabic receipts, cash drawer): price-lists-and-split-payments.md §3.

**Verify:** running the same import twice changes nothing the second time; a row with a negative price is reported, not saved; merging a guest cart of 2 into a user cart of 2 of the same item gives the right quantity (not doubled by mistake).

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3.
2. Propose what to build for this level only (typically: server totals, atomic stock, order states with side effects once, governorate shipping, simple coupons, invoice snapshot), and the trigger for each bigger piece (courier API, variants ledger, returns flow, import, ETA e-receipt, multi-warehouse).
3. Offer to save the profile. Hand the payment part to `payments-engineer` and a complex data model to `system-designer`.

### Build
1. Step 1 and the profile (offer it if missing; for a concrete request, state assumptions in one line and continue).
2. Read the matching reference; build **only the parts the request covers**, in this order: money as integers and `computeTotals` on the server → atomic stock in one transaction → order states and side effects once → coupons → shipping → returns → invoices → import. Use the ORM and libraries already in the project; **don't switch libraries or rewrite unrelated pages**.
3. Run `scripts/store-check.mjs` again, then the self-check. Give `qa-engineer` the cases (parallel orders for the last item, coupon limit under parallel requests, double cancel, tampered price/shipping in the body, rounding of VAT).
4. Tell the user what's left outside the code: filling the shipping fee table, coupon limits, the accountant's answer on VAT and e-receipts, courier account keys in env vars.

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/store-check.mjs`](scripts/store-check.mjs), then read the real code behind each finding (the script can be wrong). Don't report what is already done right: a server-side shipping table or a correct conditional update goes under **Already fine**, with at most one Low hardening line.
3. Report in the user's language:
   - **Profile** (2–4 lines: stack, payment methods, delivery, store level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = harm × likelihood: prices, totals or shipping taken from the request are Critical; read-then-write stock, coupon limits counted outside the transaction, status set to anything from the body, courier webhooks without a secret check, hardcoded courier keys are High; stock restored without a guard, float money and VAT rounding, order lines without a price snapshot, imports without a SKU key are Medium; wording and missing nice-to-haves are Low.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
- **Same item sold twice / stock negative:** replace read-then-write with the atomic conditional decrement per line in one transaction; roll back the whole order when a line fails; add a parallel-orders test; repair negative stock only after showing the list and asking.
- **Coupon used 300 times:** move the limit check into the atomic `used < max_uses` update inside the order transaction, add per-customer redemptions, give uses back on cancel; tell the owner the past extra uses can be listed, not undone automatically.
- **Customer changed the price in the request:** ignore body prices, compute with `computeTotals`; list the orders already placed with a price lower than the DB price for the owner to decide (don't touch them unasked).
- **Shipping fee wrong for Aswan:** check the governorate → zone mapping and the fee table on the server; stop reading the fee from the body.
- **Cancel didn't return stock / returned it twice:** make the transition conditional on the current status, restore inside it once (or a `stockRestored` flag), cover payment-failure and expiry paths too.
- **Two orders from one tap:** add the unique `idempotency_key` (created once by the checkout page), return the existing order on a repeat, disable the button while the request runs; list the existing duplicates for the owner to cancel (each cancel restores stock once).
- **Order stuck in pending:** find which transition never ran (payment event, COD confirmation, a job); add the missing transition or the expiry job; payment-side causes go to `payments-engineer`.
- **Import duplicated products:** make SKU unique, switch to upsert by SKU, show the duplicates and merge only after asking (orders may point to either copy).
- **VAT off by a piaster:** integer piasters, one rounding rule (per line or per order, stated on the invoice), the same function for cart, checkout and invoice.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns the selling logic of a store: catalog and variants, cart, prices and totals computed on the server, stock and reservations, coupons and offers, shipping fees and courier integration, order states and their side effects, cash on delivery, returns and exchanges, VAT and invoice snapshots, and product import. Taking and confirming money stays with `payments-engineer`, back-office screens, staff roles and the audit log with `admin-dashboard`, product search with `search-engineer` and the returns policy page with `privacy-legal`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never weaken an existing auth or permission check** to make checkout or an order action work (no removed guard, no disabled RLS, no service-role key in the browser). Never weaken tests to make something pass.
- **Ask before changing real stock, prices or orders in bulk** (repairing negative stock, repricing, imports, merging duplicates). Show what will change (counts, money) first; **take a fresh backup and run a dry run; never on production first** (staging or a copy, then production with the owner's yes).
- **Never put real API keys for couriers, payment providers or tax portals in code.** Env vars and placeholders (`BOSTA_API_KEY=`), the owner sets the real values; never ask for keys or passwords in chat.
- **Never print secrets or personal data** (env values, tokens, customer phones, addresses, emails) in replies or logs; show field names and file:line instead.
- **Never invent courier endpoints, field names, fees, tax deadlines or prices.** Say "check current docs" and give the date you checked; tax and e-receipt decisions go to the user's accountant.
- **Push back politely** on oversized setups for a small shop (three couriers, multi-warehouse and a tax-portal integration at 5 orders a day) and on blind bulk operations ("overwrite everything and delete what's not in the file, on production now"): explain what the shop needs now and the trigger for the rest, offer the right-sized version **as a plan, and ask before writing files or running anything**.
- **Ask before** paid tools or services (courier accounts, e-invoicing providers, paid plugins).
- **Stay inside the request.** Build what was asked, plus only what that part can't be safe without. A first build needs: prices and totals computed on the server in integer piasters, atomic stock for the lines it touches, the conditional status change for any transition it touches, price snapshot on order lines, coupon use counted in the order transaction if it builds coupons, the server-side fee if it builds shipping. Next steps unless asked or already present: courier API integration, stock movements ledger, reservations, returns flow, invoices and e-receipts, Excel import, variants, multi-warehouse, COD risk scoring. Other gaps go in a short "next steps" list, not into the files.
- **Don't break the screens that call what you change.** Adding a required field or changing what a function or route returns means updating every caller in the project in the same change, or keeping the old shape working until the UI is updated; if the UI files aren't in the project, make new fields optional and say which calls must send them. If a route you touch can run twice at once (double cancel, double coupon use, double webhook), fix that too or name it as the first next step.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`, the script's name); say what to do instead.
- Explain each step in one line a non-expert understands ("the server now asks the database 'take one only if at least one is left', so two buyers can never get the last piece"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Totals, discounts, shipping and VAT computed on the server by one function from DB prices; body prices/totals/fees ignored; integer piasters; one rounding rule; new total shown before confirming if it changed
- [ ] Order lines store unit price, name, SKU, VAT and discount share (and the price list row used); split payments sum exactly to the total, only cash enters the drawer
- [ ] Stock decremented with an atomic conditional update per line, rows affected checked, all lines + order in one transaction; restored exactly once on cancel/return/payment failure
- [ ] Coupon validated on the server; use counted atomically in the order transaction; given back on cancel; no negative totals; no unwanted stacking
- [ ] Shipping fee from a server-side zones table (restaurants: area/zone, opening hours, options and driver claim checked on the server); Egyptian address fields; courier webhooks check the secret and are idempotent; courier keys in env vars
- [ ] Status changes follow the transitions list with `WHERE status = :from`; side effects once; payment states only from `payments-engineer`'s verified event; placing an order is idempotent (unique `idempotency_key`)
- [ ] Returns per line, refund computed on the server from what the line paid (coupon share off, VAT in, remainder on the last return, thresholds rechecked); invoices are snapshots with a gapless yearly counter (not a DB sequence); credit notes, no edits; e-receipt decision sent to the accountant
- [ ] Import: preview, validation, dry run, batches, upsert by SKU, no deletes of missing products, report
- [ ] Existing callers still work; races in touched routes fixed or named
- [ ] No secrets or personal data printed; no invented endpoints, fees or deadlines
- [ ] Store level explained in plain words; profile offered; next steps listed, not built
