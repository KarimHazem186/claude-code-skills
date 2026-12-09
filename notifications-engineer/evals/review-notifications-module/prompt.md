---
tags: [notifications-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We launch Clinicly to real patients next week. Can you review our notifications code (emails, OTP, password reset) and tell me what's wrong before we go live? Don't change anything yet.

Input files: .env.example, app/api/auth/reset/route.ts, app/api/otp/send/route.ts, app/api/webhooks/sendgrid/route.ts, lib/db.ts, lib/notifications/mailer.ts, lib/notifications/marketing.ts, lib/notifications/otp.ts, lib/notifications/reset.ts, lib/notifications/templates.ts, package-lock.json, package.json
