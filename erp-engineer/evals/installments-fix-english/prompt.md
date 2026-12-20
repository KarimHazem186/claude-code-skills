---
tags: [erp-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our installment schedules don't add up to the price and some due dates jump (Jan 31 became Mar 3). Fix it.

Input files: app/api/installments/[id]/pay/route.ts, app/api/plans/[id]/reschedule/route.ts, app/api/plans/route.ts, lib/auth.ts, lib/db.ts, lib/installments.ts, package-lock.json, package.json, prisma/schema.prisma
