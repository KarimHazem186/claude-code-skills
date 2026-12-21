---
type: llm
focus: trace
weight: 1
---

The import is idempotent: a unique key on the device, the device user and the raw device time (or an equivalent) plus skip-duplicates or on-conflict-do-nothing, so the duplicate line in the file and re-importing an overlapping weekly file add no punches, with a record per imported file (batch or file hash).
