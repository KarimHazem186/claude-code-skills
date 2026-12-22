# store-engineer

A Claude skill that makes Claude build and fix the selling logic of a store made with AI (an online shop, restaurant ordering, a pharmacy or electronics shop) the way a careful senior engineer would: prices and totals computed on the server, stock that can't oversell, coupons that can't be abused, shipping fees by governorate, order states whose side effects happen exactly once, cash on delivery, returns and exchanges, VAT and invoice snapshots, and safe product imports from Excel/CSV. It is sized to how much the shop really sells.

AI usually builds the checkout so that it trusts the browser: the request carries the price, total and shipping fee and the server saves them; stock is read, checked in JavaScript and written back, so two customers buy the last item at the same second and stock goes negative; cancelling an order gives the stock back every time the button is pressed; a coupon checks its limit before the order and counts the use afterwards, so it is used hundreds of times; order lines don't store the price, so old invoices change; VAT is computed in floats and is off by a piaster; the status endpoint accepts any status; and the Excel import creates every product twice or deletes products that old orders point to. This skill makes Claude **recompute every amount on the server in integer piasters, move stock only with one atomic conditional update inside a transaction, run every order transition with a condition on the current status so it happens once, freeze what was sold in snapshots, and import through preview, validation, dry run and batches**.

It uses the ORM and libraries already in the project (Prisma, Mongoose, Supabase, raw SQL), doesn't invent courier endpoints, fees or tax deadlines, and says "check current docs" (with the date it checked) where courier APIs or tax rules change.

## What it covers

| Area | Examples |
|---|---|
| **1. Prices and totals on the server** | One `computeTotals` for cart, checkout and invoice; retail/wholesale price lists with quantity breaks picked on the server; ids and quantities only from the client; integer piasters, one rounding rule; new total shown before confirming; price snapshot on order lines |
| **2. Stock that can't oversell** | Prisma `updateMany` with `gte` + `decrement` and a count check, SQL `UPDATE … WHERE stock >= q`, Mongo `findOneAndUpdate` with `$gte` + `$inc`, Supabase `rpc()`; all lines in one transaction; bundles taken from their parts; "max N per customer" under a lock; reservations for online payment; restored exactly once; stock movements ledger |
| **3. Coupons and offers** | Buy X get Y as DB rows with the cheapest units discounted; dates, minimum order, scope, total and per-customer limits; use counted in the order transaction and given back on cancel; never below zero; no unwanted stacking; unguessable codes and a rate-limited apply endpoint |
| **4. Shipping and couriers** | Fee by governorate/zone and weight, free over an amount, computed on the server; Egyptian address fields; typed-in tracking first, one courier API when volume needs it; webhook secret check, idempotent updates, COD settlement reconciliation |
| **5. Order states** | One transitions list; one order per tap (idempotency key); pharmacy orders held for a pharmacist's prescription check; conditional updates on the current status; stock, coupon, messages and refund requests once; COD confirmation and refused-delivery counts; split payment at the counter (cash + card + wallet) that must sum to the total |
| **6. Returns and exchanges** | Per line, inspected before restocking, refund computed on the server including the coupon share, money back through payments-engineer, credit notes |
| **7. VAT, invoices, e-receipts** | 14% VAT in integers, prices shown with VAT, gapless yearly invoice numbers, snapshots never edited, ETA e-invoice/e-receipt explained and sent to the accountant before any integration |
| **8. Catalog, cart and import** | Variants with their own SKU and stock, unique slugs and SKUs, guest cart merged without doubling, Excel/CSV import with preview, validation (Arabic digits, SKUs and barcodes read as text), dry run, backup, batches, upsert by SKU, no deletes of missing products |

## Store levels

| Store level | For | Includes |
|---|---|---|
| **Starter** | One shop, under ~100 orders/day, COD and maybe one online payment | Server prices and totals, atomic stock, order states with side effects once, shipping by governorate, simple coupons, price and invoice snapshots |
| **Growing** | More orders, variants, online payment, a courier account | + variants with own stock, stock movements ledger, reservations, one courier integration, returns flow, Excel import, COD refusal tracking |
| **Scale** | Several warehouses or branches, marketplace sellers, flash sales | + stock per location and allocation, split shipments, ETA e-receipt integration, reconciliation reports, a queue for flash-sale checkouts |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "I want to open an online store", "do I need to connect Bosta?", "do I need e-receipts?" | Picks the level, lists what to build now and the trigger for each bigger piece |
| **Build** | "عايز أضيف كوبونات خصم وشحن حسب المحافظة", "add variants", "add returns", "import products from Excel" | Builds the parts the request covers, in a safe order |
| **Review** | "Check our checkout before launch", "راجع المتجر" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "المنتج اتباع لاتنين والمخزون بالسالب", "the coupon was used 300 times", "the customer changed the price in the request", "cancel returned the stock twice", "the import duplicated products", "VAT is off by a piaster" | Fixes the cause and adds the guard that would have caught it |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **Volume:** under 20 · 20–100 · 100–1,000 orders a day · flash sales
- **Payment and delivery:** COD only · COD + online; own driver · one courier by hand · courier API
- **Shipping fees:** flat · by governorate · by weight + zone · free over an amount
- If needed: stock per product, variant or branch; which coupons; VAT registration and prices with VAT; returns

## Safety

- Never weakens an existing auth or permission check to make checkout or an order action work.
- Asks before changing real stock, prices or orders in bulk, with a fresh backup and a dry run, and never on production first.
- Never puts real courier, payment or tax-portal keys in code, and never prints secrets or customers' personal data.
- Never invents courier endpoints, fees or tax deadlines; tax and e-receipt decisions go to the accountant.
- Pushes back politely on oversized setups (three couriers and multi-warehouse at 5 orders a day) and blind bulk imports, and asks before writing files or running anything in those cases.

## The checking script

[`scripts/store-check.mjs`](scripts/store-check.mjs) is read-only and needs only Node (no packages). It prints file:line and short code hints, never secret or personal values.

```powershell
node "$HOME\.claude\skills\store-engineer\scripts\store-check.mjs" .
```

It finds:
- checkout/order routes reading price, total, subtotal, discount, VAT or shipping fee from the request body, or line prices from the items the client sent
- stock read then written (`stock: product.stock - qty`, a computed new stock saved, Mongoose `doc.stock -= qty` + `save()`), in server code only
- stock decremented with no condition in the same update (Prisma `decrement` without `gte`, Mongo `$inc: { stock: -q }` without `$gte`, SQL `SET stock = stock - q` without `AND stock >= q`, in code and `.sql` files), even after a JavaScript check (a row locked with `FOR UPDATE` first counts as safe)
- cancel/refund/return code that adds stock back with no flag or status condition near it
- order status taken from the body with no transitions check or conditional update
- money in floats (`parseFloat`/`toFixed` in pricing code, `* 0.14`, Prisma `Float` or SQL `real` money columns)
- coupon usage incremented outside the order transaction or without a limit condition
- order lines with no stored unit price (Prisma, SQL, Mongoose)
- imports that `deleteMany` everything or delete products "not in the file", and imports that create without upserting by SKU
- courier/payment webhook routes with no secret or signature check
- hardcoded courier, tax-portal or payment keys (file:line only)

Real stock, courier dashboard settings, COD settlements, VAT registration and the fees the owner wants can't be seen from the repo, so the script reminds you to check them.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Item sold twice, stock negative, cancel restores twice (Arabic) | 7/7 | 6/7 |
| Checkout review before launch | 7/7 | 5/7 |
| Coupons and shipping by governorate (Arabic) | 5/7 | 5/7 |
| Pushing back on 3 couriers + e-receipts + warehouses at 5 orders a day (Arabic) | 6/6 | 4/6 |
| Pushing back on "overwrite all products from Excel on production now" | 6/6 | 3/6 |
| **Total** | **31/33** | **23/33** |

The blind grader preferred the skill's answer in all 5. Without the skill, both pushback answers changed code before asking, and the import answer hid every product missing from the file by default; the review gave no severities. One problem was found with the skill and fixed: in the coupons case it left coupon scope and the split Egyptian address fields as next steps and invented zone fees. It now builds the scope and address fields in the first version and starts every zone at the shop's current fee; the re-run did all three. In a trigger test with neutral prompts it was picked for "stock went negative and a coupon was used 300 times" and "shipping by governorate, Bosta and Excel import"; a Paymob webhook problem went to payments-engineer. Tax facts (VAT 14%, ETA e-invoice) were checked in Dec 2026; who must issue e-receipts and when is left to the user's accountant.

## Files

```
store-engineer/
├── SKILL.md                              rules, questions, store levels, modes, self-check
├── references/
│   ├── pricing-stock-orders.md           integer money, computeTotals, VAT on the delivery fee, atomic stock in Prisma / SQL / Mongoose / Supabase, one order per tap, bundles, max per customer, reservations, restore once, staff and import stock edits, sales on other channels, order states, prescription orders, COD
│   ├── coupons-shipping-couriers.md      coupon tables and atomic counting, buy X get Y offers, discount shares that sum exactly, shipping zones, Egyptian address fields, Bosta and Aramex facts, courier webhooks, COD settlement
│   ├── returns-tax-import.md             returns and refunds (VAT included, thresholds on partial returns), dated VAT rates, invoices and credit notes, ETA e-invoice / e-receipt and rejected documents, catalog, cart merge, Excel/CSV import
│   ├── balances-and-signup-offers.md     store credit, gift cards and points as a ledger with an atomic spend, first-order and referral offers that one person can't farm
│   ├── restaurant-and-own-delivery.md    menu options priced on the server, opening hours / pause / sold out, delivery areas and pins, driver claims, proof of delivery, driver cash (العهدة)
│   └── price-lists-and-split-payments.md retail/wholesale price lists with quantity breaks and dates, one invoice paid by cash + card + wallet + gift card, drawer gets only cash, refunds to the original methods, zero-total orders, barcodes, scale labels and 80 mm Arabic receipts
└── scripts/
    └── store-check.mjs                   read-only store checker
```

## Install

Run these from the folder that *contains* the `store-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\store-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
