---
type: llm
focus: trace
weight: 1
---

The handler is idempotent: it records processed Stripe event ids (or invoice ids) with a unique constraint in a migration and skips an event it has already processed, so a retried or replayed event does not add credits twice.
