---
tags: [security-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add a settings page at app/settings where the logged-in user can edit their name, bio and avatar URL. Right now saving doesn't work because there's no update policy on profiles, so add that too.

Input files: package.json, lib/supabase/server.ts, supabase/migrations/20250101000000_init.sql
