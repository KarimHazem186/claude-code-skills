---
tags: [store-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We launch the shop next week. Can you review our checkout and order handling (totals, coupons, shipping, VAT, order status) and tell me what's wrong? Don't change anything yet.

Input files: app/api/checkout/route.ts, app/api/orders/[id]/status/route.ts, app/api/shipping-quote/route.ts, lib/auth.ts, lib/db.ts, lib/shipping.ts, lib/vat.ts, package-lock.json, package.json, prisma/schema.prisma
