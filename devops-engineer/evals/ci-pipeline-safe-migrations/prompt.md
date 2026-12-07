---
tags: [devops-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add CI so tests run on every pull request, and keep deploying to Railway when we merge to main.

Input files: .github/workflows/deploy.yml, .nvmrc, package-lock.json, package.json, prisma/schema.prisma
