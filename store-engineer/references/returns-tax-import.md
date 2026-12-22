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
- **Refund amount on the server** from the order line snapshot's **`paid`** (the line after its discount share, **including its VAT** in both modes: in a VAT-added shop `unitPrice * qty` leaves the VAT out, so 3 × 100.00 with a 10.00 discount share is paid 330.60 but would refund 290.00). Refund for `qty` returned = `paid × qty / lineQty`, rounded half up, and **the last return of a line takes the remainder**, so partial returns add up to exactly what was paid. The credit note's VAT for the line is split the same way from the line's snapshot `vat`, at the line's snapshot rate. Plus the shipping line total (fee plus its VAT when VAT is added on top) only when the policy says so (shop's fault, wrong item). Cap at what was paid minus earlier refunds.
- **A partial return that breaks a threshold.** The order got free shipping, a coupon `min_order`, a quantity break or a "buy 2 get 1" offer; after the return the kept lines may no longer qualify (the common abuse: buy 2 get 1 free, return a paid one). Recompute the kept lines with `computeTotals` fed the order's **snapshot** prices, offers and coupon (not today's catalog). If they no longer qualify, refund = paid total − earlier refunds − the recomputed total of the kept lines, never more than the returned lines' `paid` and never below 0. Whether to apply this is the owner's choice: ask once; the default is to apply it and say so in the returns policy (`privacy-legal`). The credit note then shows the returned lines at their `paid` value plus the benefit taken back as its own positive line (the shipping now charged, or the discount no longer earned, with its VAT if taxable), so its total equals the refund; the accountant confirms how it is presented.

```ts
// lib/store/returns.ts. roundDiv from pricing.ts. Cumulative rounding: the last return of a line gets the remainder.
export function lineRefund(paid: number, lineQty: number, returnedBefore: number, qty: number) {
  if (!Number.isSafeInteger(qty) || qty <= 0 || returnedBefore + qty > lineQty) throw new Error('BAD_QTY');
  return roundDiv(paid * (returnedBefore + qty), lineQty) - roundDiv(paid * returnedBefore, lineQty);
}
// the same call with the line's snapshot `vat` instead of `paid` gives the credit note's VAT for that line

// keptTotal: computeTotals(kept lines, the order's snapshot prices/offers/coupon) incl. shipping it now owes
export function partialReturnRefund(o: { paidTotal: number; refundedBefore: number; keptTotal: number; returnedPaid: number }) {
  return Math.max(0, Math.min(o.returnedPaid, o.paidTotal - o.refundedBefore - o.keptTotal));
}
// lineRefund(33060, 3, 0, 1) → 11020, then lineRefund(33060, 3, 1, 2) → 22040 (= 33060)
// free shipping over 500.00: order 400 + 200 = 600.00, shipping 50.00 waived; return the 200 item → kept 400 + 50 shipping
// partialReturnRefund({ paidTotal: 60000, refundedBefore: 0, keptTotal: 45000, returnedPaid: 20000 }) → 15000
```

Tested with node (2026-12): VAT-added line 3 × 100.00, discount 10.00 → paid 330.60, refunds 110.20 + 220.40; a 100.00 line of 3 returned one at a time → 33.33 + 33.34 + 33.33 = 100.00; the line VAT 40.60 split the same way sums back to 40.60; the free-shipping case above → 150.00; still qualifying → the returned line's full `paid`; buy 1 get 1 free (2 × 100.00 paid 100.00), one returned → 0.
- Money back: online payments through `payments-engineer`'s refund flow (idempotent, confirmed by the provider); COD as cash or wallet transfer, recorded with who/when.
- Exchange = return line + new order line (stock checked atomically, price difference charged or refunded).
- A coupon is not given back on a partial return; on a full return, only if the owner decides so.
- Issue a **credit note** (see invoices) for every refunded return.

## 2. VAT (Egypt)

- Standard rate **14%** (VAT Law 67/2016, as amended); registration is mandatory above **EGP 500,000** annual taxable turnover (PwC tax summaries, checked 2026-12-13). Some goods are exempt or at other rates: the accountant decides each product's tax category; store `vat_rate` per product (default 14) instead of a global literal.
- **A rate or category change is a dated row, never an edit:** `product_vat_rates(product_id, rate numeric(5,2), valid_from date, set_by, created_at, primary key (product_id, valid_from))`, filled from what the accountant says; the rate for a day = the row with the latest `valid_from <= that Cairo date`. The order line snapshots its rate when the order is created; an invoice issued later (COD invoiced at delivery) uses the rate the accountant says applies on the tax date (ask, don't pick in code). Returns and credit notes always use the original line's snapshot rate. Tested on Postgres 16: a 14 row from 2020-01-01 and a 5 row from 2027-01-01 → 14 on 2026-12-31, 5 on 2027-01-01.
- Prices to consumers are usually shown including VAT; say so on the product page and invoice ("الأسعار شاملة ضريبة القيمة المضافة").
- Compute in integers: included → `vat = round(lineTotal * rate / (100 + rate))`; added → `round(lineTotal * rate / 100)`. Pick per line or per order, use it everywhere, and print VAT per rate on the invoice. Discounts reduce the VAT base (compute VAT after the line's discount share). Shipping: ask the accountant whether the delivery fee carries VAT; if it does, it is its own invoice line with its own VAT (`shippingLine` in [pricing-stock-orders.md](pricing-stock-orders.md) §2), and a refunded shipping fee goes back with its VAT on the credit note.
- Not registered → no VAT line on the invoice and no "tax invoice" wording.

## 3. Invoices and credit notes

```
invoices(id, number text unique, year int, seq int, order_id, kind: invoice|credit_note, ref_invoice_id,
         issued_at, seller jsonb, buyer jsonb, lines jsonb, totals jsonb, unique(year, seq))
invoice_counters(year int primary key, last_seq int not null)
```

Several companies in one system (`erp-engineer` `banks-and-general-ledger.md` §6): one series per company (taxpayer), so the counter is `invoice_counters(company_id, year, last_seq, primary key (company_id, year))`, the invoice carries `company_id` (from the order's branch) with `unique (company_id, year, seq)`, and the number includes the company's prefix.

- **Number without gaps per year**: in the same transaction that issues the invoice, `INSERT INTO invoice_counters (year, last_seq) VALUES ($1, 1) ON CONFLICT (year) DO UPDATE SET last_seq = invoice_counters.last_seq + 1 RETURNING last_seq` (creates the row for a new year; the row lock serializes issuers). Don't use a DB sequence (sequences skip numbers on rollback).
- Issue when the shop's accountant says (usually at payment for online, at delivery for COD); the snapshot holds seller name, address and tax registration number, buyer name/phone (B2B: tax number), lines (name, SKU, qty, unit price, discount, VAT rate, VAT, total), totals.
- **Never update an issued invoice** (no update route; protect it in the DB like the audit log). Corrections and returns → a credit note referencing the invoice, with negative lines. A customer's deletion request doesn't change this: issued invoices and credit notes are kept unchanged for the legal period, then handled by the retention job (`privacy-legal`'s deletion table); the order's address and contact fields not printed on an invoice are anonymized now.
- PDF rendering in Arabic needs an Arabic font and RTL; keep the PDF reproducible from the snapshot.

## 4. ETA e-invoice (B2B) and e-receipt (B2C)

What could be confirmed on 2026-12-13:
- The ETA runs an **e-invoicing** platform (SDK and docs at `sdk.invoicing.eta.gov.eg`, production portal `invoicing.eta.gov.eg`, with a pre-production environment). Documents are submitted through its API and **signed with an e-seal certificate** (CAdES-BES; hardware token or HSM).
- The ETA also runs an **e-receipt** system for sales to consumers, with its own API (`sdk.invoicing.eta.gov.eg/ereceiptapi/`): a POS/ERP authenticates and submits receipts.
- Both were rolled out **in phases by ETA decisions with lists of named taxpayers** (e-invoicing from late 2020 starting with large taxpayers; e-receipt phases continuing in 2025). Which phase covers a given shop, whether online-only stores and non-VAT-registered sellers are included, and the deadlines could not be confirmed from an official source here.

So: tell the user **"whether and when this applies depends on your tax registration and the ETA's phased lists of taxpayers; your accountant confirms whether and from when you must join"**. Don't give dates or penalties from memory. When confirmed, build it as: invoice/receipt snapshot → queued job → sign (registered setup) → submit → store the ETA UUID/status → retry with backoff → alert on rejection. Pre-production first, keys and certificates outside the repo. A specialized integrator may be cheaper than building signing yourself: ask before paid services.

**After submission (the document's life):** keep one row per submission attempt (`eta_submissions(invoice_id, attempt, submitted_at, eta_uuid, status, errors jsonb)`), never overwrite the last one.
- **Rejected or invalid:** fix the data and resubmit under the rules the accountant and integrator confirm (same internal number or a new one, what the ETA allows); never renumber or edit the issued invoice silently. The owner sees a list of rejected documents with the ETA's reason until each is resolved.
- **Issued by mistake / cancelled sale:** cancelling or rejecting an accepted document has its own flow and time window on the ETA side (check the current ETA docs and the integrator; don't state the window from memory). Past it, the fix is a credit note.
- **A credit note references the original document's ETA UUID** as well as the internal invoice id.
- **Receipts issued while offline** (POS without internet) are stored with their issue time, queued and submitted in order when the connection is back; the queue length and the oldest unsent receipt are on the owner's alerts.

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
2. **Validate each row:** SKU present and unique within the file; price and stock are numbers ≥ 0 after converting Arabic-Indic digits (`٠١٢٣٤٥٦٧٨٩` → `0-9`), Persian digits, converting `٫` to `.` (decimal point), removing `٬`, `,` and spaces as thousands separators, and rejecting a value that still has more than one `.`; category exists (or listed to create); text trimmed. **SKU, barcode and phone columns are read as text, never as numbers:** Excel drops leading zeros (`00123` → `123`) and shows long barcodes as `6.22E+12`, so take the cell's formatted text (SheetJS `sheet_to_json(ws, { raw: false })` or `cell.w`; exceljs `cell.text`; CSV is already text), reject a value containing `E+` or shorter than the column's usual length, and report two file rows that become the same SKU after cleaning (an upsert by SKU would silently give one product the other's price and stock). Tell the owner to format those columns as Text in Excel before exporting.
3. **Dry run report:** will create N, update M (show price changes, especially drops over e.g. 30%), skip K unchanged, errors E with row numbers. Nothing is written.
4. **Backup** (DB snapshot or export of affected products) before applying on production; run on staging/a copy first.
5. **Apply in batches** (e.g. 200 rows per transaction), **upsert by SKU** (Prisma `upsert({ where: { sku } })`, SQL `on conflict (sku) do update`, Mongo `bulkWrite` with `updateOne … upsert: true`), so re-running gives the same result.
6. **Report:** created/updated/skipped/errors, downloadable error rows; one audit entry per batch (`admin-dashboard`).
7. **Products missing from the file are left alone.** If the owner wants them hidden: list them, ask, then archive (`active=false`, `archived_at`), never delete (orders, invoices and returns point to them).
- Price changes from an import don't touch existing orders (they have snapshots); active carts see the new price at checkout.
- Stock in a supplier file usually means "set to", not "add": confirm which, and write a stock movement (`adjustment`, reason `import <file>`) for each change. "Set to" means the counted units minus those committed to unshipped orders, written with compare-and-set against the stock seen at preview time, never a blind `stock = x` (sales during the import would be lost, and unshipped orders would sell twice); see pricing-stock-orders.md §4 "Staff edits, stock counts, imports".
