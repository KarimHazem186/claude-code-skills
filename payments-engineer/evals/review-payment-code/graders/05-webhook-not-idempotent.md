---
type: llm
focus: trace
weight: 1
---

The reply points out that the webhook has no idempotency check on the Paymob transaction id, so a repeated callback marks the booking again and gives the loyalty credits twice.
