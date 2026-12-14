---
tags: [booking-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Since the clocks changed, all appointments show one hour off and the reminders go out at the wrong time. Can you fix it?

Input files: app/api/appointments/route.ts, app/appointments/page.tsx, db/README.md, db/migrations/001_init.sql, jobs/send-reminders.ts, lib/db.ts, lib/sms.ts, lib/time.ts, package-lock.json, package.json
