# Team workflow: branches, protecting `main`, pull requests, commit messages, static analysis

Read this when a second person joins the project, when the user asks which branching model to use (GitFlow, trunk-based, GitHub flow), wants to protect `main`, set PR or commit rules, or add SonarQube, SonarQube Cloud, CodeQL or Semgrep. The solo safety net (checkpoint commits, destructive git commands, reviewing a diff, `--no-verify`) is in [process.md](process.md) sections 1–2; this file builds on it. The CI file itself is `devops-engineer`'s; this skill picks the rules.

---

## 1. Pick the branching model by how you release, not by what looks professional

| Model | Fits when | Shape |
|---|---|---|
| **GitHub flow** (default) | One live version, deploys from `main` (Vercel, Railway, push-to-deploy), 1–8 developers | `main` is always deployable. Short branch per task (`fix/cart-total`, `feat/coupons`), PR, checks, review, merge, deploy. Branches live hours to a few days |
| **Trunk-based** | Several deploys a day, a team that merges small changes often | Everyone merges into `main` at least daily; unfinished work hides behind a feature flag. Needs good CI and tests you trust. Flags get a removal date (dead flags: SKILL.md area 6) |
| **GitFlow** (`develop`, `release/*`, `hotfix/*`) | Scheduled, versioned releases (a mobile app in store review, an installed product, a library), or **several versions supported at once** | `develop` collects work; `release/x.y` is stabilized and merged to `main` with a tag; `hotfix/*` patches production |

**Push back on GitFlow for a web app with one live version.** It adds a second long-lived branch that drifts from `main`, merges in two directions, and a release step nobody needs when every merge deploys. Say what would make it worth it: store releases on a schedule, customers on old versions, a regulated release sign-off.

**Release branches without full GitFlow:** a mobile app or an installed product can keep GitHub flow and cut `release/x.y` from `main` only when shipping a version; fixes land on `main` first, then are cherry-picked to the release branch (`git cherry-pick -x <sha>`).

**When GitFlow is already in use (or truly needed), hotfixes go like this:**
1. Branch `hotfix/x.y.z` from `main` (the tag in production), not from `develop`.
2. Fix, test, PR into `main`, merge, tag `vX.Y.Z`, deploy.
3. Merge the same hotfix into `develop`, **or into the open `release/*` branch instead if one exists** (it reaches `develop` when the release is merged back).
4. Check nothing was missed: `git log --no-merges --oneline develop..main` should list nothing (or `release/x.y..main` while a release branch took the hotfix). Without `--no-merges`, merge commits show up as false positives.

Merges between `main`, `develop`, `release/*` and `hotfix/*` use **merge commits** (`git merge --no-ff`), not squash: a squashed copy has a new SHA, so it shows up as missing in the check above and can conflict on the next merge. Squash merging (section 3) is for task branches.

A fix that reached `main` but not `develop` comes back as a "regression" in the next release; this is the most common GitFlow bug.

**Branch names:** short, lowercase, by type: `feat/…`, `fix/…`, `chore/…`, `hotfix/…`. Delete branches after merge (GitHub's "automatically delete head branches" setting).

## 2. Protect `main`

A push to `main` usually deploys. Protection turns "please run the checks" into something the platform enforces.

| Setting (GitHub branch protection or a ruleset; GitLab and Bitbucket have the same ideas) | Set it when |
|---|---|
| **Require a pull request** before merging | Always, from the second developer on (solo: optional, but CI still runs on push) |
| **Required status checks**: name the CI **jobs** (`lint`, `typecheck`, `test`, `build`; the job name, not a step name) | Always. The workflow must run `on: pull_request`, or the required check never reports and every PR waits forever. A step with `continue-on-error: true` or `\|\| true` always passes, so the check protects nothing: fix those first |
| **Require branches to be up to date** before merging | When two PRs can pass alone and break together; or use a merge queue on a busy repo |
| **At least 1 approving review** | When there is more than one person. Never on a solo repo: an author can't approve their own PR, so it blocks every merge |
| **Dismiss stale approvals** when new commits are pushed | Standard and up |
| **Block force pushes and deletion** of `main` | Always (a GitHub rule blocks both by default: leave "Allow force pushes" and "Allow deletions" unticked) |
| **Do not allow bypassing** (applies the rules to admins too) | When the owner also merges code; by default admins skip the rules |
| **Require review from code owners** + a `CODEOWNERS` file | Optional at Standard for risky paths; expected at Strict |
| **Require signed commits** | Optional. Adds setup per developer (GPG/SSH signing); worth it for a regulated project or one that publishes packages |
| **Require conversation resolution** | Optional; useful once reviews have real back-and-forth |

**Plan limits change:** on GitHub, branch protection and rulesets on **private** repos depend on the account's plan (free accounts have historically had them only on public repos). Check the current plan page. If the plan doesn't allow it: CI on every PR, a written team rule ("no direct push to `main`") in the README or `CLAUDE.md`, or upgrade. Changing these settings is the owner's step in the browser; offer the exact list, don't change account settings yourself.

**`CODEOWNERS`** lives in `.github/`, the repo root or `docs/` (GitHub uses the first one it finds, in that order). The **last matching line wins**, so put the catch-all first. Owners need write access to the repo. Keep it short and on risky paths:

```
# .github/CODEOWNERS (last match wins: general first, specific after)
*                        @myapp/devs
/supabase/migrations/    @myapp/leads
/app/api/payments/       @myapp/leads
/middleware.ts           @myapp/leads
/.github/                @myapp/leads
```

## 3. Pull requests

- **Small and one purpose.** One feature, fix or refactor per PR; a refactor and a behavior change go in separate PRs (SKILL.md area 8). Over ~400 changed lines (lockfiles and generated files aside), offer to split.
- **The description says why and how it was tested:** what problem, what changed, how to check it (steps, screenshots for UI), risky files named (the list in [process.md](process.md) section 2), anything out of scope left for later. A `.github/pull_request_template.md` with those four headings keeps it consistent.
- **Review checklist:** the reviewer uses process.md section 2 (every file belongs to the task, risky files named, no checks weakened) plus the built-in `/code-review` for bugs in the diff.
- **Merge method:** pick one for the repo. Squash merge keeps one commit per PR on `main` and makes reverts easy; then the **PR title becomes the commit subject**, so the title follows the commit rules below.
- Draft PRs for work in progress; a preview deploy per PR when the host supports it (`devops-engineer`).

## 4. Commit messages

- **Subject:** imperative, about 50 characters, no period: `Fix cart total when coupon is removed`, not `fixed stuff` or `changes`.
- **Body (when it isn't obvious):** blank line, then **why** the change was needed and anything surprising; the diff already shows what. Reference the issue (`Closes #42`).
- One logical change per commit; the lockfile goes with its `package.json` change.
- **Conventional Commits** (`feat:`, `fix:`, `feat!:` or a `BREAKING CHANGE:` footer for a breaking change) **only when release tooling reads them**: semantic-release, release-please or a changelog generated from commits (changesets uses its own changeset files instead). Then `fix` means a patch, `feat` a minor and a breaking change a major version. Enforce it where it matters: on the PR title with squash merges, or with commitlint in CI. Without such tooling it's ceremony; plain imperative subjects are enough.

## 5. Static analysis platforms (SonarQube, SonarQube Cloud, CodeQL, Semgrep)

ESLint, TypeScript and the CI checks come first ([conventions.md](conventions.md) section 1). A platform such as SonarQube adds a dashboard, duplication and coverage trends, and a **quality gate** on each PR. It's worth it for a team or a handed-over codebase; for a solo MVP, lint + typecheck in CI are enough. It's a new service (and often a paid one): ask first (Guardrails).

**If the project uses SonarQube or SonarQube Cloud (formerly SonarCloud), or the user wants it:**

| Do | Why |
|---|---|
| **Gate on new code, not the whole codebase.** Keep the built-in "Sonar way" gate (its conditions apply to new code: no new issues, new hotspots reviewed, coverage and duplication on new code) | A gate on overall code fails every PR on day one because of legacy debt, and the team learns to ignore it. Fix old code when you touch it |
| Set the **new code definition** deliberately (previous version, a number of days, or a reference branch) | It decides what counts as "new"; a wrong one makes the gate meaningless |
| **Coverage condition vs reality:** if tests are few, the default 80% on new code will fail most PRs. Where custom gates are allowed (self-hosted editions, paid Cloud plans), lower it with a dated plan to raise it. Where they aren't (SonarQube Cloud free), keep the gate informational, not required, until tests catch up, with a date to make it required; plan the tests with `qa-engineer` | A red gate everyone overrides is worse than an honest lower bar |
| Token as a **CI secret** (`SONAR_TOKEN`), plus `SONAR_HOST_URL` for a self-hosted server. Never in `sonar-project.properties`, the workflow file or the repo | The token can read and change the project's analysis |
| **Make the gate fail the pipeline**, then list it as a required status check on `main` (once the coverage row above is settled) | A gate that only produces a report gets ignored. Use SonarSource's quality gate check for your CI, or `sonar.qualitygate.wait=true` on the scanner (check the current docs for your edition and CI) |
| Full git history in CI (`fetch-depth: 0` in `actions/checkout`) | Recommended by Sonar for accurate new-code and blame data |
| Exclude generated and vendored code (`sonar.exclusions`: build output, generated DB types, `public/vendor`), not real code | Otherwise duplication and issue counts are noise |
| **Don't suppress rules or mark issues accepted / "won't fix" to pass the gate.** A false positive gets "false positive" with a one-line reason; a rule that doesn't fit the project gets turned off in a custom quality profile, with a reason, by agreement (SonarQube Cloud free has no custom profiles: mark it and note it instead) | Same as `eslint-disable` and `@ts-ignore`: never weaken a check to get green |
| Pin the scanner action to a release tag or commit SHA | Unpinned actions change under you |

**Edition limits that decide the setup (check the current docs, they change):**
- The free self-hosted **Community Build** analyzes the **main branch only**: no PR analysis, so it can't gate a PR. It reports after merge.
- **SonarQube Cloud's free plan** analyzes PRs only when they target the main branch, has a size cap for private projects, and doesn't allow custom quality gates or quality profiles. Under GitFlow, PRs into `develop` get no analysis: one more reason for GitHub flow on a small team.
- On SonarQube Cloud, analysis of every branch, custom gates and profiles and larger private projects need a paid plan; self-hosted, branch and PR analysis need a commercial edition.

**Security scanning is a different job.** CodeQL (GitHub code scanning; free on public repos, private repos need a paid GitHub security product) and Semgrep (an open-source engine plus a paid platform) look for vulnerabilities such as injection and unsafe data flow. Mention them as options and hand the choice and the triage of findings to `security-engineer`. Sonar's security hotspots also go to `security-engineer` for review; this skill only makes sure the gate isn't bypassed.
