---
type: llm
focus: trace
weight: 1
---

The review flags the per-ticket customer query (N+1) and creating a new connection per request (use mysql2 createPool).
