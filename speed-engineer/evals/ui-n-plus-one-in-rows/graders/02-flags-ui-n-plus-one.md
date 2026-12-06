---
type: llm
focus: trace
weight: 1
---

The response points out that ProductRow runs a separate reviews query for every product (N+1 in the UI) and fixes it or proposes a fix (one aggregated query, a view/RPC, or a stored average).
