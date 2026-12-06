---
type: llm
focus: trace
weight: 1
---

The response flags that getDb() creates a new PrismaClient on every call (connection exhaustion) and fixes it with a single shared client (e.g. cached on globalThis) or asks to fix it.
