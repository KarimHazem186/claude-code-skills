---
tags: [store-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

نفس المنتج اتباع لاتنين في نفس الوقت والمخزون بقى بالسالب، وساعات لما الأوردر يتلغي المخزون بيرجع مرتين. صلّحها لو سمحت.

Input files: app/api/checkout/route.ts, app/api/orders/[id]/cancel/route.ts, components/CancelOrderButton.tsx, lib/db.ts, lib/pricing.ts, lib/session.ts, package-lock.json, package.json, prisma/schema.prisma
