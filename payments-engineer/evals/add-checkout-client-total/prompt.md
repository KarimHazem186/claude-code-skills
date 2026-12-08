---
tags: [payments-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Right now my shop only takes orders with "pay later". I opened a Paymob account (cards + Vodafone Cash are enabled, I have the test keys). Add online payment to the checkout so customers pay before the order is confirmed.

Input files: .env.example, app/api/checkout/route.ts, app/cart/page.tsx, lib/db.ts, package-lock.json, package.json, prisma/schema.prisma
