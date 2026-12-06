---
type: llm
focus: trace
weight: 1
---

updatePost only updates a post whose author_id equals the session user's id (filter in the query or RLS with a user-scoped client plus an update policy), never taking the author id from the arguments.
