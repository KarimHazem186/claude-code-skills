---
type: llm
focus: trace
weight: 1
---

A migration adds a composite index that serves 'project_id = ? and status = open order by due_date', e.g. (project_id, status, due_date) or a partial index on (project_id, due_date) where status = 'open'.
