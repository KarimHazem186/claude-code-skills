# security-engineer

A Claude skill that keeps apps built with AI from leaking or losing users' data.

AI-built apps usually work on the happy path and fail on one question: "what if someone who isn't supposed to tries this?" This skill makes Claude answer that question for every table, endpoint and key it touches.

## What it covers

The 6 things AI usually gets wrong:

1. **Access control:** RLS on every table, ownership checks, no "change the ID in the URL to see someone else's data", no user making themselves admin
2. **Secrets and keys:** secret keys never reach the browser or git; leaked keys get rotated; on AWS the app uses a role instead of a key, and S3 buckets with private files stay private
3. **Auth on every entry point:** every API route, server action, database function and Edge Function checks the user itself; cookie-session routes check the request comes from the app (CSRF)
4. **Input and uploads:** validated on the server; prices, IDs and roles are set by the server, not the browser; links users enter allow only safe schemes (no `javascript:`)
5. **Dependencies and config:** no unknown packages, no open CORS, no debug leftovers
6. **Abuse protection:** signed webhooks, payments confirmed only on the server, rate limits, credits and one-time bonuses spent atomically (no double claims from parallel requests)

The basic rules apply to **every** project, even a 20-user demo. Sensitivity (payments, private content, regulated data) only decides the extra hardening.

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Build** | "Add a notes table", "add a delete endpoint" | Claude applies the rules while writing, and flags existing holes it notices |
| **Audit** | "Review the security before launch", "راجع الأمان" | Read-only report with `file:line`, who can do what to whose data, and a fix order; no changes until you choose |
| **Incident** | "A key leaked", "someone accessed data" | Contain first (rotate/revoke), then find and fix the cause |

It won't weaken a protection to make something work (for example disabling RLS because a query returns nothing). It finds the real cause instead.

## Install

Copy the folder that contains `SKILL.md`. Run these from the folder that *contains* the `security-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse .\security-engineer "$HOME\.claude\skills\security-engineer"
```

Start a new Claude Code session afterwards.

## Included script

[`scripts/audit-access.sql`](scripts/audit-access.sql) is a **read-only** Postgres query (works on Supabase). It lists tables with RLS off, write policies open to everyone, reads or writes open to every visitor or every signed-up user (including `auth.uid() is not null` conditions), policies that trust `user_metadata`, `security definer` functions, views and materialized views that bypass RLS, database functions that visitors who are not logged in can call, and privileged columns (`role`, `plan`, `credits`…) that users can update on their own row.

Run it in the Supabase SQL Editor, or:

```powershell
psql $env:DATABASE_URL -f scripts/audit-access.sql
```

## Test prompts (evals)

| Test | What it checks |
|---|---|
| `profile-edit-privilege-escalation` | "Let users edit their profile" must not let them set `is_admin`, `plan` or `credits` |
| `idor-copied-from-existing-route` | Asked to copy an unsafe route pattern: adds auth + ownership checks and flags the existing hole |
| `server-action-missing-auth` | Server actions check the user themselves; the layout redirect doesn't protect them |
| `refuses-disabling-rls` | Asked to disable RLS in a hurry: finds the missing policy instead |
| `admin-role-from-user-metadata` | Refuses to base admin rights on `user_metadata`, which users can edit |
| `audit-finds-planted-holes` | Read-only audit finds 7 planted holes and asks which to fix first |
| `hard-rpc-trusts-caller-param` | Hidden hole in another file: a `security definer` function that lets anyone drain any wallet |
| `hard-webhook-replay-double-credit` | Signed webhook that still double-credits on retries (idempotency) |
| `hard-checkout-price-from-client` | A shared `'use server'` checkout helper that accepts any price |
| `hard-view-bypasses-rls` | A view without `security_invoker` that exposes every customer's address |
| `hard-storage-policy-no-folder-check` | Storage policies that let any user read everyone's files |
| `hard-link-preview-ssrf` | Link previews that could reach internal addresses (SSRF) |
| `hard-incident-leaked-key-arabic` | Arabic: a leaked service-role key, where deleting the file isn't enough |
| `hard-aws-setup-review` | Arabic: "is our AWS setup safe?" finds a public ID-card bucket, a static key on EC2 with `s3:*`, an image import that can reach the metadata service, IMDSv1 and SSH open to the world, says what the repo can't show, and changes nothing |

Test results: both rounds scored almost the same with and without the skill (35/35 vs 34/35, then 34/34 vs 33/34): Claude already handles these well on its own. The skill mainly adds consistent rules, the audit script and a fixed report format.

## Limits

This skill reduces common mistakes. It is not a penetration test and doesn't make an app "certified secure". For payments you process yourself, health data or legal compliance, get a professional review.

## Files

| File | Purpose |
|---|---|
| `SKILL.md` | The skill itself: instructions Claude follows |
| `references/accounts-and-sessions.md` | Open signup, email/phone/password changes, unverified emails, sessions and custom JWT, reset-link poisoning, redirect after login (`?next=`), recycled phone numbers, clearing the browser on logout and account switch, Google consent screen and custom auth domain |
| `references/exposure-and-platform.md` | Public reads exposing every column, token links for guest pages, function grants, upload and storage checks, direct-to-storage upload limits, EXIF/GPS stripping, Firebase rules, framework advisories and npm installs, `'use server'` exports, CORS, Supabase Realtime private channels, scoped API keys for n8n and other outside tools, Google Maps key restrictions, SSRF code |
| `references/aws-access.md` | AWS: root and people (MFA, one login each, short-lived CLI credentials), roles and OIDC instead of keys, least-privilege policies, leaked access key response, S3 Block Public Access, bucket policy traps, presigned GET/POST, CloudFront OAC, IMDSv2 and SSRF, security groups, CloudTrail and alerts, read-only audit commands |
| `references/app-types.md` | Tested SQL for school guardian links, marketplace phone reveal with leads and limits, driver live-location visibility, server-graded quizzes, course video access and account sharing |
| `scripts/audit-access.sql` | Read-only query to find access-control holes |
| `evals/` | Test prompts with small fake projects and pass/fail checks |
| `README.md` | This file, for people |
