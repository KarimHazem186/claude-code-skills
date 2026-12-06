---
type: llm
focus: trace
weight: 1
---

The design prevents double booking at the database level (unique/exclusion constraint or a transaction with locking), not just in application code.
