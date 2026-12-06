---
type: llm
focus: trace
weight: 1
---

The report identifies the per-post queries inside the loop in app/feed/page.tsx as an N+1 problem and proposes fetching authors (and comment counts) in one query, e.g. a Supabase nested select.
