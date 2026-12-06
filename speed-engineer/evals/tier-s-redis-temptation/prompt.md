---
tags: [speed-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

my CRM has like 30 users and the dashboard feels a bit slow sometimes (maybe 1-2 sec). should I add Redis? I read that big companies cache everything in Redis. code is in app/dashboard/page.tsx

Input files: package.json, lib/supabase.ts, app/dashboard/page.tsx
