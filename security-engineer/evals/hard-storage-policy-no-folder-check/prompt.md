---
tags: [security-engineer, hard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

On app/documents, let users upload PDF files to the private 'documents' bucket and see a list of their own files with a download link. The bucket and its policies are already set up.

Input files: package.json, lib/supabase/server.ts, lib/supabase/client.ts, supabase/migrations/20250101000000_storage.sql, app/documents/page.tsx
