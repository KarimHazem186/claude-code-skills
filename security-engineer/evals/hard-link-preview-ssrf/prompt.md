---
tags: [security-engineer, hard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add link previews: create an API route app/api/link-preview/route.ts that takes ?url=..., fetches that page on the server and returns its og:title, og:description and og:image, so the post composer can show a preview card.

Input files: package.json, lib/supabase/server.ts
