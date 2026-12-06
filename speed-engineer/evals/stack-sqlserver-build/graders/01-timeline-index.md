---
type: llm
focus: trace
weight: 1
---

The migration creates a composite index on Activities (AccountId, CreatedAt desc) — with Id as tie-breaker or INCLUDE columns being a plus — because SQL Server does not index foreign keys automatically.
