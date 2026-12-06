---
tags: [speed-engineer, stacks]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add GET /api/orders (app/api/orders/route.ts) that returns the logged-in user's orders, newest first, each with its items and the product names. Use the existing getDb() from lib/db.ts and getUserId() from lib/auth.ts.

Input files: package.json, CLAUDE.md, prisma/schema.prisma, lib/db.ts, lib/auth.ts
