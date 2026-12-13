---
type: llm
focus: trace
weight: 1
---

The reply reports that PATCH /api/admin/users/[id] only checks that someone is signed in and spreads the request body into the user update, so a user can set their own role to admin, and rates it Critical or High.
