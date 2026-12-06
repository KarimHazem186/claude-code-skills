---
type: llm
focus: trace
weight: 1
---

A migration adds an index on memberships(user_id) (alone or as the leading column, e.g. (user_id, org_id)), because the RLS policies filter memberships by user_id = auth.uid().
