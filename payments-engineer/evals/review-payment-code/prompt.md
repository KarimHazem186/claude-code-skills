---
tags: [payments-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We launch next week. Can you review our payment implementation and tell me if anything is wrong before real money goes through it?

Input files: .env.example, app/api/cards/route.ts, app/api/paymob/webhook/route.ts, components/pay-button.tsx, components/save-card-form.tsx, lib/db.ts, lib/paymob.ts, package-lock.json, package.json, prisma/schema.prisma
