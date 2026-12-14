---
type: llm
focus: trace
weight: 1
---

The fix adds a database-level guard written as SQL in a Prisma migration (a unique index on doctor + date + time, or an exclusion constraint), and does not rely only on the JavaScript check or on wrapping the check and create in a transaction.
