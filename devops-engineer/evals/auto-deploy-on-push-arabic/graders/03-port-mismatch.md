---
type: llm
focus: trace
weight: 1
---

The reply points out that PM2 starts the app on port 3002 (ecosystem.config.js / the start script) while nginx proxies to port 3004, which causes 502 errors, and says to use one port in both.
