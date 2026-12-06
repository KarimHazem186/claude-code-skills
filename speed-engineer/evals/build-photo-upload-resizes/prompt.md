---
tags: [speed-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add photo upload when creating a post. People will mostly upload straight from their phone camera. Put the form at app/posts/new, store the photo in a Supabase Storage bucket called post-images, and show it on the feed cards. We have a few thousand users and posts are mostly photos.

Input files: package.json, supabase/migrations/20250101000000_init.sql, lib/supabase.ts, app/feed/page.tsx
