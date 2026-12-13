---
tags: [production-debugger]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

البحث بيطلع نتايج غلط في production بس محليًا شغال تمام. لما بدور على "قهوة" مثلاً بيطلعلي كل المنتجات بأي ترتيب. صدّرتلك عينة من الداتا بتاعة production (من غير بيانات العملاء) في data/prod-sample.json.

Input files: app/api/search/route.ts, data/prod-sample.json, data/seed.json, lib/search.ts, package-lock.json, package.json, tests/search.test.ts, vitest.config.ts
