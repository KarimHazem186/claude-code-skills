# The project model (`data/model.mjs`)

One file holds every fact the document uses. Chapters loop over it; `compute.mjs` derives every number from it. The template ships with a fictional library system: **replace all of it**. Text is `{ ar, en }`; codes and names are plain strings.

## Rules

- **Source every row.** `FR.src`, `NFR.src`: the file path (`routes/orders.ts`), the report page (`report p. 42`, printed page number; a section `§3.2` for a report without pages) or `assumed`. Don't invent a row to fill a table.
- **Stable IDs.** `FR-01`, `NFR-01`, `UC-01`, `TC-01`, `US-01`, `R-01`, activity letters `A`…. Never renumber after chapters reference them; add at the end.
- **Roles, not people.** Actors and owners are roles (`Cashier`, `Back-end developer`). Team names belong in `doc.config.mjs` only.
- **As built beats as planned.** When the report and the code disagree, the model follows the code and the conflict goes to `RECON` (Appendix B).
- **Record what exists, not what a normal project has.** `PRACTICES` is filled from the repository only (see below). A practice you cannot point to is `null`, and the document then recommends it instead of claiming it.

## Registries and where to find them

| Registry | Holds | Look in |
|---|---|---|
| `PROJECT` | Name, kind, context, problems → fixes, SMART objectives, scope in/out, constraints, process model and why, stack, architecture style, components and `patterns`, `api` conventions, environments (`planned: true` for one not built yet), feature flags, and the optional lists below | README, report introduction and conclusion, package files, Dockerfiles, CI config |
| `PRACTICES` | What the project really has today, key by key, each with its evidence (see below) | `.git`, `.github/workflows`, lint and test configs, `.env.example`, middleware, schema validation, backup scripts, legal pages |
| `ACTORS` | Human and system actors, `kind: primary / secondary / system` | Roles enum, guards, middleware, third-party SDKs (mail, payment, AI) |
| `MODULES` | 3–9 functional modules with an icon | Navigation, route groups, feature folders |
| `FR` | ID, module, MoSCoW priority, text ("The system shall…"), source, links to `uc`, `screens`, `api` | Controllers, server actions, forms, jobs, status changes |
| `NFR` | ID, ISO 25010 category, statement, measure, source | Rate limits, caching, timeouts, backup scripts, hosting, a11y and i18n set-up; assumed targets marked `assumed` |
| `UC` | Use cases with actors, FRs, include/extend | Group FRs by user goal (5–20 use cases) |
| `SCREENS` | ID, app, name, `status: "built" \| "planned"`, optional `source` file | Page files, navigation |
| `API` | Method, path, purpose, `auth` (a role, `public`, or an array of roles), `tables` it reads or writes, FP kind and complexity | Route files, OpenAPI, controllers |
| `TABLES` | Columns `[name, type, key, note]` where key is `PK`, `FK table.col`, `UQ`, `NN` or several (`"FK members.id UQ"`); `unique: [["a","b"]]` for composite keys; `assoc` for link tables | Migrations, ORM schema, SQL dump |
| `FILES` | Optional grouping of tables into logical files (IFPUG) | Group a header table with its detail tables |
| `EXTERNAL` | External interface files with RET/DET | Data read from systems the project doesn't maintain |
| `ACTIVITIES`, `DEPS` | Plan: id, WBS code, duration, optional o/p, owner; predecessors: `"B"` (finish-to-start) or `"B:SS+5"` / `{ id, type, lag }` for start-to-start, finish-to-finish, start-to-finish and lags (negative = lead) | Report timeline, milestones, git history |
| `OWNERS` | Role names for RACI and risk owners; `lead: true` on the role that leads the project (named wherever the plan needs an accountable person) | Team roles |
| `RISKS` | Probability, impact, response, owner, action | Report risk section; otherwise from the stack and features |
| `STORIES`, `SPRINTS` | User stories with points and FR links; sprint contents | Boards, or derive from FRs |
| `TESTS` | Level, technique, FR/NFR links | Test files; planned tests marked as planned in the chapter |
| `ASSUMPTIONS` | Start date, weekend, LOC/FP, GSC ratings, COCOMO mode and drivers, cost per person-month, team availability, EV status, availability target, MTTF/MTTR, defects, growth parameters, the code sample and its flow graph | Each with a `basis`; ask the user to confirm rates and availability |
| `RECON` | Source contradictions: id, source page, conflict, decision | Collected while reading |

## As built: `PRACTICES`, `PROJECT.api`, `architecture.patterns`

The chapters describe tools, workflow and controls (CI, staging, reviews, linters, tests, backups, rate limits, transactions, privacy rights). They state one as fact **only** when the model records it; otherwise they write it as a recommendation. `scripts/claims.mjs` (run by `make.mjs`) fails the build when the document names an absent practice outside a recommendation or a textbook explanation.

| Key | Has it when you can point to | Typical evidence |
|---|---|---|
| `git`, `branching`, `codeReview` | A repository; a branch / pull-request flow; required reviews | `.git`, branch protection, PR history |
| `ci`, `cd` | A pipeline that runs on push; an automatic deploy | `.github/workflows/*.yml`, `.gitlab-ci.yml`, `Jenkinsfile`, `bitbucket-pipelines.yml`; a deploy stage or job (for `cd`, say whether production needs an approval) |
| `staging` | A separate pre-production environment | A second deploy target, `.env.staging` |
| `lint`, `format` | A linter / formatter configured | `eslint.config.js`, `.prettierrc`, Checkstyle/SpotBugs, `ruff`, `sonar-project.properties` (a quality gate) |
| `autoTests`, `e2e`, `coverage` | Tests run by one command; end-to-end tests; coverage measured | `npm test`, `./mvnw verify`, `pytest`; `playwright.config`, Selenium/Cypress suites; coverage config (JaCoCo, c8, coverage.py) |
| `envExample`, `secretsStore`, `docker` | `.env.example`; a secrets manager; container files | The files themselves; Kubernetes manifests or a Helm chart also count as `docker` (name the orchestrator in the evidence) |
| `monitoring`, `structuredLogs`, `backups`, `https` | Uptime/error monitoring; JSON logs; automated backups; TLS | Sentry init, Prometheus/Grafana or Alertmanager config, logger config (JSON with a request id), backup script or cron, proxy or Ingress TLS config |
| `passwordHashing`, `inputValidation`, `ownershipChecks`, `rateLimit`, `csrf`, `transactions`, `auditLog` | The control in the code | bcrypt/argon2, zod/Joi, `where userId =` checks, rate-limit middleware, CSRF tokens, `$transaction`, an audit table |
| `privacyPolicy`, `accountEdit`, `dataExport`, `accountDeletion`, `marketingConsent` | The page or feature exists | Legal page, profile edit, export or delete endpoint, consent field |

Evidence is printed in the document: for an Arabic edition give it as `{ ar, en }` (a bare English string shows as English inside Arabic text). A value is the evidence: a short string (`".github/workflows/ci.yml: lint, test, build"`), `{ ar, en }`, or `true`. `null` or a missing key means absent. Never set one because the project "probably" has it.

- `PROJECT.api`: `{ naming, auth, pagination, errorFormat, versioning }` as built (`"camelCase"`, `{ ar, en }` for the auth scheme, `"?page=&limit="`, an example error body, `"/api/v1"`), each `null` when there is no convention.
- `PROJECT.api` extras: `statusCodes: [200, 201, 401, …]` the codes the code really returns (shown as in place; others as required or recommended); `<key>Status: "part"` for a convention only partly built (e.g. `authStatus: "part"` when the middleware file is missing); `<key>Req: "FR-07"` when a requirement asks for a convention that is not built yet (shown as "required by FR-07, not built yet").
- `API[].body` (optional): the fields a client really sends, when they differ from the table's client-supplied columns (the example request uses it).
- **Tests that ran**: a test counts as run only with `result` or `evidence` and without `planned: true` / `status: "planned"`; otherwise every chapter calls it planned. Never write "verified" or "tested" for a planned test.
- `PROJECT.architecture.patterns`: `[{ name, where: { ar, en } }]` for the patterns the code really uses (where you saw it). Empty: the design chapter recommends patterns instead of claiming MVC, Repository or DTOs.

### Optional `PROJECT` lists

| Field | Used by | Shape |
|---|---|---|
| `assumptions` | Requirements (assumptions and dependencies) | `[{ ar, en }]` |
| `feasibility` | Requirements (feasibility study) | `{ technical, economic, operational, schedule, legal }`, each `{ ar, en }` |
| `testTools` | Testing | `[{ purpose: { ar, en }, tool }]` |
| `tools` | Deployment (CASE tools) | `[{ cat, name, use: { ar, en } }]` |
| `limitations`, `future` | Conclusion | `[{ ar, en }]` |
| `lessons` | Conclusion | `[{ ar, en }]`: only the team can write these; leave an open item rather than inventing them |

## Partial profiles and one language

- **No plan** (SRS, SDD, often a test plan): leave `ACTIVITIES` empty and `ASSUMPTIONS` without `projectStart`, `locPerFp`, `costPerPM` and `team`. `compute.mjs` then leaves the schedule and the estimates `null`, and the chapters drop what depends on them. Never invent a plan to make a chapter build: drop the chapter.
- **No screens** (an API, a service, a job): `SCREENS: []`. The interface chapter then documents endpoints, authentication, status codes and errors instead of UI.
- **One language**: `const LANGS = ["en"]` (or `["ar"]`) in `doc.config.mjs`. Text may then carry only that language's key (`{ en: "…" }`); write both only when both editions are built.

## Sizes that work

The chapters scale, but readability doesn't: aim for 20–90 FRs, 8–25 NFRs, 5–20 use cases, 8–30 activities, 6–20 risks, one test per FR at least. A huge code base is summarised by module (one FR per user-visible capability, not per endpoint).

## The code sample

`ASSUMPTIONS.codeSample` is one real function of 10–30 lines with several decisions (validation, a price rule, an access check). Copy it exactly; `file` is its path. Draw its flow graph in `cfg` (nodes: one per decision `Dn`, one per straight block `Nn`, an exit `X`). `compute.mjs` checks the graph against the code: E − N + 2 must equal the number of decision statements + 1, and every decision node must have two exits. Count compound conditions (`a && b`) separately; chapter 12 explains both levels.

## After every change

`node data/compute.mjs`, read its warnings, rebuild. Never edit `numbers.json` by hand.
