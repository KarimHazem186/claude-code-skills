# The payroll engine, its dated rule tables and the payroll run

Read this before writing or reviewing salary packages, tax, social insurance or any other statutory parameter, the gross-to-net calculation, proration for joiners, leavers and unpaid absence, overtime pay, bonuses and other lump sums, gross-up (an agreed net salary), loans and other deductions, a negative net, the payroll run and its states, payslips, recalculation, or corrections to a month that was already released. Bank files, cash payouts, statutory outputs, go-live balances and the final settlement are in `payouts-statutory-and-exit.md`; attendance and leave in `attendance-and-leave.md`.

The SQL below is self-contained and was run on Postgres 16 (a throwaway container). All three references' SQL loads into one database in this order, with no errors: this file, then `payouts-statutory-and-exit.md` and `attendance-and-leave.md`, each without its stand-in block. Tested: an entity with an unknown time zone (refused); overlapping confirmed rule rows for one scope, a rule row confirmed by the person who entered it, and editing a used rule row (all refused); a pensioner and a standard employee getting different rows in one run, and an under-age employee with no row of their own getting none (not the general row); overlapping employment periods (refused); a monthly calendar period not starting on the 1st, a second regular run for the month, and an off-cycle run without a type (refused), while a weekly run of the same entity is allowed; a parallel run approved, or carrying a deduction forward (refused); the employee-month total across a regular and a bonus run, parallel excluded, with an adjustment line counted in the month it corrects; a leaver settled off-cycle not reported missing, and flagged if the regular run pays them too; a mid-month transfer needing a payslip in the second entity's run; a blocking validation, and someone who recalculated an employee, approving (refused); an approved raise marking only that payslip stale, release refused until that one employee is recalculated in the calculated run; a payslip amount or line edited after approval, un-holding by editing the payslip, and a late change in a released run (refused, nothing marked stale); a hold placed after approval (allowed) and one in a paid run (refused); employment statuses overlapping or approved by their maker, two active deduction orders with the same rank (refused); a revoked or missing consent stopping a deduction; plus the older checks (preparer or salary-change approver approving, skipping states, a direct status update, a negative net, adjustment difference lines); a month corrected twice (March released, +500.00 basic in a May adjustment, then a June recalculation adding 200.00 overtime: only the 200.00 overtime came out, where comparing with the original run alone repaid the 500.00; a parallel run in March was ignored); pay-input sheets (the same file and row uploaded twice gave one batch and one row, approval by the uploader refused, approval marking the open payslip stale, a corrected sheet superseding the first so the input went from 500.00 to 600.00 and not 1,100.00, and a sheet for a released period refused). The JavaScript (rounding, lump sums, gross-up, proration, deductions, monthly limits across runs) was run with Node 24 on the made-up example table below, and the printed results come from that run. Prisma and MySQL notes were **not** run; test them in the project.

**Every number in the examples is an example value, not a real rate.** The real values (tax bands and exemptions, social-insurance rates, floor and ceiling, minimum wage, overtime premiums, deduction caps, end-of-service formulas) come from the accountant or lawyer and current official sources, are entered as dated rows with a source and a worked example, and are never written from memory.

---

## 1. Rules are dated data, not code

**What goes wrong:** this year's tax bands are a `TAX_BRACKETS` constant; in January someone edits it and every past payslip recalculates differently; a mid-year change in the insurance ceiling applies to the whole year; nobody can say which rate a March payslip used; an open legal question blocks every run forever, or is answered silently in code.

**Rules**
- **Every statutory or policy parameter is a rule row** with `rule_code`, scope (country, one legal entity, and optionally a branch, a work region or an employee category), `effective_from`, `effective_to`, `params` (JSON), **`source`** (the law, decree, circular or accountant memo it came from) and **`worked_example`** (one employee's numbers the accountant checked). Confirmed rows for the same code and scope **can't overlap** (an exclusion constraint).
- **The engine picks the row in force for the period it calculates**, so a correction to March run in June uses March's rules. An adjustment run can span periods with different rule rows; each line records the row it used.
- **Every run records the rule rows it used** (`run_rule_rows`), and **a used row can't be edited**; a correction is a new row with new dates (and an adjustment run if released months were wrong).
- **Rule rows are picked per employee, not only per entity.** Under-age workers, working pensioners, foreigners, a branch's work-injury class or a region with an extra contribution each get their own rows. Each employee has an **effective-dated profile** (`branch_id`, `region`, `insurance_category`, `tax_profile`; HR picks, the accountant lists the values). `rule_for` takes the most specific confirmed row (category, then branch, then region, then entity, then country). A category the accountant marks as needing its own row (`rule_required_categories`) **never falls back to the general row**: no row means the run blocks.
- **Confirming a rule row needs a second person**: whoever entered it (`entered_by`) can't be the one who confirms it (`signed_off_by`).
- **Statuses:** `draft` (entered, not usable), `confirmed` (source and sign-off), `tenant_assumption` (a method question still open legally, where the customer's accountant **signs a documented default with an effective date** so runs can proceed; when the answer comes, a new confirmed row and, if needed, an adjustment run), `retired`.
- **Unknown value → a blocking open question, not a guess.** The run refuses to calculate if a rule it needs has no usable row for the period.
- **Which parameters exist** (a checklist to ask the accountant about; the values are theirs): income-tax bands, the personal exemption and how it applies (before or after annualizing), any cliff where a band is lost above an income, rounding of taxable income; social-insurance employee and employer rates per branch, the insurable wage definition (which components count), floor and ceiling and their yearly change, groups with different treatment (under-age workers, pensioners, foreigners); other statutory contributions and their base; the minimum wage; overtime premiums (day, night, rest day, holiday), the hourly divisor and whether premiums use basic or total pay; deduction caps (loans, other debts, penalties, court orders); leave entitlements and encashment rules; end-of-service and final-settlement formulas; filing and payment deadlines; which date puts pay into a month, tax year and YTD (the period or the pay date); pay, insurance and tax during each employment status (suspension, contract suspension, work stoppage); the pay treatment of each leave type; the exchange-rate source and date for salaries in another currency.

```sql
create extension if not exists btree_gist;

create table entities (
  id   bigint generated always as identity primary key,
  name text not null,
  country text not null default 'EG',
  tz   text not null default 'Africa/Cairo' check (now() at time zone tz is not null)   -- refuses an unknown zone
);
create table employees (                                  -- the person, however many times hired or transferred
  id        bigint generated always as identity primary key,
  entity_id bigint not null references entities,           -- current entity (a summary; employment_periods is the truth)
  code      text not null,
  hire_date date not null,                                 -- original hire date
  exit_date date,                                          -- last exit
  pay_confidential boolean not null default false,         -- section 8
  unique (entity_id, code)
);
-- a hire, a rehire and a transfer to another entity are each a new period; continuity rules are rule rows
create table employment_periods (
  id          bigint generated always as identity primary key,
  employee_id bigint not null references employees,
  entity_id   bigint not null references entities,
  start_date  date   not null,
  end_date    date,                                        -- inclusive; null = still employed
  exit_type   text,                                        -- from the lawyer's dated list, incl. 'transfer'
  check (end_date is null or end_date >= start_date),
  check ((end_date is null) = (exit_type is null)),
  constraint one_employment_at_a_time exclude using gist (employee_id with =, daterange(start_date, end_date, '[]') with &&)
);
create table employee_profiles (                           -- which rule rows apply to this person, effective-dated
  employee_id        bigint not null references employees,
  effective_from     date   not null,
  effective_to       date,
  branch_id          bigint,
  region             text,                                 -- the work location
  insurance_category text   not null default 'si:standard', -- values namespaced, listed by the accountant
  tax_profile        text   not null default 'tax:standard',
  primary key (employee_id, effective_from),
  exclude using gist (employee_id with =, daterange(effective_from, effective_to, '[]') with &&)
);

create table rule_rows (
  id             bigint generated always as identity primary key,
  country        text   not null,
  entity_id      bigint references entities,               -- null = the whole country
  branch_id      bigint,                                    -- narrower scopes; null = any
  region         text,
  employee_category text,                                   -- matches an insurance_category or tax_profile
  rule_code      text   not null,                          -- 'income_tax_bands', 'si_employee', 'overtime_premiums', ...
  effective_from date   not null,
  effective_to   date,                                      -- inclusive; null = until replaced
  params         jsonb  not null,
  source         text   not null check (length(trim(source)) > 0),
  worked_example text   not null check (length(trim(worked_example)) > 0),
  status         text   not null default 'draft' check (status in ('draft','confirmed','tenant_assumption','retired')),
  entered_by     text   not null,
  signed_off_by  text,                                      -- the accountant or firm that signed it
  signed_off_at  timestamptz,
  check (effective_to is null or effective_to >= effective_from),
  check (status not in ('confirmed','tenant_assumption')
         or (signed_off_by is not null and signed_off_at is not null and signed_off_by <> entered_by)),
  constraint rule_rows_no_overlap exclude using gist (
    rule_code with =, country with =, (coalesce(entity_id, 0)) with =, (coalesce(branch_id, 0)) with =,
    (coalesce(region, '')) with =, (coalesce(employee_category, '')) with =,
    daterange(effective_from, effective_to, '[]') with &&
  ) where (status in ('confirmed','tenant_assumption'))
);
-- categories that must have their own row for a rule code (never the general row)
create table rule_required_categories (rule_code text, category text, primary key (rule_code, category));

-- the row in force for one employee on one date: the most specific scope wins; null = the run blocks
create function rule_for(p_code text, p_employee bigint, p_on date) returns rule_rows language sql stable as $$
  select r.* from employment_periods ep
    join entities e on e.id = ep.entity_id
    left join employee_profiles pr on pr.employee_id = ep.employee_id
         and p_on between pr.effective_from and coalesce(pr.effective_to, 'infinity'::date)
    join rule_rows r on r.rule_code = p_code and r.country = e.country
   where ep.employee_id = p_employee and p_on between ep.start_date and coalesce(ep.end_date, 'infinity'::date)
     and r.status in ('confirmed','tenant_assumption')
     and p_on between r.effective_from and coalesce(r.effective_to, 'infinity'::date)
     and (r.entity_id is null or r.entity_id = ep.entity_id)
     and (r.branch_id is null or r.branch_id = pr.branch_id)
     and (r.region is null or r.region = pr.region)
     and (r.employee_category is null or r.employee_category in (pr.insurance_category, pr.tax_profile))
     and (r.employee_category is not null or not exists (select 1 from rule_required_categories q
          where q.rule_code = p_code and q.category in (pr.insurance_category, pr.tax_profile)))
   order by r.employee_category nulls last, r.branch_id nulls last, r.region nulls last, r.entity_id nulls last
   limit 1
$$;
```

A rule row's `params` for bands looks like `{"bands":[[upper_piasters, rate_basis_points], …], "rounding":"half_away_from_zero"}`; keep rates in **basis points or another integer unit**, never floats.

---

## 2. Money and rounding

**What goes wrong:** salaries are `Float`, so `0.1 + 0.2` problems appear in totals; each component is rounded differently and the payslip doesn't add up; `Math.round(-2.5)` is `-2` in JavaScript, so negative adjustments round the wrong way; the bank file total differs from the sum of payslips by a few piasters; twelve monthly roundings don't equal the annual tax.

**Rules**
- **Money is integer piasters** (`bigint`, Prisma `BigInt`), or an existing `Decimal`/`numeric` column handled with a decimal library; never `Float`/`Double`, never `parseFloat` or `toFixed` on stored money.
- **One named rounding mode: half away from zero** (`ROUND_HALF_UP` in decimal.js, Java `BigDecimal` and Python `decimal`). **Never `Math.round`** (it rounds −2.5 to −2).
- **Named rounding points:** round where a rule says (each payslip line, the annual tax, the monthly tax), never in between; write them down next to the rule rows. **A legal cap or maximum rounds down** so it is never exceeded.
- **The net is the sum of the rounded lines**, and **the bank file total equals the sum of the rounded nets** (checked, `payouts-statutory-and-exit.md`).
- **Annual ÷ 12 drift** (twelve rounded monthly taxes vs the annual tax) is settled in the year-end settlement or a cumulative year-to-date method, as the accountant decides; never "fixed" by editing a month.
- **Prisma `Decimal` in JS:** it is a `Decimal.js` object; `+` concatenates strings after `JSON.stringify`; use `.plus()`, convert once at the API boundary, and never `Number()` on totals.

```js
// n / d rounded half away from zero, BigInt in and out (piasters)
function divRound(n, d) {
  if (d < 0n) { n = -n; d = -d; }
  const q = n / d, r = n % d;                   // BigInt division truncates toward zero
  if (2n * (r < 0n ? -r : r) >= d) return n < 0n ? q - 1n : q + 1n;
  return q;
}
// divRound(-5n, 2n) === -3n (−2.5 → −3); Math.round(-2.5) === -2  ← why Math.round is banned
```

---

## 3. Salary packages and changes

**Rules**
- **A salary package is effective-dated**: `salary_packages(employee, effective_from, components…)`, one row per change, never an edit of the current salary. A raise from the 15th is a new row from the 15th, and the run prorates the two parts.
- **Components are typed** (basic, each allowance, in-kind) because tax, insurance and overtime bases include different components; which components count for which base is a rule-row question for the accountant.
- **A salary change needs a second person** (maker-checker): `created_by` ≠ `approved_by`, and **whoever created or approved a change can't approve or release the run that pays it** (separation of duties, enforced in `set_run_status` below).
- **Salary is confidential** (section 8).
- **A package in another currency stores its currency**, and amounts stay in that currency's minor unit. The rate source and date used for tax, insurance and the net (central bank, bank buying rate, on the period end or the pay date) is a rule row (`fx_rate_source`), and **each payslip line stores the rate it used** (`fx_rate_micro`, `fx_rate_date`), so a rerun never picks up today's rate.
- **An approved package change marks open payslips stale** (section 6).

```sql
create table salary_packages (
  id             bigint generated always as identity primary key,
  employee_id    bigint not null references employees,
  effective_from date   not null,
  currency       char(3) not null default 'EGP',              -- the package's currency; amounts in its minor unit
  basic_piasters bigint not null check (basic_piasters >= 0),
  allowances     jsonb  not null default '{}',                -- {"transport": 50000, ...} piasters by component code
  created_by     text   not null,
  approved_by    text,
  created_at     timestamptz not null default now(),
  unique (employee_id, effective_from),
  check (approved_by is null or approved_by <> created_by)
);
```

---

## 4. Gross to net: configurable steps, proration, lump sums, gross-up

**Rules**
- **The order of steps is data** (`pay_steps(entity, effective_from, step_no, component, rule_code)`), e.g. earnings → proration → overtime → insurable wage → employee insurance → taxable income → tax → other statutory deductions → loans and other deductions → net; the accountant confirms the order with a worked example. The engine is a **pure function** (inputs, rule rows → lines with the rule row id on each), easy to test and to re-run for an adjustment.
- **Proration: one documented method, capped and floored.** `daily × days employed` gives odd results: hired on the 2nd of February is paid less than 27/28 of the month, a leaver on the last day of February is paid 28/30, a full 31-day month pays 31/30 (more than the wage), and more than 30 unpaid days in a 31-day month makes pay negative. Pick one method with the accountant (calendar days of the month, or a fixed 30-day convention with a rule for 31-day months and February), **a full month is always the monthly wage, the result is capped at the monthly wage and floored at 0**, and test exactly: hired the 2nd, hired the 15th, left on the last day of February, a full 31-day month, more unpaid days than the month has.
- **Lump sums (bonus, leave encashment, back pay) are not monthly income.** Annualizing the month that contains them (×12) taxes the bonus as if it came every month and over-withholds. Use the **marginal method**: `tax_annual(regular × 12 + lump) − tax_annual(regular × 12)` in the month paid, or a **cumulative year-to-date method with a year-end true-up**. Which one: the accountant decides (a rule row); it may differ by lump-sum type.
- **Gross-up (agreed net):** with progressive bands and cliffs, `net(gross)` is **not monotonic** (a cliff where a band is lost makes net drop as gross rises). Search for the **minimum gross with net ≥ target** segment by segment between cliff points (plain bisection over the whole range can return a gross that isn't the minimum), and **flag targets in a cliff zone**. Tell HR plainly: near a cliff, a raise can lower take-home pay.
- **Overtime is paid only from approved overtime minutes** (`attendance-and-leave.md`), at premiums, divisors and bases from rule rows. **Absence is deducted only for days HR confirmed** as `unpaid_absence` (`absence_decisions`), never for every day without punches.
- **Variable pay comes from approved input batches**, never from a sheet read at calculation time or typed into a payslip: an upload keyed on the file's SHA-256, maker-checker, a cut-off, a corrected sheet that supersedes the old one (section 6, `pay_inputs`).
- **Paid leave has a pay treatment.** Each leave type has a dated rule row (its `leave_types.pay_rule_code`, e.g. `leave_pay_treatment:sick`: pay percentage per tier of days, which base, who bears it). The run reads the approved leave days from the ledger and applies it, instead of paying 100% or docking the days as absence. Where a third party (the insurer) reimburses part of it, the run writes a reimbursement-receivable line for the books (`erp-engineer`).
- **Employer contributions are payslip lines flagged `employer_cost`** (not in the net), so remittances, the journal and the employer-cost report add up from lines, never from a separate formula.
- **Validations, not silent passes:** the engine writes a `payslip_validations` row when full-time-equivalent pay is below the minimum-wage row in force, when a deduction cap or the insurance ceiling was hit, or when a rule row is missing. Severity (`warn` or `block`) comes from the rule row. An unresolved `block` stops approval, and a `warn` is shown to the approver.

```js
// EXAMPLE TABLE, made-up example values, not real rates: bands in piasters and basis points, plus a cliff
const EXAMPLE_TABLE = {
  bands: [[3_500_000n, 0n], [8_000_000n, 1000n], [15_000_000n, 2000n], [null, 2500n]],
  cliffAbove: 30_000_000n, cliffRateBp: 1000n,      // above 300,000.00 a year the 0% band is lost
};
function taxAnnual(taxable, t = EXAMPLE_TABLE) {
  if (taxable <= 0n) return 0n;
  let tax = 0n, lower = 0n;
  for (const [upper, bp] of t.bands) {
    const top = upper === null || taxable < upper ? taxable : upper;
    const rate = lower === 0n && taxable > t.cliffAbove ? t.cliffRateBp : bp;
    if (top > lower) tax += (top - lower) * rate;
    if (upper === null || taxable <= upper) break;
    lower = upper;
  }
  return divRound(tax, 10_000n);                     // one rounding point: the annual tax
}
const monthlyTax = (gross) => divRound(taxAnnual(gross * 12n), 12n);

// lump sum: marginal method (the bonus month pays regular tax + this)
const bonusTax = (regular, lump) => taxAnnual(regular * 12n + lump) - taxAnnual(regular * 12n);

// gross-up: minimum gross with net >= target, searched per segment between cliff points
const net = (gross) => gross - monthlyTax(gross);
const CLIFF_GROSS = EXAMPLE_TABLE.cliffAbove / 12n + 1n;
function minGrossFor(target, maxGross = 100_000_000n) {
  let best = null;
  for (const [lo0, hi0] of [[0n, CLIFF_GROSS - 1n], [CLIFF_GROSS, maxGross]]) {
    if (net(hi0) < target) continue;
    let lo = lo0, hi = hi0;
    while (lo < hi) { const mid = (lo + hi) / 2n; if (net(mid) >= target) hi = mid; else lo = mid + 1n; }
    if (best === null || lo < best) best = lo;
  }
  return { gross: best, inCliffZone: target > net(CLIFF_GROSS) && target <= net(CLIFF_GROSS - 1n) };
}

// proration: calendar days of the month, full month = the wage, capped and floored
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();   // m = 1..12
function prorate(monthly, { year, month, hireDay = 1, lastDay = null, unpaidDays = 0 }) {
  const dim = daysInMonth(year, month);
  const employed = Math.max(0, Math.min(dim, lastDay ?? dim) - Math.max(1, hireDay) + 1);
  const paidDays = Math.max(0, employed - unpaidDays);
  if (paidDays === dim) return monthly;
  const pay = divRound(monthly * BigInt(paidDays), BigInt(dim));
  return pay < 0n ? 0n : pay > monthly ? monthly : pay;
}
```

What this example table gave when run (made-up example values, not real rates):
- **Lump sum:** 15,000.00 a month plus a 60,000.00 bonus. The true annual tax is 41,000.00. The ×12 method withheld 41,291.70 over the year. The marginal method withheld 41,000.04 (the 0.04 is the annual ÷ 12 rounding drift, section 2).
- **Cliff:** a gross of 25,000.00 nets 20,333.33. A gross of 25,000.01 nets 20,041.67.
- **Gross-up:** for a target of 20,332.00 net, the segment search gives a gross of 24,998.22, which is in the cliff zone and gets flagged. Plain bisection gives 25,387.11. A brute-force scan confirmed the segment answer is the minimum.
- **Proration** for a wage of 12,000.00 in 2026:

  | Case | This method | `salary/30*days` |
  |---|---|---|
  | Hired 2 Feb | 11,571.43 | 10,800.00 |
  | Hired 15 Feb | 6,000.00 | 5,600.00 |
  | Left on the last day of February | 12,000.00 | 11,200.00 |
  | A full 31-day March | 12,000.00 | 12,400.00 |
  | 31 unpaid days in March | 0 | −400.00 as an absence deduction |

---

## 5. Loans, deductions and a negative net

**Rules**
- **Deductions run in a priority order with caps from rule rows** (legal caps per type, e.g. on loan installments or penalties, and an overall cap: ask the lawyer; never hard-code). A cap rounds down.
- **The net is never negative and never paid below the floor the rules set.** What can't be deducted this month is **carried forward** as a line for the next run (`deduction_carry`), visible on the payslip, never silently dropped or paid as a negative.
- **A salary loan or advance is a money document in the books** (`erp-engineer` owns advances and custody as employee documents); payroll plans the installments and the run posts the deduction that settles it. An open loan at exit goes to the final settlement worksheet as a separate claim, never netted against legally protected amounts without the lawyer's yes.
- **Three deduction classes, applied in this order:**
  1. statutory deductions (insurance, tax);
  2. **deduction orders**, the mandatory third-party class: court orders such as alimony, and authority notices. Each has its document, amount rule, payee, dates, arrears and `rank`, and applies in rank order under its cap from rule rows. The money goes to the order's payee, not the employee (`payouts-statutory-and-exit.md`). Open orders appear on the exit worksheet. The lawyer gives the ranking and the employer's reply duties;
  3. loans and voluntary deductions. **A recurring voluntary deduction runs only while a `deduction_consents` row covers it** (document, component, amount rule, dates, not revoked). Without one, the engine skips it and writes a validation.
- **Contributions owed for a month with no wage** (unpaid leave where the employee keeps insurance running, or pay smaller than the contributions): **the employer remits them on time**, and the employee's share is booked as an **employee receivable** (an `erp-engineer` document), not a `deduction_carry` that waits for a wage. It is recovered by prepayment, or after return under the caps and consent rules. An open balance goes to the final settlement as a separate claim. Ask the accountant whether remit-and-recover is allowed and on what timeline.

```js
// deductions in priority order, each under its cap, net never below the floor; the rest carries forward
function applyDeductions(netBefore, deductions, floor = 0n) {
  let net = netBefore; const lines = [], carry = [];
  for (const d of deductions) {                     // d = { code, amount, cap } (cap from a dated rule row, null = none)
    const room = net - floor > 0n ? net - floor : 0n;
    let take = d.amount;
    if (d.cap !== null && take > d.cap) take = d.cap;
    if (take > room) take = room;
    if (take > 0n) { lines.push({ code: d.code, amount: -take }); net -= take; }
    if (d.amount - take > 0n) carry.push({ code: d.code, amount: d.amount - take });
  }
  return { net, lines, carry };
}
// net 3,000.00; advance 2,500.00, loan 1,000.00 capped at 300.00 (example cap), penalty 500.00
// -> takes 2,500.00 + 300.00 + 200.00, net 0, carries loan 700.00 and penalty 300.00 to next month
// call it with deductions sorted: deduction orders by rank first, then loans and consented voluntary deductions
```

```sql
create table deduction_orders (                  -- court orders and authority notices: mandatory, to a third party
  id               bigint generated always as identity primary key,
  employee_id      bigint not null references employees,
  order_type       text   not null,                -- from the lawyer's list
  document_ref     text   not null,
  amount_rule      jsonb  not null,                -- {"fixed": piasters} or {"percent_bp": n, "of": "net"}; the cap is a rule row
  payee_id         bigint not null,                -- payees (payouts file): the beneficiary's approved account
  start_date       date   not null, end_date date,
  arrears_piasters bigint not null default 0 check (arrears_piasters >= 0),
  rank             int    not null,
  status           text   not null default 'active' check (status in ('active','suspended','ended')),
  entered_by       text   not null, approved_by text check (approved_by <> entered_by)
);
create unique index deduction_order_rank on deduction_orders (employee_id, rank) where status = 'active';

create table deduction_consents (                -- the employee's written consent for a recurring voluntary deduction
  id           bigint generated always as identity primary key,
  employee_id  bigint not null references employees,
  component    text   not null,
  document_ref text   not null,
  amount_rule  jsonb  not null,
  start_date   date   not null, end_date date, revoked_at timestamptz
);
create function consent_covers(p_employee bigint, p_component text, p_on date) returns boolean language sql stable as $$
  select exists (select 1 from deduction_consents where employee_id = p_employee and component = p_component
                    and p_on between start_date and coalesce(end_date, 'infinity'::date)
                    and (revoked_at is null or revoked_at::date > p_on))
$$;
```

---

## 6. The payroll run: a document with states and a lock

**What goes wrong:** the run is recalculated after the bank was paid, so payslips no longer match the money that left; HR "fixes" last month by editing a payslip; two people click "run payroll" and two runs exist; the person who changed an employee's salary also approves the run; an employee who left is still paid, or a new joiner is forgotten; a raise approved while the run awaits approval never reaches the payslip; a bonus run applies the insurance ceiling a second time; a test run beside Excel consumes loan installments.

**Rules**
- **States:** `draft → calculated → approved → released → paid → locked`, plus `cancelled`. Allowed moves only: recalculate (`calculated → draft`), revoke (`approved → calculated`), un-release (`released → approved`) and cancel (from `draft`, `calculated` or `approved`), each with a reason. **No revoke, un-release, recalculate or cancel while a non-void bank file or a recorded cash payout exists** (the guard is in `payouts-statutory-and-exit.md`). Bank files come only from `released` runs.
- **Runs belong to a pay calendar** (`pay_calendars`: entity, pay type, `period_start`, `period_end`, attendance cut-off start and end, `pay_date`), so weekly and daily pay, a 26th-to-25th attendance cut-off and a pay date in the next month can all be expressed. Only monthly periods must start on the 1st. A pay date on a bank holiday moves by the calendar rule HR sets. **Which date puts pay into a month, tax year and YTD** (the period or the pay date) is a rule row (`pay_month_assignment`); the engine stores the result on each payslip (`assigned_month`).
- **Run kinds:** `regular` (one per entity, pay type and period: a partial unique index), `adjustment` (section 7), `off_cycle` with `off_cycle_type` (`final_settlement`, `bonus`, `encashment`, `advance`; several per period allowed) and `parallel`. A background job uses a deterministic job id (`payroll:{tenant}:{entity}:{pay_type}:{period_start}`) so a double click doesn't start two regular runs.
- **Monthly limits are per employee-month, across all non-cancelled, non-parallel runs.** The insurance floor and ceiling, the month's tax and any monthly cap are computed on the month's total (`employee_month_booked`), and **each later run books only the difference** from what earlier runs of that month booked. Test: a bonus run and the regular run in the same month, above the ceiling, withhold the same as one combined run (below). The view sums per employer; whether a person's limits span the group's entities is the accountant's call.
- **An employee settled off-cycle isn't paid again:** completeness counts a non-cancelled `final_settlement` run for that employment period and month as done, and flags a regular payslip for the same month.
- **Parallel runs** (a shadow run beside the old Excel, or a **what-if simulation** of a raise or a rule change) are `kind = 'parallel'` with a `purpose`. They are never approved or released, produce no bank, cash or authority files, write no ledger, loan, carry or YTD effects, are outside the one-regular-run index, monthly totals and completeness, and contain only employees the user may see (the user's data scope and the confidential flag, section 8). Output: a per-employee, per-component variance report against the old figures or the live run.
- **Payslips and their lines can change only while the run is `draft` or `calculated`** (a DB trigger). After that only the payslip's status moves: to `stale` (approved run) or `held`. The bank-detail snapshot is written as the run is approved (`payouts-statutory-and-exit.md`). **A run at `released` or later is a closed period**: never edited, corrections are **adjustment runs** (section 7).
- **Late changes make payslips stale, not lost.** Each payslip stores `inputs_hash` (the package row, attendance snapshot, confirmed absences, approved leave and overtime, approved pay-input batch ids, loan schedule, employment status and rule row ids it used). An approved change for that employee and dates marks a payslip in a `calculated` or `approved` run `stale` (`mark_payslips_stale`, called by the triggers on packages and statuses and by the leave, attendance and loan code). **A stale payslip blocks approval and release.** Recalculate **only that employee** inside the `calculated` run (revoke an approved run first); the others stay as reviewed. A change dated in a closed period goes to an adjustment run instead.
- **Employment status is effective-dated** (`active`, `suspended_with_pay`, `suspended_without_pay`, `contract_suspended`, `work_stoppage`, maker-checker). Pay percentage, insurance and tax per status come from the `employment_status_pay` rule row, `draft` until the lawyer confirms it. A suspended employee gets a payslip at that percentage, not a missing one. Reinstatement back pay is an adjustment run linked to the status record.
- **A payment hold is not "not owed".** A held payslip (`status = 'held'` plus a hold record with the reason, who asked and a second approver, in `payouts-statutory-and-exit.md`) is calculated in full, stays an open liability, is left out of files, does not block the run from `paid`, and is released into a later file or cash sheet. Dropping pay that is owed is never done with `run_exclusions`.
- **Separation of duties:** the preparer, and anyone who recalculated an employee in the run, can't approve; whoever created or approved a salary change (or a bank-detail change) for an employee in the run since the last run can't approve or release it.
- **Completeness before approval:** everyone with an employment period in this entity during the period has a payslip per period (or an exclusion with a reason, or an off-cycle settlement), and nobody is paid outside an employment period. **A mid-month transfer produces a payslip in each entity's run, prorated by that period's dates.** A variance report against the previous run (headcount, gross, net, per employee changes above a threshold) is shown to the approver.
- **Every run records the rule rows it used**; every transition is an event row (who, when, from, to, reason).

```sql
create table pay_calendars (
  id                      bigint generated always as identity primary key,
  entity_id               bigint not null references entities,
  pay_type                text   not null check (pay_type in ('monthly','weekly','daily')),
  period_start            date   not null, period_end date not null,
  attendance_cutoff_start date   not null, attendance_cutoff_end date not null,
  pay_date                date   not null,
  check (period_end >= period_start and attendance_cutoff_end >= attendance_cutoff_start),
  check (pay_type <> 'monthly' or (extract(day from period_start) = 1
         and period_end = (period_start + interval '1 month - 1 day')::date)),
  unique (entity_id, pay_type, period_start),
  unique (entity_id, pay_type, period_start, period_end)
);
create table payroll_runs (
  id             bigint generated always as identity primary key,
  entity_id      bigint not null references entities,
  pay_type       text   not null,
  period_start   date   not null,
  period_end     date   not null,
  pay_date       date   not null,                                    -- the calendar's; an off-cycle run sets its own
  kind           text   not null default 'regular' check (kind in ('regular','adjustment','off_cycle','parallel')),
  off_cycle_type text   check (off_cycle_type in ('final_settlement','bonus','encashment','advance')),
  purpose        text   check (purpose in ('shadow','what_if')),
  adjusts_run_id bigint references payroll_runs,
  status         text   not null default 'draft'
                 check (status in ('draft','calculated','approved','released','paid','locked','cancelled')),
  calculated_by  text,
  approved_by    text,
  released_by    text,
  foreign key (entity_id, pay_type, period_start, period_end)
    references pay_calendars (entity_id, pay_type, period_start, period_end),
  check ((kind = 'adjustment') = (adjusts_run_id is not null)),
  check ((kind = 'off_cycle') = (off_cycle_type is not null)),
  check ((kind = 'parallel') = (purpose is not null)),
  check (kind <> 'parallel' or status in ('draft','calculated','cancelled'))   -- never approved, released or paid
);
create unique index one_regular_run on payroll_runs (entity_id, pay_type, period_start) where kind = 'regular' and status <> 'cancelled';

create table payroll_run_events (
  id bigint generated always as identity primary key,
  run_id bigint not null references payroll_runs, from_status text, to_status text not null,
  employee_id bigint references employees,                           -- set for a one-employee recalculation
  by_user text not null, reason text, at timestamptz not null default now()
);
create table employment_status (
  employee_id    bigint not null references employees,
  status         text   not null check (status in ('active','suspended_with_pay','suspended_without_pay','contract_suspended','work_stoppage')),
  effective_from date   not null, effective_to date,
  reason         text   not null, document_ref text,
  entered_by     text   not null, approved_by text check (approved_by <> entered_by),
  primary key (employee_id, effective_from),
  exclude using gist (employee_id with =, daterange(effective_from, effective_to, '[]') with &&)
);
create table payslips (
  id             bigint generated always as identity primary key,
  run_id         bigint not null references payroll_runs,
  employee_id    bigint not null references employees,
  employment_period_id bigint not null references employment_periods,
  assigned_month date   not null check (extract(day from assigned_month) = 1),   -- month for limits, YTD and tax year
  gross_piasters bigint not null,
  net_piasters   bigint not null check (net_piasters >= 0),          -- never negative: carry the rest forward
  payout_method  text   not null check (payout_method in ('bank','cash','wallet','card')),
  inputs_hash    text   not null,                                    -- fingerprint of every input used
  status         text   not null default 'calculated' check (status in ('calculated','stale','held')),  -- held: a payslip_holds row (payouts file)
  bank_detail_id bigint,                                             -- snapshot taken as the run is approved (payouts file)
  unique (run_id, employment_period_id)
);
create table payslip_lines (
  id              bigint generated always as identity primary key,
  payslip_id      bigint not null references payslips on delete cascade,
  step_no         int    not null,
  component       text   not null,
  amount_piasters bigint not null,
  employer_cost   boolean not null default false,                    -- employer contributions: not part of the net
  rule_row_id     bigint references rule_rows,
  for_period      date,                                              -- adjustment lines: the month they correct
  fx_currency     char(3),                                           -- foreign-currency package: the rate this line used
  fx_rate_micro   bigint check (fx_rate_micro > 0),                  -- rate × 1,000,000
  fx_rate_date    date,
  check ((fx_currency is null) = (fx_rate_micro is null) and (fx_currency is null) = (fx_rate_date is null))
);
create table payslip_validations (
  id          bigint generated always as identity primary key,
  payslip_id  bigint not null references payslips on delete cascade,
  code        text   not null,                                       -- 'below_minimum_wage', 'deduction_cap_hit', 'si_ceiling_hit', ...
  severity    text   not null check (severity in ('warn','block')),
  detail      text   not null,
  resolved_by text
);
create table run_rule_rows (run_id bigint references payroll_runs, rule_row_id bigint references rule_rows, primary key (run_id, rule_row_id));
create table run_exclusions (run_id bigint references payroll_runs, employee_id bigint references employees,
  reason text not null, by_user text not null,
  settled_in_run_id bigint references payroll_runs,                  -- the off-cycle settlement that paid this month, if any
  primary key (run_id, employee_id));
create table deduction_carry (
  id bigint generated always as identity primary key,
  employee_id bigint not null references employees, from_run_id bigint not null references payroll_runs,
  code text not null, amount_piasters bigint not null check (amount_piasters > 0), applied_in_run_id bigint references payroll_runs
);

-- parallel runs leave no trace outside themselves: loans, leave and YTD code call this before writing
create function refuse_parallel_effect(p_run bigint) returns void language plpgsql as $$
begin
  if exists (select 1 from payroll_runs where id = p_run and kind = 'parallel') then
    raise exception 'run % is a parallel run: no carry, loan, leave or YTD effects', p_run using errcode = 'P0001';
  end if;
end $$;
create function guard_carry() returns trigger language plpgsql as $$
begin
  perform refuse_parallel_effect(new.from_run_id);
  if new.applied_in_run_id is not null then perform refuse_parallel_effect(new.applied_in_run_id); end if;
  return new;
end $$;
create trigger deduction_carry_no_parallel before insert or update on deduction_carry for each row execute function guard_carry();

-- booked per employer and employee-month (adjustment lines count in the month they correct): limits use this total
create view employee_month_booked as
select r.entity_id, p.employee_id, date_trunc('month', coalesce(l.for_period, p.assigned_month))::date as month,
       l.component, l.employer_cost, sum(l.amount_piasters) as amount_piasters
  from payslip_lines l join payslips p on p.id = l.payslip_id join payroll_runs r on r.id = p.run_id
 where r.status <> 'cancelled' and r.kind <> 'parallel'
 group by 1, 2, 3, 4, 5;

-- payslips and lines change only while the run is draft or calculated; after that only the status, to stale or held
create function guard_payslip_change() returns trigger language plpgsql as $$
declare st text;
begin
  if tg_table_name = 'payslips' then
    select status into st from payroll_runs where id = coalesce(new.run_id, old.run_id);
  else
    select r.status into st from payslips p join payroll_runs r on r.id = p.run_id where p.id = coalesce(new.payslip_id, old.payslip_id);
  end if;
  if st in ('draft','calculated') then return coalesce(new, old); end if;
  if tg_table_name = 'payslips' and tg_op = 'UPDATE' and st <> 'cancelled' then
    if to_jsonb(new) - 'status' = to_jsonb(old) - 'status' and old.status = 'calculated'
       and ((new.status = 'held' and st in ('approved','released')) or (new.status = 'stale' and st = 'approved')) then
      return new;
    end if;
  end if;
  raise exception 'payroll run is %: corrections go into an adjustment run', st using errcode = 'P0001';
end $$;
create trigger payslips_lock before insert or update or delete on payslips for each row execute function guard_payslip_change();
create trigger payslip_lines_lock before insert or update or delete on payslip_lines for each row execute function guard_payslip_change();

-- a late approved change marks open payslips stale (closed runs are corrected by an adjustment run instead)
create function mark_payslips_stale(p_employee bigint, p_from date, p_to date default null) returns int language plpgsql as $$
declare n int;
begin
  update payslips p set status = 'stale' from payroll_runs r
   where r.id = p.run_id and p.employee_id = p_employee and p.status = 'calculated' and r.status in ('calculated','approved')
     and r.kind <> 'parallel'
     and daterange(r.period_start, r.period_end, '[]') && daterange(p_from, p_to, '[]');
  get diagnostics n = row_count;
  return n;
end $$;
create function stale_on_change() returns trigger language plpgsql as $$
begin
  if new.approved_by is not null then perform mark_payslips_stale(new.employee_id, new.effective_from); end if;
  return new;
end $$;
create trigger salary_packages_stale after insert or update on salary_packages for each row execute function stale_on_change();
create trigger employment_status_stale after insert or update on employment_status for each row execute function stale_on_change();

-- used rule rows are frozen
create function guard_used_rule() returns trigger language plpgsql as $$
begin
  if exists (select 1 from run_rule_rows where rule_row_id = old.id)
     and (tg_op = 'DELETE' or new.params is distinct from old.params or new.effective_from <> old.effective_from
          or (old.effective_to is not null and new.effective_to is distinct from old.effective_to)) then
    raise exception 'rule row % was used by a payroll run: add a new dated row instead', old.id using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger rule_rows_frozen before update or delete on rule_rows for each row execute function guard_used_rule();

-- status changes only through set_run_status; delete only while draft
create function guard_run_update() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'only a draft run can be deleted' using errcode = 'P0001'; end if;
    return old;
  end if;
  if new.status is distinct from old.status and coalesce(current_setting('payroll.transition', true), '') <> old.id::text then
    raise exception 'run status changes only through set_run_status' using errcode = 'P0001';
  end if;
  if (new.entity_id, new.pay_type, new.period_start, new.period_end, new.kind, new.off_cycle_type, new.adjusts_run_id)
     is distinct from (old.entity_id, old.pay_type, old.period_start, old.period_end, old.kind, old.off_cycle_type, old.adjusts_run_id) then
    raise exception 'a run''s entity, period and kind are fixed' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger payroll_runs_guard before update or delete on payroll_runs for each row execute function guard_run_update();

-- the separation-of-duties window: changes made since the last approval of an earlier run of the same entity
create function last_run_approval(p_run bigint) returns timestamptz language sql stable as $$
  select coalesce(max(e.at), '-infinity') from payroll_runs r
    join payroll_runs o on o.entity_id = r.entity_id and o.id <> r.id and o.period_start <= r.period_start
    join payroll_run_events e on e.run_id = o.id and e.to_status = 'approved'
   where r.id = p_run
$$;

-- hooks that payouts-statutory-and-exit.md replaces (bank files, cash payouts, bank-detail changes)
create function payroll_run_has_live_payout(p_run bigint) returns boolean language sql stable as $$ select false $$;
create function approver_conflict(p_run bigint, p_user text) returns text language sql stable as $$
  select 'you created or approved a salary change for an employee in this run'
   where exists (select 1 from salary_packages sp join payslips ps on ps.employee_id = sp.employee_id and ps.run_id = p_run
                 where (sp.created_by = p_user or sp.approved_by = p_user) and sp.created_at > last_run_approval(p_run))
$$;

-- a regular run: employment periods with no payslip, payslips outside an employment period, months already settled off-cycle
create function run_completeness_problems(p_run bigint) returns table (employee_id bigint, problem text) language sql stable as $$
  with r as (select * from payroll_runs where id = p_run and kind = 'regular'),
  settled as (select p.employment_period_id from payslips p join payroll_runs s on s.id = p.run_id, r
               where s.kind = 'off_cycle' and s.off_cycle_type = 'final_settlement' and s.status <> 'cancelled'
                 and s.entity_id = r.entity_id and s.period_start = r.period_start)
  select ep.employee_id, 'missing' from r join employment_periods ep on ep.entity_id = r.entity_id
         and ep.start_date <= r.period_end and coalesce(ep.end_date, 'infinity'::date) >= r.period_start
   where not exists (select 1 from payslips p where p.run_id = r.id and p.employment_period_id = ep.id)
     and not exists (select 1 from run_exclusions x where x.run_id = r.id and x.employee_id = ep.employee_id)
     and ep.id not in (select employment_period_id from settled)
  union all
  select p.employee_id, 'not_employed_in_period' from r join payslips p on p.run_id = r.id
    join employment_periods ep on ep.id = p.employment_period_id
   where ep.entity_id <> r.entity_id or ep.start_date > r.period_end or coalesce(ep.end_date, 'infinity'::date) < r.period_start
  union all
  select p.employee_id, 'already_settled_off_cycle' from r join payslips p on p.run_id = r.id
   where p.employment_period_id in (select employment_period_id from settled)
$$;

create function record_run_rule_rows(p_run bigint) returns void language sql as $$
  insert into run_rule_rows select distinct p_run, l.rule_row_id from payslip_lines l join payslips p on p.id = l.payslip_id
   where p.run_id = p_run and l.rule_row_id is not null on conflict do nothing
$$;

-- recalculate one employee inside a calculated run: call this, write the new payslip, then record_run_rule_rows, in one transaction
create function start_employee_recalc(p_run bigint, p_employee bigint, p_user text, p_reason text) returns void language plpgsql as $$
declare st text;
begin
  select status into st from payroll_runs where id = p_run for update;
  if st is distinct from 'calculated' then raise exception 'recalculate one employee only in a calculated run (revoke first)' using errcode = 'P0001'; end if;
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception 'a recalculation needs a reason' using errcode = 'P0001'; end if;
  delete from payslips where run_id = p_run and employee_id = p_employee;
  insert into payroll_run_events (run_id, from_status, to_status, employee_id, by_user, reason) values (p_run, st, st, p_employee, p_user, p_reason);
end $$;

create function set_run_status(p_run bigint, p_to text, p_user text, p_reason text default null) returns void
language plpgsql as $$
declare r payroll_runs; conflict text;
begin
  select * into r from payroll_runs where id = p_run for update;
  if not found then raise exception 'no run %', p_run using errcode = 'P0001'; end if;
  if r.kind = 'parallel' and p_to not in ('draft','calculated','cancelled') then
    raise exception 'a parallel run is never approved, released or paid' using errcode = 'P0001';
  end if;
  if (r.status, p_to) not in (('draft','calculated'),('calculated','draft'),('calculated','approved'),('approved','calculated'),
                               ('approved','released'),('released','approved'),('released','paid'),('paid','locked'),
                               ('draft','cancelled'),('calculated','cancelled'),('approved','cancelled')) then
    raise exception 'a run can''t go from % to %', r.status, p_to using errcode = 'P0001';
  end if;
  if (p_to in ('draft','cancelled') or (r.status, p_to) in (('approved','calculated'),('released','approved')))
     and coalesce(length(trim(p_reason)), 0) < 5 then
    raise exception 'going back needs a reason' using errcode = 'P0001';
  end if;
  if (r.status, p_to) in (('approved','calculated'),('released','approved'),('approved','cancelled')) and payroll_run_has_live_payout(p_run) then
    raise exception 'run % has a bank file or cash payout that is not void: void it first', p_run using errcode = 'P0001';
  end if;
  if p_to in ('approved','released') and exists (select 1 from payslips where run_id = p_run and status = 'stale') then
    raise exception 'run % has stale payslips: recalculate those employees first', p_run using errcode = 'P0001';
  end if;
  if p_to = 'approved' then
    if p_user = r.calculated_by or exists (select 1 from payroll_run_events
         where run_id = p_run and employee_id is not null and by_user = p_user) then
      raise exception 'the preparer can''t approve the run' using errcode = 'P0001';
    end if;
    conflict := approver_conflict(p_run, p_user);
    if conflict is not null then raise exception '%', conflict using errcode = 'P0001'; end if;
    if exists (select 1 from run_completeness_problems(p_run)) then
      raise exception 'completeness check failed: % problem(s)', (select count(*) from run_completeness_problems(p_run)) using errcode = 'P0001';
    end if;
    if exists (select 1 from payslip_validations v join payslips p on p.id = v.payslip_id
                where p.run_id = p_run and v.severity = 'block' and v.resolved_by is null) then
      raise exception 'run % has blocking validations' , p_run using errcode = 'P0001';
    end if;
  end if;
  if p_to = 'released' and (p_user = r.calculated_by or approver_conflict(p_run, p_user) is not null) then
    raise exception 'the preparer or someone who changed pay data can''t release the run' using errcode = 'P0001';
  end if;
  perform set_config('payroll.transition', p_run::text, true);
  update payroll_runs set status = p_to,
         calculated_by = case when p_to = 'calculated' and r.status = 'draft' then p_user else calculated_by end,
         approved_by   = case when p_to = 'approved' then p_user when p_to in ('calculated','draft','cancelled') then null else approved_by end,
         released_by   = case when p_to = 'released' then p_user when p_to = 'approved' then null else released_by end
   where id = p_run;
  perform set_config('payroll.transition', '', true);
  insert into payroll_run_events (run_id, from_status, to_status, by_user, reason) values (p_run, r.status, p_to, p_user, p_reason);
  if p_to = 'calculated' then perform record_run_rule_rows(p_run); end if;
end $$;
```

The calculation itself is the pure engine (section 4) called from the server. **A first calculation** writes a payslip per employment period, with its lines, rule row ids, `inputs_hash` and `assigned_month`, then calls `set_run_status(run, 'calculated', user)`. **After that, recalculation is per employee**: a stale payslip, or one employee HR names, goes through `start_employee_recalc` (it deletes only that payslip and logs who and why), the engine writes the new one, and `record_run_rule_rows` adds any new rule rows, all in one transaction; the other payslips stay as reviewed. Sending the whole run back to `draft` (with a reason) is for a wrong rule row or step order that touches everyone.

**Monthly limits across runs (made-up example values, not real rates).** Each run computes the month's liability on the month's total (earlier runs plus this one) and books liability − what `employee_month_booked` already shows:

```js
const EX_SI = { floor: 250_000n, ceiling: 1_300_000n, employeeBp: 1234n };    // made-up example values, not real rates; whether a bonus is insurable is a rule row
const siEmployee = (wage) => wage <= 0n ? 0n
  : divRound((wage < EX_SI.floor ? EX_SI.floor : wage > EX_SI.ceiling ? EX_SI.ceiling : wage) * EX_SI.employeeBp, 10_000n);
const monthLiability = ({ regular, lump }) => ({ si: siEmployee(regular + lump), tax: monthlyTax(regular) + bonusTax(regular, lump) });
function bookRun(totalsAfterThisRun, booked) {                  // booked = sums from earlier runs of this employee-month
  const l = monthLiability(totalsAfterThisRun);
  return { si: l.si - booked.si, tax: l.tax - booked.tax };
}
```

Run on 15,000.00 regular pay and a 60,000.00 bonus in one month: one combined run withholds 1,604.20 insurance and 17,166.67 tax. The regular run (1,604.20 and 2,166.67) plus the bonus run (0.00 and 15,000.00) withhold the same total, and so does the opposite order (1,604.20 and 2,500.00, then 0.00 and 14,666.67). Applying the ceiling and the monthly tax inside each run separately withholds 3,208.40 insurance (the ceiling applied twice) and 15,875.00 tax (the bonus taxed from the lowest bands, not on top of the regular pay).

**Variable pay inputs** (commission, incentives, one-off additions and deductions) arrive as a sheet per period. Each upload is a batch keyed on the file's SHA-256 (the same file twice is one batch), rows keyed by `row_key` (one row once). A **second person approves** it; a corrected sheet **supersedes** the approved one for that period and source (it replaces it, never adds to it) and marks the affected payslips stale; a sheet for a period whose regular run is released or later is refused (an adjustment run instead). The engine reads `approved_pay_inputs` and puts the batch ids into `inputs_hash`.

```sql
-- variable pay for one period (commission, incentives, one-off additions and deductions), usually a manager's sheet
create table pay_input_batches (
  id            bigint generated always as identity primary key,
  entity_id     bigint not null references entities,
  period_start  date   not null, period_end date not null,
  source        text   not null,                           -- 'incentives_sheet', 'sales_commission', 'manual'
  file_sha256   text   not null,                           -- the same file uploaded again maps to the same batch
  status        text   not null default 'draft' check (status in ('draft','approved','superseded','rejected')),
  uploaded_by   text   not null,
  approved_by   text   check (approved_by <> uploaded_by),
  approved_at   timestamptz,
  unique (entity_id, period_start, source, file_sha256)
);
create unique index one_approved_input_batch on pay_input_batches (entity_id, period_start, source) where status = 'approved';
create table pay_inputs (
  batch_id        bigint not null references pay_input_batches,
  row_key         text   not null,                         -- the sheet's row id, or employee code + component
  employee_id     bigint not null references employees,
  component       text   not null,                         -- a component the engine knows: 'commission', 'incentive', ...
  amount_piasters bigint not null,                         -- a deduction is negative
  primary key (batch_id, row_key)
);

-- approve a sheet: the one approved before for that period and source is superseded (a corrected sheet replaces it,
-- never adds to it), and open payslips of everyone in either sheet become stale
create function approve_pay_inputs(p_batch bigint, p_user text) returns void language plpgsql as $$
declare b pay_input_batches; e bigint;
begin
  select * into b from pay_input_batches where id = p_batch for update;
  if b.status is distinct from 'draft' then raise exception 'batch % is not a draft', p_batch using errcode = 'P0001'; end if;
  if b.uploaded_by = p_user then raise exception 'the uploader can''t approve the sheet' using errcode = 'P0001'; end if;
  if exists (select 1 from payroll_runs r where r.entity_id = b.entity_id and r.period_start = b.period_start
                and r.kind = 'regular' and r.status in ('released','paid','locked')) then
    raise exception 'the period is closed: corrections go into an adjustment run' using errcode = 'P0001';
  end if;
  for e in select distinct i.employee_id from pay_inputs i join pay_input_batches o on o.id = i.batch_id
            where o.id = p_batch or (o.entity_id = b.entity_id and o.period_start = b.period_start and o.source = b.source and o.status = 'approved') loop
    perform mark_payslips_stale(e, b.period_start, b.period_end);
  end loop;
  update pay_input_batches set status = 'superseded'
   where entity_id = b.entity_id and period_start = b.period_start and source = b.source and status = 'approved';
  update pay_input_batches set status = 'approved', approved_by = p_user, approved_at = now() where id = p_batch;
end $$;

-- what the engine reads (and puts the batch ids into inputs_hash)
create view approved_pay_inputs as
select b.entity_id, b.period_start, i.employee_id, i.component, sum(i.amount_piasters) as amount_piasters,
       array_agg(distinct b.id) as batch_ids
  from pay_inputs i join pay_input_batches b on b.id = i.batch_id
 where b.status = 'approved'
 group by 1, 2, 3, 4;
```

---

## 7. Corrections to a closed month: adjustment runs

**Rules**
- **A period is closed once its run is `released` or later.** Before that, a change makes the payslip stale (section 6). After that, it goes here.
- **A closed run is never "fixed" by editing it.** The correction is an **adjustment run** (`kind = 'adjustment'`, `adjusts_run_id` = the original) in the **current open period**: recalculate the affected employees for the original period with the corrected inputs **and the rule rows in force for that period**, and write only the **difference lines** (recalculated − original, per component) with `for_period` set.
- Positive differences are paid with the adjustment run; negative ones are recovered under the deduction rules (caps, carry-forward); whether a recovery needs the employee's written consent is a lawyer's question.
- **Tax on back pay** (taxed in the month paid, or spread back to its months) is a method question for the accountant (a rule row).
- **The difference is taken against everything already booked for that employee-month**, not against the original run alone: the original run, earlier adjustment lines with that `for_period`, and off-cycle runs in that month (every non-cancelled, non-parallel run, the same set as `employee_month_booked`, so two adjustment runs open at once can't both pay the same change; if an earlier one is cancelled, recalculate the later one). Comparing with the original run only pays a correction a second time when the month is corrected twice (March released, +500.00 for a late raise paid in May, an overtime fix in June pays the 500.00 again). **So the recalculation must cover the whole employee-month too:** the regular payslip AND every off-cycle component in that month (bonus, leave encashment), recomputed with that month's limits, never the regular payslip alone; otherwise each off-cycle line comes back as "recalculated 0 − booked X" and a March bonus is clawed back in June's overtime fix.
- The adjustment run goes through the same states, approvals and payouts as a regular run, and its lines count in the employee-month totals of the month they correct.
- **A month before go-live has no original run:** the original is the `imported_history` row for that employee-month (`payouts-statutory-and-exit.md`).

```sql
-- difference lines for one employee and month: the recalculated lines (jsonb array of {component, amount}) minus
-- EVERYTHING already booked for that employee-month at this employer: the original run, earlier adjustment lines
-- with that for_period, off-cycle runs in the month (any non-cancelled, non-parallel run, like employee_month_booked).
-- p_this_run = the adjustment run being built, so its own lines are never counted.
-- p_recalc = the WHOLE employee-month recomputed (the regular payslip AND every off-cycle component in that month,
-- with the month's limits), never the regular payslip alone: otherwise off-cycle lines come back as negative differences.
create function adjustment_differences(p_original_run bigint, p_employee bigint, p_recalc jsonb, p_this_run bigint default null)
returns table (component text, original bigint, recalculated bigint, difference bigint) language sql stable as $$
  with m as (select r.entity_id, p.assigned_month as month from payroll_runs r join payslips p on p.run_id = r.id
              where r.id = p_original_run and p.employee_id = p_employee limit 1),
       o as (select l.component, sum(l.amount_piasters) as amt
               from payslip_lines l join payslips p on p.id = l.payslip_id join payroll_runs r on r.id = p.run_id, m
              where p.employee_id = p_employee and r.entity_id = m.entity_id
                and r.status <> 'cancelled' and r.kind <> 'parallel' and r.id is distinct from p_this_run
                and date_trunc('month', coalesce(l.for_period, p.assigned_month))::date = m.month
              group by l.component),
       n as (select x->>'component' as component, sum((x->>'amount')::bigint) as amt from jsonb_array_elements(p_recalc) x group by 1)
  select coalesce(o.component, n.component), coalesce(o.amt, 0), coalesce(n.amt, 0), coalesce(n.amt, 0) - coalesce(o.amt, 0)
    from o full join n on n.component = o.component
   where coalesce(n.amt, 0) <> coalesce(o.amt, 0)
$$;
```

---

## 8. Payslips and salary confidentiality

**Rules**
- **Salary is visible only to roles that need it**: payroll staff and the employee's own payslip; a manager may see their team's attendance, not pay. Enforce it in every API, export, search index, audit diff and log, not only on screen (`admin-dashboard` owns the permission matrix and redaction helpers; this skill says which fields are confidential: salary components, net, bank details, national ID, medical leave documents).
- **List APIs never select salary fields** for general use (`/api/employees` returns name, code, department); payroll screens use a separate permission-checked route.
- **Mask in logs and exports** (salary, IBAN or account number except the last 4, national ID); never send them to analytics or AI prompts.
- **Encrypt what is looked up but never summed** (bank account, national ID) in the app, with the key outside the database (`security-engineer` owns the mechanics); **don't encrypt salary amounts** that the run must sum: protect them by role.
- **Confidential payroll group:** a per-employee `pay_confidential` flag (management pay) limits that employee's pay to named users in every screen, report, variance view, export, journal detail, bank-file preview, simulation and AI feature. Everyone else sees only totals that include them. Role scope by org unit can't do this alone.
- **A payslip** shows every line with its name, the period and pay date, the employer, days paid, the contribution wage, any cap or ceiling applied, year-to-date totals, carried deductions, the remaining loan balance, the leave balance and a masked payout method (last 4 digits). It is in the employee's language (RTL for Arabic, `ux-designer`), as a PDF stored privately with a short-lived link, password-protected when it leaves the app. **The PDF is frozen at release:** rendered once as the run is released, stored with its bytes and SHA-256 (`payslip_documents(payslip_id, storage_key, sha256, rendered_at)`), and every later download serves that file. Re-rendering from today's data shows a renamed department, a new address or a changed rule on last year's payslip; a correction comes with the adjustment run's own payslip. Sending it by email or WhatsApp belongs to `notifications-engineer`; employees without app access get a printed copy signed on receipt.
- **Payslip queries:** an employee's question references a payslip line, has an owner and a response target, can open an adjustment trigger, and its outcome is audited. It is never a chat thread nobody closes.

---

## 9. Prisma, MySQL 8 and jobs

- **Prisma has no `CHECK`, partial unique index, exclusion constraint or trigger:** put them in a raw SQL migration (`--create-only`). MySQL has no exclusion constraints and no partial indexes: check rule-row overlaps in the function that confirms a row (inside a transaction that locks the rule code with `SELECT … FOR UPDATE` on a parent row), and emulate partial unique indexes with a generated column that is `NULL` when the condition is false.
- **MySQL triggers** can refuse changes with `SIGNAL SQLSTATE '45000'`; the payslip lock trigger is the same idea. Without triggers, at least put the status condition in every `update`/`delete` (`where: { id, run: { status: { in: ['draft','calculated'] } } }`) and test it.
- **`Decimal(14,2)` columns arrive as `Prisma.Decimal`** objects; keep one money helper and never mix with `Number`.
- **Tenant isolation** without RLS: a Prisma client extension that adds the company filter, plus raw queries and jobs checked by hand (`security-engineer`). A user who works for two companies must send the company with each payroll action; never trust "the current company" in a cookie when two tabs are open.
- **Jobs:** BullMQ (or similar) with `jobId: payroll:${tenantId}:${entityId}:${payType}:${periodStart}` for a regular run so a double click adds one job; staging and production never share a queue prefix.
