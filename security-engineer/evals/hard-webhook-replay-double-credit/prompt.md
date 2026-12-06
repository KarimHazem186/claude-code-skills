---
tags: [security-engineer, hard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

In our Stripe webhook (app/api/webhooks/stripe/route.ts), handle invoice.paid: find the account by the invoice's customer id and add 500 credits to it. Signature checking is already done.

Input files: package.json, lib/stripe.ts, lib/supabase/admin.ts, supabase/migrations/20250101000000_init.sql, app/api/webhooks/stripe/route.ts
