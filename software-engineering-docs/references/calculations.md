# Calculations (`data/compute.mjs` → `numbers.json`)

Every number in the document comes from here. Each method below says what it reads, the convention used, and what the text must say about it.

## Function points (IFPUG 4.3)

- **ILF**: each non-link table (or each `FILES` group). RET = tables in the group, DET = columns. Complexity from the RET/DET matrix (RET 1 / 2–5 / 6+ × DET 1–19 / 20–50 / 51+). Weights ILF 7/10/15, EIF 5/7/10.
- **EI / EO / EQ**: each `API` row with `fp !== false`. `kind` decides (`input`, `output`, `query`); without it, GET → EQ and the rest → EI. `cx` defaults to Average. Weights EI 3/4/6, EO 4/5/7, EQ 3/4/6.
- **VAF** = 0.65 + 0.01 × ΣGSC (14 ratings 0–5, from `ASSUMPTIONS.gsc`, team-rated). FP = UFP × VAF.
- **LOC** = FP × gearing factor (`locPerFp`, a published average for the language, marked assumed).
- Say in the text: the counting is from the data model and the endpoint list, not a certified count; FP are counted on the delivered scope.

## COCOMO 81

- Basic: E = a·KLOC^b, T = c·E^d, for organic (2.4, 1.05, 2.5, 0.38), semi-detached (3.0, 1.12, 2.5, 0.35), embedded (3.6, 1.20, 2.5, 0.32).
- Intermediate: E = a·KLOC^b·EAF with a = 3.2 / 3.0 / 2.8 and the 15 effort multipliers (Boehm 1981). `compute.mjs` holds the multiplier table; only the ratings are project inputs, each a team judgement to state.
- Reuse (optional `ASSUMPTIONS.reuse`): AAF = 0.4 DM + 0.3 CM + 0.3 IM, EKLOC = KLOC × (new + adapted × AAF).
- Cost = E × cost per person-month (`costPerPM`, assumed, with its currency).
- **Compare with reality**: `N.staffing.effectivePM` (team × months × availability). If the estimate and the actual differ widely, explain it (part-time team, framework reuse, COCOMO 81 assumes 152-hour full-time months and full documentation). Never hide a gap.

## CPM

- **Links**: a predecessor is finish-to-start by default; `"B:SS+5"` (or `{ id, type, lag }`) gives start-to-start, finish-to-finish or start-to-finish with a lag (negative = lead). Use SS when work overlaps ("the front end starts in the back end's second week") instead of splitting an activity to fake it. The passes, floats and PERT handle all four types; the network draws a typed link dashed and the activities table prints its type.
- **Several critical paths**: `N.cpm.criticalPaths` lists every zero-float chain and `criticalIds` every critical activity; the chapter names them all (`N.cpm.critical` is only the first).
- Network from `DEPS` (finish-to-start unless a link is typed). Forward pass ES/EF, backward pass LS/LF. Total float TF = LS − ES, free float FF = min ES(successors) − EF, independent float IF = max(0, min ES(succ) − max LF(pred) − d).
- Critical paths: chains of TF = 0 activities joined by zero-slack links, from a start to the finish.
- **Dates**: `projectStart` + working days, skipping `weekend` (default Friday and Saturday); `calendarDays: true` uses calendar days. The Gantt chart and the CPM table print these dates; say which convention.
- A cycle in `DEPS` stops the script with the cycle named.

## PERT

- te = (to + 4tm + tp) / 6, σ² = ((tp − to) / 6)². Activities without `o`/`p` get to = 0.75 tm and tp = 1.5 tm, listed in `N.pert.assumedThreePoint`: say these are assumed.
- Project σ from the variance along the PERT critical path. P(T) = Φ((T − Te) / σ), shown for the CPM duration, Te, +10% and +20%.

## Earned value (optional `ASSUMPTIONS.ev`)

- BAC spread over activities by duration. PV at the status day = planned share of each activity; EV = budget × `pct` complete; AC = EV × `acFactor` unless actual costs exist.
- SV = EV − PV, CV = EV − AC, SPI = EV / PV, CPI = EV / AC, EAC = BAC / CPI, ETC = EAC − AC, VAC = BAC − EAC, TCPI = (BAC − EV) / (BAC − AC).
- Unless the project tracked real costs, this is an **illustrative status**: say so in the section and in the table caption or a note.

## Cyclomatic complexity and Halstead (on `codeSample`)

- V(G) three ways: E − N + 2 from the flow graph, P + 1 with P the number of decision statements, regions of the planar graph. `compute.mjs` checks the first two agree.
- **Two conventions**: decision level (each `if`/`while`/`case` counts once) and condition level (each `&&`/`||` adds one: `N.vg.VGp`). State which you use; basis paths follow the decision level, MC/DC and multiple-condition coverage use the condition level.
- Halstead: operators (keywords, symbols, calls) and operands (names, literals). n = n1 + n2, N = N1 + N2, V = N log2 n, D = (n1/2)(N2/n2), E = D·V, T = E/18 s, B = V/3000, N̂ = n1 log2 n1 + n2 log2 n2. Token rules vary between textbooks: state the rule (a bracket pair counts once, a call is an operator).

## Availability and reliability

- Downtime allowed by an availability target, two conventions that differ slightly: **per 30 days** (43.2 min at 99.9%) and **year / 12** (43.8 min). Always say which.
- A = MTTF / (MTTF + MTTR), MTBF = MTTF + MTTR, λ = 1 / MTTF, R(t) = e^(−λt) (constant failure rate).
- Reliability growth (Goel–Okumoto): μ(t) = a(1 − e^(−bt)); remaining defects a·e^(−bt). Parameters are illustrative unless fitted to real defect data.

## Quality

- Defect density DD = defects / KLOC; DRE = pre-release / (pre + post) × 100. Without real counts (`defects: null`) the values are illustrative and `N.quality.illustrative` is true: print the marker.

## Traceability

- `N.trace`: requirements with at least one test, the untested ones, FRs with no use case. Appendix A prints them; an untested Must requirement is a finding, not a footnote.
