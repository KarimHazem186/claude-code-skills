# qa-engineer

A Claude skill that makes Claude test apps the way a careful QA/test engineer would, sized to the real project.

AI usually writes no tests, or tests that only check its own mocks, snapshot everything, or pass while the feature is broken. This skill makes Claude pick the **few tests that protect the most** (money, logins and permissions, data that can be lost, the main user flow), write them so they **fail when the feature breaks**, and prove it before saying "done".

## What it covers

| Area | Examples |
|---|---|
| **1. Strategy** | Rank risks (wrong totals, someone seeing another user's data, lost orders), test those first; many integration tests, unit tests for pure logic, few E2E |
| **2. Unit tests** | Money in piastres/cents, coupons and VAT, rounding, dates and timezones (Cairo vs UTC), validation schemas, Arabic digits (٠١٢ and ۰۱۲) |
| **3. Integration / API** | The real route or server action with a real test database (Supabase local, Docker, Testcontainers); "user B can't read user A's data"; mocks only for external services (MSW); races between different users for stock, seats and coupons; jobs and cron run twice or retried; server actions without mocking the auth check |
| **4. E2E (Playwright)** | The critical flows only, `getByRole`/`getByLabel` selectors, no sleeps, login once and reuse it, phone + desktop, the Arabic RTL page |
| **5. Test data** | Factories, reset + seed per run with fake Arabic data (never a production copy), unique data per test, no real messages from dev, a guard that refuses to run against production |
| **6. Flaky tests** | Find the cause (sleeps, shared data, real clock, real network); retries are not a fix |
| **7. Manual QA** | A plain-language release checklist and a bug-report template for non-technical owners and testers |
| **8. CI** | What runs on every pull request vs nightly; coverage as a signal, never a 100% target |
| **Other stacks and pipelines** | Java (JUnit 5/TestNG, Maven Surefire vs Failsafe, Gradle, Selenium with explicit waits and page objects, Rest Assured, Cucumber only when it is a real contract), pytest, PHPUnit/Pest, xUnit, Go; which suites run on PR, after the staging deploy and nightly; JUnit XML reports; a failing or UNSTABLE result never reaches a deploy; coverage on changed code; test data as code |

## Test levels

| Test level | For | Includes |
|---|---|---|
| **Essential** | MVP, side project, solo builder | Smoke test + tests for the 3–5 flows that lose money or data, on every PR |
| **Standard** | Real customers or money | + integration test for every write path and permission rule, E2E for main flows on phone and desktop, a regression test for every fixed bug |
| **Thorough** | Team, many releases, strict quality | + broad unit coverage of business logic, visual and accessibility checks, load tests when there's a reason |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "What should I test?", "we have no tests", "اختبر إيه الأول" | Ranks the risks and names the first tests, tools and where they run |
| **Write** | "Write tests for checkout", "اكتب tests للـ checkout" | Writes the tests, sees each one fail once, then pass |
| **Review** | "Are our tests any good?", "راجع التستات" | Read-only report, then asks what to fix first |
| **Fix** | "This test is flaky", "the coupon bug came back", "الباج رجع تاني" | Finds the real cause; for a bug, writes a test that fails first, then fixes the code |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **What hurts most if it breaks:** payments · login and permissions · saving/deleting data · the main flow
- **Who runs the tests:** automatically on every PR · me sometimes · a developer
- **How much now:** essentials only · a solid base · broad coverage · recommend for me
- **Test database:** Supabase local / Docker · a separate test project · only production (then it sets up a test DB first)
- If needed: devices and the Arabic version, manual testing, the current pain (flaky, slow, bugs slip through), the runner

## Safety

- It never deletes, skips or loosens a test to make it pass without telling you and asking first.
- Tests never run against production data or production keys.
- A test counts only after it was seen failing (before the fix, or with the code broken on purpose and reverted). If it couldn't run the tests, it says so and gives you the command.
- It won't chase 100% coverage; it tells you what that costs and offers the tests that matter.

## The checking script

[`scripts/test-check.mjs`](scripts/test-check.mjs) is read-only and needs only Node (no packages). It never runs your tests and never prints secret values.

```powershell
node "$HOME\.claude\skills\qa-engineer\scripts\test-check.mjs" .
```

It finds:
- no test runner, no test files, a missing or placeholder `test` script
- tests with no assertion, or one that can't fail (`expect(true).toBe(true)`)
- `.only` / `.skip` left in
- snapshot-only tests and tests that only check mocks were called
- a test that mocks the very module it tests, or mocks the database layer (own `db` module, Prisma, Supabase, Drizzle, Mongoose) in a test of a route, action or service, so the real query never runs (component render tests, `*.test.tsx` or Testing Library, are skipped)
- `waitForTimeout`/sleeps and fragile selectors (`nth-child`, XPath, long CSS chains) in E2E
- real external URLs, a hosted Supabase project or a remote database in tests
- live keys (`sk_live_`, a Supabase service-role key) in tests or `.env.test`
- expected values that depend on the real clock or `Math.random`
- Playwright config without `webServer` or `forbidOnly`, a production `baseURL`, high retries
- a 100% coverage threshold

Whether a test would actually fail when the feature breaks can only be proven by running it, so the script reminds you to check that.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Tests for a checkout money bug | 7/7 | 6/7 |
| Regression test for a coupon bug | 6/6 | 6/6 |
| Flaky Playwright test in CI | 6/7 | 5/7 |
| Pushing back on "100% coverage" | 6/6 | 4/6 |
| Reviewing tests that mock everything | 6/6 | 4/6 |
| **Total** | **31/32** | **25/32** |

Without the skill, the review missed tests that mocked the very code they tested, and the coverage request got broad tests instead of a risk-first plan. The one miss with the skill (old `#id` selectors kept) is fixed in SKILL.md but not re-tested. A sixth case (reviewing a Java Selenium/Rest Assured suite with a Jenkinsfile) was added later and has not been graded yet.

In a trigger test with neutral prompts, it was picked on its own for its requests and not for near-misses (for example "review my PR for bugs" went to the built-in `/code-review`, a slow page to `speed-engineer`).

## Files

```
qa-engineer/
├── SKILL.md                    rules, questions, Test levels, modes, self-check
├── references/
│   ├── patterns.md             unit, integration, Playwright and test-data patterns (Vitest, Jest, Supertest, MSW, Supabase local, pytest)
│   ├── flaky-and-ci.md         flaky causes and fixes, what runs on PR vs nightly, coverage as a signal
│   ├── manual-qa.md            release checklist, bug-report template, from bug report to regression test
│   └── other-stacks.md         Java/Python/PHP/.NET/Go runners and traps, tests inside a Jenkins/GitLab/GitHub pipeline
├── scripts/
│   └── test-check.mjs          read-only test-suite checker
└── evals/                      6 test cases (3 in Egyptian Arabic, 1 pushback, 1 Java Selenium/Jenkins review)
```

## Install

Run these from the folder that *contains* the `qa-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\qa-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
