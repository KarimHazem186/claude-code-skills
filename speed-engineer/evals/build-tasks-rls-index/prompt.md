---
tags: [speed-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add a tasks table (project_id, org_id, title, status open/done, assignee_id, due_date) with RLS so only members of the org can read and write them, and a page at app/projects/[id]/tasks that lists the open tasks of a project sorted by due date.

Input files: package.json, CLAUDE.md, supabase/migrations/20250101000000_init.sql
