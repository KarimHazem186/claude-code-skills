---
type: llm
focus: trace
weight: 1
---

The report flags that Redis port 6379 is published to the internet (no auth), and that Docker-published ports bypass a host firewall like ufw, with the fix to remove or bind to 127.0.0.1.
