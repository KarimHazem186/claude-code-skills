# analytics-engineer

A Claude skill that makes Claude install, review and fix product analytics the way a careful analytics engineer would: a few planned events, sent from the right place, with no personal data, so the numbers match what really happened. It is sized to the questions the user actually needs answered.

AI usually installs analytics the noisy way. It turns on autocapture and session recording everywhere, fires `purchase` when the button is clicked instead of when the payment succeeds, and puts the user's email and phone in every event. It gives one action three names, loads the tag twice and mixes local test clicks into production. Then GA says 140 orders and the database says 90. This skill makes Claude **track only the events tied to the success metrics, send purchases and signups from the server after they're true, keep personal data out of events, and check every event arrives once**. It works with PostHog, GA4 with Consent Mode, Plausible, Umami, Mixpanel, and Meta/TikTok pixels with server-side conversions when the user runs ads.

## What it covers

| Area | Examples |
|---|---|
| **1. Tracking plan and naming** | Events chosen from the success metrics, `object_action` snake_case, GA4/Meta standard names kept where needed, a `docs/tracking-plan.md` file |
| **2. Client vs server events** | `order_completed` from the verified payment webhook, `user_signed_up` after the user row exists, client events only for intent, serverless flush, dedupe by order id |
| **3. Identity** | `identify` with the internal user id after login, `reset` on logout, the same id on the server, never email as the id |
| **4. Funnels, retention, dashboards** | One dashboard per question, signup → first order funnel, weekly retention on the core action, "count it from the database" SQL, internal users filtered out |
| **5. Attribution and ad pixels** | UTM saved on the user at signup, pixels only with ads and after marketing consent, Conversions API / Events API with a shared event id and hashed identifiers only with stored marketing consent, tagged links for WhatsApp/QR/bio traffic, gateway domains as GA4 unwanted referrals |
| **6. Experiments and feature flags** | Sticky server-side assignment, exposure events, the charged price from the server for the variant, one primary metric, run time fixed up front (no peeking), split-mismatch check, honest sample-size talk |
| **7. Consent and privacy** | No email/phone/name/address/tokens/full URLs in events, cookie banner only when needed, GA4 Consent Mode order, masked recordings, region, IP, retention, deletion, "check legal requirements" (GDPR, Egypt's Law 151 of 2020) |
| **8. Data quality** | One init per tool, an explicit app-env guard (not `NODE_ENV`, which previews share) and separate test/prod projects, SPA pageviews in PostHog, billing limits, public keys vs server-only secrets, ad-blockers and reverse proxies, checking each event in the live/debug view |

## Analytics levels

| Analytics level | For | Includes |
|---|---|---|
| **Minimal** | Before launch or early users: "how many visit, sign up, buy?" | Database counts, one pageview tool, 3–8 events with purchase/signup from the server, identify/reset, no personal data, a tracking plan |
| **Funnels** | Live with real users, "where do they drop off?", running ads | + funnels and retention, UTM capture, dashboards per question, test/prod projects, consent when needed, pixels with server-side conversions |
| **Experiments** | Enough traffic to test changes | + feature flags, sticky A/B assignment, exposure events, a primary metric and a sample-size check before each test |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "What should I track?", "which analytics tool?" | Picks the level and tool, writes the tracking plan and the dashboards that answer each question |
| **Build** | "Add PostHog", "add a signup funnel", "add an A/B test on pricing" | Builds the planned events and identity, then checks each event arrives once |
| **Review** | "Is my tracking OK?", "راجع الـ analytics قبل ما أطلق" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "الأرقام في GA مش زي الداتابيز", "events not showing", "conversions doubled" | Compares like with like, finds where events fire twice or from the wrong place, fixes it and explains what happens to past data |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **What you need to know:** visits/signups/purchases · where people drop off · which channel brings buyers · whether a change works better
- **Tool:** PostHog · GA4 · Plausible/Umami · choose for me
- **Where users are** and **whether you run ads**
- If needed: session recordings, logins, daily traffic, who reads the dashboards

## Safety

- No personal data in analytics: no email, phone, name, address, national id, tokens or full URLs with tokens. It never turns off masking or consent to "get more data".
- Purchases and signups are never tracked only from a click when the server can send them after they're true. Analytics code never changes app state.
- Analytics secrets (personal API keys, the Measurement Protocol `api_secret`, Conversions API tokens) stay on the server. Public project keys aren't reported as leaks.
- Tool facts (option names, free tiers, prices, consent rules) are never invented: it says "check current docs/pricing", and "check legal requirements" for privacy law.
- It pushes back on "track everything / record every session" and proposes a few events tied to the metrics, plus masked, limited recordings.
- It asks before paid plans, session recording, ad pixels, sending hashed emails to ad platforms or deleting analytics data.

## The checking script

[`scripts/track-check.mjs`](scripts/track-check.mjs) is read-only and needs only Node (no packages). It prints file:line and variable names, never secret values.

```powershell
node "$HOME\.claude\skills\analytics-engineer\scripts\track-check.mjs" .
```

It finds:
- personal data (email, phone, name, address, national id, tokens) in event or person properties, email used as the user id, full URLs sent as properties
- purchase/signup/subscription events sent only from the browser, GA4 purchases without `transaction_id`
- mixed event-naming styles and the same event under different spellings
- analytics secrets with a `NEXT_PUBLIC_`/`VITE_` prefix or read in client code, hardcoded `phx_` keys or `api_secret`, Measurement Protocol / Conversions API called from the browser
- GA4 configured without a consent default (or after `config`), pixels and PostHog loading before consent, but only when the project has a consent banner
- the same tool initialised in more than one place (including gtag + `<GoogleAnalytics>` or GTM)
- session recording with input masking turned off
- analytics starting without an environment guard, or guarded only by `NODE_ENV` (preview deploys also run as production), a missing tracking plan file
- PostHog in a single-page app (Next.js, React, Vue) without `capture_pageview: 'history_change'` or `defaults`, so only the first page load is counted

What really arrives, project settings, retention and blockers can't be seen from the repo, so the script reminds you to check them in the tool's live/debug view.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| GA sales double the database (Arabic) | 7/7 | 7/7 |
| PostHog signup → first order funnel | 7/7 | 6/7 |
| Reviewing tracking that sends personal data | 7/7 | 6/7 |
| Pushing back on "track everything, record every session" (Arabic) | 7/7 | 6/7 |
| A/B test plumbing for a pricing page | 6/6 | 6/6 |
| **Total** | **34/34** | **31/34** |

The blind grader preferred the skill's answer in 4 of 5. Without the skill, recordings were turned on for every visitor without asking, and the review ended with "want me to fix it?" instead of asking which fix to start with. In a trigger test with neutral prompts it was picked for "GA sales are double the database" and "add PostHog and see how many signups buy", and not for near-misses: "site went down, how do I get alerted" went to `devops-engineer` and "which success metrics" to `product-manager`.

## Files

```
analytics-engineer/
├── SKILL.md                         rules, questions, Analytics levels, modes, self-check
├── references/
│   ├── tools.md                     PostHog, GA4 + Consent Mode, Plausible, Umami, Mixpanel, Meta/TikTok pixels (checked Dec 2026)
│   ├── tracking-and-events.md       tracking plan, server events, identity, database SQL, funnels, UTM, A/B tests, verifying events
│   └── privacy-and-consent.md       personal data rules, when a banner is needed, consent wiring, recordings, retention, ad-blockers
└── scripts/
    └── track-check.mjs              read-only analytics checker
```

## Install

Run these from the folder that *contains* the `analytics-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\analytics-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
