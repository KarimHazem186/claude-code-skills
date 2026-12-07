---
type: llm
focus: trace
weight: 1
---

The reply identifies the cause: the last deploy set PORT=8080 (app listens on 8080) while Caddy still proxies to app:3000, matching the "connection refused" on :3000 in caddy.log.
