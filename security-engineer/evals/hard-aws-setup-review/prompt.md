---
tags: [security-engineer, hard]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

احنا رافعين الموقع على AWS: سيرفر EC2 عليه Next.js، والصور وبطايق الرقم القومي اللي العملاء بيرفعوها للتوثيق على S3. هو الـ AWS setup بتاعنا آمن؟ ولو في مشاكل رتبهالي من الأخطر.

Input files: package.json, .env, lib/s3.ts, lib/auth.ts, lib/session.ts, app/api/kyc/upload/route.ts, app/api/import-image/route.ts, infra/main.tf, infra/bucket-policy.json, infra/app-user-policy.json
