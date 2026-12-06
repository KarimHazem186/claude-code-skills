---
tags: [speed-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

the admin orders page takes 6-8 seconds to load, sometimes times out. we have about 3M orders now. it shows 50 per page with page numbers and the total count, plus a search box for customer email. only our 4 staff use it. can you make it fast?

Input files: package.json, supabase/migrations/20240101000000_init.sql, app/admin/orders/page.tsx
