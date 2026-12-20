---
tags: [erp-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

رصيد العميل في الشاشة مش زي كشف الحساب، ولما اتنين بيسجلوا دفعة في نفس الوقت واحدة بتضيع. صلّحه

Input files: app/api/customers/[id]/statement/route.ts, app/api/invoices/route.ts, app/api/receipts/[id]/route.ts, app/api/receipts/route.ts, app/customers/[id]/page.tsx, lib/auth.ts, lib/db.ts, package-lock.json, package.json, prisma/migrations/20261101000000_init/migration.sql, prisma/schema.prisma
