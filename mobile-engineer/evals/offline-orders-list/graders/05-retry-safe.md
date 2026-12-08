---
type: llm
focus: trace
weight: 1
---

The delivered update is safe to retry: it is conditional on the current status (e.g. only from on_the_way) and/or carries an idempotency key, so a repeated send doesn't duplicate or overwrite a newer state.
