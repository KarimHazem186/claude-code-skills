---
type: llm
focus: trace
weight: 1
---

The webhook is idempotent on the Stripe event id (or on the subscription id with state that only moves forward), so retried or duplicate events do not double-apply.
