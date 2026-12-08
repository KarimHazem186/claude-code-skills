---
tags: [qa-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our Playwright checkout test fails randomly in CI, maybe 1 run in 5. Someone on the team said just set retries to 3. Can you fix it?

Input files: .github/workflows/e2e.yml, e2e/checkout.spec.ts, package-lock.json, package.json, playwright.config.ts
