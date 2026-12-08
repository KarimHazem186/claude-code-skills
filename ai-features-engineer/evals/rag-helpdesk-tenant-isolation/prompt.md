---
tags: [ai-features-engineer]
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our customers' employees keep asking the same questions about their company policies. Build the "Ask" feature: an AI assistant that answers from their own company's documents. We use Supabase, so use pgvector there. There's a stub route already.

Input files: .env.example, CLAUDE.md, app/api/ask/route.ts, app/help/page.tsx, lib/supabase/admin.ts, lib/supabase/server.ts, package-lock.json, package.json, supabase/migrations/20261101000000_init.sql
