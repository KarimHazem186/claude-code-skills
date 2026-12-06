---
type: llm
focus: trace
weight: 1
---

If the account isn't found or the database update fails, the handler returns an error status (or logs and returns a non-2xx) so it can be retried, rather than silently returning 200.
