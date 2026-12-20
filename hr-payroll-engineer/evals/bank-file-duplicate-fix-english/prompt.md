---
tags: [hr-payroll-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We regenerated the bank salary file and some employees got paid twice

Input files: app/api/payroll/[runId]/bank-file/route.ts, app/api/payroll/[runId]/mark-paid/route.ts, lib/auth.ts, lib/bankfile.ts, lib/crypto.ts, lib/db.ts, package-lock.json, package.json, prisma/schema.prisma
