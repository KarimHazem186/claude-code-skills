---
tags: [production-debugger]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

The coupon bug is fixed, but for 3 days orders were saved with the wrong total. What now?

Input files: deploy-log.txt, git-log.txt, lib/pricing.ts, package-lock.json, package.json, prisma/schema.prisma, tests/pricing.test.ts
