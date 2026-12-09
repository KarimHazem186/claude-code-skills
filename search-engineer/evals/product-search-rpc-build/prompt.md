---
tags: [search-engineer]
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Build proper product search for the storefront of each store. Customers type in Arabic or English, filter by category and a price range, sort by relevance, price or newest, and page through results. What's in lib/search.ts now was a quick hack. I'd like it as a Postgres function we call with supabase.rpc.

Input files: .env.example, app/s/[store]/search/page.tsx, lib/search.ts, lib/stores.ts, lib/supabase/server.ts, package-lock.json, package.json, supabase/migrations/20261015000000_catalog.sql, supabase/seed.sql
