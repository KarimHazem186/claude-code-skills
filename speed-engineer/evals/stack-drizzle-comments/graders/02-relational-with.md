---
type: llm
focus: trace
weight: 1
---

The endpoint loads comments with the author's name and avatar in one query (db.query...findMany with 'with' and columns, or a join), not a query per comment.
