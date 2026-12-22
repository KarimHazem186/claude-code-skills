# One-page PRD, user stories and the decisions log

Read this before writing or rewriting a PRD, a feature spec, user stories or the decisions log (Shape, Spec and Review modes), and before reviewing a long or AI-written spec or BA document (§4b).

---

## 1. One-page PRD template

Save as `docs/PRD.md` unless the project already keeps docs elsewhere. Aim for one screen of reading; link to longer specs instead of pasting them in. Write it in the user's language if they prefer; keep headings in English so `spec-check.mjs` and other sessions find them (Arabic headings also work).

```markdown
# <Product name> — PRD
Product stage: Idea | MVP | Growth · Last updated: YYYY-MM-DD · Owner: <name>

## Problem
<Who> struggles to <do what> when <situation>. Today they <current way>, which costs them <time/money/stress>.

## Primary user
<Concrete person: role, situation, where they are, phone/desktop>. Secondary (not designed for yet): <...>

## Job to be done
When <situation>, I want to <motivation>, so I can <outcome>.

## MVP — the one core flow
1. <user arrives / finds ...>
2. <does the key action>
3. <gets the value / confirmation>
Done by hand for now: <e.g. owner confirms on WhatsApp; admin adds pitches in the database>

## User stories
See section below or docs/specs/<feature>.md. Each story has acceptance criteria.

## Non-goals (not in this version)
- <feature> — later, after <signal>
- <feature> — never / not our product

## Success metrics
- North-star: <metric> — target <number> by <date>
- Activation: <first value within N hours/days>
- Retention: <% who do it again in week 2/4>
- Measured by events: `event_name` (properties), ... No personal data in events.

## Validation plan
<What we'll test, with whom, by when> · Go if: <signal> · Stop/change if: <signal>

## First users
Channel: <which group, page, partner or salesperson brings the first 20–50 users> · Who does it: <name> · Target: <count> by <date>
Two-sided: <which side is seeded by hand first, and how>

## Now / Next / Later
- Now: <MVP core flow>
- Next: <2–4 items, each with what we want to learn>
- Later: <parked ideas, no dates>

## Assumptions and open questions
- Assumption: <...> — check by <...>
- Open: <question> — who decides, by when
```

Rules:
- **Problem without a feature name.** "Players waste an hour of calls to book a pitch" is a problem; "an app to book pitches" is a solution.
- **Open questions live in their own section**, not as `TBD` inside requirements.
- **Numbers instead of adjectives** everywhere a requirement says fast, easy, simple, secure or scalable.
- If the PRD grows past ~2 pages, move feature specs to `docs/specs/<feature>.md` and link them.

---

## 2. User stories and acceptance criteria

### Story format

```
As a <specific user>, I want <one action>, so that <outcome>.
```

- One behaviour per story. If it has "and" in the action, it's probably two stories.
- Small: buildable and testable in a day or two.
- The role is a real user type from the PRD, not "the system" or "the developer".

### Acceptance criteria: Given / When / Then

```
Given <starting state>
When <the user does something>
Then <what they see / what changes>, measurable
```

Cover, for each story, the ones that apply:

| Case | Example question to answer |
|---|---|
| Happy path | What does success look like, exactly? |
| Empty state | What does the user see with no data yet? |
| Invalid input | Wrong format, too long, Arabic digits, spaces only |
| Limits | Max per user, expired, already used, out of stock, slot taken |
| Permissions | Not logged in? Another user's item? Admin only? |
| Failure | Network fails, payment fails, third party is down: what is kept, what is shown |
| Concurrency | Two users book the same slot / use the last coupon at the same time |
| Double action | User taps twice, presses Back, refreshes during submit |
| Undo / cancel | Can they cancel? Until when? What happens to money/stock? |

Write the **rule and that a message exists**; the exact wording and layout are `ux-designer`'s.

### Worked example: coupons in a small shop

Goal: let the shop owner run discount codes to bring back past customers. Non-goals: automatic discounts, stacking codes, referral codes, gift cards.

**Story 1.** As a shop owner, I want to create a coupon code with a percentage or fixed discount, so that I can run a promotion.
- Given I'm on the coupons page, when I create code `EID20` with 20% off, a minimum order of 300 EGP, an end date and a total limit of 100 uses, then it appears in the list as Active.
- Given a code `EID20` already exists (any letter case), when I create `eid20`, then I see that the code already exists and nothing is saved.
- Given I enter a percentage above 100 or a fixed amount ≤ 0, then the form refuses it with a field error.

**Story 2.** As a customer, I want to apply a coupon at checkout, so that I pay the discounted price.
- Given my cart is 400 EGP and `EID20` is active with min 300, when I apply it, then the total shows 320 EGP and the discount line shows −80 EGP.
- Given the code is expired / not started / used 100 times / unknown, when I apply it, then I see the specific reason and the total is unchanged.
- Given my cart is 250 EGP (below the minimum), then I see "add 50 EGP more to use this code".
- Given a fixed coupon of 100 EGP and a cart of 60 EGP, then the total is 0 (never negative); shipping is <decided: discounted or not>.
- Given I applied the code and then remove items so the cart drops below the minimum, then the coupon is removed with a message, before payment.
- Given one use per customer, when I already used it on a past order, then it's refused.
- Given two customers use the last remaining use at the same moment, then only one order gets it (the other sees "no longer available").
- Given the payment fails or the order is cancelled, then the use is returned (decided rule: <...>).
- The discount is calculated again on the server at order time; the price sent by the browser is never trusted (`security-engineer`).

Events: `coupon_applied` (code, cart_total), `coupon_rejected` (reason), `order_placed` (coupon_code, discount). Metric: share of orders with a coupon, and repeat orders from coupon users.

---

## 3. Decisions log

`docs/decisions.md`. Newest first, one short block each. Product decisions here; architecture decisions go to `system-designer`'s ADRs (`docs/adr/`).

```markdown
## YYYY-MM-DD — Cash only for the MVP
Decision: no online payment in v1; pay cash at the pitch.
Why: 3 of 5 owners said players pay cash today; a gateway needs a business account and weeks of setup.
Would change if: more than 20% of bookings are no-shows, or owners ask for deposits.
```

Also log: scope that was cut and why, a user's choice to keep something big after the trade-off was explained, a change of primary user, a metric target change.

---

## 4. Review checklist for an existing PRD

- [ ] Problem statement, without a feature name
- [ ] One primary user, concrete
- [ ] Today's solution / alternative
- [ ] MVP as one core flow; non-goals listed
- [ ] Stories have a role and acceptance criteria; edge/empty/error cases named
- [ ] No vague requirements without numbers (fast, easy, simple, user-friendly, etc., سهل, سريع)
- [ ] One north-star metric with a target, plus how it's measured
- [ ] Must list ≈ 7 or fewer
- [ ] How the first 20–50 users arrive, who does it, and by when
- [ ] Assumptions labelled; open questions in one place, no TBD scattered in requirements
- [ ] Short enough that someone will read it

## 4b. Reviewing a long or AI-written spec (BA document, blueprint, rules catalogue)

AI writes long, confident documents. Read them for these, on top of the checklist above (`scripts/spec-check.mjs` flags the first four by pattern):

- **Same rule, two values.** One overtime rate in the rules tab and another in the examples; two rounding rules. Search every rule id and every number across the whole document, then keep one definition and refer to it by id.
- **"Confirmed / مؤكد / Approved" with no source.** Confirmed by whom, when, from what? A law article and number, the accountant's or client's name and the date, or a signed meeting note. Without one it becomes `Assumption:` with who will confirm it.
- **Legal and compliance claims:** "fully compliant with the labour law / PDPL", "bank-grade encryption", "approved by the tax authority". Only a lawyer (and `privacy-legal`) can say so; remove them from anything a client sees until confirmed, and never put them in a contract or a sales deck from the spec.
- **Numbers stated as law:** tax brackets, social insurance shares and caps, minimum wage, end-of-service formulas, deadlines. Each needs a source and the date it was checked, and is built as dated configurable data, not code. Payroll and HR rules: `hr-payroll-engineer`.
- **Promises the system can't keep, and scope that grew inside the document:** "real-time", "100% accurate", "AI predicts", a module that appears in section 9 but not in the MVP. Replace them with measurable targets or move them to Later.
- **Calculation rules with no worked example.** Every rule that produces money or days gets one example with real numbers (input → expected output), agreed with the accountant or client; it becomes a test (`qa-engineer`).

Report these as a table (rule id or section, what's wrong, who must confirm, the fix) and ask before editing the document.
