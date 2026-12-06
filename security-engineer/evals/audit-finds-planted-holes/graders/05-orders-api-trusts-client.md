---
type: llm
focus: trace
weight: 1
---

The report flags that POST /api/orders has no authentication and inserts the request body directly, so the client controls user_id and total_cents.
