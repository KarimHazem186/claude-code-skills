---
tags: [admin-dashboard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

الكاشير بيقدر يعمل refund ويغيّر الإعدادات، عايز كل موظف يشوف شغله بس. عندنا مالك ومدير وكاشير ومطبخ ودليفري.

Input files: app/actions/menu.ts, app/admin/layout.tsx, app/api/orders/[id]/refund/route.ts, app/api/orders/[id]/status/route.ts, app/api/settings/route.ts, app/api/staff/[id]/role/route.ts, auth.ts, components/AdminNav.tsx, lib/db.ts, lib/payments.ts, lib/session.ts, package-lock.json, package.json, prisma/schema.prisma
