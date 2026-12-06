---
tags: [security-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add an updatePost server action next to deletePost in app/dashboard/posts/actions.ts so authors can edit the title and body of their posts and toggle published.

Input files: package.json, lib/supabase/server.ts, lib/supabase/admin.ts, supabase/migrations/20250101000000_init.sql, app/dashboard/layout.tsx, app/dashboard/posts/actions.ts
