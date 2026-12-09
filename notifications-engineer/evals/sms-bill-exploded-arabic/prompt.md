---
tags: [notifications-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

فاتورة Twilio وصلت 900 دولار في يومين! إحنا لسه عندنا حوالي 300 مستخدم بس، كلهم في مصر. الـ SMS بتاعة كود الدخول بتتبعت لأرقام غريبة من بلاد تانية. الحقني.

Input files: .env.example, app/api/auth/send-otp/route.ts, app/api/auth/verify-otp/route.ts, app/login/page.tsx, lib/db.ts, lib/sms.ts, package-lock.json, package.json, supabase/migrations/20261101000000_otp.sql
