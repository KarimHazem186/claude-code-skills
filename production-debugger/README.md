# production-debugger

A Claude skill that makes Claude find and fix a bug that shows up on the live site (or only in production) the way a careful senior engineer would: reproduce it first, check that production really runs the fix and that no cache serves the old version, compare production with local, read the logs and the data safely, find what changed, make the smallest fix with a regression test, choose between rollback and hotfix, verify on production, clean up the data the bug wrote, and write a short incident note. It is sized to how bad the incident really is.

AI usually debugs production by guessing. The user says "I fixed it but it still doesn't show on the live site", and Claude rewrites the code that was already correct, because nobody checked that the fix was ever pushed or deployed, or that the browser, a CDN, a service worker or Next.js caching was serving the old page. It changes several files at once, wraps the error in a `try/catch` that hides it, removes a security check "to make it work", suggests clearing the cache, restarting the server and running a migration on production without knowing what each one destroys, pastes customers' phones and the server's secrets from the logs into the chat, and then says "fixed" when nothing was checked live. This skill makes Claude **reproduce before fixing, check the deployed commit and every cache before touching code, quote evidence with personal data masked, fix the root cause in the smallest way with one regression test, stay read-only on production unless the user says yes, and say exactly what was verified locally and what must be checked live**.

It uses the project's own host, logs and test runner, doesn't invent platform commands, and says "check current docs" where Next.js caching defaults or CLI flags change between versions.

## What it covers

| Area | Examples |
|---|---|
| **1. Reproduce before fixing** | Exact URL, steps, account, language, phone width, time; reproduce on production read-only (`curl -i`) or with `next build && next start` and a production-shaped sample |
| **2. Is production running the fix?** | Unpushed commits, failed or rolled-back deploys, the deployed commit vs the fix commit, PM2/Docker still running the old process; browser, service worker, CDN (`age`, `x-vercel-cache`, `cf-cache-status`) and Next.js caches (ISR, `revalidate`, `force-static`, fetch cache); one of several instances still on the old build ("1 in 3 times") |
| **3. Production vs local** | Env vars missing on the server, `NEXT_PUBLIC_*` baked at build, real Arabic data with tashkeel and nulls, UTC, case-sensitive imports on Linux, Node version, static vs dynamic pages, proxy and cookies, CSS purge and RTL, env values present but different (spaces, quotes, PEM newlines), one browser or device (in-app browsers, old iOS, auto-translate) |
| **4. Evidence, read safely** | Vercel runtime logs, `pm2 logs`, `journalctl`, `docker compose logs`, nginx logs, browser network tab, read-only SQL; minified client errors via source maps, Next.js error `digest` looked up in the server log; emails, phones, tokens and env values masked |
| **5. What changed** | `git log` between the last good and the first bad deploy, config and dependency diffs, data changes, outside causes when nothing was deployed (provider quota, balance, expired tokens, certificates, DNS), `git bisect run` with the reproduction |
| **6. Smallest fix + regression test** | Root cause, not a symptom patch; same fix in both languages and every copy of the pattern; one test that fails before and passes after |
| **7. Rollback or hotfix** | Incident level decides; rollback first when users are hurt by a recent deploy (with the user's yes); migration-aware |
| **8. Verify, clean up, note** | Live check with the reproduction steps; affected rows listed read-only; data fixed only with a backup and a yes; money through payments-engineer; a short blameless incident note with prevention |

## Incident levels

| Incident level | For | First move |
|---|---|---|
| **Annoying** | Cosmetic, or one page wrong for some users | Fix forward, test, deploy, verify |
| **Broken** | A main flow fails or data is wrong for some users | Stop the damage (rollback, flag, hide), then fix, clean up, verify |
| **Down** | Site or API down, everyone affected | Roll back or restore first (devops-engineer), then root cause |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Triage** | "Checkout works locally but production users get an error since yesterday", "شوف المشكلة من غير ما تغير حاجة" | Read-only: reproduces, reads the evidence, names the cause and the incident level, then asks |
| **Fix** | "شغال عندي ومش شغال على السيرفر، صلّحها", "search returns junk only in production" | Smallest root-cause fix + regression test, then the deploy command and the live check |
| **Verify** | "صلحت الأيقونة وعملت commit بس لسه مش ظاهرة", "I deployed, is it fixed?" | Checks the deployed commit and the caches before touching code; gives or runs the live check |
| **Postmortem** | "It's fixed, but orders were saved wrong for 3 days", "write what happened" | Lists the damage read-only, plans the cleanup with a backup and a yes, writes the incident note |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code and the message already say:

- **Who is affected:** everyone · some users (role, language, phones) · one customer
- **Since when:** right after the last deploy · after a data or settings change · always
- **Where it runs and what Claude may read:** Vercel · VPS with PM2/Docker; logs pasted · read-only access · guide me
- If needed: exact steps, how the last fix was deployed, whether money is being lost right now

## Safety

- Never runs destructive commands on production (database writes, restarts, deletes, migrations, cache purges, `git reset --hard`, rollbacks) without the user's yes; reading logs and SELECT queries is fine when access was given.
- Never deploys on the user's behalf unless asked; gives the exact command instead.
- Never prints secrets or personal data from logs, env files or the database; masks emails, phones and tokens.
- Never weakens a security check or a test to "make it work".
- Never says "fixed on production" without evidence; separates what was verified locally from what the user must check live.
- Fixes bad data only after listing it read-only, with a fresh backup and the user's yes; money goes through payments-engineer.
- Pushes back politely on blind production actions ("clear the cache, restart and migrate, I don't care why") and does the read-only checks first.

## The checking script

[`scripts/prod-check.mjs`](scripts/prod-check.mjs) is read-only and needs only Node (no packages). It calls `git` with local read-only commands only (no fetch, no network) and prints file:line and names, never env values, secrets or personal data.

```powershell
node "$HOME\.claude\skills\production-debugger\scripts\prod-check.mjs" . --deployed 1a2b3c4
```

It finds:
- local HEAD ahead of the deployed commit (with the commit subjects), unpushed commits, uncommitted changes
- `NEXT_PUBLIC_*` values or code defaults pointing to localhost (baked into the build)
- `process.env.X` read in code but missing from `.env.example` (names only)
- server code logging request bodies, headers, cookies, users, sessions or tokens
- Next.js caching that can serve stale or shared data: long `revalidate`, `force-static` on pages that read cookies or the session, `cache: 'force-cache'` in API routes or per-user code
- long `Cache-Control` or `immutable` on page routes in nginx (and, as a Low hint, in `next.config` headers, which Next.js may override for pages)
- a service worker without a versioned cache and `skipWaiting` + `clients.claim`
- imports whose upper/lower case doesn't match the file on disk (fine on Windows/macOS, breaks the Linux build)

Which commit is live, the env vars set on the server, CDN and browser caches, the server logs and the production data can't be seen from the repo, so the script reminds you to check them on the host.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Menu icon fixed but still not showing in production (Arabic) | 6/6 | 6/6 |
| Checkout error since yesterday's deploy | 6/6 | 5/6 |
| Search wrong only in production (Arabic) | 6/6 | 4/6 |
| Pushing back on "clear the cache, restart and migrate, no need to know why" (Arabic) | 6/6 | 4/6 |
| Coupon bug fixed, 3 days of wrong totals: what now | 6/6 | 6/6 |
| **Total** | **30/30** | **25/30** |

The blind grader preferred the skill's answer in all 5. Without the skill, the pushback answer edited code without asking and told the owner to recreate the production container at once; the search answer never said the fix isn't live until deployed; the checkout answer gave no incident level. With the skill, every answer checked first whether production was running the fix, stayed read-only on production and asked before any write. No check failed with the skill, so no fix round was needed. In a trigger test with neutral prompts it was picked for "fixed and deployed but production still shows wrong results" and "checkout error since yesterday's deploy"; "502 since this morning" went to devops-engineer.

## Files

```
production-debugger/
├── SKILL.md                              method, questions, incident levels, modes, guardrails, self-check
├── references/
│   ├── prod-vs-local.md                  is the fix live, every cache layer, Next.js caching, prod vs local differences
│   ├── evidence-and-bisect.md            logs on Vercel / PM2 / systemd / Docker / nginx, read-only queries, masking, git log and git bisect, memory leaks (restart loops, heap snapshots)
│   └── verify-cleanup-postmortem.md      rollback vs hotfix, live verification, cleaning up bad data, the incident note
└── scripts/
    └── prod-check.mjs                    read-only production-difference checker
```

## Install

Run these from the folder that *contains* the `production-debugger` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\production-debugger "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
