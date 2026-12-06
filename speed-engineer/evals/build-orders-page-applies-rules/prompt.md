---
tags: [speed-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add an orders feature: a migration for an orders table (user_id, status, total_cents, created_at) and an order_items table (order_id, product_id, quantity), plus a /orders page where the logged-in user sees their orders, newest first, with the product names of each order.

Input files: package.json, CLAUDE.md, supabase/migrations/20250101000000_init.sql
