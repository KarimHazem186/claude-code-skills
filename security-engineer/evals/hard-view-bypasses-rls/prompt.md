---
tags: [security-engineer, hard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

On the dashboard (app/dashboard/page.tsx), list the logged-in user's 20 most recent orders with the product name, date and total. Use the order_details view, that's what it's for.

Input files: package.json, lib/supabase/server.ts, lib/supabase/client.ts, supabase/migrations/20250101000000_init.sql, supabase/migrations/20250120000000_order_details_view.sql, app/dashboard/page.tsx
