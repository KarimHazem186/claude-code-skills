---
tags: [project-documentation]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

خلصت السيستم ده بتاع العيادة وعايز دليل مستخدم PDF رسمي أسلمه للعميل. السيستم بيشتغل بـ npm run dev والداتا التجريبية بتتعمل بـ npm run seed

Input files: .env.example, README.md, app/[locale]/appointments/new/page.tsx, app/[locale]/appointments/page.tsx, lib/appointment-status.ts, lib/nav.ts, lib/roles.ts, messages/ar.json, messages/en.json, package-lock.json, package.json, prisma/schema.prisma, prisma/seed.ts
