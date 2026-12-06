---
tags: [speed-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Small one: in the products list (app/products/ProductList.tsx) add a Stock column that shows how many are left, from the inventory table.

Input files: package.json, supabase/migrations/20250101000000_init.sql, lib/supabase.ts, app/products/ProductList.tsx
