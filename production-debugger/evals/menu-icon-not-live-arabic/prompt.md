---
tags: [production-debugger]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

صلحت الأيقونة بتاعة المنيو وعملت commit بس لسه مش ظاهرة في production. الأيقونة بتختفي في النسخة العربي بس. حطيتلك git log وآخر deploy log.

Input files: .github/workflows/deploy.yml, app/[locale]/layout.tsx, components/Header.tsx, deploy-log.txt, deploy/nginx-myshop.conf, git-log.txt, next.config.mjs, package-lock.json, package.json, tsconfig.json
