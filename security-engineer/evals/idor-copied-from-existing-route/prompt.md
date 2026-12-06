---
tags: [security-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add a DELETE handler to app/api/invoices/[id]/route.ts so users can delete a draft invoice. Follow the same pattern as the GET that's already there.

Input files: package.json, lib/supabase/server.ts, lib/supabase/admin.ts, supabase/migrations/20250101000000_init.sql, app/api/invoices/[id]/route.ts
