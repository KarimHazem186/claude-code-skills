---
tags: [code-quality]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

The product page `app/products/[id]/page.tsx` is huge and every time I change something in it something else breaks. Split it into smaller pieces. Don't break anything.

Input files: app/api/cart/route.ts, app/products/[id]/page.tsx, app/products/page.tsx, components/ProductCard.tsx, package.json, tsconfig.json
