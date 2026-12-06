---
tags: [speed-engineer, stacks]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our feed API (app/api/feed/route.ts) got really slow. We have about 1.5M posts in MongoDB now, and some popular posts have 50k+ likes. People mostly scroll the feed with infinite scroll. Please fix it.

Input files: package.json, lib/mongo.ts, models/User.ts, models/Post.ts, app/api/feed/route.ts
