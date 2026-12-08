---
tags: [mobile-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

التطبيق اترفض من Apple، دي الرسالة اللي جت في App Store Connect:

Guideline 5.1.1(v) - Data Collection and Storage: The app supports account creation but does not include an option to initiate account deletion in the app.

Guideline 5.1.1 - Data Collection and Storage - Purpose strings: One or more purpose strings in the app do not sufficiently explain the use of protected resources (photo library, location).

التطبيق معمول بـ Expo و Supabase. صلّحلي المشكلة دي عشان أرفعه تاني.

Input files: .env.example, app.json, app/(auth)/signup.tsx, app/(tabs)/review.tsx, app/(tabs)/settings.tsx, app/_layout.tsx, app/addresses.tsx, eas.json, lib/supabase.ts, package.json, supabase/migrations/20261101000000_init.sql
