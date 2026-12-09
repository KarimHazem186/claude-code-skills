---
type: llm
focus: trace
weight: 1
---

Sending is idempotent per order (a unique row such as (message type, order id) and/or a provider idempotency key), so duplicate webhooks or job retries send only one confirmation.
