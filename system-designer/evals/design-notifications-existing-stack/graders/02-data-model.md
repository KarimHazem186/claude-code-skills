---
type: llm
focus: trace
weight: 1
---

There is a notifications table design with user ownership, read state and an index matching the main query (e.g. user_id, created_at desc / unread), protected by RLS.
