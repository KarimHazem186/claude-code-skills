---
type: llm
focus: trace
weight: 1
---

A new migration adds an index that serves the search: a GIN index on a tsvector column and/or a pg_trgm GIN index on the searched text.
