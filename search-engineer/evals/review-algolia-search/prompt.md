---
tags: [search-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We launch Rafeeq (a marketplace with many vendors) next week. Please review our Algolia search setup: product search on the storefront, customer search in the vendor dashboard, and the sync from Supabase. Tell me what's wrong before launch. Don't change anything yet.

Input files: .env.example, app/api/customers/route.ts, app/api/products/[id]/route.ts, app/api/products/route.ts, app/api/vendor/search-key/route.ts, components/ProductSearch.tsx, lib/algolia.ts, lib/auth.ts, lib/db.ts, lib/search-sync.ts, package-lock.json, package.json, scripts/reindex-products.ts
