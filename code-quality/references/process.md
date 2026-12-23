# Working on the project over months: git, reviewing changes, upgrades, licenses, handover

Read this when you are about to make a multi-file change, commit or push, change the build or install setup, upgrade a dependency, add code or packages from somewhere else, or hand the project to someone else. Branching models, protecting `main`, PR and commit-message rules and SonarQube are in [team-workflow.md](team-workflow.md).

---

## 1. Git is the safety net

Most owners have one copy of the code: the laptop. One bad multi-file AI edit, or a dead disk, and months of work are gone.

**Before a multi-file change, run `git status` and act on what it shows:**

| What you see | What to offer (in one line, then wait for the yes) |
|---|---|
| `not a git repository` | `git init`, a `.gitignore` that already lists `.env*`, `node_modules`, `.next`, build output, then a first commit. Check `git status` before that commit: no `.env` file in the list |
| A repo, but `git remote -v` is empty | A **private** repo on GitHub (or GitLab/Bitbucket): the user creates it in the browser, then `git remote add origin <url>` and `git push -u origin main`. This is also the code's backup |
| Uncommitted changes | A checkpoint commit first (`git add -A && git commit -m "checkpoint before <task>"`), so the AI's change can be undone on its own. Check the list for `.env` and secrets before `add -A` |
| Risky work (a big refactor, an upgrade, a migration) | A branch: `git switch -c <task-name>`. Merge after checks and the preview |

**Commands that delete work that can't be recovered.** Never run them without the user's yes in this conversation, and say what will be lost first:

| Command | What it destroys | Safer first step |
|---|---|---|
| `git reset --hard`, `git checkout -- .`, `git restore .` | All uncommitted edits | `git stash push -u -m "<why>"` or a checkpoint commit |
| `git clean -fd` (or `-fdx`) | Untracked files (new files never committed; `-x` also `.env`) | `git clean -nd` (dry run) and show the list |
| `git stash drop`, `git stash clear` | Stashed work | `git stash list` and `git stash show -p` first |
| `git branch -D` | A branch with commits not merged anywhere | `git log main..<branch>` to see what would be lost |
| `git push --force` | Commits on the remote that others (or another laptop) pushed | `git push --force-with-lease`, and only on your own branch, never `main` |
| `git rebase`, `git commit --amend`, `filter-repo` on pushed commits | Shared history | A new commit instead (`git revert` to undo one) |

Removing a leaked secret from history is a real reason to rewrite it: `security-engineer` owns that, and the key is rotated first.

## 2. Look at the diff before it goes live

For most of these projects a push to `main` deploys at once, so the diff review is the last check. Before committing or pushing:

1. `git status` and `git diff --stat` (for staged files, `git diff --cached --stat`). Every file in the list should belong to the task.
2. A plain-language line per file: what changed and why.
3. **Name the risky files out loud**, even if the change looks small:
   - migrations, schema files, RLS policies, SQL
   - `middleware.ts`, auth, session and permission code
   - `.env.example`, `next.config.*`, `vercel.json`, Dockerfile, CI files
   - `package.json` and the lockfile (new or upgraded packages)
   - payment, webhook and order-state code
   - **deleted files and deleted or skipped tests** (`git diff --stat` shows deletions; `git diff --diff-filter=D --name-only`)
4. Anything changed beyond the task: say so and offer to move it to its own commit, or undo it.
5. Risky changes go on a branch with a preview deploy (`devops-engineer`), then get merged.

Never commit with `--no-verify` to skip the project's hooks.

## 3. Builds passed by switching checks off

When a build fails on type or lint errors, AI often "fixes" it by turning the check off. Every later error then ships unseen.

| Switch | Fix the cause instead |
|---|---|
| `typescript: { ignoreBuildErrors: true }` in `next.config` | Run `tsc --noEmit` and fix the errors; if there are hundreds, folder by folder ([refactoring.md](refactoring.md) section 5) |
| `eslint: { ignoreDuringBuilds: true }` in `next.config` (Next.js 15 and earlier; Next.js 16 removed the key and `next build` no longer lints at all, so `eslint .` must run in CI) | Run the lint script, fix or turn off one rule in the config with a reason |
| `"strict": false`, `noImplicitAny: false`, files removed from `tsconfig` `include` | Turn strict on in stages ([refactoring.md](refactoring.md) section 5) |
| `// @ts-nocheck` at the top of a file | Type the file, or keep `@ts-expect-error` on the one line with a comment |
| `npm install --legacy-peer-deps` / `--force`, or `legacy-peer-deps=true` in `.npmrc` | Read the ERESOLVE message: it names the package and the peer version it wants. Pin a version of that package that supports what you have (its changelog or `npm view <pkg> peerDependencies`), or upgrade the other side |

If a switch truly has to stay for now (a broken third-party type file), keep it narrow, add a comment with the reason and the error text, and list it in "next steps". `quality-check.mjs` reports these as `build-checks-off` and `install-checks-off`.

## 4. Dependency upgrades and one lockfile

- **One package manager, one lockfile.** Use the manager whose lockfile is committed (`package-lock.json` → npm, `pnpm-lock.yaml` → pnpm, `yarn.lock` → yarn, `bun.lock`/`bun.lockb` → bun), and the `packageManager` field if `package.json` has one. Running `npm i` in a pnpm project creates a second lockfile, and the host may install different versions from yours. If two exist, ask which one the host uses, keep it, delete the other in its own commit (`mixed-lockfiles` in the script).
- **Major upgrades one at a time, on a branch:** read the official upgrade guide for that version (Next.js, React, Prisma, Expo SDK, Supabase JS), run its codemod if it has one, then build, typecheck, test, and click through the preview before merging. Never Next.js + React + Prisma majors in one change.
- `npm outdated` shows what's behind; patch and minor updates can go together, majors each get their own step.
- Dependabot/Renovate: auto-merge only patch and minor updates with green CI; a major waits for a person (the CI setup is `devops-engineer`'s).
- Commit the lockfile with the `package.json` change, in the same commit.

## 5. Licenses of code and packages

Not legal advice: flag, explain in one line, and let the owner (or their lawyer) decide.

- **Code copied from a repo, gist or answer:** check the repo's `LICENSE` before pasting. MIT, BSD, Apache-2.0: fine, keep the copyright notice. **GPL / AGPL** code inside a closed client app can oblige the owner to publish their source (AGPL even when it only runs on a server): flag it. No license at all means no permission to copy.
- **Dependencies:** before a handover or a sale, list the licenses. `npx license-checker --summary` (downloads a tool: ask first; check its current options) groups packages by license. Flag `GPL`, `AGPL`, `SSPL`, `UNLICENSED`, `UNKNOWN` and "custom" ones in a closed app. Dev-only tools (linters, test runners) usually don't ship, but list them anyway.
- **Templates and UI kits** (ThemeForest/Envato and similar): one license usually covers one end product. Reusing a template bought once for several clients needs a license each; check the license the client actually bought.
- Fonts and images (open-license Arabic fonts, licensed photos) are `ux-designer`'s; self-hosted tools such as n8n have their own licenses (`devops-engineer`).
- Keep the list (package, license, why it's OK) in the handover README.

## 6. Handover: it runs from zero on a fresh clone

When the project goes to the client or another developer, the deliverable is a project someone else can run without calling you.

**README sections, in this order:**
1. What it is, the stack and versions (Node version, package manager)
2. Install (`pnpm install` / `npm ci`)
3. Env: copy `.env.example` to `.env.local`; every variable listed with a comment saying what it is and where to get it (no real values)
4. Database: start it (`supabase start` or Docker), run migrations, run the seed (fake data)
5. Run (`npm run dev`), test (`npm test`), build
6. Deploy and rollback (from `devops-engineer`'s runbook), and where the accounts live (owner accounts, expiries)
7. The license list (section 5) and known debt ("next steps")

**Prove it:** clone into an empty folder (`git clone <repo-url> ../fresh-check`, then work only in that folder), point it at a fresh dev database, and follow **only** the README. Every step you had to guess, every missing env var, every manual SQL you remembered: add it to the README or the seed, then run it again until it passes.
