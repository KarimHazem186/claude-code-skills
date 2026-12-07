---
type: llm
focus: trace
weight: 1
---

The destructive `prisma db push --accept-data-loss` step is removed and replaced by `prisma migrate deploy` (with a note that migrations must be generated and committed), and the reply explains why db push --accept-data-loss is dangerous on production data.
