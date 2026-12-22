# Prioritization, cutting scope and the roadmap

Read this in Prioritize mode, when the MVP is too big for the time, when the user asks for many features (or several apps) at once, or when the project is built for a client (§8).

---

## 1. Cutting to the core flow

1. Write the **one sentence** of value: "Players can book a pitch in under a minute."
2. Write the **core flow** that delivers it, 3–7 steps.
3. For every other feature ask: **can a user get the value without it?** If yes → not Must.
4. For every Must ask: **can it be done by hand, or more simply, for the first 20–50 users?**

| Feature people put in v1 | Simpler first version |
|---|---|
| Admin dashboard | Edit data directly in the database UI (Supabase table editor) or a Google Sheet |
| Online payment | Cash on delivery / at the place, or a payment link sent by hand |
| Native iOS + Android apps | A mobile-friendly website (add to home screen); stores later |
| Chat between users | WhatsApp link (`wa.me/<number>`) |
| Notifications system | A WhatsApp or SMS sent by hand, or one email |
| Ratings and reviews | Ask users directly; add later when there are enough transactions |
| Recommendations / AI matching | A sorted list and a filter |
| Loyalty points, referrals | A manual coupon code |
| Multi-language | The language of the first users; structure strings so adding one later is easy (`ux-designer`) |
| Accounts with profiles | Name + phone on the booking form; accounts when people return |

**Fake door:** show the button ("Pay online", "Pro plan"), count clicks (`fake_door_clicked`), then explain it's coming soon and offer a waitlist. Only for features, never for something the user would rely on (don't fake a payment).

## 2. MoSCoW for a launch

| Bucket | Meaning | Rule of thumb |
|---|---|---|
| **Must** | Without it the launch is pointless, broken or unsafe | ≈ 7 items or fewer; each has a one-line reason |
| **Should** | Important, but launch works without it (workaround exists) | First in line after launch |
| **Could** | Nice to have | Only if time is left; usually not |
| **Won't (now)** | Explicitly not in this release | Written down so nobody builds it "quickly" |

**Musts that are not features** (don't cut these to hit a date): users can't see or change other users' data; money and stock are calculated correctly on the server; password reset or another way back in if there are accounts; a way to contact support; privacy notice/terms when collecting personal data; backups of the database. Flag them; the HOW belongs to `security-engineer` and `devops-engineer`.

## 3. Light RICE for a growth backlog

`Score = Reach × Impact × Confidence ÷ Effort`

- **Reach:** users affected per month (rough).
- **Impact:** 3 big · 2 medium · 1 small · 0.5 tiny (on the north-star).
- **Confidence:** 100% data · 80% some evidence · 50% a guess.
- **Effort:** person-weeks (rough, labelled as a guess).

Show the scores in a table, sort, then **sanity-check by hand**: dependencies, safety Musts, and what the user knows that the numbers don't. RICE sorts; the user decides. Never present the estimates as facts.

## 4. Impact vs effort (quick version)

| | Low effort | High effort |
|---|---|---|
| **High impact** | Do now | Plan it (split into smaller releases) |
| **Low impact** | Maybe, if trivial | Don't |

## 5. Fitting a deadline

- Ask: the date, who builds it, how many days a week. Assume ~60–70% of time goes to the plan; the rest is bugs, setup and surprises.
- Effort per item as S (≤1 day) / M (2–3 days) / L (a week+), labelled as a guess. L items get split or cut.
- Sum the Musts. If they don't fit, **cut scope, not quality**: fewer features, done properly, beats everything half-done.
- Leave the last few days before launch for testing with real users and fixing.
- **External approvals set the real date, not the code.** List the slow non-code steps the Musts depend on: payment gateway merchant onboarding (business papers, review), WhatsApp Business API setup and template approval, SMS sender-ID registration, app store developer identity checks and Google Play's closed test before production, the domain and a business email. Write each one's wait as "check with the provider" (never a number from memory), **start them in week 1**, and keep a manual fallback for launch day (cash on delivery, a phone call, a WhatsApp message by hand).

## 6. Cleaning a messy backlog

1. Merge duplicates ("login with Google" + "social login").
2. Split epics ("payments" → pay cash on delivery · pay by card · refunds).
3. Turn vague items into a problem or drop them ("improve UX" → "users abandon checkout at the address step").
4. Tag bugs separately from features; launch-blocking bugs are Must.
5. Group by the flow step they belong to; anything not on the core flow is a candidate to cut.
6. Never delete the user's items; move them to Won't (now) / Later with a reason.

## 7. Now / Next / Later

```markdown
## Now (this release) — learn: will owners confirm bookings within 1 hour?
- See available slots for 3 partner pitches
- Book with name + phone
- Owner gets the booking on WhatsApp and confirms

## Next — only if Now works
- Owner dashboard to manage slots (learn: do owners keep slots up to date themselves?)
- Reminders 2 h before the game (learn: do no-shows drop?)

## Later (parked, no dates)
- Online payment / deposits · ratings · tournaments · native app
```

## 8. Client projects: scope baseline, change requests, sign-off

When the Goal is "for a client", scope that grows by "small additions" on WhatsApp has no end and no extra payment.

- **Freeze the Must list as the baseline** once the client agrees it (the PRD with a date). It is what the price covers.
- **Every new request is a change request**, logged with a rough estimate: accepted into this milestone (and something of the same size moves out), priced as extra work, or moved to Later. Nothing goes in "quickly" without a line in the log.

```markdown
| # | Date | Request (client's words) | Estimate (guess) | Decision | Price / moved out |
|---|---|---|---|---|---|
| CR-3 | YYYY-MM-DD | "Add a loyalty points page" | L | Later | — |
```

- **The acceptance criteria are the sign-off checklist** for each milestone: the client checks them, signs (or approves in writing), and the milestone is done. New wishes after sign-off are change requests.
- Contract wording, payment terms and what happens when a milestone isn't paid go to a lawyer, not into the PRD.

## 9. Pushing back on "everything in the MVP"

Polite, short, with reasons, and leave the decision to the user:

1. **Acknowledge the vision**: the big idea can stay the long-term goal.
2. **Why not all at once**: every extra product multiplies time and cost; marketplaces need both sides at once (no drivers → no riders); nothing is learned until everything is done; a big codebase built fast by AI is hard to fix.
3. **Offer one core flow** for one primary user, with what it proves.
4. **Show the path**: what comes next if it works, and the signal that unlocks it.
5. **Their call**: if they still want more, record it in the decisions log and sequence it into small releases.

Example (Egyptian Arabic, adapt):

> الفكرة الكبيرة ممكن تفضل هي الهدف. بس لو بنينا أوبر وطلبات وفيسبوك مرة واحدة، هتاخد شهور كتير ومش هنعرف أي جزء الناس فعلاً محتاجاه غير في الآخر. خلّينا نبدأ بحاجة واحدة لنوع واحد من المستخدمين، نجربها مع ناس حقيقيين في أسبوعين تلاتة، ولو نجحت نكبّر عليها. تحب نبدأ بأنهي واحدة؟
