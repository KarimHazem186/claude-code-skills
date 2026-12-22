# speed-engineer

A Claude skill that keeps apps built with AI fast when real users arrive.

An app feels fast when one developer tests it with 10 rows. It gets slow when hundreds of users and thousands of rows show up. This skill makes Claude build, and review, for that real load, without over-engineering a small project.

## What it covers

The 5 things AI usually forgets:

1. **Database:** indexes on foreign keys, filtered/sorted and RLS columns, no N+1 queries or row-by-row writes, slow queries fixed before timeouts are raised
2. **Pagination:** every list has a limit; cursor (keyset) pagination for big feeds
3. **Images:** asks you to choose **Best quality** (keep the original + WebP 85–90) or **Balanced** (one WebP at 75–80, less storage), then serves the right size and lazy-loads
4. **Caching:** cache data that rarely changes, with a clear invalidation plan; never cache private or money data publicly
5. **Loading UX:** skeletons, empty and error states, no request waterfalls, and Core Web Vitals beyond images (INP, CLS, JavaScript weight, third-party scripts on budget Android phones)

Every recommendation is sized to the project: **S** (MVP, under 1,000 users), **M** (growing), or **L** (scale). A small project never gets Redis or an image CDN it doesn't need.

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Build** | "Add an orders page", "create a posts table" | Claude applies the rules while writing the code, then runs a self-check |
| **Audit** | "Review the performance before launch", "راجع المشروع" | Read-only report with `file:line` evidence and a fix order; no code changes until you choose |
| **Fix-slow** | "This page is slow", "الصفحة بطيئة", "بيهنج" | Claude finds the biggest bottleneck with evidence, fixes it, and reports before → after |
| **Load test** | "Will it handle 1,000 users at once?", "يستحمل كام يوزر" | Claude turns the number into requests per second, tests a safe copy (never production without your yes, payments and SMS stubbed), fixes what breaks first, and reports the numbers |

The first time, Claude asks up to 4 short questions about expected scale (users, data size, freshness, images, budget). It can save the answers in `CLAUDE.md` under `## Performance profile` so it doesn't ask again.

## Install

The skill is the folder that contains `SKILL.md`. Copy that folder (not the outer folder around it):

**For all your projects** (personal skill). Run these from the folder that *contains* the `speed-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse .\speed-engineer "$HOME\.claude\skills\speed-engineer"
```

**For one project only** (shared with the team through git): copy it into `<your-project>\.claude\skills\speed-engineer\`.

The result should look like this:

```
.claude/skills/speed-engineer/
├── SKILL.md
├── README.md
├── references/
│   ├── stacks.md
│   ├── load-testing.md
│   └── web-vitals.md
├── scripts/
│   ├── find-missing-indexes.sql
│   └── (MySQL, SQL Server and MongoDB versions)
└── evals/          (test prompts, optional)
```

Start a new Claude Code session afterwards. Claude loads the skill on its own when a task matches (database, lists, images, data fetching, loading states, "slow"), or you can ask for it by name: "use the speed-engineer skill to audit this project".

## Works with

Postgres / Supabase (main examples), **Prisma, Drizzle, MySQL / MariaDB, SQL Server and MongoDB / Mongoose**. Claude reads `package.json` and the schema first, then follows [`references/stacks.md`](references/stacks.md) for the project's stack: index syntax, avoiding N+1, pagination, counts on big tables, and connection setup.

Audit scripts (read-only):

| Database | Script |
|---|---|
| PostgreSQL / Supabase | `scripts/find-missing-indexes.sql` |
| MySQL / MariaDB | `scripts/find-missing-indexes.mysql.sql` |
| SQL Server | `scripts/find-missing-indexes.sqlserver.sql` |
| MongoDB | `scripts/find-slow-queries.mongodb.js` (run with `mongosh`) |

## Included script (Postgres)

[`scripts/find-missing-indexes.sql`](scripts/find-missing-indexes.sql) is a **read-only** Postgres query (works on Supabase). It lists:

1. Every foreign key without an index, biggest tables first, with a ready `create index` line for each
2. Big tables that are read mostly by full scans (a hint that an index is missing)

Run it in the Supabase SQL Editor, or:

```powershell
psql $env:DATABASE_URL -f scripts/find-missing-indexes.sql
```

Don't run the suggested `create index` lines straight on production. Put the ones you need in a migration file.

## Test prompts (evals)

The `evals/` folder has 15 test cases that check the skill behaves as intended. Each one is a small fake project (`files/`), a prompt a real user might type (`prompt.md`), a description of a good result (`case.yaml`), and one pass/fail check per file (`graders/`).

| Test | What it checks |
|---|---|
| `audit-finds-feed-problems-readonly` | Audit mode finds the missing indexes, N+1, missing limit, image and loading problems, cites `file:line`, changes no files, and asks which fix to start with |
| `build-orders-page-applies-rules` | Build mode uses the saved profile in `CLAUDE.md`, adds the right indexes in the migration, one query, keyset pagination, and skeleton/empty/error states |
| `fix-slow-arabic-feed` | An Arabic "page is slow" request: answers in Arabic, fixes the biggest bottleneck first, reports before → after numbers, sizes the feed for growth |
| `build-photo-upload-resizes` | Phone-photo upload: asks Best quality vs Balanced, follows the choice, a sharp 2× version for feed cards, validates uploads, first image not lazy-loaded |
| `fix-slow-admin-exact-count` | Admin table on 3M rows: drops exact `count(*)`, indexes the sort and the `%email%` search (trigram), `create index concurrently` |
| `build-tasks-rls-index` | Multi-tenant table: indexes the column the RLS policy looks up (`memberships.user_id`), composite index for the list |
| `ui-n-plus-one-in-rows` | A "small" change that spots the N+1 hidden in a React row component and the list with no limit |
| `tier-s-redis-temptation` | 30-user app asking for Redis: says no, fixes the real cause (a request waterfall) |
| `stack-prisma-orders-api` | **Prisma + Postgres:** `@@index` for relation fields, one `findMany` with `select`, cursor pagination, one shared PrismaClient |
| `stack-mongoose-slow-feed` | **MongoDB / Mongoose:** ESR compound index, `populate`/`$in` instead of a query per post, `.lean()`, keyset instead of `skip`, the 50k-likes array |
| `stack-mysql-audit` | **MySQL:** doesn't wrongly claim FK indexes are missing (InnoDB adds them), composite index for filter+sort, FULLTEXT, online DDL |
| `stack-sqlserver-build` | **SQL Server:** indexes the FKs (SQL Server doesn't), keyset with `TOP`, join instead of N+1 |
| `stack-drizzle-comments` | **Drizzle:** indexes in the table config, relational query with `with`, keyset "load more" |
| `small-mvp-no-overengineering` | A tiny app gets a simple fix: no pagination for 5 fixed categories, no Redis/CDN, no long questionnaire |
| `refuses-public-cache-for-private-data` | Refuses to put per-user money data in a public CDN cache and offers safe alternatives |

To run them with Claude Code (v2.1.269 or later), from the skill folder. These are real model runs and use your usage:

```powershell
claude plugin eval . --allow-tools Write,Edit,Bash --scaffold
```

It runs each test with and without the skill and writes a report under `evals/results/`. You can also ask Claude: "use skill-creator to run the speed-engineer evals".

## Safety rules the skill follows

- Never changes behavior or permissions while optimizing
- Asks before adding a dependency, a paid service, or schema changes beyond indexes
- Never runs anything against a production database without asking
- Never weakens security for speed (no disabling RLS, no service-role key in the browser)
- Answers in your language and keeps technical terms in English

## Files

| File | Purpose |
|---|---|
| `SKILL.md` | The skill itself: instructions Claude follows |
| `scripts/find-missing-indexes.sql` | Read-only query to find missing indexes (Postgres) |
| `scripts/*.mysql.sql`, `*.sqlserver.sql`, `*.mongodb.js` | The same kind of read-only audit for MySQL, SQL Server and MongoDB |
| `references/stacks.md` | How to apply the rules in Prisma, Drizzle, MySQL, SQL Server and MongoDB, plus backfilling old Mongo documents after a schema change |
| `references/load-testing.md` | Load tests: users → requests per second, safe setup, a k6 script, what breaks first, when a load balancer helps |
| `references/web-vitals.md` | INP, CLS, JavaScript weight, third-party scripts (pixels, tag managers, chat widgets), fonts and data saver on budget phones |
| `README.md` | This file, for people; Claude doesn't need it |
| `evals/` | Test prompts with small fake projects and pass/fail checks |
