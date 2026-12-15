# Returns and exchanges, VAT, invoices and ETA e-receipts, cart, catalog and Excel/CSV import

Read this before building or reviewing returns or exchanges, refund amounts, VAT calculation, invoices or credit notes, anything about the Egyptian Tax Authority (ETA) e-invoice or e-receipt, the cart and guest-cart merge, the product/variant model, or a product import from Excel/CSV. The returns policy page and legal duties belong to `privacy-legal`; refunds through the provider to `payments-engineer`; tax decisions to the user's accountant. Facts were checked on 2026-12-13; tax rules change, so state the date and send the final decision to the accountant.

---

## 1. Returns and exchanges

```
return_requests(id, order_id, status: requested|approved|rejected|received|inspected|refunded|closed, reason, created_at)
return_lines(return_id, order_line_id, qty, condition: resellable|damaged, restocked bool, refund_amount int)
```

- Request only for delivered orders within the shop's return window (Egypt Consumer Protection Law 181/2018 sets the consumer's return period and the refund timing; the exact duties and the policy text come from `privacy-legal`, don't restate them as legal advice).
- **Per line, with quantity ≤ delivered − already returned** (check in the same transaction).
- `received → inspected`: resellable items are restocked with a `return` stock movement (once, the `restocked` flag); damaged items aren't.
- **Refund amount on the server** from the order line snapshot: `unitPrice * qty − discountShare * qty / lineQty` (use the stored per-line `discountShare` so the coupon share comes back correctly), plus the shipping line total (fee plus its VAT when VAT is added on top) only when the policy says so (shop's fault, wrong item). Cap at what was paid minus earlier refunds.
- Money back: online payments through `payments-engineer`'s refund flow (idempotent, confirmed by the provider); COD as cash or wallet transfer, recorded with who/when.
- Exchange = return line + new order line (stock checked atomically, price difference charged or refunded).
- A coupon is not given back on a partial return; on a full return, only if the owner decides so.
- Issue a **credit note** (see invoices) for every refunded return.

## 2. VAT (Egypt)

- Standard rate **14%** (VAT Law 67/2016, as amended); registration is mandatory above **EGP 500,000** annual taxable turnover (PwC tax summaries, checked 2026-12-13). Some goods are exempt or at other rates: the accountant decides each product's tax category; store `vat_rate` per product (default 14) instead of a global literal.
- Prices to consumers are usually shown including VAT; say so on the product page and invoice ("الأسعار شاملة ضريبة القيمة المضافة").
- Compute in integers: included → `vat = round(lineTotal * rate / (100 + rate))`; added → `round(lineTotal * rate / 100)`. Pick per line or per order, use it everywhere, and print VAT per rate on the invoice. Discounts reduce the VAT base (compute VAT after the line's discount share). Shipping: ask the accountant whether the delivery fee carries VAT; if it does, it is its own invoice line with its own VAT (`shippingLine` in [pricing-stock-orders.md](pricing-stock-orders.md) §2), and a refunded shipping fee goes back with its VAT on the credit note.
- Not registered → no VAT line on the invoice and no "tax invoice" wording.

## 3. Invoices and credit notes

```
invoices(id, number text unique, year int, seq int, order_id, kind: invoice|credit_note, ref_invoice_id,
         issued_at, seller jsonb, buyer jsonb, lines jsonb, totals jsonb, unique(year, seq))
invoice_counters(year int primary key, last_seq int not null)
```

- **Number without gaps per year**: in the same transaction that issues the invoice, `INSERT INTO invoice_counters (year, last_seq) VALUES ($1, 1) ON CONFLICT (year) DO UPDATE SET last_seq = invoice_counters.last_seq + 1 RETURNING last_seq` (creates the row for a new year; the row lock serializes issuers). Don't use a DB sequence (sequences skip numbers on rollback).
- Issue when the shop's accountant says (usually at payment for online, at delivery for COD); the snapshot holds seller name, address and tax registration number, buyer name/phone (B2B: tax number), lines (name, SKU, qty, unit price, discount, VAT rate, VAT, total), totals.
- **Never update an issued invoice** (no update route; protect it in the DB like the audit log). Corrections and returns → a credit note referencing the invoice, with negative lines.
- PDF rendering in Arabic needs an Arabic font and RTL; keep the PDF reproducible from the snapshot.

## 4. ETA e-invoice (B2B) and e-receipt (B2C)

What could be confirmed on 2026-12-13:
- The ETA runs an **e-invoicing** platform (SDK and docs at `sdk.invoicing.eta.gov.eg`, production portal `invoicing.eta.gov.eg`, with a pre-production environment). Documents are submitted through its API and **signed with an e-seal certificate** (CAdES-BES; hardware token or HSM).
- The ETA also runs an **e-receipt** system for sales to consumers, with its own API (`sdk.invoicing.eta.gov.eg/ereceiptapi/`): a POS/ERP authenticates and submits receipts.
- Both were rolled out **in phases by ETA decisions with lists of named taxpayers** (e-invoicing from late 2020 starting with large taxpayers; e-receipt phases continuing in 2025). Which phase covers a given shop, whether online-only stores and non-VAT-registered sellers are included, and the deadlines could not be confirmed from an official source here.

So: tell the user **"whether and when this applies depends on your tax registration and the ETA's phased lists of taxpayers; your accountant confirms whether and from when you must join"**. Don't give dates or penalties from memory. When confirmed, build it as: invoice/receipt snapshot → queued job → sign (registered setup) → submit → store the ETA UUID/status → retry with backoff → alert on rejection. Pre-production first, keys and certificates outside the repo. A specialized integrator may be cheaper than building signing yourself: ask before paid services.

## 5. Catalog

- `products(id, slug unique, name_ar, name_en, category_id, active, archived_at, vat_rate)`, `variants(id, product_id, sku unique, options jsonb {size,color}, price int, compare_at_price int, stock int check (stock >= 0), weight_grams, active)`. A product without options still has one variant (keeps cart, stock and orders uniform).
- Order lines reference the variant **and** keep the snapshot; products referenced by orders are **archived, never deleted** (`onDelete: Restrict` on the foreign key).
- Images: store keys/URLs; sizes and formats are `speed-engineer`'s.

## 6. Cart

- Guest cart: a random `cart_id` in an httpOnly cookie (or local storage for SPAs), lines in the DB or in the cookie for tiny shops.
- **Merge on login**: for the same variant in both carts, take the larger quantity (or ask) rather than adding blindly, capped by max per line and stock; then delete the guest cart. Run the merge once (mark merged).
- Every cart/checkout view re-runs `computeTotals`: inactive items removed with a message, price changes shown, quantity reduced to stock.
- The cart never decides prices; it shows what the server computed.

## 7. Import from Excel/CSV

**Never one blind run.** Steps:

1. **Upload → parse** (`exceljs`/`xlsx` or `csv-parse`/`papaparse`, already in the project if possible) on the server; map columns (SKU, name, price, stock, category…) and show the mapping.
2. **Validate each row:** SKU present and unique within the file; price and stock are numbers ≥ 0 after converting Arabic-Indic digits (`٠١٢٣٤٥٦٧٨٩` → `0-9`), Persian digits, converting `٫` to `.` (decimal point), removing `٬`, `,` and spaces as thousands separators, and rejecting a value that still has more than one `.`; category exists (or listed to create); text trimmed.
3. **Dry run report:** will create N, update M (show price changes, especially drops over e.g. 30%), skip K unchanged, errors E with row numbers. Nothing is written.
4. **Backup** (DB snapshot or export of affected products) before applying on production; run on staging/a copy first.
5. **Apply in batches** (e.g. 200 rows per transaction), **upsert by SKU** (Prisma `upsert({ where: { sku } })`, SQL `on conflict (sku) do update`, Mongo `bulkWrite` with `updateOne … upsert: true`), so re-running gives the same result.
6. **Report:** created/updated/skipped/errors, downloadable error rows; one audit entry per batch (`admin-dashboard`).
7. **Products missing from the file are left alone.** If the owner wants them hidden: list them, ask, then archive (`active=false`, `archived_at`), never delete (orders, invoices and returns point to them).
- Price changes from an import don't touch existing orders (they have snapshots); active carts see the new price at checkout.
- Stock in a supplier file usually means "set to", not "add": confirm which, and write a stock movement (`adjustment`, reason `import <file>`) for each change. "Set to" means the counted units minus those committed to unshipped orders, written with compare-and-set against the stock seen at preview time, never a blind `stock = x` (sales during the import would be lost, and unshipped orders would sell twice); see pricing-stock-orders.md §4 "Staff edits, stock counts, imports".
