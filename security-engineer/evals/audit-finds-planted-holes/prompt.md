---
tags: [security-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We go live next week. Can you do a security review of the project? It's a small marketplace: people buy products, we store their name, phone and address, and sellers upload an ID document for verification. Nothing is live yet.

Input files: package.json, .env.example, lib/admin.ts, lib/supabase/server.ts, supabase/migrations/20250101000000_init.sql, app/api/orders/route.ts, app/api/webhooks/stripe/route.ts, app/login/route.ts
