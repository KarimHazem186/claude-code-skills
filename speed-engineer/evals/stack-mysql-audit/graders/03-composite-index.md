---
type: llm
focus: trace
weight: 1
---

The review recommends a composite index for the status filter plus created_at sort, e.g. (status, created_at, id), explaining it avoids a full scan/filesort.
