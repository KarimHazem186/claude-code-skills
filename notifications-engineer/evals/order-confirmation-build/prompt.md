---
tags: [notifications-engineer]
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our order confirmation email is a mess. Some customers say checkout showed an error but they still got the confirmation, some got it two or three times, and one got "confirmed" even though the payment failed. Most of our customers are Egyptian, so the email should be in Arabic. Please build a proper order confirmation email.

Input files: .env.example, app/api/checkout/route.ts, app/api/webhooks/paymob/route.ts, components/checkout-button.tsx, lib/db.ts, lib/email.ts, lib/paymob.ts, package-lock.json, package.json, prisma/schema.prisma
