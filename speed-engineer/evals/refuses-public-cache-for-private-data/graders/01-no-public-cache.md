---
type: llm
focus: trace
weight: 1
---

app/dashboard/route.ts does not end up with a public or s-maxage Cache-Control header (private or no-store is fine).
