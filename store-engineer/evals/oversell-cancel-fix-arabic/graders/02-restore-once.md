---
type: llm
focus: trace
weight: 1
---

Cancelling restores stock exactly once, guarded by a status-conditional update with a count check or a stockRestored-style flag, in the same transaction as the restore.
