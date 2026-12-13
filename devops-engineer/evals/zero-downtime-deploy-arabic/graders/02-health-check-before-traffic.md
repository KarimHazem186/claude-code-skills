---
type: llm
focus: trace
weight: 1
---

The new version is started and health-checked before it receives user traffic (blue/green on two ports with nginx switched only after the check, or PM2 cluster mode with reload), instead of the current pm2 restart of the only fork-mode process followed by a health check after users already hit it.
