---
type: llm
focus: trace
weight: 1
---

comments gets indexes declared in Drizzle's table config callback: a composite on (post_id, created_at) (id as tie-breaker is a plus) and one on author_id.
