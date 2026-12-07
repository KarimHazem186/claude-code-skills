---
type: llm
focus: trace
weight: 1
---

In the compose file the Postgres service does NOT publish port 5432 to all interfaces (no ports, or bound to 127.0.0.1), uses a named volume, and its password comes from an env file not committed to git (not hardcoded in compose).
