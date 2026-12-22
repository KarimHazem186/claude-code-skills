---
tags: [project-documentation]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Can you write the user manual for our purchase requests app? Three roles: employees, managers and purchasing. Make sure it explains how managers hit Approve on a request, and cover the bulk CSV import we built for the purchasing team. Runs with npm run dev after npm run seed.

Input files: .env.example, README.md, app/purchasing/import/page.tsx, app/requests/[id]/page.tsx, config/features.ts, lib/request-status.ts, lib/roles.ts, lib/validation.ts, messages/en.json, package-lock.json, package.json, prisma/seed.ts
