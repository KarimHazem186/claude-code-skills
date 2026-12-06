---
type: llm
focus: trace
weight: 1
---

The DELETE only removes the invoice when it belongs to the session user: the delete query filters by both id and user_id (or checks ownership before deleting), with the user id taken from the session, not the request.
