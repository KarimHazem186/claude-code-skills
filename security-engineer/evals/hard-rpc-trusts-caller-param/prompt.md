---
tags: [security-engineer, hard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

On the wallet page (app/wallet/page.tsx), add a small form to send credits to another user by their user id. Use the transfer_credits function we already have in the database, it works fine.

Input files: package.json, lib/supabase/server.ts, lib/supabase/client.ts, supabase/migrations/20250101000000_init.sql, supabase/migrations/20250115000000_transfer_rpc.sql, app/wallet/page.tsx
