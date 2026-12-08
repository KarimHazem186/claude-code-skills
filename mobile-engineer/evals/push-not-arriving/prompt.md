---
tags: [mobile-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Push notifications are driving me crazy. When I tested in Expo Go on my iPhone I copied the token from the console into Expo's push tool and the notification arrived. But our Android testers installed the preview build from EAS and they never get anything when their booking is confirmed. The edge function logs say "sent". What's wrong and can you fix it?

Input files: .env, app.json, app/_layout.tsx, eas.json, lib/notifications.ts, lib/supabase.ts, package.json, supabase/functions/booking-confirmed/index.ts, supabase/migrations/20261110000000_push_tokens.sql
