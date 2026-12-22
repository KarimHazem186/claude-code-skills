# Discovery, validation and success metrics

Read this in Shape mode (problem, users, validation plan), when choosing success metrics or analytics events, when the user asks "how do I know if people want this?", and when deciding pricing, the business model or whether each order earns more than it costs (§7).

---

## 1. Finding the problem and the primary user

Answer these in writing before any feature list:

| Question | Bad answer | Good answer |
|---|---|---|
| Who? | "Everyone who plays football" | "Guys 18–30 in Nasr City who organize a weekly 5-a-side game for their group" |
| What pain? | "Booking is hard" | "Takes 5–10 calls; owners don't answer; slots get double-booked" |
| How today? | "There's nothing" | "Call the pitch, WhatsApp groups, go there in person" |
| How often? | — | "Every week" (frequent pain = better product) |
| Why switch? | "Our app is better" | "Saves calls and guarantees the slot" |
| Why now? | — | "Owners already take bookings on WhatsApp; players book on phones" |

**Jobs to be done:** "When I'm organizing this week's game, I want to lock a pitch at our usual time fast, so that the group doesn't fall apart." The job tells you what matters (speed, certainty) and what doesn't (social features).

**Two-sided products** (riders/drivers, players/pitch owners, buyers/sellers): pick the side that's harder to get and start there, often by signing up the supply side **by hand** (visit 5 pitch owners) before building anything for them.

## 2. Talking to users (5 conversations beat 50 opinions)

Rules:
- Ask about **past behaviour**, not opinions about the future. "Tell me about the last time you booked a pitch" beats "Would you use an app for this?" (everyone says yes).
- Don't pitch the idea in the first half. Listen.
- Ask for numbers: how often, how long, how much they pay today.
- End with a small commitment: try the manual version, join the waitlist, pay a deposit, introduce a friend.

Script (adapt; ask in the user's language):
1. Tell me about the last time you <did the job>. What happened?
2. What was the hardest or most annoying part?
3. How do you handle it today? What have you tried?
4. How much time/money does it cost you? How often?
5. If you could change one thing about it, what would it be?
6. (End) We're testing a simple way to <value>. Want to try it with your next <booking>?

Write each conversation as 5 lines: who, today's way, pain (their words), how often, commitment yes/no.

## 3. Cheap tests before code

**Test the riskiest assumption first.** List the assumptions the idea rests on (the pain is real, they'll pay, the supply side will join, they'll come back) and rank each by "if wrong, the idea dies" × "how unsure we are". Test the top one first with the cheapest method below. Weeks spent on UI preferences are wasted if the pitch owners never agree to use the system.

| Test | What it tells you | Effort |
|---|---|---|
| 5–10 user conversations | Is the pain real and frequent? | Days |
| Landing page + waitlist (one page, a form, a WhatsApp/Instagram post or a small ad) | Will strangers leave a phone/email for it? | A day |
| Concierge / manual version (WhatsApp + a Google Sheet, you do the work by hand) | Will they actually use it and come back? | A week |
| Fake door inside an existing app | Do users click on the new feature? | Hours |
| Pre-sale / deposit | Will they pay? | Days |

**Agree the go/stop signal before the test**, write it in the PRD, and check it on a date. Examples (set your own; these are not benchmarks):
- Go: 3 of 5 interviewees describe the pain without prompting, and 2 agree to try the manual version.
- Go: 20 of the first 30 manual bookings come back for a second week.
- Stop/change: nobody books twice in the first month; owners don't answer the WhatsApp confirmations.

Don't quote "typical conversion rates" as facts. If the user wants a benchmark, say it varies a lot and suggest setting their own baseline from the first test.

## 4. Choosing metrics

**North-star** = the number that goes up only when users get real value.

| Product type | North-star example | Vanity metric to avoid |
|---|---|---|
| Booking | Completed bookings per week | App downloads |
| E-commerce / delivery | Orders delivered per week | Page views |
| SaaS for shops | Weekly active shops doing the core action (invoices sent) | Sign-ups |
| Marketplace | Successful transactions per week | Listings created |
| Content / community | Weekly users who post or reply | Followers |

**Input metrics (2–3):**
- **Activation:** % of new users who reach the first value within N hours/days (first booking, first invoice).
- **Retention:** % who do the core action again in week 2 and week 4.
- **Funnel conversion:** each step of the core flow (`started` → `submitted` → `confirmed`).
- For money: average order value, repeat purchase rate. For a marketplace: % of requests fulfilled.

Set a target with a date; if there's no data yet, call it "first guess" and revisit after 2–4 weeks.

## 5. Analytics events

- Name events `object_action` in snake_case, past tense: `booking_started`, `booking_confirmed`, `booking_cancelled`, `coupon_applied`.
- Track the core flow first (5–10 events is plenty for an MVP). Add a few properties: ids, amounts, step, reason for failure.
- **No personal data** in events (names, phones, emails, addresses, exact location). Use internal ids. Mention it in the PRD's metrics section.
- If there's no analytics tool, a database query counting rows (confirmed bookings per week) is a fine start. Adding PostHog, Google Analytics, Mixpanel or Plausible: ask first; cookie/consent rules may apply depending on the tool and where the users are (check).

```markdown
| Event | When | Properties |
|---|---|---|
| booking_started | User opens the booking form | pitch_id, slot_time |
| booking_submitted | Form sent | pitch_id, slot_time |
| booking_confirmed | Owner confirms | booking_id, minutes_to_confirm |
| booking_cancelled | Cancelled by anyone | booking_id, by (player/owner), reason |
```

## 6. Egyptian market notes (check before relying on them)

Use these as questions to check with the user, not facts to put in the PRD:
- **Payment:** cash on delivery and paying at the place are common; online options include card gateways and aggregators (e.g. Paymob, Fawry), mobile wallets and InstaPay. Providers, fees, settlement times and business-account requirements change: **check current options** before promising online payment in v1.
- **Communication:** customers expect WhatsApp; a `wa.me` link or WhatsApp confirmations by hand are a strong first version. Automated WhatsApp messaging needs the WhatsApp Business Platform (check its current rules and pricing).
- **Devices:** mobile first, mostly Android, varied network quality; keep the first version light (`speed-engineer`).
- **Language:** Arabic first for consumer apps, often with English terms mixed in; RTL done properly (`ux-designer`).
- **Trust:** phone number is the usual identity; addresses are often descriptive (landmarks) rather than structured.

## 7. Pricing and business model (decide before building billing)

Prices themselves come from the user and real customers, never from you. What you bring is the questions and the order:

- **Pick a unit the customer already thinks in:** per branch, per user, per employee on payroll, per order, per clinic. It should grow with the value they get and be easy to count on an invoice. Avoid units the customer can't predict (per API call) for small businesses.
- **Monthly subscription vs one-time licence plus yearly maintenance.** For ERPs, POS and HR systems sold to Egyptian businesses, a one-time price plus a yearly support and updates fee is common, as is monthly SaaS; ask which the target customers already pay for (check, don't assume). On-premise installs usually go with the one-time model (`system-designer` multi-tenant.md §8).
- **Setup and data-migration fees** as their own line: importing the customer's Excel, opening balances, training. They are real work and often the first revenue.
- **Custom work** for one client is a separate quote; whether it then goes into the product for everyone is a product decision (Prioritize).
- **B2B payment terms:** businesses usually pay by bank transfer or cheque against an invoice, often with net-30 terms and tax withheld at source, not by card at signup; the accountant confirms the invoicing and tax side. What happens when a client stops paying is in the contract (a lawyer), not a hidden switch.
- **Test the price before building billing:** show the price to 5 real target customers (a one-page offer or a call), or take a deposit or a signed order. "Would you pay?" doesn't count; paying does.
- **Write the decision down** (decisions log): unit, plans and what each includes, what's free, the trial, the date. Then hand the build to `payments-engineer` (subscriptions, invoices, plan limits).

### Unit economics: does each order or user earn more than it costs?

Before building, check that one unit (an order, a booking, a paying shop per month) brings in more than it costs to serve. A commission smaller than the card fee plus the OTP SMS loses money on every booking, quietly, and more as it grows. Every number is an `Assumption:` from the user or the provider's current price list ("check current fees"), never from you.

```markdown
| Per booking (assumptions, check current fees) | Amount |
|---|---|
| Revenue: our commission or fee | <...> |
| Payment gateway: % + fixed fee per transaction | − <...> |
| Messages: OTP SMS, WhatsApp confirmation, reminder (per message × count) | − <...> |
| Courier / delivery, COD collection fee, failed COD returns (rate × cost) | − <...> |
| AI calls per use (tokens), if any | − <...> |
| Refunds and chargebacks (rate × average) | − <...> |
| **Contribution per unit** | <revenue − variable costs> |
| Fixed per month: hosting, per-tenant costs, tools, support time | <...> |
| **Break-even** | fixed costs ÷ contribution per unit = units per month |
```

- If the contribution is negative or close to zero, change the price, the unit or the flow (cash instead of card for small orders, fewer SMS, WhatsApp by hand) before building.
- **Flag any feature whose per-use cost isn't covered**: OTP on every login, an AI summary on every page view, SMS reminders on a free plan. Cost limits for AI go to `ai-features-engineer`, for SMS and OTP to `notifications-engineer`.
