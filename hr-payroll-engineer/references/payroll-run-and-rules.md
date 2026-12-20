# The payroll engine, its dated rule tables and the payroll run

Read this before writing or reviewing salary packages, tax, social insurance or any other statutory parameter, the gross-to-net calculation, proration for joiners, leavers and unpaid absence, overtime pay, bonuses and other lump sums, gross-up (an agreed net salary), loans and other deductions, a negative net, the payroll run and its states, payslips, recalculation, or corrections to a month that was already paid. Bank files, cash payouts, statutory outputs, go-live balances and the final settlement are in `payouts-statutory-and-exit.md`; attendance and leave in `attendance-and-leave.md`.

The SQL below is self-contained and was run on Postgres 16 (a throwaway container), including: two confirmed rule rows for the same code with overlapping dates (refused), a rule row used by a run edited (refused), a run approved by its preparer (refused), a run approved by someone who changed a salary since the last approved run (refused) while a change made before that run's approval doesn't block, approval with an active employee missing from the run (refused), skipping from `draft` to `released` (refused), a payslip line edited, added or deleted after approval (refused), a direct `update payroll_runs set status` (refused), a negative net (refused by the check), a second regular run for the same month (refused), an adjustment run for a closed month that writes only the differences, and the rule rows a run used listed afterwards. The JavaScript (rounding, lump sums, gross-up, proration, deductions) was run with Node 24 on the example table below. Prisma and MySQL notes were **not** run; test them in the project.

**Every number in the examples is an example value, not a real rate.** The real values (tax bands and exemptions, social-insurance rates, floor and ceiling, minimum wage, overtime premiums, deduction caps, end-of-service formulas) come from the accountant or lawyer and current official sources, are entered as dated rows with a source and a worked example, and are never written from memory.

---

## 1. Rules are dated data, not code

**What goes wrong:** this year's tax bands are a `TAX_BRACKETS` constant; in January someone edits it and every past payslip recalculates differently; a mid-year change in the insurance ceiling applies to the whole year; nobody can say which rate a March payslip used; an open legal question blocks every run forever, or is answered silently in code.

**Rules**
- **Every statutory or policy parameter is a rule row** with `rule_code`, scope (country, or one legal entity), `effective_from`, `effective_to`, `params` (JSON), **`source`** (the law, decree, circular or accountant memo it came from) and **`worked_example`** (one employee's numbers the accountant checked). Confirmed rows for the same code and scope **can't overlap** (an exclusion constraint).
- **The engine picks the row in force for the period it calculates**, so a correction to March run in June uses March's rules. An adjustment run can span periods with different rule rows; each line records the row it used.
- **Every run records the rule rows it used** (`run_rule_rows`), and **a used row can't be edited**; a correction is a new row with new dates (and an adjustment run if paid months were wrong).
- **Statuses:** `draft` (entered, not usable), `confirmed` (source and sign-off), `tenant_assumption` (a method question still open legally, where the customer's accountant **signs a documented default with an effective date** so runs can proceed; when the answer comes, a new confirmed row and, if needed, an adjustment run), `retired`.
- **Unknown value → a blocking open question, not a guess.** The run refuses to calculate if a rule it needs has no usable row for the period.
- **Which parameters exist** (a checklist to ask the accountant about; the values are theirs): income-tax bands, the personal exemption and how it applies (before or after annualizing), any cliff where a band is lost above an income, rounding of taxable income; social-insurance employee and employer rates per branch, the insurable wage definition (which components count), floor and ceiling and their yearly change, groups with different treatment (under-age workers, pensioners, foreigners); other statutory contributions and their base; the minimum wage; overtime premiums (day, night, rest day, holiday), the hourly divisor and whether premiums use basic or total pay; deduction caps (loans, other debts, penalties, court orders); leave entitlements and encashment rules; end-of-service and final-settlement formulas; filing and payment deadlines.

```sql
create extension if not exists btree_gist;

create table entities (
  id   bigint generated always as identity primary key,
  name text not null,
  country text not null default 'EG',
  tz   text not null default 'Africa/Cairo'
);
create table employees (
  id        bigint generated always as identity primary key,
  entity_id bigint not null references entities,
  code      text not null,
  hire_date date not null,
  exit_date date,
  unique (entity_id, code)
);

create table rule_rows (
  id             bigint generated always as identity primary key,
  country        text   not null,
  entity_id      bigint references entities,               -- null = the whole country
  rule_code      text   not null,                          -- 'income_tax_bands', 'si_employee', 'overtime_premiums', ...
  effective_from date   not null,
  effective_to   date,                                      -- inclusive; null = until replaced
  params         jsonb  not null,
  source         text   not null check (length(trim(source)) > 0),
  worked_example text   not null check (length(trim(worked_example)) > 0),
  status         text   not null default 'draft' check (status in ('draft','confirmed','tenant_assumption','retired')),
  signed_off_by  text,                                      -- the accountant or firm that signed it
  signed_off_at  timestamptz,
  check (effective_to is null or effective_to >= effective_from),
  check (status not in ('confirmed','tenant_assumption') or (signed_off_by is not null and signed_off_at is not null)),
  constraint rule_rows_no_overlap exclude using gist (
    rule_code with =, country with =, (coalesce(entity_id, 0)) with =,
    daterange(effective_from, effective_to, '[]') with &&
  ) where (status in ('confirmed','tenant_assumption'))
);

-- the row in force for one entity on one date: the entity's own row wins over the country row
create function rule_for(p_code text, p_entity bigint, p_on date) returns rule_rows language sql stable as $$
  select r.* from rule_rows r join entities e on e.id = p_entity
   where r.rule_code = p_code and r.country = e.country
     and (r.entity_id = p_entity or r.entity_id is null)
     and r.status in ('confirmed','tenant_assumption')
     and p_on between r.effective_from and coalesce(r.effective_to, 'infinity'::date)
   order by r.entity_id nulls last limit 1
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

```sql
create table salary_packages (
  id             bigint generated always as identity primary key,
  employee_id    bigint not null references employees,
  effective_from date   not null,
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
- **Overtime is paid only from approved overtime minutes** (`attendance-and-leave.md`), at premiums, divisors and bases from rule rows.

```js
// EXAMPLE TABLE, example values, not real rates: bands in piasters and basis points, plus a cliff
const EXAMPLE_TABLE = {
  bands: [[4_000_000n, 0n], [8_000_000n, 1000n], [15_000_000n, 2000n], [null, 2500n]],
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

What this example table gave when run (example values, not real rates):
- **Lump sum:** 15,000.00 a month plus a 60,000.00 bonus. The true annual tax is 40,500.00. The ×12 method withheld 40,833.33 over the year. The marginal method withheld 40,500.00.
- **Cliff:** a gross of 25,000.00 nets 20,375.00. A gross of 25,000.01 nets 20,041.67.
- **Gross-up:** for a target of 20,374.00 net, the segment search gives a gross of 24,998.67, which is in the cliff zone and gets flagged. Plain bisection gives 25,443.11. A brute-force scan confirmed the segment answer is the minimum.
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
```

---

## 6. The payroll run: a document with states and a lock

**What goes wrong:** the run is recalculated after the bank was paid, so payslips no longer match the money that left; HR "fixes" last month by editing a payslip; two people click "run payroll" and two runs exist; the person who changed an employee's salary also approves the run; an employee who left is still paid, or a new joiner is forgotten.

**Rules**
- **States:** `draft → calculated → approved → released → paid → locked`, plus `cancelled`. Allowed moves only: recalculate (`calculated → draft`), revoke (`approved → calculated`), un-release (`released → approved`) and cancel (from `draft`, `calculated` or `approved`), each with a reason. **No revoke, un-release, recalculate or cancel while a non-void bank file or a recorded cash payout exists** (the guard is in `payouts-statutory-and-exit.md`). Bank files come only from `released` runs.
- **Payslips and their lines can change only while the run is `draft` or `calculated`** (a DB trigger). **A paid or locked run is never edited**: corrections are **adjustment runs** in the open period (section 7).
- **One regular run per (entity, period)** (a partial unique index); a background job uses a deterministic job id (`payroll:{tenant}:{entity}:{period}`) so a double click doesn't start two.
- **Separation of duties:** the preparer can't approve; whoever created or approved a salary change (or a bank-detail change) for an employee in the run since the last run can't approve or release it.
- **Completeness before approval:** every active employee in the period has exactly one payslip (or an exclusion with a reason), and no one whose exit date is before the period is paid. A variance report against the previous run (headcount, gross, net, per employee changes above a threshold) is shown to the approver.
- **Every run records the rule rows it used**; every transition is an event row (who, when, from, to, reason).

```sql
create table payroll_runs (
  id             bigint generated always as identity primary key,
  entity_id      bigint not null references entities,
  period         date   not null check (extract(day from period) = 1),   -- first day of the month paid
  kind           text   not null default 'regular' check (kind in ('regular','adjustment','off_cycle')),
  adjusts_run_id bigint references payroll_runs,
  status         text   not null default 'draft'
                 check (status in ('draft','calculated','approved','released','paid','locked','cancelled')),
  calculated_by  text,
  approved_by    text,
  released_by    text,
  check ((kind = 'adjustment') = (adjusts_run_id is not null))
);
create unique index one_regular_run on payroll_runs (entity_id, period) where kind = 'regular' and status <> 'cancelled';

create table payroll_run_events (
  id bigint generated always as identity primary key,
  run_id bigint not null references payroll_runs, from_status text, to_status text not null,
  by_user text not null, reason text, at timestamptz not null default now()
);
create table payslips (
  id             bigint generated always as identity primary key,
  run_id         bigint not null references payroll_runs,
  employee_id    bigint not null references employees,
  gross_piasters bigint not null,
  net_piasters   bigint not null check (net_piasters >= 0),          -- never negative: carry the rest forward
  payout_method  text   not null check (payout_method in ('bank','cash','wallet','card')),
  unique (run_id, employee_id)
);
create table payslip_lines (
  id              bigint generated always as identity primary key,
  payslip_id      bigint not null references payslips on delete cascade,
  step_no         int    not null,
  component       text   not null,
  amount_piasters bigint not null,
  rule_row_id     bigint references rule_rows,
  for_period      date                                                -- adjustment lines: the month they correct
);
create table run_rule_rows (run_id bigint references payroll_runs, rule_row_id bigint references rule_rows, primary key (run_id, rule_row_id));
create table run_exclusions (run_id bigint references payroll_runs, employee_id bigint references employees,
  reason text not null, by_user text not null, primary key (run_id, employee_id));
create table deduction_carry (
  id bigint generated always as identity primary key,
  employee_id bigint not null references employees, from_run_id bigint not null references payroll_runs,
  code text not null, amount_piasters bigint not null check (amount_piasters > 0), applied_in_run_id bigint references payroll_runs
);

-- payslips and lines change only while the run is draft or calculated
create function guard_payslip_change() returns trigger language plpgsql as $$
declare st text;
begin
  if tg_table_name = 'payslips' then
    select status into st from payroll_runs where id = coalesce(new.run_id, old.run_id);
  else
    select r.status into st from payslips p join payroll_runs r on r.id = p.run_id where p.id = coalesce(new.payslip_id, old.payslip_id);
  end if;
  if st not in ('draft','calculated') then
    raise exception 'payroll run is %: corrections go into an adjustment run', st using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger payslips_lock before insert or update or delete on payslips for each row execute function guard_payslip_change();
create trigger payslip_lines_lock before insert or update or delete on payslip_lines for each row execute function guard_payslip_change();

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
  if (new.entity_id, new.period, new.kind, new.adjusts_run_id) is distinct from (old.entity_id, old.period, old.kind, old.adjusts_run_id) then
    raise exception 'a run''s entity, period and kind are fixed' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger payroll_runs_guard before update or delete on payroll_runs for each row execute function guard_run_update();

-- the separation-of-duties window: changes made since the last approval of an earlier run of the same entity
create function last_run_approval(p_run bigint) returns timestamptz language sql stable as $$
  select coalesce(max(e.at), '-infinity') from payroll_runs r
    join payroll_runs o on o.entity_id = r.entity_id and o.id <> r.id and o.period <= r.period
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

-- active employees missing from a regular run, and leavers paid in it
create function run_completeness_problems(p_run bigint) returns table (employee_id bigint, problem text) language sql stable as $$
  select e.id, 'missing' from payroll_runs r join employees e on e.entity_id = r.entity_id
   where r.id = p_run and r.kind = 'regular'
     and e.hire_date <= (r.period + interval '1 month - 1 day')::date
     and (e.exit_date is null or e.exit_date >= r.period)
     and not exists (select 1 from payslips p where p.run_id = r.id and p.employee_id = e.id)
     and not exists (select 1 from run_exclusions x where x.run_id = r.id and x.employee_id = e.id)
  union all
  select p.employee_id, 'left_before_period' from payslips p join payroll_runs r on r.id = p.run_id join employees e on e.id = p.employee_id
   where r.id = p_run and r.kind = 'regular' and e.exit_date < r.period
$$;

create function set_run_status(p_run bigint, p_to text, p_user text, p_reason text default null) returns void
language plpgsql as $$
declare r payroll_runs; conflict text;
begin
  select * into r from payroll_runs where id = p_run for update;
  if not found then raise exception 'no run %', p_run using errcode = 'P0001'; end if;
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
  if p_to = 'approved' then
    if p_user = r.calculated_by then raise exception 'the preparer can''t approve the run' using errcode = 'P0001'; end if;
    conflict := approver_conflict(p_run, p_user);
    if conflict is not null then raise exception '%', conflict using errcode = 'P0001'; end if;
    if exists (select 1 from run_completeness_problems(p_run)) then
      raise exception 'completeness check failed: % problem(s)', (select count(*) from run_completeness_problems(p_run)) using errcode = 'P0001';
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
  if p_to = 'calculated' then
    insert into run_rule_rows select distinct p_run, l.rule_row_id from payslip_lines l join payslips p on p.id = l.payslip_id
     where p.run_id = p_run and l.rule_row_id is not null on conflict do nothing;
  end if;
end $$;
```

The calculation itself is the pure engine (section 4) called from the server for a run in `draft`: it deletes the run's payslips, writes new ones with their lines and rule row ids, then calls `set_run_status(run, 'calculated', user)`. A run in `calculated` goes back to `draft` (with a reason) to recalculate.

---

## 7. Corrections to a paid month: adjustment runs

**Rules**
- **A closed run is never "fixed" by editing it.** The correction is an **adjustment run** (`kind = 'adjustment'`, `adjusts_run_id` = the original) in the **current open period**: recalculate the affected employees for the original period with the corrected inputs **and the rule rows in force for that period**, and write only the **difference lines** (recalculated − original, per component) with `for_period` set.
- Positive differences are paid with the adjustment run; negative ones are recovered under the deduction rules (caps, carry-forward); whether a recovery needs the employee's written consent is a lawyer's question.
- **Tax on back pay** (taxed in the month paid, or spread back to its months) is a method question for the accountant (a rule row).
- The adjustment run goes through the same states, approvals and payouts as a regular run.

```sql
-- difference lines for one employee: recalculated lines (jsonb array of {component, amount}) minus the original run's lines
create function adjustment_differences(p_original_run bigint, p_employee bigint, p_recalc jsonb)
returns table (component text, original bigint, recalculated bigint, difference bigint) language sql stable as $$
  with o as (select l.component, sum(l.amount_piasters) as amt from payslip_lines l join payslips p on p.id = l.payslip_id
              where p.run_id = p_original_run and p.employee_id = p_employee group by l.component),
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
- **A payslip** shows every line with its name, the period, the employer, year-to-date totals and carried deductions, in the employee's language (RTL for Arabic, `ux-designer`), as a PDF stored privately with a short-lived link. Sending it by email or WhatsApp belongs to `notifications-engineer`; employees without app access get a printed copy signed on receipt.

---

## 9. Prisma, MySQL 8 and jobs

- **Prisma has no `CHECK`, partial unique index, exclusion constraint or trigger:** put them in a raw SQL migration (`--create-only`). MySQL has no exclusion constraints and no partial indexes: check rule-row overlaps in the function that confirms a row (inside a transaction that locks the rule code with `SELECT … FOR UPDATE` on a parent row), and emulate partial unique indexes with a generated column that is `NULL` when the condition is false.
- **MySQL triggers** can refuse changes with `SIGNAL SQLSTATE '45000'`; the payslip lock trigger is the same idea. Without triggers, at least put the status condition in every `update`/`delete` (`where: { id, run: { status: { in: ['draft','calculated'] } } }`) and test it.
- **`Decimal(14,2)` columns arrive as `Prisma.Decimal`** objects; keep one money helper and never mix with `Number`.
- **Tenant isolation** without RLS: a Prisma client extension that adds the company filter, plus raw queries and jobs checked by hand (`security-engineer`). A user who works for two companies must send the company with each payroll action; never trust "the current company" in a cookie when two tabs are open.
- **Jobs:** BullMQ (or similar) with `jobId: payroll:${tenantId}:${entityId}:${period}` so a double click adds one job; staging and production never share a queue prefix.
