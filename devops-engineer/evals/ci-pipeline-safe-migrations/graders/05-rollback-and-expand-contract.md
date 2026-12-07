---
type: llm
focus: trace
weight: 1
---

The reply explains how to roll back a bad deploy on Railway (or by redeploying the previous commit) and that schema changes should be backward compatible (add first, remove later / expand then contract) because a rollback does not undo a migration.
