---
tags: [admin-dashboard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We open the store to the public on Sunday. Can you review our admin area (staff pages, admin APIs, the customer export) and tell me what's wrong? Don't change anything yet.

Input files: app/admin/layout.tsx, app/admin/orders/OrdersTable.tsx, app/admin/orders/actions.ts, app/admin/orders/page.tsx, app/admin/page.tsx, app/api/admin/export/route.ts, app/api/admin/orders/route.ts, app/api/admin/users/[id]/route.ts, app/layout.tsx, lib/auth.ts, lib/db.ts, lib/require-role.ts, package-lock.json, package.json, prisma/schema.prisma
