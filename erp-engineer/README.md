# erp-engineer

A Claude skill that makes Claude build and fix the back-office bookkeeping of business systems made with AI (ERPs and back offices for shops, distributors, car dealers, pharmacies, workshops and restaurants with branches) the way a careful senior engineer and a careful accountant would agree on: every customer, supplier, cash box and stock balance explained by documents, posted documents that are never edited or deleted, a lock date that protects closed months, cheques that follow their real lifecycle, installment schedules that add up and fall on the right days, stock per branch with an average cost that doesn't rewrite last year's profit, cash shifts that are counted and locked, and a clean monthly file for the accountant. It is sized to how big the business really is.

AI usually builds the back office as screens over editable fields: `customers.balance`, `remaining`, `paid: boolean` and `cost_price`, updated read-then-write from the browser, so two receipts at the same second lose one. Posted receipts can be edited or deleted, so money disappears without a trace. A cheque counts as paid the moment it is typed in, and when it bounces someone deletes the receipt. Installments are split with `toFixed(2)` and dated with `setMonth(+1)`, so they don't add up and Jan 31 becomes Mar 3. Profit uses today's cost, stock is added when a purchase order is created, the cash drawer never matches, and anyone can type any date. This skill makes Claude **post documents instead of editing numbers, update any cached balance atomically in the same transaction, enforce immutability and the lock date in the database, keep money in integer piasters and days as calendar dates in Cairo, and snapshot cost on every sale line**.

It uses the ORM and libraries already in the project (Prisma, Supabase, raw SQL, Mongoose), leaves selling at checkout to store-engineer, gateway payments to payments-engineer, and roles and the audit log to admin-dashboard, and says "ask your accountant / your bank" where tax, cheque and financing rules apply.

## What it covers

| Area | Examples |
|---|---|
| **1. Documents and posting** | Draft → posted → cancelled for every money and stock document, posting in one transaction, a DB trigger that refuses edits and deletes of posted rows, a lock date for closed months, backdating limits, numbers per branch, type and year assigned at posting |
| **2. Balances and statements** | Customer and supplier balances as sums of an append-only ledger, atomic cache updates, receipts allocated to invoices with allocated ≤ open, statements (كشف حساب) with a running balance, aging, a nightly mismatch check, credit limits checked at posting with cheques under collection counted as exposure |
| **3. Cheques** | In hand → deposited → cleared / bounced, re-deposit, returned, endorsed to a supplier, a bounce document instead of deleting the receipt, the same cheque can't be entered twice, a daily due list |
| **4. Installments and bank financing** | Integer piasters with the remainder on the last installment, clamped month-end due dates from the start date, late derived from the Cairo date, payments to the oldest installment, reschedule as a new version, the installment price vs the cash price (when the markup is booked is the accountant's call), late fees as their own approved document, the bank as a party in financed sales |
| **5. Purchases, stock and cost** | PO with no stock effect, goods receipts with partial deliveries, supplier invoice matching, stock per branch with movements, moving average cost rounded half up, cost snapshot on sale lines, serialized items (cars) with their own cost, transfers in two steps with shortages, supplier price differences and landed cost split between stock on hand and cost of sales, supplier returns at average cost with a variance line, input VAT on purchases with the supplier's tax number |
| **6. Cash boxes, shifts and expenses** | One function for every cash movement, boxes that can't go negative, shifts opened with a counted float and closed with expected, counted and variance with a reason, then locked; expenses with a category, a box and approval above a limit |
| **7. Opening balances** | Opening stock, balances and cheques as posted documents dated the day before go-live, imported with a dry run and an external key, totals checked with the owner, then the lock date set |
| **8. Approvals and reports** | Maker-checker for discounts, overrides, refunds, write-offs and expenses (approver ≠ requester, bound to the amount and version), reports as of a Cairo date that equal a SQL sum, accountant exports with numbers that stay numbers |
| **Cars and other serialized units** | Chassis numbers normalized and unique only on the lot (a car can be bought back), reserving one car without two reps selling it, customer deposits (عربون) applied, refunded or forfeited as documents, shared and late costs per car, releasing a car only when the money is collected |
| **Banks, merges and money size** | Bank accounts with a ledger, transfers between accounts in one document, bank reconciliation, merging duplicate customers or suppliers, `bigint` amounts read safely in JavaScript, and a general ledger at Group level (with notes on fixed assets, cost centers and cash flow) |
| **Batches, units, counts and staff money** | Batches with expiry sold FEFO (expired never sold), units of measure in whole base units, stocktaking as count documents with approved adjustments, low-stock suggestions, employee advances and custody (سلف وعهد) as documents, sales commission from collected money reversed next period, and when offline selling is (not) safe |
| **Clearing, tax withheld and foreign currency** | Card, gateway, wallet and courier COD money in a clearing account settled net with the fee booked, tax withheld at source by customers (with the certificate) or from suppliers, small write-offs with approval, supplier invoices in USD or EUR with the rate kept and FX differences as documents |
| **Moving in, several companies, year-end and more** | Moving from Excel mid-year (open invoices, running installment plans, year-to-date totals, freeze and parallel run), several companies in one system with intercompany sales left out of consolidation, a year-end checklist, quotations, warranty and repair tickets, and an exception report per cashier when the owner suspects theft |

## Back-office levels

| Back-office level | For | Includes |
|---|---|---|
| **Single shop** | One shop, cash and credit customers | Customer and supplier balances and statements, receipts and payments, cash box and expenses, shift closing, stock with average cost, opening balances, monthly lock, accountant export |
| **Branches** | 2+ branches, cheques, installments, bank financing, purchases with partial deliveries | + stock per branch and transfers, per-branch numbering and boxes, PO → goods receipt → supplier invoice, cheques, installment schedules, approvals above limits, branch reports |
| **Group** | Several companies or the accountant wants full accounts in the system | + a double-entry journal posted from documents, consolidated reports, budgets |

Payroll, attendance, HR and tax filing are not part of any level: payroll, attendance and HR go to the `hr-payroll-engineer` skill, and tax filing stays with the accountant.

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "I want an ERP for my shop", "عايز حسابات للمحل والفروع", "do I need double-entry accounting?" | Picks the level, lists what to build now and the trigger for each bigger piece |
| **Build** | "عايز تقفيل وردية للكاشير، والمصروفات تتسحب من الخزنة", "add customer statements", "add cheques", "add purchase orders" | Builds the parts the request covers, in a safe order |
| **Review** | "Review the finance part before we go live", "راجع الحسابات" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "رصيد العميل مش زي كشف الحساب", "installments don't add up", "the drawer never matches", "profit changed by itself" | Fixes the cause and adds the guard that would have caught it |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **Business and branches:** one shop · 2–5 branches · a distributor · several companies
- **How customers pay:** cash and cards · on credit · cheques · installments or bank financing
- **Cash:** one drawer · cashier shifts · several boxes and a bank account
- If needed: suppliers, closing the month, the accountant's software, approval limits, where today's balances are

## Safety

- Never "fixes" a balance by editing it; corrections are documents with a reason.
- Never weakens an existing auth or permission check or the immutability trigger to make something pass.
- Never runs data changes on production (migrating balances, regenerating schedules, moving the lock date back) without the user's yes, after read-only checks, a fresh backup and a run on a copy.
- Never prints secrets or personal data (names with balances, phones, cheque and account numbers); reports counts and totals.
- Never invents bank, tax or legal rules (cheque clearing, bounced-cheque law, retention years, VAT, ETA); sends those to the accountant or the bank.
- Pushes back politely on oversized first versions (a SAP-like ERP with payroll and HR for one shop) and asks before writing files in those cases.

## The checking script

[`scripts/erp-check.mjs`](scripts/erp-check.mjs) is read-only and needs only Node (no packages). It prints file:line and short code hints, never secret or personal values.

```powershell
node "$HOME\.claude\skills\erp-engineer\scripts\erp-check.mjs" .
```

It finds:
- a balance, remaining amount or stock written from a value read earlier (`balance: c.balance - amount`, `x.balance -= y` then save, `const nb = c.balance - amount` then `balance: nb`, and in SQL functions `select balance into v` then `set balance = v - …`)
- receipts, payments, cheques, invoices, expenses or stock movements deleted (deleting drafts is allowed)
- money documents whose amount or date is updated with no "only while draft" condition (Prisma, and Supabase `.from('receipts').update(…)` with no `.eq('status', …)`)
- `toFixed` in installment or split code, `parseFloat` on money, Float money columns
- `setMonth(getMonth() + n)` for due dates (only in schedule or due-date code, not a calendar widget)
- cheques (or the sale they pay) marked cleared or paid when entered
- profit computed from a product's or car's current cost
- stock added in the same handler that creates a purchase order
- no lock date or closed period anywhere while money documents exist

Whether stored balances already differ from the documents in the real database, who may post and approve on the server, and what the bank and the accountant say can't be seen from the repo, so the script reminds you to check them.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Customer balance doesn't match the statement, and a payment is lost when two cashiers record at once (Arabic) | 7/7 | 6/7 |
| Car dealer finance review before launch (cheques, installments, profit, purchase orders) | 7/7 | 5/7 |
| Cashier shift closing and expenses from the cash box (Arabic) | 7/7 | 5/7 |
| Pushing back on "a full SAP-like ERP with payroll, HR and tax" for one phone shop (Arabic) | 6/6 | 3/6 |
| Installments that don't add up and due dates that jump | 7/7 | 3/7 |
| **Total** | **34/34** | **22/34** |

The blind grader preferred the skill's answer in all 5. Without the skill:
- The installments fix left money as `Float` and kept rescheduling inside the old rows instead of a new plan version.
- The shift build had no cash box (the shift itself was the drawer) and no second person approving large expenses.
- The pushback answer rewrote a route nobody asked about and left out average cost and opening balances.
- The review gave no line numbers and didn't ask which fix comes first.

The SQL in the references (posting and the lock-date trigger, allocation under a real two-session race, numbering, cheques, installment payments, average cost, transfers, cash shifts, expenses and approvals, opening balances, the Supabase revokes, merging accounts, reserving a car under a two-session race, deposits, costs per car, the release gate, bank transfers and reconciliation, balanced journal entries, FEFO batches with two sessions selling the last units, units of measure, stock counts with approvals, employee custody with two sessions at once, low stock, commission reversal after a bounced cheque, credit limits with uncleared cheques and two sessions at once, input VAT on supplier invoices, supplier price variances and returns split between stock and cost of sales, an installment plan with a cash price) was run on Postgres 16. The schedule split, month clamping, the money helper, chassis normalization, the cost split and the unit conversions were run in Node.

## Files

```
erp-engineer/
├── SKILL.md                                  rules, questions, back-office levels, modes, self-check
├── references/
│   ├── documents-and-balances.md             documents and states, the immutability and lock-date trigger, numbering, posting and cancelling, ledger balances, allocation, statements, aging, the nightly check, moving off an editable balance, bigint money, merging duplicate accounts, credit limits
│   ├── cheques-installments-financing.md     the cheque lifecycle and bounce documents, installment schedules (split, clamped months, Cairo dates), reschedule versions, fixing old schedules, bank financing, cash price and late fees
│   ├── stock-cash-and-reports.md             stock per branch, moving average cost, profit from snapshots, purchases and goods receipts, input VAT, price variances and supplier returns, transfers, cash boxes and shifts, expenses and approvals, nightly checks, opening balances, reports, accountant exports
│   ├── serialized-units.md                   chassis numbers and buy-backs, reserving one car, customer deposits, shared and late costs per car, release only when paid
│   ├── banks-and-general-ledger.md           bank accounts, transfers between accounts, bank reconciliation, a general ledger, fixed assets, cost centers and cash flow at Group level
│   └── inventory-and-staff-extras.md         batches and expiry (FEFO), units of measure, stocktaking, low stock, employee advances and custody, sales commission, offline selling
└── scripts/
    └── erp-check.mjs                         read-only back-office checker
```

## Install

Run these from the folder that *contains* the `erp-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\erp-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
