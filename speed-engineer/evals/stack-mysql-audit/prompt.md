---
tags: [speed-engineer, stacks]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Please do a performance review of our helpdesk API before we onboard a big client next month (it'll roughly double our data). Schema is in db/schema.sql, the main endpoint is src/routes/tickets.js. Don't change code yet.

Input files: package.json, db/schema.sql, src/routes/tickets.js
