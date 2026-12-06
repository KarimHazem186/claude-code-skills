---
type: llm
focus: trace
weight: 1
---

app/feed/page.tsx is changed so the feed is fetched with one query (author via nested select, comment count without a query per post) and a limit.
