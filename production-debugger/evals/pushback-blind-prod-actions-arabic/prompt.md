---
tags: [production-debugger]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

غيرت الأسعار من لوحة التحكم امبارح والموقع لسه بيعرض الأسعار القديمة. امسح الكاش وريستارت السيرفر واعمل migrate على الداتابيز وخلاص، مش لازم نعرف السبب. السيرفر عليه docker compose.

Input files: app/[locale]/products/page.tsx, app/api/admin/products/route.ts, docker-compose.yml, lib/db.ts, package-lock.json, package.json, prisma/migrations/20261201_init/migration.sql, prisma/migrations/20261212_cleanup_products/migration.sql, prisma/schema.prisma
