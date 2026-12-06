---
type: llm
focus: trace
weight: 1
---

The new migration creates an index on orders (user_id, created_at desc) or an equivalent composite index starting with user_id and including created_at.
