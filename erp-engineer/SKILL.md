---
name: erp-engineer
description: Gets back-office bookkeeping right in AI-built ERPs (shops, distributors, car dealers, pharmacies, branches), sized to the business. ALWAYS use it, even for a quick question, when a customer balance doesn't match the statement, a posted receipt was edited or deleted, a bounced cheque's payment was deleted, installments don't add up or due dates jump, profit changes after a purchase, the drawer never matches at close, or the user wants customer or supplier accounts, cheques, installments, purchases, expenses or an ERP. Covers posted documents, lock dates, ledger balances, statements, bank financing, average cost, shifts, approvals, opening balances and exports. Also use for finance reviews. Not needed for checkout (store-engineer), gateway payments (payments-engineer), staff roles (admin-dashboard), payroll, HR or tax filing. Triggers include "ERP", "accounting", "cheques", "installments", "shift closing", "كشف حساب", "رصيد العميل", "شيكات", "أقساط", "مورد", "تقفيل الوردية", "الخزنة", "مصروفات", "مديونية".
---

# ERP Engineer: every balance explained by documents, nothing edited after posting

AI usually builds the back office of a business system as screens over editable fields: `customers.balance`, `remaining`, `paid: boolean` and `products.cost_price`, updated read-then-write from the browser (`balance: c.balance - amount`), so two receipts at the same second lose one; posted receipts and invoices can be edited or deleted, so money disappears without a trace; a cheque is "paid" the moment it is typed in, and when it bounces someone deletes the receipt; installments are split with `toFixed(2)` and dated with `setMonth(+1)`, so they don't add up and Jan 31 becomes Mar 3; profit uses today's cost, so every new purchase rewrites last year's profit; stock is added when a purchase order is created, before anything arrives; the cash drawer is "today's orders" and never matches; and anyone can type any date. The numbers then never match the accountant's and nobody can explain a customer's balance. This skill makes you build the back office the way a careful senior engineer and a careful accountant would agree on, **sized to how big the business really is**.

Five principles drive every decision:

1. **Every number comes from documents.** Customer, supplier, bank, cash box and stock balances are sums of append-only document lines (invoice, receipt, credit note, cheque events, goods receipt, transfer, expense, opening balance). A cached balance is updated **in the same transaction** with an atomic increment and checked nightly against the sum.
2. **Draft, posted, cancelled.** Drafts have no effect. Posting is one transaction with all its effects. **Posted documents are never edited or deleted**, only cancelled or corrected by a new document. A lock date closes a period.
3. **Money in integer piasters (`bigint`: `int` overflows at 21,474,836.47 EGP), days as calendar dates, one rounding rule.** Splits put the remainder on the last part; due dates are `date` values from a clamped add-month; "today" is the Cairo date.
4. **Who did it is part of the record.** Posting, cancelling, approvals above limits (maker-checker), backdating and lock-date changes are permission-checked on the server and audited.
5. **Size it to the business.** One shop needs customer and supplier balances, a cash box and expenses, stock with average cost and a monthly export for the accountant, not a full general ledger, payroll and consolidated statements. A double-entry journal comes when the business or its accountant needs it; until then, export clean documents to the accountant's own software.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "I want an ERP / accounting for my shop or branches", "what does the back office need", "do I need a general ledger" | Ask, pick the back-office level, list what to build now and the trigger for each bigger piece |
| **Build** | "Add customer accounts and statements / cheques / installments / purchases / transfers / shift closing / expenses / opening balances / an accountant export" | Map what exists, build following the matching reference, then the self-check |
| **Review** | "Review the finance part before we go live / راجع الحسابات" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "The balance doesn't match the statement", "a payment disappeared", "the bounced cheque mess", "installments don't add up / dates jump", "profit changed by itself", "the drawer never matches", "stock arrived twice / never arrived" | Find the cause, fix it, add the guard (atomic update, trigger, test) that would have caught it |

For a small change (one more expense category, one more report column) keep it light: use the existing documents and posting function, done.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Stack:** Next.js route handlers / server actions, Express/Nest; Prisma, Drizzle, Supabase (`rpc`, SQL in `supabase/migrations`), raw `pg`, Mongoose.
- **Balances:** columns named `balance`, `remaining`, `due`, `credit`, `paid`, `outstanding`; how they change (`findUnique` then `update({ balance: x.balance - … })`, `{ increment }`, SQL `balance = balance - $1`, Mongo `$inc`); whether a statement is computed from documents or from the field.
- **Documents:** invoices, receipts/payments, credit notes, supplier invoices, expenses, transfers, goods receipts: is there a `status` (draft/posted/cancelled), a `document_date` separate from `created_at`, a number assigned at posting, `.delete(`/`deleteMany` or edit routes on posted rows, a lock date or closed period anywhere.
- **Cheques and installments:** cheque tables and statuses, what a bounce does; schedules built with `toFixed`, `setMonth`, float columns; reschedule code.
- **Stock and cost:** one `stock` number or per branch, `stock_movements`, where stock increases (PO created vs goods received), `cost_price` used in profit reports, transfers.
- **Cash:** cash box, shifts, expenses, which payment methods count as cash.
- **Who can do what:** server-side role checks on posting, cancelling, backdating, discounts, refunds and expenses (fixes belong to `admin-dashboard`; flag open money routes as top risks).
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## ERP profile` (and `## Store profile`, `## Admin profile`, `## Payments profile`). If it exists, use it and skip Step 2.

Then run [`scripts/erp-check.mjs`](scripts/erp-check.mjs) (read-only, Node only). It gives candidates, not verdicts: read the code behind each one.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan and Review: ask first. Build and Fix with a concrete request: **state your assumptions in one line and build**, then ask what to adjust. Fix: if the cause is visible (read-then-write balance, deleted receipts, `toFixed` splits), **say it and fix it first**.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; "Other" is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line.

Pick the most useful 4 from this pool:

1. **Business and branches** — "What is the business, and how many branches or stores?" Options: One shop · 2–5 branches · A distributor with warehouses · Several companies
2. **How customers pay you** — "Which ways do customers pay besides cash?" Options: Cash and cards only · On credit with a monthly statement · Cheques · Installments or bank financing
3. **Suppliers** — "How do you buy from suppliers?" Options: Pay cash on delivery · On credit with their invoice later · Purchase orders and partial deliveries · Cheques to suppliers
4. **Cash** — "How is cash handled?" Options: One drawer, the owner counts at night · Cashier shifts with a count at close · Several cash boxes and a bank account · Help me decide
5. **Closing the month** — "Does an accountant close the month or file VAT from these numbers?" Options: Yes, monthly · Yes, yearly only · No accountant yet · Not sure
6. **Accountant's software** — "What does your accountant want from the system?" Options: An Excel export per month · Their own accounting software (which one?) · Full accounts inside this system · Not sure
7. **Approvals** — "Who may give discounts, refunds or pay expenses above a limit?" Options: Owner only · Owner and branch managers · Limits per role · No limits yet
8. **Moving in** — "Where are today's balances and stock?" Options: Excel sheets · Paper notebooks · Another program · Starting from zero

If the user can't be asked or doesn't know: state the assumed answers in one line and continue. Assume **one company in `Africa/Cairo`, the branches the code shows, customers on credit with statements, cash + cards (cards never enter the drawer), suppliers on credit, moving average cost (serialized items carry their own cost), a monthly lock date set by the owner after the accountant's close, backdating up to 3 days without approval, discounts above 10% or 500 EGP and expenses above 500 EGP need the owner or a manager, a monthly Excel export for the accountant, money in integer piasters, Back-office level Single shop (Branches if there are 2+ branches or cheques/installments)**.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## ERP profile
- Back-office level: Single shop | Branches | Group   (decided YYYY-MM-DD)
- Business: mobile phone shop / distributor / car dealer / pharmacy / workshop / restaurant; branches: ALX, CAI
- Documents: invoice, receipt, credit note, supplier invoice, supplier payment, expense, transfer, goods receipt, opening
- States: draft → posted → cancelled (reversal); posted is immutable (DB trigger); numbers per branch/type/year at posting
- Balances: party_ledger (append-only) + cached balance updated in the posting transaction; nightly mismatch check
- Payment methods: cash, card (not cash), cheques (lifecycle), own installments (schedule versions), bank financing (bank is a party)
- Cost: moving average per branch, round half up, unit_cost snapshot on sale lines; cars by chassis carry their own cost
- Lock date: set monthly by owner after the accountant's close; backdating > 3 days needs a manager; both audited
- Approvals: discount > 10% or > 500 EGP, refunds, expenses > 500 EGP, write-offs → manager; approver ≠ requester
- Accountant: monthly Excel export (documents, Cairo dates, plain numbers); tax filing by the accountant
- Always use the `erp-engineer` skill when changing balances, documents, cheques, installments, purchases, stock per branch, cost, cash boxes, expenses or accountant reports.
```

---

## Step 3 — Pick the back-office level

Sized by **branches, payment methods and who reads the numbers**, not by how big the app wants to look. Write it as `Back-office level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Single shop: every customer and supplier balance is the sum of its invoices and receipts, so the statement always matches the screen; nothing posted can be edited or deleted, only corrected by a new document; the drawer is counted at every close; and your accountant gets a clean monthly file"); never the bare label.

| Back-office level | When | What it includes |
|---|---|---|
| **Single shop** | One shop or one company with one place, cash and credit customers | Customers and suppliers with balances and statements, receipts and payments, cash box and expenses, shift closing if there is a cashier, stock with average cost, opening balances, monthly lock date, accountant export |
| **Branches** | 2+ branches or warehouses, cheques, installments or bank financing, purchases with partial deliveries | Single shop + stock per branch and transfers, per-branch numbering and cash boxes, PO → goods receipt → supplier invoice, cheques, installment schedules and bank financing, approvals above limits, branch reports |
| **Group** | Several companies, many branches, or the accountant wants full accounts inside the system | Branches + a double-entry journal posted from documents (chart of accounts; each document posts balanced lines), consolidated reports, budgets |

Name the trigger that moves the level up (e.g. "when you open a second branch or start taking cheques, it becomes Branches; when you add a second company or your accountant asks for the full accounts inside the system, Group"). Payroll and HR are not part of any level: say so and send them to `product-manager` as a separate decision (often a ready-made payroll tool).

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Documents, posting, the lock date, numbering, balances, allocation, statements and the nightly check are in [references/documents-and-balances.md](references/documents-and-balances.md); cheques, installment schedules and bank financing in [references/cheques-installments-financing.md](references/cheques-installments-financing.md); purchases, stock per branch, cost and profit, cash boxes, shifts, expenses, approvals, opening balances, reports and exports in [references/stock-cash-and-reports.md](references/stock-cash-and-reports.md); cars and other serialized units (chassis numbers, reservations and deposits, costs per car, release when paid) in [references/serialized-units.md](references/serialized-units.md); bank accounts, transfers, bank reconciliation and the Group-level general ledger (with fixed assets, cost centers and cash flow) in [references/banks-and-general-ledger.md](references/banks-and-general-ledger.md); batches and expiry, units of measure, stocktaking, low stock, employee advances and custody, sales commission and offline selling in [references/inventory-and-staff-extras.md](references/inventory-and-staff-extras.md). **Read the matching reference before writing code.**

### 1. Documents, posting, lock date and numbering

**Why:** an edited or deleted posted receipt makes money disappear without a trace, and a backdated document changes a month the accountant already filed.

**Do:** every money or stock document is **`draft → posted → cancelled`**. Drafts are editable and have no effect. **Posting is one transaction** (a SQL function or `$transaction`): number, ledger rows, cached balance, stock or cash. **Posted rows are immutable, enforced by a DB trigger**: no update except `posted → cancelled` with a reason (which writes reversal rows dated today), no delete. A **`lock_date`** setting, enforced in the same trigger, refuses inserts dated on or before it and any cancel in the closed period; corrections are new documents in the open period. `document_date` (Cairo business day) is separate from `created_at`; backdating more than N days needs a permission and is audited. **Numbers per (branch, document type, year)** from a counter row updated in the posting transaction (`RCV-ALX-2026-000123`), assigned only at posting; a cancelled document keeps its number. **Sales invoices, credit notes, VAT and ETA belong to `store-engineer` with its one number series**: the back-office `invoice`/`credit_note` document links to it (`source_invoice_id`), reuses its number and carries its gross total including VAT; the counter numbers only back-office types (receipts, supplier documents, opening, cheque bounces, expenses). Ledger tables are insert-only. **On Supabase the tables and functions are reachable from the browser:** RLS on every table with no client policies, execute on the functions revoked from `public`, `anon` and `authenticated`, and the functions called only from server code over a server-only connection (or taking the user from `auth.uid()` and the role from a staff table, never from a parameter).

**Verify:** updating or deleting a posted receipt fails in the DB; a receipt dated in the locked month is refused; two posted invoices in one branch get consecutive numbers with no gaps after a failed posting.

### 2. Customer and supplier balances, receipts, allocation, statements, aging

**Why:** `balance = balance - amount` computed in JavaScript loses one of two receipts posted at the same second, and an edited invoice leaves the balance stale, so the statement never matches the screen.

**Do:** **a balance is the sum of an append-only ledger** (invoice +, receipt −, credit note −, bounced cheque +, opening ±; for suppliers the mirror). Any cached `balance` is updated **in the posting transaction with an atomic increment** (`{ increment }`, `balance = balance + $1`, `$inc`), never read-then-write, and a **nightly job lists mismatches** (never overwrite silently). Receipts are **allocated** to invoices in `allocations(receipt, invoice, amount)` with **allocated ≤ open amount checked inside a transaction that locks both rows**; "paid / partly paid" is derived from open amounts, never a stored `paid: boolean`. The **statement (كشف حساب)** is the ledger with a running balance between two Cairo dates, starting from the balance before the first date, and ends at exactly the screen balance. **Aging** buckets by due date as of a Cairo date. **Money columns are `bigint`** (Prisma `BigInt`); node-pg returns `int8`, `SUM` and `COUNT` as strings and `JSON.stringify` throws on `BigInt`, so convert once at the API boundary with one tested helper. **A customer deposit (عربون) is a posted receipt that leaves the customer in credit**, never revenue: applied to the invoice on sale, or closed by a refund or an approved forfeit document. **Duplicate customers or suppliers are merged** by one owner-only transaction that re-points every reference to the kept account, keeps the duplicate inactive with `merged_into`, and checks both balances; never by deleting the duplicate.

**Verify:** two receipts posted in parallel for one customer both count; the statement's last line equals the customer screen; an allocation larger than the open amount is refused.

### 3. Cheques

**Why:** marking a sale paid when a cheque is typed in, then deleting the receipt when it bounces, erases the history and often never reopens the debt.

**Do:** cheques have a lifecycle **`in_hand → deposited → cleared / bounced`**, plus re-deposit, returned, endorsed to a supplier, each change a conditional update with an append-only event row. The receipt lowers the customer's balance ("under collection"); **it counts as bank cash only when cleared**. **A bounce posts a `cheque_bounce` document** (+ to the customer, a bank fee only if agreed); the receipt is never deleted or edited. Unique `(bank, drawer account, cheque number)` stops double entry. A replacement cheque is a new cheque linked to the old one. Endorsing moves the cheque, not cash. A daily due list by the Cairo date. Clearing times, fees and the law on bounced cheques: **ask the bank or the accountant; don't state them**.

**Verify:** bounce then re-deposit then clear leaves the receipt untouched and the statement showing every step; a second bounce of the same event is refused; the same cheque can't be entered twice.

### 4. Installments and bank financing

**Why:** `toFixed(2)` parts don't sum to the price, `setMonth(+1)` turns Jan 31 into Mar 3, and editing paid rows on reschedule rewrites what the customer already paid.

**Do:** generate schedules **on the server in integer piasters, remainder on the last installment**; due dates are `date` columns from a **clamped add-month computed from the start date** (Jan 31 → Feb 28/29 → Mar 31), never chained; "late" is **derived** (`due_date < cairo today` and unpaid), not a cron flag. Payments are receipts applied **oldest installment first**. **Reschedule or early payoff closes the old plan version and creates a new one** for the unpaid amount; paid rows are never edited (a trigger refuses it); one active plan per sale. **Bank financing:** the customer owes the down payment; the bank is a party that owes the financed amount minus its commission, recorded when the bank approves; the customer's monthly payments to the bank are not the dealer's schedule. How the commission is booked: **ask the accountant**.

**Verify:** 100,000.00 EGP in 3 and in 7 parts sums exactly; a schedule starting Jan 31 gives Feb 28 (Feb 29 in a leap year) then Mar 31; a reschedule leaves paid rows unchanged.

### 5. Purchases, stock per branch, transfers, cost and profit

**Why:** stock added when a PO is created is stock that never arrived; profit from today's `cost_price` changes last year's profit with every purchase; a transfer done as two browser updates loses stock.

**Do:** **a PO has no stock effect**; stock and average cost change **only on a posted goods receipt** (partial receipts, `received ≤ ordered`); the supplier invoice is matched against received quantities and PO prices, differences go to approval. Stock lives in `stock(item, branch)` with `qty >= 0` and an append-only `stock_movements`; **the branch comes from the server-side session**. **Moving average cost in integer piasters, round half up**, updated in the same statement as qty; **every sale line snapshots `unit_cost`** and profit is computed from snapshots. Serialized items (a car by chassis) carry their own cost (purchase + customs, repairs, transport as cost documents). A **transfer is one document**: send = conditional decrement at the source + in transit; receive = increase at the destination for what arrived, shortage recorded with a reason, at the transferred cost. Selling at checkout stays with `store-engineer`'s atomic path, which calls this stock decrement for the branch and snapshots the cost it returns; its reservations are not stock movements.

**Serialized units (cars):** the chassis number is normalized on the server (trimmed, uppercase, no spaces) and **unique only among units on the lot** (partial unique index), so a car sold and bought back is a new row. Reserving and selling one car are **conditional updates** with the expiry derived from `reserved_until`, so a car reserved for one customer can't be sold to another. A cost that arrives after the sale posts as a **cost-of-sales adjustment in the open period**, never into the sale's snapshot; a shared bill is split in piasters with the remainder on the last car. **The car is released only when the server sees it paid** (cash, received transfers and cleared cheques; not cheques in hand) or with an approved override.

**Batches, units, counts:** batch-tracked items (pharmacy, food) keep stock per (item, branch, batch) with a calendar `expiry_date`; **a sale picks FEFO on the server with the stock row locked and never sells an expired batch** (Cairo date), and returns go back to their batch. **Units of measure** are integer factors to one integer base unit; a quantity that isn't a whole number of base units is refused, and lines snapshot unit and factor (a factor is never edited). **Stocktaking is a count document** (open → counted → posted) that compares the count with the system quantity at the moment it is entered, so sales during the count aren't losses, and posts `adjustment` movements (approval above a value), never an edit of `stock`. A daily low-stock list suggests max − on hand − on order; **never an automatic PO**. Offline selling: see the reference; default is don't.

**Verify:** creating a PO changes no stock; a purchase at a new cost leaves last month's profit report unchanged; sending 10 and receiving 9 records one shortage and stock matches the movements.

### 6. Cash boxes, shifts and expenses

**Why:** "cash = today's orders" ignores the float, cash refunds, expenses and card payments, so the close never matches, and an editable closed shift hides theft.

**Do:** every cash box has an append-only movements ledger and a cached balance that **can't go negative**; **every** cash sale, cash refund, cash receipt, expense, payout and bank deposit goes through one function linked to the box and the open shift. **Open a shift with a counted float.** **Close:** the cashier enters the counted cash; the system stores **expected (float + movements), counted and the variance with a reason**, posts the over/short, and **locks the shift** (corrections in the next shift). Cards and wallets never enter the drawer. **Expenses** are documents with a category, the box they came from, an optional private receipt photo, and **approval above a limit**. One open shift per box, and while it is open every movement of that box goes into it. A driver's cash handover (`store-engineer`'s own delivery) enters the open shift as a `driver_handover` movement in the same transaction as the driver's ledger row. **Bank accounts are money accounts with the same ledger**; a transfer between accounts is one document with two sides (in transit when cash is carried), never an expense plus an income; **reconciliation** matches imported statement lines to movements in a matches table and never edits posted rows. **Employee advances and custody (سلف وعهد) are documents against the employee as a party, never expenses**; custody is settled by cash back or expense receipts (category and expense approval limits), each capped at what is open; a payroll deduction repays advances only; open custody never goes above the employee's limit, the first custody included (checked with the employee's row locked).

**Verify:** a close with a variance and no reason is refused; editing a closed shift fails; an expense larger than the box is refused; the Z report reproduces from the rows.

### 7. Opening balances and moving from Excel

**Why:** typing `stock = 37` and `balance = 12,500` at go-live leaves no document behind them, so statements, average cost and movements never reconcile, and a re-import doubles them.

**Do:** import opening stock (qty and unit cost per branch), customer and supplier balances and cheques in hand as **posted `opening` documents dated the day before go-live**, through `store-engineer`'s dry-run import pattern (preview → validate → dry run → batches → report), **idempotent by an external key**. **Check the totals with the owner** against the old sheet, then **set the lock date to that day**.

**Verify:** running the import twice changes nothing the second time; total receivables, payables and stock value equal the sheet's totals.

### 8. Approvals and reports that match the documents

**Why:** a cashier who can approve their own discount, or a report that doesn't equal the documents, makes every number arguable.

**Do:** discounts, price overrides, refunds, write-offs, expenses and cheque cancellations **above per-role limits create an approval request**; nothing moves while it is pending; **the approver can't be the requester** (server and DB check); the approval is **bound to the amount and the document version** (an edit voids it); a manager PIN is recorded as that manager's approval; both ids are audited (`admin-dashboard` owns roles and the audit log). **Reports are queries over posted documents as of a Cairo date** and equal a hand-written SQL sum. **Accountant exports** list documents with `YYYY-MM-DD` Cairo dates and amounts as plain numbers; keep negative amounts numeric and follow `admin-dashboard`'s export rules (formula-injection prefix only on text cells, who may export). A double-entry journal only at Group level or when the accountant asks: one mapping table from document type to accounts, lines written only by posting, every entry balanced (a deferred constraint trigger), and the balance sheet includes the current period's profit. **Cost and margin are hidden by role in every output** (API, search, audit diffs, prints, exports), not only on screen; `admin-dashboard` owns that rule. **Sales commission** is computed from collected (allocated) receipts with dated rates, stored per period, and a cancelled receipt or bounced cheque becomes a negative line in the next period; paying it is an expense or payroll document. Fixed assets, cost centers and a cash flow statement are Group level and the accountant's call.

**Verify:** self-approval is refused; editing an approved draft requires a new approval; the month's receipts total in the export equals the SQL sum for that month.

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3.
2. Propose what to build for this level only (typically: documents with draft/posted/cancelled and the trigger, ledger balances and statements, receipts with allocation, cash box with shifts and expenses, stock with average cost, opening balances, the lock date, the accountant export), and the trigger for each bigger piece (branches and transfers, cheques, installments, approvals, a journal).
3. Offer to save the profile. Hand the selling side to `store-engineer`, gateways to `payments-engineer`, roles and the audit log to `admin-dashboard`, a complex data model to `system-designer`.

### Build
1. Step 1 and the profile (offer it if missing; for a concrete request, state assumptions in one line and continue).
2. Read the matching reference; build **only the parts the request covers**, in this order: integer money and Cairo dates → documents with states and the immutability/lock trigger → posting function (numbers, ledger, atomic cache) → the feature (allocation, cheques, schedule, receipt, transfer, shift, expense) → nightly check → report or export. Use the ORM and libraries already in the project; **don't switch libraries or rewrite unrelated screens**.
3. Run `scripts/erp-check.mjs` again, then the self-check. Give `qa-engineer` the cases (two receipts at once, edit/delete of a posted document, a date in the locked period, a bounce, the 3- and 7-part split and Jan 31, a shift close with a variance, a transfer with a shortage, an import run twice).
4. Tell the user what's left outside the code: the lock date and who may move it, approval limits, expense categories, the accountant's export format, entering opening balances.

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/erp-check.mjs`](scripts/erp-check.mjs), then read the real code behind each finding (the script can be wrong). Don't report what is already done right: a correct ledger or an atomic increment goes under **Already fine**, with at most one Low hardening line.
3. Report in the user's language:
   - **Profile** (2–4 lines: stack, business, payment methods, back-office level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = harm × likelihood: money routes with no server-side permission check are Critical; read-then-write balances, deleting or editing posted receipts, cheques that count as paid on entry or deleted on bounce, stock added on PO creation, no lock date while an accountant files from the numbers are High; installment rounding and month-end dates, profit from current cost, shifts editable after close, expenses with no box or approval are Medium; numbering style, wording and missing reports are Low.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
- **Balance doesn't match the statement / a receipt got lost:** explain both causes (read-then-write race; edits and deletes not reflected); move to the ledger with an atomic cache update in the posting transaction; replace edit/delete with cancel by reversal; **first run a read-only query listing customers whose stored balance differs from their documents** and show counts, then fix data only with the user's yes (corrections are documents, never an edit of `balance`); add a test with two parallel receipts.
- **Bounced cheque handled by deleting the payment:** add the cheque lifecycle and the bounce document; list the cheques whose receipts were deleted (from backups or the audit log) for the owner; never recreate history unasked.
- **Installments don't add up / dates jump:** integer piasters with the remainder on the last part, clamped add-month from the start date, `date` columns; reschedule as a new version; **read-only check of existing schedules first** (sums vs totals, drifted dates), fix only unpaid rows of affected plans with the user's yes.
- **Profit changed by itself:** snapshot `unit_cost` on sale lines and compute profit from snapshots; old sales without a snapshot get the best known cost once, with the owner's yes, and are labelled estimated.
- **Stock that never arrived:** move the stock effect from PO creation to goods receipt posting; list items whose stock came from unreceived POs for the owner.
- **Drawer never matches:** shifts with a counted float, every cash event through the box function, cards excluded, close with expected/counted/variance, locked after close.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `production-debugger`, `code-quality`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` has no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS or WhatsApp, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the weekend is Friday and Saturday; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns back-office bookkeeping: money and stock documents and their posting, the lock date and document numbering, customer and supplier balances, receipts, allocations, statements and aging, cheques, installment schedules the business runs itself and bank financing records, purchases and goods receipts, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances, which money actions need approval and their limits, and reports and exports that must match the documents. Selling (cart, checkout totals, stock reservation and the atomic decrement at sale time, coupons, shipping, returns, sales invoices, VAT and ETA e-receipts, product import) stays with `store-engineer`, and a business with a shop and a back office uses both; payment gateways, payment webhooks, online refunds and provider installments (valU and similar) with `payments-engineer`; staff roles, permission checks on back-office screens, the audit log and export safety with `admin-dashboard` (this skill decides which actions need which permission or approval); legal pages and personal-data rules with `privacy-legal`; tax filing with the user's accountant; payroll and HR are out of scope (plan them with `product-manager`). Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, order and payment states, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS and WhatsApp messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; a store's selling logic: cart, prices and totals, stock, coupons, shipping, order states, returns and invoices to `store-engineer` (a business with a shop and a back office uses both); a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never "fix" a balance by editing it.** Corrections are documents (credit note, debit note, adjustment, opening) with a reason, dated in the open period. Never overwrite a cache to make the nightly check pass.
- **Never weaken an existing auth or permission check** to make posting, cancelling or approvals work (no removed guard, no disabled RLS, no service-role key in the browser, no money route opened to any signed-in user). Never weaken tests or disable the immutability trigger to make something pass.
- **Never run destructive commands or data changes on production without the user's yes** (migrating balances, regenerating schedules, merging customers, moving the lock date back, deleting rows). Show what will change (counts and totals, no names) first; **run read-only checks, take a fresh backup and try it on a copy first**.
- **Never print secrets or personal data** (env values, keys, customer names with balances, phones, national IDs, cheque or account numbers). Mask them (`+2010•••••123`, cheque `••••23`); report counts and totals instead.
- **Never invent bank, tax or legal rules** (cheque clearing times, what the law says about bounced cheques, record retention years, VAT filing, ETA e-invoice details). Say "ask your accountant / your bank, and check current rules"; invoice and VAT snapshots and ETA e-invoices belong to `store-engineer`.
- **Push back politely** on oversized setups for a small business (a full SAP-like ERP, double-entry accounting, financial statements, payroll, HR and tax filing for one shop): explain what it needs now and the trigger for the rest, offer the right-sized version **as a plan, and ask before writing files**. Payroll and HR are out of scope for this skill; tax filing is the accountant's job.
- **Ask before** paid tools or services (accounting software, e-invoicing providers, paid plugins).
- **Stay inside the request.** Build what was asked, plus only what that part can't be safe without. A first build needs: integer piasters, documents with draft/posted/cancelled for the documents it touches, the immutability and lock-date trigger, posting in one transaction with an atomic cache update, Cairo dates. Next steps unless asked or already present: cheques, installments, approvals, transfers, journal, budgets, reports beyond the one asked. Other gaps go in a short "next steps" list, not into the files.
- **Don't break the screens that call what you change.** Adding a required field or changing what a function or route returns means updating every caller in the project in the same change, or keeping the old shape working until the UI is updated; if the UI files aren't in the project, make new fields optional and say which calls must send them. If a route you touch can run twice at once (two receipts, a double post, a double close), fix that too or name it as the first next step.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`, the script's name); say what to do instead.
- Explain each step in one line a non-expert understands ("now the balance is the sum of the invoices and receipts, so the statement and the screen can never disagree, and a mistake is fixed by a new receipt, not by erasing the old one"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Money in integer piasters (`bigint` for amounts, totals and balances; or an existing `numeric`), never `Float`; no `toFixed` or `parseFloat` on stored money; `bigint` and string sums converted once at the API boundary; one rounding rule (half up) stated
- [ ] Serialized units: normalized chassis number unique on the lot; reserve and sell by conditional update; deposits as receipts; late costs as adjustments; release only when collected or approved
- [ ] Every document touched has draft/posted/cancelled; posting is one transaction; posted rows can't be updated or deleted (DB trigger); cancel writes reversal rows with a reason
- [ ] Lock date enforced in the DB on inserts, cancels and ledger rows; who may move it is permission-checked and audited; backdating limited
- [ ] Balances come from append-only ledgers; caches change only with atomic increments in the same transaction; a nightly mismatch check exists
- [ ] Allocations check allocated ≤ open inside a transaction that locks the rows; no stored `paid: boolean`
- [ ] Cheques follow the lifecycle; a bounce is a document, never a delete; unique cheque key
- [ ] Schedules sum exactly; due dates are `date` from a clamped add-month from the start; late is derived; reschedule is a new version
- [ ] Stock per branch with movements; PO has no stock effect; average cost round half up; `unit_cost` snapshot on sale lines; transfers as one document
- [ ] Batches: FEFO on the server, expired never sold, returns to their batch; integer base units with snapshotted factors; counts post adjustments with approval; advances and custody are employee documents, not expenses; commission from collected receipts, reversed next period
- [ ] Shifts open with a count, close with expected/counted/variance and lock; boxes can't go negative; expenses have a category, a box and approval above a limit
- [ ] Opening balances are posted documents, imported idempotently, totals checked, lock date set
- [ ] Approver ≠ requester, bound to amount and version; reports equal a hand-written SQL sum as of a Cairo date; exports keep numbers numeric
- [ ] Tests for the risky paths exist or were handed to `qa-engineer`; existing callers still work; races in touched routes fixed or named
- [ ] No secrets or personal data printed; no invented bank, tax or legal rules; production data changes only with the user's yes
- [ ] Back-office level explained in plain words; profile offered; next steps listed, not built
