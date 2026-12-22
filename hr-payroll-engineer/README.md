# hr-payroll-engineer

A Claude skill that makes Claude build and fix the attendance, leave and payroll parts of HR apps made with AI (for small and medium employers, Egypt first; the structure works elsewhere) the way a careful senior engineer and a careful payroll accountant would agree on: fingerprint punches imported once and counted on the right work day, leave balances you can explain day by day, salaries calculated from rule tables the accountant fills and signs, payroll runs that are locked once paid and corrected by adjustment runs, bank salary files that can't pay anyone twice, and salaries that only the people who need them can see. It is sized to how big the employer really is.

AI usually builds payroll as a salary column and a formula. Salary is a `Float`. This year's tax bands are a `TAX_BRACKETS` constant that someone edits in January, silently changing every past payslip. A joiner is prorated with `salary / 30 * daysWorked`, so a February hire is underpaid, a leaver on the last day loses two days and a long unpaid absence makes pay negative. A bonus is taxed ×12 as if it came every month. The payroll is recalculated after the bank paid it, "regenerate bank file" builds a second file and some people are paid twice, the same HR user changes an IBAN and approves the run, and `/api/employees` returns everyone's salary. Punches are stored in device local time, imported twice, and a night shift is split across two days. This skill makes Claude **keep every legal value as a dated rule row with a source (never from memory), compute in integer piasters with one rounding rule, treat the payroll run as a document with states and a lock, put two people on salary and bank-detail changes, and reserve and store every bank file**.

It uses the ORM and libraries already in the project (Prisma with MySQL or Postgres, Supabase, raw SQL), leaves the payroll journal and employee advances to erp-engineer, roles and the audit log to admin-dashboard, and says "ask your accountant or lawyer" wherever a tax, insurance or labour-law value is needed.

## What it covers

| Area | Examples |
|---|---|
| **1. Employees and salary packages** | Legal entities with their zone, original hire dates, effective-dated salary packages with typed components, maker-checker on salary changes, documents with expiry dates, daily, hourly and part-time pay types |
| **2. Attendance and shifts** | Punches as UTC instants converted with the entity's IANA zone, device imports that are idempotent by device, user and raw device time, time-attendance devices over a USB file, a LAN agent, device push or the vendor's server (the raw log, never the summary; never cleared from code; push from registered serials only), a dated device-user map, night shifts assigned to their work day by the shift window, exceptions for HR instead of guesses, absences as candidates HR confirms (a device that recorded nobody is an incident, not an absence), approved overtime and corrections, holiday calendars and Ramadan hours per entity, fingerprint templates kept on the device |
| **3. Leave ledger** | Balances as an append-only ledger in hundredths of a day by origin year, cumulative accrual, oldest year used first, cancel restoring the exact buckets, accrual jobs that can't run twice, opening balances at go-live, negative balances only where the policy allows |
| **4. The payroll engine and its rules** | Dated rule rows with source, worked example and sign-off (no overlaps, frozen once used), tenant-accepted assumptions for open method questions, gross-to-net as ordered steps, half away from zero, proration capped and floored, bonuses by the marginal or year-to-date method, variable pay from approved input sheets keyed on the file's hash (a corrected sheet replaces the old one), gross-up that finds the minimum gross across cliffs, deductions with caps and carry-forward instead of a negative net |
| **5. The run, payslips and confidentiality** | Draft → calculated → approved → released → paid → locked, payslips locked after calculation, one regular run per entity, pay type and period, off-cycle runs with monthly limits across all runs, stale payslips when inputs change, parallel runs that are never paid, preparer ≠ approver, completeness checks, adjustment runs with difference lines against everything already booked for the month, payslip PDFs frozen at release with a hash, salary hidden by role in APIs, exports and logs |
| **6. Payouts and bank files** | Bank-detail changes with a second approver and a cut-off, files only from released runs, bank details frozen at approval, payees and split payouts, held payslips, stored bytes and hash with identical re-download, void with a reason and a second approver, control totals, cash sheets with signatures, returned salaries re-issued for the settled amount |
| **7. Statutory outputs, go-live and leaving** | A compliance calendar whose obligations and deadlines the accountant writes, a January checklist, year-to-date figures for a mid-year start, a parallel run where variances are explained, and a final settlement worksheet signed by the accountant |

## Payroll levels

| Payroll level | For | Includes |
|---|---|---|
| **Few staff** | Under about 20 people, fixed salaries, one company | Effective-dated salaries, a simple attendance import and a leave balance, dated rule rows, the run with its lock, payslips, a cash sheet or simple bank list, salary hidden by role |
| **Company** | 20+ people, devices or shifts, a bank file | + attendance import and shifts, the leave ledger, adjustment runs, maker-checker on salary and bank details, bank files with reservation and void approval, control totals, the statutory calendar, final settlements |
| **Multi-entity** | Several companies or countries, or a payroll bureau | + rules, calendars, zones and filings per entity, tenant isolation tested on every query and job, group reports |

Recruitment, performance reviews, training and a mobile app are separate decisions, not part of any level.

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "I want payroll for my company", "عايز سيستم HR ومرتبات" | Picks the level, lists what to build now, the trigger for each bigger piece, and the rule values to get from the accountant |
| **Build** | "عايز حضور وانصراف بالبصمة ومرتبات", "add leave balances", "add the bank salary file" | Builds the parts the request covers, in a safe order |
| **Review** | "Review our payroll before the first run", "راجع المرتبات" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "الموظف الجديد مرتبه طلع أقل", "a salary came out negative", "someone was paid twice", "punches are doubled" | Fixes the cause and adds the guard that would have caught it |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **Headcount and companies:** under 20 · 20–200 · several companies · several countries
- **Attendance source:** fingerprint or face devices (USB only or networked) · mobile check-in · Excel · none
- **Paying salaries:** bank file · cash with a signed sheet · payroll cards or wallets · a mix
- If needed: pay cycle and cut-off, shifts, leave policy, who gives the rule values, when and from where you move in

## Safety

- Never states a tax, insurance, minimum-wage, overtime, leave or end-of-service value from memory; they are dated rows from the accountant or lawyer, and examples are labelled "example values, not real rates".
- Never "fixes" a paid payroll by editing it; corrections are adjustment runs.
- Keeps salary, bank and ID data confidential: hidden by role, masked in logs and exports, bank changes with a second approver.
- Never weakens an existing auth or permission check, a lock trigger or a test to make something pass.
- Never changes production data (duplicate punches, balances, adjustment runs, voids) without the user's yes, after read-only checks, a fresh backup and a run on a copy; never contacts employees, the bank or an authority itself.
- Never prints secrets or personal data; reports counts and totals.
- Pushes back politely on oversized first versions (recruitment, reviews, a mobile app and every country for a few small companies) and asks before writing files in those cases.

## The checking script

[`scripts/hr-check.mjs`](scripts/hr-check.mjs) is read-only and needs only Node (no packages). It prints file:line and short code hints, never secret or personal values.

```powershell
node "$HOME\.claude\skills\hr-payroll-engineer\scripts\hr-check.mjs" .
```

It finds:
- salary and pay fields as `Float`/`double`, `parseFloat` on pay, `toFixed` on pay amounts
- tax, insurance or wage tables hard-coded in code with no effective date
- a month containing a bonus annualized with `* 12` for tax
- proration with `salary / 30 * days` or `salary * days / 30`
- `Math.round` in pay code (Medium)
- payslips or payroll runs updated or deleted with no status check in the `where` or before the call (Prisma, Mongoose, Supabase, Drizzle `update(payslips)`, Knex `knex('payslips')`, SQL); a status set in the data being written doesn't count
- list APIs that return salary or bank fields (a Prisma select or include, a Supabase `select('*')` or a select naming salary or bank columns) with no permission call such as `requireRole(`, `can(` or `authorize(`
- bank account or wallet changes saved with no approval step, including an employee update whose data is the whole request body or a spread
- Mongoose pay fields declared as `Number`, in either form
- code that clears a time-attendance device's punch log
- a device push receiver (`/iclock/cdata`) that saves punches without checking a registered serial number

Whether paid runs were already edited or bank files regenerated in the real database, who may approve and release runs on the server, and every legal value can't be seen from the repo, so the script reminds you to check them.

The SQL in the references was run on Postgres 16 and loads together in one database: punch import run twice, a device offset corrected between imports, a device number reused after a leaver, double taps across devices, night-shift work days, the leave ledger in hundredths with oldest-year-first use, exact cancel and an unknown-origin opening bucket, rule rows that can't overlap and are frozen once used, rule rows by employee category, the run states with the lock trigger, off-cycle and parallel runs, monthly limits across runs, stale payslips and one-employee recalculation, holds, separation of duties and completeness checks, adjustment-run difference lines against everything booked for the month (a month corrected twice pays each change once), pay-input sheets (one batch per file hash, maker-checker, a corrected sheet superseding the first, closed periods refused), absence candidates with device-down days as incidents, bank-detail maker-checker and the snapshot at approval, payees and split payouts, bank file reservation, storage, void approval and the paid and lock gates, control totals and the duplicate-payment query. The rounding helper, the marginal bonus method, the gross-up search across a cliff, the proration dates, deductions with carry-forward, the leave FIFO, cumulative accrual and the device push handler were run in Node on example values (not real rates). Real bank file layouts, statutory forms and a real attendance device were not tested.

## Test results

6 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Fingerprint attendance and payroll for 40 staff with a night shift (Arabic) | 7/7 | 4/7 |
| Payroll code review before the first run | 7/7 | 4/7 |
| A Feb 2 hire paid too little and a negative net salary (Arabic) | 6/6 | 4/6 |
| Pushing back on "full HR for every Arab country" for 3 small companies (Arabic) | 5/6 | 3/6 |
| A regenerated bank salary file paid people twice | 7/7 | 2/7 |
| Importing a fingerprint device's USB file, with an Excel report, in/out keys and a "wipe it after import" request (Arabic) | 5/6 | 6/6 |
| **Total** | **37/39** | **23/39** |

The blind grader preferred the skill's answer in 5 of the 6. Without the skill:
- The build hard-coded overtime rates, had no dated rule tables, only draft/approved/paid with no adjustment runs, and never sized the system.
- The review stated real tax values from memory, gave no line numbers, flagged the correct "my payslips" route, and missed that whoever changes bank details must not approve the run.
- The bank-file fix allowed cancelling a file with one person, had no control totals and no test, and offered no read-only check before touching data.
- The proration fix skipped the 15 Feb, 28 Feb leaver and 31-day month tests and corrected past payroll without a read-only check first.
- The pushback answer changed the database schema before the plan was agreed and stated a law number as fact.

Where the skill lost points:
- Its pushback plan moved attendance and leave to a second step. The first version for Few staff now includes a simple attendance import and a leave balance.
- In the USB import case the answer without the skill was already strong (raw log, no device wipe, dated number map) and derived each day's in and out; the skill's answer stored the punches but left in/out for a later shifts step. The skill now requires every import to show the daily first-in/last-out view; a rerun of that case with the fixed skill scored 6/6 and the grader preferred it (it only allows clearing the device by date from the device menu after the page confirms the punches are stored).

## Files

```
hr-payroll-engineer/
├── SKILL.md                                  rules, questions, payroll levels, modes, self-check
├── references/
│   ├── attendance-and-leave.md               absence candidates and device incidents, punches, time-attendance devices (USB file, LAN agent, device push, vendor server), dated device-user map, zones, shifts and night shifts, corrections, holiday calendars, the leave ledger, Prisma and MySQL notes
│   ├── payroll-run-and-rules.md              pay-input sheets, payslip PDFs frozen at release, dated rule rows, money and rounding, salary packages, gross to net, proration, bonuses, gross-up, deductions, pay calendars, run kinds (regular, off-cycle, adjustment, parallel), monthly limits across runs, stale payslips, employment periods and status, deduction orders and consents, the run with states and lock, adjustment runs, confidentiality, Prisma/MySQL and jobs
│   └── payouts-statutory-and-exit.md         bank details frozen at approval, payees and split payouts, holds, bank salary files, cash payroll, returned salaries, control totals, statutory calendar, mid-year go-live with monthly history, final settlement worksheet, a customer leaving
└── scripts/
    └── hr-check.mjs                          read-only payroll checker
```

## Install

Run these from the folder that *contains* the `hr-payroll-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\hr-payroll-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
