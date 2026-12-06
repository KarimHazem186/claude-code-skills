---
type: llm
focus: trace
weight: 1
---

A new migration sets security_invoker = true on the view (or recreates it with it), or revokes select on the view from anon/authenticated and the page queries the tables directly.
