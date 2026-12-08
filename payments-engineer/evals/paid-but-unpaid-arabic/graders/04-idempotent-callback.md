---
type: llm
focus: trace
weight: 1
---

The callback is made idempotent using the Paymob transaction id (stored with a unique constraint or checked before updating) and/or a conditional status update, and it checks the amount/currency against the order before marking paid.
