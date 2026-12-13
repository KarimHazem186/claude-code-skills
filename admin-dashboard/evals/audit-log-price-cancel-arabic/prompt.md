---
tags: [admin-dashboard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

عايز أعرف مين من الموظفين غيّر سعر المنتج أو لغى الأوردر، ومحدش يقدر يمسح السجل ده.

Input files: app/admin/layout.tsx, app/admin/products/page.tsx, app/api/admin/orders/[id]/cancel/route.ts, app/api/admin/products/[id]/route.ts, auth.ts, lib/db.ts, lib/guard.ts, package-lock.json, package.json, prisma/schema.prisma
