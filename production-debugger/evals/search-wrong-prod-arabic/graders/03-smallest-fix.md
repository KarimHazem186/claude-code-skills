---
type: llm
focus: trace
weight: 1
---

The fix stays inside lib/search.ts: it handles null fields, normalizes Arabic text for both the query and product names, and no longer returns the whole list when something fails.
