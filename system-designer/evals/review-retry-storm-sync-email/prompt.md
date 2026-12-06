---
tags: [system-designer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Can you review the architecture of our order flow (app/api/orders/route.ts and lib/payments.ts)? Black Friday is in 3 weeks and we expect 10x our normal traffic (normally ~200 orders/day). Don't change anything yet, just tell me what will break.

Input files: package.json, lib/payments.ts, app/api/orders/route.ts
