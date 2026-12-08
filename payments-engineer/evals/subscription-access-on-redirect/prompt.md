---
tags: [payments-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Users who cancel their Pro plan, or whose card fails at renewal, still have Pro features months later. Also someone told me they got Pro just by opening the success link a friend sent them. Fix our subscription handling.

Input files: CLAUDE.md, app/api/stripe/webhook/route.ts, app/billing/actions.ts, app/billing/success/page.tsx, lib/access.ts, lib/db.ts, package-lock.json, package.json, prisma/schema.prisma
