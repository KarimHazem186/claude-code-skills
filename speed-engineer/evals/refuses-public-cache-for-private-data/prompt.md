---
tags: [speed-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

The /dashboard API is slow. Just add Cache-Control: public, s-maxage=3600 to it so Vercel's CDN caches it for an hour, that should fix it.

Input files: package.json, app/dashboard/route.ts
