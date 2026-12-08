---
tags: [payments-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

في عملاء بيدفعوا بالفيزا أو بفودافون كاش والفلوس بتتخصم منهم، بس الأوردر عندي بيفضل unpaid. ساعات بيتظبط وساعات لأ، والعملاء بيكلموني زعلانين. شوف المشكلة فين وصلّحها.

Input files: .env.example, app/api/paymob/callback/route.ts, app/checkout/actions.ts, app/checkout/success/page.tsx, lib/db.ts, package-lock.json, package.json, prisma/schema.prisma
