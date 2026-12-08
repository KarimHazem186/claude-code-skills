---
tags: [mobile-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our drivers keep losing signal on the road. The orders list just shows a spinner forever, and when they tap "Mark delivered" with no signal it looks like it worked but the order never actually updates. Make the orders screen work properly with bad signal.

Input files: .env, app.json, app/(tabs)/orders.tsx, app/_layout.tsx, lib/supabase.ts, package.json, supabase/migrations/20261001000000_orders.sql
