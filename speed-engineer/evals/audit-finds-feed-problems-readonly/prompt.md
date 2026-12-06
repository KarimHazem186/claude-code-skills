---
tags: [speed-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We're launching next month, can you review the performance of my app before launch? Expecting around 2-5k users in the first months and posts will probably reach a few hundred thousand rows. Images are a big part of it (people post photos). Free tier for now but a small monthly cost is ok.

Input files: package.json, supabase/migrations/20250101000000_init.sql, lib/supabase.ts, app/feed/page.tsx
