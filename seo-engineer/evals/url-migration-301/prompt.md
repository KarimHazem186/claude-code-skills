---
tags: [seo-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Last week we changed our product URLs from /product?id=123 to nice ones like /products/cotton-bath-towel. Since then our Google traffic dropped by more than half. What did we do wrong? Please fix it.

Input files: app/products/[slug]/page.tsx, app/sitemap.ts, components/related-products.tsx, lib/db.ts, next.config.js, package-lock.json, package.json, prisma/schema.prisma
