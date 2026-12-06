---
tags: [speed-engineer, stacks]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add comments: a comments table in src/db/schema.ts (postId, authorId, body, createdAt) with relations, and GET /api/posts/[id]/comments that returns a post's comments oldest first with the author's name and avatar, 'load more' style.

Input files: package.json, CLAUDE.md, src/db/schema.ts, src/db/index.ts
