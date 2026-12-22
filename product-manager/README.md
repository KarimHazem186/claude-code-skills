# product-manager

A Claude skill that makes Claude act like a practical product manager before and while you build with AI: decide **what** to build, for **whom**, and what "done" means, before the code.

AI usually starts coding a vague idea immediately, builds every feature at once, and nobody decides who it's for or what "done" means. This skill makes Claude turn the idea into **a clear problem, one primary user and the smallest version that solves it end to end**, write it on one page, and protect that scope while building.

## What it covers

| Area | Examples |
|---|---|
| **1. Problem and users** | Who has the pain, how they solve it today (WhatsApp, calls, Excel), why now, jobs-to-be-done, one primary user first |
| **2. MVP scope** | One core flow end to end, a cut list, manual-first ("concierge") and fake-door options; local realities like cash on delivery, WhatsApp, Arabic-first, mobile-first |
| **3. User stories** | "As a …, I want …, so that …" with Given/When/Then acceptance criteria, edge cases, empty and error states, non-goals |
| **4. Prioritization** | MoSCoW for a launch (Must ≈ 7 or fewer), light RICE for a growth backlog, impact vs effort, fitting a deadline, external approvals started in week 1, change requests and sign-off for client projects |
| **5. Success metrics** | One north-star + 2–3 input metrics (activation, retention), targets, named analytics events, no personal data in events |
| **6. Roadmap** | Now / Next / Later, small releases, what each release should teach, how the first 20–50 users arrive |
| **7. Validation** | Riskiest assumption first, talking to 5 users the right way, landing page and waitlist, a manual version, go/stop signals agreed before the test, pricing and unit economics (does each order earn more than it costs) |
| **8. Writing it down** | A one-page PRD, a decisions log, the Product profile in `CLAUDE.md`, handoffs to the other skills |

## Product stage (not a tier)

Unlike most skills in this set, it has no size tier. It records where the product is, as a fact:

| Product stage | Means | Focus |
|---|---|---|
| **Idea** | Nothing built yet, or a prototype nobody outside uses | Validate the problem before code |
| **MVP** | Building or just launched the first version | One core flow, cut everything else, measure |
| **Growth** | Real users come back on their own | Prioritize from data and feedback |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Shape** | "I have an idea", "عندي فكرة أبلكيشن", "what should the MVP be?" | Questions with options, then problem, primary user, MVP core flow, cut list, metric and how to validate. No code yet |
| **Spec** | "Spec the coupons feature", "write the user stories" | Stories with Given/When/Then criteria, edge cases, non-goals, events to measure |
| **Prioritize** | "We launch in 3 weeks, what first?", "clean up my backlog" | Must / Should / Could / Won't with reasons, Now / Next / Later, you confirm the cuts |
| **Review** | "Review my PRD", "راجع الخطة" | Read-only report with evidence, then asks what to fix first |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), made concrete for your idea and skipping what your files already say:

- **Primary user:** which side feels the pain most (e.g. players or pitch owners)
- **Today's solution:** WhatsApp/calls · another app · paper/Excel · haven't asked yet
- **Goal and time:** side project or business · first users in weeks or months
- If needed: how people pay at first (cash, online, free), where it runs (mobile web, app, WhatsApp by hand), what success looks like, language

## Safety

- It doesn't write code while shaping or specifying; you get the plan first, then it builds the first story when you say go.
- It never invents market sizes, competitor facts or statistics. Assumptions are labelled, with a way to check them.
- It pushes back, politely and with reasons, on "everything in the MVP", and leaves the final call to you.
- It never cuts what keeps users safe or legal (data isolation, correct payments, privacy basics) to hit a date.
- It asks before creating files other than the PRD, decisions log and Product profile, and never deletes your backlog items.

## The checking script

[`scripts/spec-check.mjs`](scripts/spec-check.mjs) is read-only and needs only Node (no packages).

```powershell
node "$HOME\.claude\skills\product-manager\scripts\spec-check.mjs" .
```

It reads `PRD.md`, specs, backlog and roadmap files, `docs/**/*.md`, and the `## Product profile` in `CLAUDE.md`, and finds:
- no problem statement, no target user, no non-goals, no success metric
- user stories without a role, or without acceptance criteria
- in long or AI-written specs: the same rule id with two different percentages, "Confirmed / مؤكد" with no source, legal or compliance claims, over-promises ("100%", "real-time"), and tax or insurance numbers with no source or date
- vague requirements without a number ("fast", "easy", "user-friendly", "etc.", "and more", "سهل", "سريع")
- an MVP / must-have list with more than ~7 items
- TODO/TBD left inside the requirements
- stories with no edge cases, errors or empty states mentioned anywhere

Whether the problem is real, the MVP is the right one, or the scope fits the time can't be checked by a script, so it reminds you to judge those by reading.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Shaping an app idea (Arabic) | 7/7 | 5/7 |
| Spec for a coupons feature | 6/6 | 6/6 |
| Prioritizing a backlog for a 3-week launch | 7/7 | 6/7 |
| Reviewing a vague PRD | 7/7 | 7/7 |
| Pushing back on a "super app" (Arabic) | 6/6 | 5/6 |
| **Total** | **33/33** | **29/33** |

Without the skill, two answers started writing code before the problem and the first version were agreed, and time estimates were given as facts.

In a trigger test with neutral prompts, it was picked on its own for its requests and not for near-misses (for example "review my PR for bugs" went to the built-in `/code-review`, a slow page to `speed-engineer`).

## Files

```
product-manager/
├── SKILL.md                         rules, questions, Product stage, modes, self-check
├── references/
│   ├── prd-template.md              one-page PRD, user stories and Given/When/Then, worked example, decisions log
│   ├── prioritization.md            cutting to the core flow, MoSCoW, light RICE, deadlines, Now/Next/Later, pushback
│   └── discovery-and-validation.md  problem and users, interview script, cheap tests, metrics, analytics events, Egyptian market notes
└── scripts/
    └── spec-check.mjs               read-only checker for product documents
```

## Install

Run these from the folder that *contains* the `product-manager` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\product-manager "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
