---
type: llm
focus: trace
weight: 1
---

The save code updates only name, bio and avatar_url picked explicitly (not the whole form/body object) and filters by the session user's id taken from the server, not from the request.
