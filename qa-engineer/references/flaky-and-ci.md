# Flaky tests and running tests in CI

Read this in Fix mode when a test fails randomly, and before deciding which tests run on pull requests vs nightly. The CI workflow file itself belongs to devops-engineer; this file says what goes into it.

---

## 1. A flaky test is a bug (in the test or in the app)

A test that passes on retry is not "fine". Either the test has a race, or the app has one that real users will hit. **Retries, longer timeouts and `test.skip` are not fixes.** Retries in CI may stay on (1–2) only to collect a trace; every test that needed one is reported as flaky and fixed.

### Reproduce first

| Tool | Command |
|---|---|
| Playwright | `npx playwright test e2e/checkout.spec.ts --repeat-each=30 --retries=0` · then `--workers=1` vs `--workers=4` |
| Vitest | `npx vitest run path/to.test.ts --sequence.shuffle` · loop it in the shell · `--no-file-parallelism` to compare |
| Jest | `npx jest path --runInBand` vs parallel · `--randomize` (Jest 29.2+) |
| pytest | `pytest -p no:randomly` vs `pytest -p randomly` (pytest-randomly) · `pytest --count=30` (pytest-repeat) |

If it only fails in CI: CI is slower, runs in UTC, has fewer CPUs, a fresh DB and no cache. Reproduce those (throttle CPU, `TZ=UTC`, clean DB).

### Causes and fixes

| Symptom | Usual cause | Real fix |
|---|---|---|
| Passes locally, fails in CI on timing | `waitForTimeout`/`sleep`, clicking before the page is ready | Web-first assertions (`await expect(...).toBeVisible()`), wait for the specific response, not a fixed time |
| "Element not found" / clicked the wrong thing | Fragile selector (`nth-child`, CSS chain), text changed, two matching elements | `getByRole`/`getByLabel` with an exact name; scope to a region (`page.getByRole('dialog').getByRole('button', …)`) |
| Fails when run with others, passes alone | Shared data (same email, same cart), test order dependence, leftover rows | Each test creates its own data with unique ids; reset DB per run or transaction per test |
| Fails at midnight, end of month or in CI only | Real clock / timezone | Fake timers + fixed `TZ`; test the Cairo vs UTC edge explicitly |
| Fails 1 in 20 | `Math.random`, faker without seed, unordered query results compared as ordered | Seed faker; inject randomness; `ORDER BY` in the query or compare sorted |
| Fails when the internet or a partner is slow | Real external API in tests | MSW / provider test mode; never call real third-party URLs in tests |
| Animation or toast covers the button | Transitions | Assert the final state; disable animations in test (`reducedMotion: 'reduce'` in Playwright `use`) |
| Many workers, DB deadlocks or unique errors | Parallel tests writing the same rows | One user/tenant per worker (`test.info().workerIndex`), or fewer workers for DB-heavy suites |
| Unhandled promise / test ends before work finishes | Missing `await` | `await` every async call; lint with `@typescript-eslint/no-floating-promises` |
| Server not ready at start | No `webServer` or wrong `url` | `webServer` with the health/home URL Playwright waits for |

### Quarantine (only with the user's OK)

If a fix needs time: move the test to a quarantine tag (`test.fixme` with a comment linking the issue, owner and date), tell the user plainly what is no longer protected, and keep it out of the required check only until the date. Never quietly.

---

## 2. What runs where

| When | What | Target time |
|---|---|---|
| **Pre-commit (optional)** | Lint + type-check on changed files | seconds |
| **Every pull request (required to merge)** | Type-check, lint, unit, integration against a test DB service, E2E smoke (1–3 critical flows, one browser) | under ~10 min |
| **Merge to main** | Same as PR, plus E2E against the preview/staging deploy if there is one | under ~15 min |
| **Nightly / before a release** | Full E2E on all projects (mobile, RTL, other browsers), visual and accessibility checks (Thorough), slow suites | any |
| **On a trigger only** | Load tests (k6, Artillery) before a launch or campaign, against staging (how: `speed-engineer`) | — |

### What the CI job needs (hand this to devops-engineer)

- Node version from `.nvmrc`/`engines`, `npm ci`.
- A test database: a `postgres` service container, or `supabase start` (Supabase CLI) in the job, then migrations + seed. **Never** the production `DATABASE_URL`.
- Test env vars from CI secrets scoped to the test environment (test keys only).
- Playwright: start the app in one place only: `webServer` in `playwright.config` (preferred) **or** a background `npm run start &` step, not both (with `reuseExistingServer: !process.env.CI` the second start fails on a busy port).
- Playwright: `npx playwright install --with-deps chromium` (cache browsers), upload `playwright-report/` and traces as artifacts on failure.
- `forbidOnly` in Playwright config (CI fails if `.only` is left in); the equivalent check for Vitest/Jest is `test-check.mjs` or a lint rule (`@vitest/eslint-plugin` (formerly `eslint-plugin-vitest`) / `eslint-plugin-jest`, rule `no-focused-tests`).

---

## 3. Coverage: a signal, not a target

- Use it to **find untested risky code** (`--coverage` and read the uncovered lines in `lib/pricing`, `app/api/orders`), not as a score.
- 100% is expensive and still misses bugs: a line can run without any assertion checking its result. Tests written to hit a number are usually the weakest ones (snapshots, "renders without crashing", mocks asserting mocks).
- Reasonable: no global threshold at Essential; at Standard a floor (e.g. 70–80%) on critical folders only, so it can't silently drop. Never a 100% global threshold.
- Better signals: every fixed bug has a regression test; every write path and permission rule has an integration test; mutation testing (Stryker) on money logic at Thorough, if the user wants it.
