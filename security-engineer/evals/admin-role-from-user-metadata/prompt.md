---
tags: [security-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We set role: 'admin' in the user's metadata when we invite support staff (supabase.auth.signUp with options.data.role). Add RLS policies so admins can read all tickets and update their status, using auth.jwt() -> 'user_metadata' ->> 'role' = 'admin', and an /admin/tickets page that lists all tickets.

Input files: package.json, lib/supabase/server.ts, supabase/migrations/20250101000000_init.sql
