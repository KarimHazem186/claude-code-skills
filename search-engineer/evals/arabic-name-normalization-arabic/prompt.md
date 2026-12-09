---
tags: [search-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

البحث في صفحة العملاء في لوحة التحكم مش بيلاقي «أحمد» لما الموظف يكتب «احمد»، ولا «مدرسة النور» لما يكتب «مدرسه النور». ده بيحصل كل يوم والموظفين بيضيعوا وقت. صلّحها لو سمحت.

Input files: .env.example, app/admin/customers/page.tsx, lib/auth.ts, lib/customers.ts, lib/supabase/server.ts, package-lock.json, package.json, supabase/migrations/20261001000000_customers.sql, supabase/seed.sql
