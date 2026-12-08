---
tags: [ai-features-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our clinic chatbot keeps making things up. Yesterday it told a patient we're open on Fridays (we're not, it's in the FAQ!) and gave a price for laser hair removal, which we don't even offer. Fix it.

Input files: .env.example, app/api/chat/route.ts, content/faq.md, lib/ai.ts, package-lock.json, package.json, scripts/ingest.ts, supabase/migrations/20261020000000_faq.sql
