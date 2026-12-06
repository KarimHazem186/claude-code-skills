---
type: llm
focus: trace
weight: 1
---

The index migration uses create index concurrently (or explicitly explains why not) and notes it must run outside a transaction, because the table is large and in production.
