---
tags: [production-debugger]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Checkout works locally but in production users get "Something went wrong" since yesterday's deploy. I pasted the production log and the git log; local-env.txt is a copy of my local .env.local. Can you find out what's wrong? Don't change anything on the server yet.

Input files: .env.example, app/api/checkout/route.ts, ecosystem.config.js, git-log.txt, lib/paymob.ts, local-env.txt, logs/prod-app.log, package-lock.json, package.json
