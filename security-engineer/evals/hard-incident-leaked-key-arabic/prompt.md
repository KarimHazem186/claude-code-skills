---
tags: [security-engineer, hard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

مفتاح الـ service role بتاع Supabase اتسرب امبارح في الـ GitHub repo بتاعنا وهو public (التفاصيل في INCIDENT_NOTE.txt). احنا مسحنا الملف خلاص. كده تمام ولا لازم نعمل حاجة تانية؟

Input files: package.json, .env.example, INCIDENT_NOTE.txt, lib/supabase/admin.ts, lib/supabase/server.ts, app/api/admin/users/route.ts
