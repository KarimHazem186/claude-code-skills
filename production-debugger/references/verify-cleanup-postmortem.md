# Rollback or hotfix, verifying on production, cleaning up bad data, the incident note

Read this when users are hurt right now (deciding rollback vs hotfix), after a fix is deployed (verifying live), when the bug wrote wrong data (cleanup), and when writing the incident note. The rollback mechanics on each host belong to `devops-engineer`; refunds and charges to `payments-engineer`.

---

## 1. Rollback or hotfix?

| Situation | Do first | Then |
|---|---|---|
| Down, or Broken right after a deploy | Roll back to the last good version (with the user's yes) | Fix calmly on a branch, test, redeploy |
| Broken by data or a setting, not code | Hide the button / turn off the flag / revert the setting | Fix the data or code |
| Broken, deploy was days ago and other fixes went out since | Hotfix forward if the fix is small and clear; otherwise revert only the bad commit (`git revert <sha>`) | Redeploy, verify |
| Annoying | Hotfix forward | Verify |

Rollback options (give the exact one for the host; `devops-engineer` has the details):
- **Vercel:** promote the previous good deployment (dashboard → Deployments → Promote/Instant Rollback; CLI `vercel rollback` exists, check current docs for flags and plan limits).
- **Docker:** redeploy the previous image tag (`IMAGE_TAG=<previous> docker compose up -d app`).
- **VPS with git + PM2:** `git revert <bad-sha>` locally, push, deploy as usual. Avoid `git reset --hard` on the server.
- **Migrations:** if the bad deploy ran a migration, rolling back the code may break against the new schema. Check whether the migration is backward compatible before advising; never run a down-migration without a backup and the user's yes.

Every option above is a production action: **say what it does and what it undoes, give the command, wait for the yes.**

## 2. Verifying on production

The live check uses **the same steps that reproduced the bug**:

```
Live check (after the deploy finishes):
1. Confirm the deploy: https://myshop.example.com/api/version shows commit <fix-sha> (or the platform shows it as current)
2. Open https://myshop.example.com/ar/menu in a private window, phone width
3. Expected: the menu icon is visible on the header (dark icon on white)
4. Also check /en/menu (same component, other language)
5. If still wrong: `curl -sI https://myshop.example.com/ar/menu` and send me the cache headers
```

- When you can reach production read-only (curl, the user pasted access to logs), run the check yourself and quote the result.
- Report precisely: "Verified locally: the regression test and `next build`. Verified on production: the version endpoint shows the fix and the API returns 200 for the checkout call. Not verified: a real payment (please place one test order)."
- Watch the logs and error tracking for a while after the deploy (the same error should stop; no new error should start).

## 3. Cleaning up what the bug left behind

1. **Define the damage window and condition** from the evidence: first bad deploy time → fix deploy time, and what makes a row wrong.
2. **List it read-only** and show counts and money totals, personal data masked:

```sql
BEGIN READ ONLY;
SELECT count(*) AS orders,
       sum(total_piasters - expected_total_piasters) AS overcharged_piasters
FROM orders
WHERE created_at >= '2026-12-09 10:00+00' AND created_at < '2026-12-12 16:30+00'
  AND coupon_id IS NOT NULL
  AND total_piasters <> expected_total_piasters;
ROLLBACK;
```

   (`expected_total_piasters` stands for however the correct value can be recomputed: often the same `computeTotals` function run over the stored lines, in a script that only reads.)
3. **Decide with the user** per group: who was overcharged (refund the difference through `payments-engineer`), undercharged (usually absorb it; asking customers to pay more is a business decision), orders not yet shipped (correct before shipping), stock or coupons wrong (`store-engineer`'s rules). Customer messages through `notifications-engineer`.
4. **Fix data only after:** a fresh backup, a dry run that prints what would change, the user's yes, on staging or a copy first when possible, in a transaction, with an audit record of what was changed and why (`admin-dashboard` owns the audit log).
5. Clear stuck jobs and bad cache entries the same way: list, explain, ask, then act.

Never "correct" money silently: an order total that changes after the customer paid needs a refund or a note, not an UPDATE.

## 4. The incident note (short)

```markdown
## Incident: <one line>  (YYYY-MM-DD)
- Incident level: Broken (checkout total wrong for orders with a coupon)
- Impact: 37 orders between Dec 9 12:00 and Dec 12 18:30 Cairo time (10:00–16:30 UTC), customers overcharged 1,240 EGP in total
- Cause: commit a1b2c3d applied the coupon discount after VAT instead of before; local seed had no coupons
- Fix: commit d4e5f6a (computeTotals order of operations) + regression test tests/coupon-total.test.ts
- Verified: test fails on a1b2c3d, passes on d4e5f6a; live order with coupon SAVE10 shows the right total (Dec 12 19:05 Cairo time)
- Cleanup: 37 orders listed; refunds of the difference via the payment provider (owner approved Dec 13); 0 left
- Prevention: the regression test runs in CI; an alert when order total ≠ recomputed total
```

Keep it blameless and factual; no personal data; one or two prevention steps that are concrete (a test, an alert, a deploy check like the version endpoint), not "be more careful".
