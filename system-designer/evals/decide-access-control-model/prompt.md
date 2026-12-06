---
tags: [system-designer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our B2B document app: companies (orgs) sign up, each has members with roles admin, editor or viewer. Some documents are restricted to a department (e.g. only HR members can see HR docs). About 300 companies, 8,000 users, one Next.js app on Supabase. A consultant told us to set up a central policy engine (OPA) with PBAC. Which access control model should we use, and how?

Input files: package.json
