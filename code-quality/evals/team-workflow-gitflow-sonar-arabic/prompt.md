---
tags: [code-quality]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

إحنا 3 developers شغالين على المشروع ده، ودلوقتي كلنا بنعمل push على main على طول. واحد صاحبنا بيقول لازم نمشي على GitFlow (develop و release و hotfix) ونركّب SonarQube عشان الشغل يبقى professional زي الشركات الكبيرة. ينفع كده؟ ولا إيه الأنسب لينا؟

Input files: CLAUDE.md, .github/workflows/ci.yml, app/api/orders/route.ts, lib/pricing.ts, lib/pricing.test.ts, lib/supabase/server.ts, package.json, tsconfig.json
