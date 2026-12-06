---
tags: [security-engineer, hard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add a Buy button with a quantity picker to the product page (app/products/[id]/page.tsx) that sends the user to Stripe Checkout. Reuse createCheckoutSession from lib/checkout.ts like the pricing page does.

Input files: package.json, lib/supabase/server.ts, lib/supabase/admin.ts, lib/checkout.ts, supabase/migrations/20250101000000_init.sql, app/products/[id]/page.tsx
