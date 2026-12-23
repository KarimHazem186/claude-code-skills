# code-quality

A Claude skill that keeps an AI-built codebase easy to change months later, the way a careful senior reviewer would, sized to the project.

AI writes code that works today and hurts tomorrow: the same price logic in four files, `any` everywhere, empty `catch` blocks, an 800-line page that fetches, calculates and renders, a new pattern in every file, three date libraries. This skill makes Claude find **what will actually hurt the next change**, fix it in **small steps that keep behavior the same**, and write down a few conventions so the next AI session follows them.

**Why "code-quality" and not "code-reviewer":** Claude Code already has built-in `/code-review` (finds bugs in a diff or pull request) and `/simplify` (tidies the code you just changed). This skill is about the health of the **whole codebase**, so it has a different name and doesn't trigger on a plain "review my code" or "review this PR". Use those commands for a single diff.

## What it covers

| Area | Examples |
|---|---|
| **1. Structure and boundaries** | Data access, business rules and UI in separate places; feature folders; server vs client code in Next.js; size signals (400-line files, 60-line functions); no import cycles or barrel files in app code |
| **2. Duplication** | One place for each business rule (prices, tax, permissions); rule of three for everything else; reports copies that already differ |
| **3. Types** | Strict TypeScript (turned on in stages), zod at the boundaries, no `any` / `as` / `!` lies, shared API types, DB types regenerated with each migration |
| **4. Error handling** | No empty or log-only `catch`, no floating promises, typed errors, one logger, React effects that cancel stale fetches |
| **5. Naming and readability** | Names that say what, constants instead of magic numbers, comments for why, English identifiers |
| **6. Dead code and dependencies** | Unused files, exports and packages (with proof), one library per job, no package for a one-liner |
| **7. Consistency** | One way to fetch, validate, handle errors and export; lint and format config (ESLint flat config that keeps the React Hooks rules; `eslint .` in CI on Next.js 16); a `## Code conventions` section in `CLAUDE.md`; team workflow: GitHub flow by default (GitFlow only for versioned releases), protected `main`, small PRs, commit messages, SonarQube quality gate on new code |
| **8. Safe refactoring** | Safety net first, one concern per step, public routes/API/DB untouched, no big-bang rewrite |

## Maintenance levels

| Maintenance level | For | What it means |
|---|---|---|
| **Light** | Solo MVP, experiment | Fix only what blocks the next change; no new tooling |
| **Standard** | A product with users, or 2+ developers | Strict TypeScript, lint + typecheck in CI, zod at boundaries, a conventions section |
| **Strict** | A team, long-lived or handed over | Boundary and dependency rules enforced by lint, ADRs, dead-code check in CI |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Review** | "The code is messy", "الكود مكركب، راجعه" | Read-only report ranked by what will cause the next bug, then asks what to fix first |
| **Refactor** | "Split this 600-line component", "رتّب الصفحة دي" | Small steps, behavior unchanged, checks after each step |
| **Conventions** | "Make the code consistent", "set coding rules" | Lint/format/`tsconfig` by level and a `## Code conventions` section for future AI sessions |
| **Cleanup** | "Remove dead code and unused packages", "نضّف المشروع" | Lists what's unused **with proof**, deletes only after your OK |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **Who changes the code:** just me with AI · 1–2 developers · a team · it will be handed over
- **How long it lives:** quick MVP · real product · long-lived with a team
- **What hurts most:** every change breaks something · can't find things · same bug in many places · too many packages
- **Safety net:** tests I trust · a few tests · no tests, I click through
- If needed: how strict, which part, whether files may move, where to save the conventions

## Safety

- A refactor never changes behavior silently. Bugs found on the way (two price copies that disagree) are reported and fixed as a separate step.
- No big-bang rewrites; it proposes an incremental plan and says what would justify a rewrite.
- Nothing is deleted without proof (search, build, tests) and your OK on the list.
- Routes, public APIs, DB columns and env var names are never renamed as "cleanup".
- It never makes checks pass with `@ts-ignore`, `as any`, `eslint-disable`, skipped tests, `ignoreBuildErrors` or `--legacy-peer-deps`.
- Git is the safety net: it offers a checkpoint commit (and a private repo if there is none) before big changes, never runs `reset --hard`, `clean -fd` or `push --force` without your yes, and shows the diff with risky files named before a commit or push.

## The checking script

[`scripts/quality-check.mjs`](scripts/quality-check.mjs) is read-only and needs only Node (no packages). It prints file:line and counts, never code contents.

```powershell
node "$HOME\.claude\skills\code-quality\scripts\quality-check.mjs" .
```

It finds (all heuristics, confirm before acting):
- very large files and very long functions
- `any`, `as any`, `@ts-ignore`, `@ts-nocheck`, many non-null `!` per file; TypeScript strict mode off
- empty `catch` blocks and `catch` that only logs; `.catch(() => {})`
- commented-out code, TODO/FIXME count, `console.log` in app code
- duplicated code blocks across files
- dependencies not used in code, configs, CSS or scripts; several libraries for the same job (moment + dayjs, lodash + underscore, zod + yup, axios + fetch)
- mixed default/named exports, deep `../../../` imports
- build checks switched off (`ignoreBuildErrors`, `ignoreDuringBuilds`), installs with `--legacy-peer-deps`/`--force` (package.json scripts, `.npmrc`, CI, Dockerfile), more than one lockfile
- Next.js `redirect()`/`notFound()` inside a `try` whose `catch` swallows them

Whether duplicated rules already differ, where data and UI are mixed, and naming quality need a human (or Claude) reading the code.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Removing unused files and packages, with proof | 6/6 | 5/6 |
| Setting conventions for mixed patterns | 5/5 | 4/5 |
| Pushing back on a full rewrite (Arabic) | 5/5 | 4/5 |
| Splitting a 460-line product page | 6/6 | 6/6 |
| Reviewing messy code (Arabic) | 6/6 | 6/6 |
| **Total** | **28/28** | **25/28** |

Without the skill, the cleanup deleted files that git couldn't bring back before showing the list, and the rewrite request got code changes before the user agreed to a plan.

In a trigger test with neutral prompts, it was picked on its own for its requests and not for near-misses (for example "review my PR for bugs" went to the built-in `/code-review`, a slow page to `speed-engineer`).

## Files

```
code-quality/
├── SKILL.md                    rules, questions, Maintenance levels, modes, self-check
├── references/
│   ├── refactoring.md          safe step order, splitting a big component, removing duplicated rules, typing any, rewrites
│   ├── conventions.md          lint/format/tsconfig by level, picking one way, the CLAUDE.md conventions template
│   ├── cleanup.md              where "unused" code is secretly used, proof checklist, duplicate libraries
│   ├── process.md              git as a safety net, reviewing a diff, checks switched off, upgrades and lockfiles, licenses, handover
│   └── team-workflow.md        branching strategy, protecting main, CODEOWNERS, pull requests, commit messages, SonarQube/CodeQL/Semgrep
└── scripts/
    └── quality-check.mjs       read-only maintainability checker
```

## Install

Run these from the folder that *contains* the `code-quality` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\code-quality "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
