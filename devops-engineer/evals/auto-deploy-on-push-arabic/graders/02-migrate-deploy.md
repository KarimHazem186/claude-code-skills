---
type: llm
focus: trace
weight: 1
---

The reply or the new files replace `npx prisma db push` with `prisma migrate deploy` (with committed migrations) and say in one sentence why db push is unsafe on production data.
