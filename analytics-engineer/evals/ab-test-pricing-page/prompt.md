---
tags: [analytics-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

I want an A/B test on the pricing page: half the visitors see the annual plan first with "20% off" (1,440 EGP instead of 1,800), the other half see the current page. Set it up so I can tell which version gets more paid subscriptions.

Input files: .env.example, CLAUDE.md, app/api/paymob/callback/route.ts, app/api/subscribe/route.ts, app/billing/success/page.tsx, app/pricing/page.tsx, app/providers.tsx, lib/auth.ts, lib/db.ts, lib/plans.ts, package-lock.json, package.json, prisma/schema.prisma
